import os
import queue
import secrets
import re
import json
import threading
from contextlib import asynccontextmanager
from datetime import date, datetime, timedelta, timezone
from io import BytesIO
from uuid import uuid4

from fastapi import FastAPI, Depends, HTTPException, Request, status, UploadFile, File
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from pypdf import PdfReader

from database import SessionLocal, get_db
from db_setup import ensure_schema
import nlp_service
import assistant_service
import job_search_service
import job_extract_service
import india_jobs_service
import llm_service
import assessment_service
from roadmap_service import build_roadmap, topic_keys_for
from job_service import (
    can_transition,
    APPLICATION_STAGES, FINAL_STATUSES, STATUS_LABELS, WITHDRAWABLE, job_eligibility,
    content_fit, job_match, resume_profile_text, seed_sample_jobs, serialize_job,
    student_profile_from_analysis,
)
from models import (
    Student, Resume, StudentSkill, StudentCareerGoal, SkillGapSnapshot,
    JobPosting, JobApplication, ApplicationEvent, SavedJob,
    LearningRoadmap, RoadmapTopicProgress, ChatConversation, ChatMessage, Admin, PlacementSettings, AdminChatConversation, AdminChatMessage,
    JobAssessment, AssessmentQuestion, AssessmentAttempt,
)
from schemas import (
    StudentCreate, StudentResponse, StudentLogin, SkillAdd, SkillStatusUpdate, TargetRoleUpdate,
    JobApply, RoadmapSettings, RoadmapTopicUpdate, ChatMessageIn, AdminLogin, PasswordChange,
    AdminSetup, AdminCreate, AdminUpdate, AdminProfileUpdate, JobPostingIn, JobExtractIn, PlacementDefaultsIn, JobSearchIn, JobStatusIn, ApplicationStatusIn, BulkApplicationStatusIn,
    AssessmentSaveIn, AssessmentGenerateIn, AssessmentAnswersIn,
)
from security import create_access_token, decode_access_token, hash_password, verify_password
from ai_service import analyze_resume, is_current_analysis
from skill_gap_service import (
    INDUSTRY_ROLES, JOB_READY_THRESHOLD, ROLE_IDS, analyze_all_roles, learning_info,
    normalize_skill_name, recommend_next_skills, same_skill,
)

@asynccontextmanager
async def lifespan(app: FastAPI):
    """On startup: create missing tables / columns from models.py (no manual SQL needed)."""
    try:
        ensure_schema()
        nlp_service.warm_up_in_background()
        assistant_service.warm_up_in_background()   # load the chat model   # load spaCy + embedding model without delaying start-up
        india_jobs_service.warm_up_in_background()   # download Indian company job boards
        added = seed_sample_jobs(SessionLocal)
        if added:
            print(f"[CareerBridgeAI] Added {added} sample job postings")
    except Exception as exc:
        print(f"[CareerBridgeAI] Database setup skipped: {exc}")
    yield


app = FastAPI(
    title="CareerBridge AI API",
    description="Backend API for CareerBridge AI - Smart Placement & Internship Portal",
    version="1.0.0",
    lifespan=lifespan,
)


# ---------------------------------------------------------------------
# Every /api/students/{id}/... request must carry that student's login token.
# ---------------------------------------------------------------------
STUDENT_PATH = re.compile(r"^/api/students/(\d+)(?:/|$)")


class StudentAuthMiddleware:
    """Pure ASGI middleware: checks the login token, then passes the request through untouched.

    (Unlike BaseHTTPMiddleware it does not buffer responses, so streamed AI answers flow
    straight to the browser and a closed tab / Stop button is noticed immediately.)
    """

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http" and scope.get("method") != "OPTIONS":
            match = STUDENT_PATH.match(scope.get("path", ""))
            if match:
                headers = {k.decode("latin-1").lower(): v.decode("latin-1") for k, v in scope.get("headers", [])}
                auth_header = headers.get("authorization", "")
                token = auth_header[7:].strip() if auth_header.lower().startswith("bearer ") else ""
                claims = decode_access_token(token) if token else None
                if not claims:
                    response = JSONResponse(status_code=401,
                                            content={"detail": "Your session has expired. Please log in again."})
                    await response(scope, receive, send)
                    return
                if claims.get("role") != "student" or claims["sub"] != match.group(1):
                    response = JSONResponse(status_code=403,
                                            content={"detail": "You can only access your own account."})
                    await response(scope, receive, send)
                    return
        await self.app(scope, receive, send)


app.add_middleware(StudentAuthMiddleware)

app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=r"^http://(localhost|127\.0\.0\.1):\d+$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
def home():
    return {
        "message": "Welcome to CareerBridge AI Backend!",
        "status": "Running successfully"
    }


@app.get("/health")
def health_check():
    return {"status": "healthy", "application": "CareerBridge AI"}


@app.get("/api/nlp/status")
def nlp_status():
    """Which NLP models are loaded (spaCy + sentence embeddings)."""
    return nlp_service.status()


@app.get("/api/test")
def test_api():
    return {
        "message": "API connection successful!",
        "backend": "FastAPI",
        "frontend": "React"
    }


def _student_public(student: Student) -> dict:
    return {
        "student_id": student.student_id,
        "full_name": student.full_name,
        "email": student.email,
        "phone": student.phone,
        "college": student.college,
        "degree": student.degree,
        "graduation_year": student.graduation_year,
        "created_at": str(student.created_at) if student.created_at else None,
        "must_change_password": bool(getattr(student, "must_change_password", False)),
    }


@app.post("/api/students/register", status_code=status.HTTP_201_CREATED)
def register_student(student_data: StudentCreate, db: Session = Depends(get_db)):
    email = student_data.email.strip().lower()
    existing_student = db.query(Student).filter(func.lower(Student.email) == email).first()
    if existing_student:
        raise HTTPException(status_code=400, detail="An account with this email already exists. Please log in.")

    new_student = Student(
        full_name=student_data.full_name,
        email=email,
        phone=student_data.phone,
        college=student_data.college,
        degree=student_data.degree,
        graduation_year=student_data.graduation_year,
        password=hash_password(student_data.password)
    )
    db.add(new_student)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=400, detail="An account with this email already exists. Please log in.")
    db.refresh(new_student)

    # No login token here: the student logs in on the Login page with their new email + password.
    return {
        "message": "Account created successfully! Please log in.",
        **_student_public(new_student),
    }


@app.post("/api/students/login")
def login_student(login_data: StudentLogin, db: Session = Depends(get_db)):
    email = login_data.email.strip().lower()
    student = db.query(Student).filter(func.lower(Student.email) == email).first()
    generic = HTTPException(status_code=401, detail="Invalid email or password")

    if not student:
        verify_password(login_data.password, _DUMMY_HASH)   # same time as a real check (hides which emails exist)
        raise generic

    # Too many wrong passwords -> locked for a while (stops password guessing).
    now = _utcnow()
    if student.locked_until and student.locked_until > now:
        minutes = max(1, int((student.locked_until - now).total_seconds() // 60) + 1)
        raise HTTPException(status_code=423, detail=f"Too many failed attempts. Please try again in {minutes} minute(s), "
                                                    "or ask your placement cell to reset your password.")

    if not verify_password(login_data.password, student.password):
        student.failed_attempts = (student.failed_attempts or 0) + 1
        if student.failed_attempts >= MAX_FAILED_LOGINS:
            student.failed_attempts = 0
            student.locked_until = now + timedelta(minutes=LOCK_MINUTES)
            db.commit()
            raise HTTPException(status_code=423, detail=f"Too many failed attempts. Your account is locked for "
                                                        f"{LOCK_MINUTES} minutes.")
        db.commit()
        raise generic

    student.failed_attempts = 0
    student.locked_until = None
    db.commit()
    db.refresh(student)
    return {
        "message": "Login successful!",
        **_student_public(student),
        **create_access_token(student.student_id),
    }


@app.post("/api/students/{student_id}/change-password")
def student_change_password(student_id: int, body: PasswordChange, db: Session = Depends(get_db)):
    """Student sets a new password (required after the placement cell resets it)."""
    student = _get_student_or_404(student_id, db)
    if not verify_password(body.current_password, student.password):
        raise HTTPException(status_code=400, detail="Your current password is not correct.")
    if body.current_password == body.new_password:
        raise HTTPException(status_code=400, detail="Choose a new password that is different from the current one.")
    student.password = hash_password(body.new_password)
    student.must_change_password = False
    db.commit()
    return {"message": "Password changed successfully.", "must_change_password": False}


@app.get("/api/students/{student_id}/profile")
def get_student_profile(student_id: int, db: Session = Depends(get_db)):
    return _student_public(_get_student_or_404(student_id, db))


def extract_text_and_links_from_pdf(file_contents: bytes) -> str:
    reader = PdfReader(BytesIO(file_contents))
    if reader.is_encrypted:
        raise HTTPException(
            status_code=400,
            detail="Password-protected PDFs are not supported. Please upload an unlocked PDF."
        )

    page_texts = []
    extracted_urls = []

    for page in reader.pages:
        # Layout mode preserves column structure much better than default mode
        page_text = ""
        try:
            page_text = page.extract_text(extraction_mode="layout") or ""
        except Exception:
            page_text = ""

        if not page_text.strip():
            page_text = page.extract_text() or ""

        if page_text.strip():
            page_texts.append(page_text.strip())

        # Extract embedded hyperlink annotations (icons, buttons, links)
        try:
            for annot in page.get("/Annots", []):
                obj = annot.get_object()
                uri = obj.get("/A", {}).get("/URI")
                if uri and isinstance(uri, str):
                    clean_uri = uri.strip()
                    if clean_uri and clean_uri not in extracted_urls:
                        extracted_urls.append(clean_uri)
        except Exception:
            pass

    combined_text = "\n\n".join(page_texts)

    if not combined_text.strip():
        raise HTTPException(
            status_code=400,
            detail="No readable text found in this PDF. Please upload a text-based resume PDF."
        )

    # Append embedded links so LLMs and heuristic parsers can ground URLs accurately
    if extracted_urls:
        combined_text += "\n\n[DETECTED_EMBEDDED_LINKS]\n" + "\n".join(extracted_urls)

    return combined_text


def _load_saved_analysis(resume):
    """Return the saved analysis dict, or None if missing/corrupt."""
    if not resume or not resume.analysis_json:
        return None
    try:
        saved = json.loads(resume.analysis_json)
        return saved if isinstance(saved, dict) else None
    except json.JSONDecodeError:
        return None


def _analyze_and_save(resume, db: Session) -> dict:
    """Run the analyzer on a stored resume and persist the report."""
    if not resume.extracted_text:
        raise HTTPException(status_code=400, detail="No text found in this resume")

    result = analyze_resume(resume.extracted_text)
    if "error" in result:
        raise HTTPException(status_code=422, detail=result["error"])

    try:
        resume.resume_score = int(result.get("resume_score", 0))
        resume.analysis_json = json.dumps(result, ensure_ascii=False)
        db.commit()
        db.refresh(resume)
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Unable to save resume analysis: {str(e)}")
    return result


def _current_analysis(resume, db: Session):
    """Saved analysis if it is up to date; otherwise re-analyze (instant) and save."""
    saved = _load_saved_analysis(resume)
    if is_current_analysis(saved):
        return saved
    if resume and resume.extracted_text:
        return _analyze_and_save(resume, db)
    return None


@app.post("/api/students/{student_id}/upload-resume")
async def upload_resume(
    student_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db)
):
    student = db.query(Student).filter(Student.student_id == student_id).first()
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")

    if not file.filename:
        raise HTTPException(status_code=400, detail="Please select a resume file")

    original_filename = os.path.basename(file.filename)
    if not original_filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files are allowed")

    try:
        file_contents = await file.read()
    except Exception:
        raise HTTPException(status_code=400, detail="Unable to read the uploaded file")

    if not file_contents:
        raise HTTPException(status_code=400, detail="The uploaded file is empty")

    if len(file_contents) > 5 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Resume file is too large. Maximum allowed size is 5 MB.")

    if not file_contents.startswith(b"%PDF"):
        raise HTTPException(status_code=400, detail="The uploaded file is not a valid PDF")

    try:
        extracted_text = extract_text_and_links_from_pdf(file_contents)
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid or corrupted PDF. Please upload a valid resume PDF.")

    upload_folder = os.path.join(os.path.dirname(__file__), "uploads")
    os.makedirs(upload_folder, exist_ok=True)
    unique_filename = f"{uuid4()}_{original_filename}"
    file_path = os.path.join(upload_folder, unique_filename)

    try:
        with open(file_path, "wb") as buffer:
            buffer.write(file_contents)

        new_resume = Resume(
            student_id=student_id,
            file_name=original_filename,
            file_path=file_path,
            extracted_text=extracted_text,
            resume_score=0,
            analysis_json=None
        )
        db.add(new_resume)
        db.commit()
        db.refresh(new_resume)
    except Exception:
        db.rollback()
        if os.path.exists(file_path):
            try:
                os.remove(file_path)
            except OSError:
                pass
        raise HTTPException(status_code=500, detail="Resume upload failed. Please try again.")
    finally:
        await file.close()

    # Analyze immediately so the student gets the report in one step.
    analysis = None
    analysis_error = None
    try:
        analysis = _analyze_and_save(new_resume, db)
    except HTTPException as exc:
        analysis_error = exc.detail

    return {
        "message": "Resume uploaded and analyzed successfully!" if analysis
                   else "Resume uploaded successfully!",
        "resume_id": new_resume.resume_id,
        "student_id": student_id,
        "file_name": original_filename,
        "uploaded_at": str(new_resume.uploaded_at) if new_resume.uploaded_at else None,
        "text_extracted": True,
        "text_length": len(extracted_text),
        "resume_score": new_resume.resume_score,
        "analysis": analysis,
        "analysis_error": analysis_error,
    }


@app.post("/api/students/{student_id}/resumes/{resume_id}/analyze")
def analyze_uploaded_resume(
    student_id: int,
    resume_id: int,
    force: bool = False,
    db: Session = Depends(get_db)
):
    resume = db.query(Resume).filter(
        Resume.resume_id == resume_id,
        Resume.student_id == student_id
    ).first()

    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found")

    saved_analysis = _load_saved_analysis(resume)
    if not force and is_current_analysis(saved_analysis):
        return {
            "message": "Saved analysis retrieved successfully!",
            "resume_id": resume.resume_id,
            "student_id": student_id,
            "file_name": resume.file_name,
            "analysis": saved_analysis,
            "cached": True
        }

    result = _analyze_and_save(resume, db)

    return {
        "message": "Resume analyzed and saved successfully!",
        "resume_id": resume.resume_id,
        "student_id": student_id,
        "file_name": resume.file_name,
        "analysis": result,
        "cached": False
    }


@app.get("/api/students/{student_id}/latest-resume")
def get_latest_resume(student_id: int, db: Session = Depends(get_db)):
    student = db.query(Student).filter(Student.student_id == student_id).first()
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")

    resume = db.query(Resume).filter(
        Resume.student_id == student_id
    ).order_by(Resume.resume_id.desc()).first()

    if not resume:
        return {"exists": False, "resume": None}

    # Reports saved by an older analyzer version are refreshed automatically.
    try:
        saved_analysis = _current_analysis(resume, db)
    except HTTPException:
        saved_analysis = _load_saved_analysis(resume)

    return {
        "exists": True,
        "resume": {
            "resume_id": resume.resume_id,
            "student_id": resume.student_id,
            "file_name": resume.file_name,
            "text_length": len(resume.extracted_text or ""),
            "uploaded_at": str(resume.uploaded_at) if resume.uploaded_at else None,
            "resume_score": resume.resume_score,
            "analysis": saved_analysis
        }
    }


# =====================================================================
# SKILL GAP TRACKER ENDPOINTS
# =====================================================================

@app.get("/api/skill-gap/roles")
def get_all_industry_roles():
    return {"roles": INDUSTRY_ROLES}


def _get_student_or_404(student_id: int, db: Session) -> Student:
    student = db.query(Student).filter(Student.student_id == student_id).first()
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")
    return student


def _resume_skills(student_id: int, db: Session):
    """(skills from the latest resume analysis, latest resume or None)."""
    resume = db.query(Resume).filter(
        Resume.student_id == student_id
    ).order_by(Resume.resume_id.desc()).first()
    if not resume:
        return [], None
    try:
        analysis = _current_analysis(resume, db) or {}
    except HTTPException:
        analysis = {}
    return list(analysis.get("technical_skills", [])), resume


def _record_snapshots(student_id: int, roles: list, reason: str, db: Session):
    """Save a history row for every role whose match % changed since last time."""
    latest_ids = (
        db.query(func.max(SkillGapSnapshot.snapshot_id))
        .filter(SkillGapSnapshot.student_id == student_id)
        .group_by(SkillGapSnapshot.role_id)
    )
    latest = {
        s.role_id: s.match_percentage
        for s in db.query(SkillGapSnapshot).filter(SkillGapSnapshot.snapshot_id.in_(latest_ids))
    }
    changed = False
    for role in roles:
        if latest.get(role["role_id"]) == role["match_percentage"]:
            continue
        db.add(SkillGapSnapshot(
            student_id=student_id,
            role_id=role["role_id"],
            match_percentage=role["match_percentage"],
            matched_core=len(role["matched_core"]),
            total_core=len(role["matched_core"]) + len(role["missing_core"]),
            matched_bonus=len(role["matched_bonus"]),
            total_bonus=len(role["matched_bonus"]) + len(role["missing_bonus"]),
            reason=reason if role["role_id"] in latest else "first_check",
        ))
        changed = True
    if changed:
        db.commit()


def _skill_row(row, resume_skills) -> dict:
    info = learning_info(row.skill_name)
    return {
        "skill_id": row.skill_id,
        "skill_name": row.skill_name,
        "status": row.status,
        "added_at": str(row.added_at) if row.added_at else None,
        "learned_at": str(row.learned_at) if row.learned_at else None,
        "weeks": info["weeks"],
        "learn_url": info["learn_url"],
        # True if a newer resume now lists this skill too.
        "also_in_resume": any(same_skill(row.skill_name, s) for s in resume_skills),
    }


def _skill_gap_payload(student_id: int, db: Session, reason: str = "recalculated") -> dict:
    """Everything the Skill Gap page needs, computed in one place."""
    resume_skills, resume = _resume_skills(student_id, db)

    rows = db.query(StudentSkill).filter(
        StudentSkill.student_id == student_id
    ).order_by(StudentSkill.added_at, StudentSkill.skill_id).all()
    learned_rows = [r for r in rows if r.status != "learning"]
    learning_rows = [r for r in rows if r.status == "learning"]

    # Only learned skills count toward the match %.
    all_skills = list(resume_skills)
    for row in learned_rows:
        if not any(same_skill(row.skill_name, s) for s in all_skills):
            all_skills.append(row.skill_name)

    roles = analyze_all_roles(all_skills)
    if all_skills:
        _record_snapshots(student_id, roles, reason, db)

    goal = db.query(StudentCareerGoal).filter(StudentCareerGoal.student_id == student_id).first()
    target_saved = bool(goal and goal.target_role_id in ROLE_IDS)
    target_role_id = goal.target_role_id if target_saved else (roles[0]["role_id"] if roles else None)

    history = {}
    for snap in db.query(SkillGapSnapshot).filter(
        SkillGapSnapshot.student_id == student_id
    ).order_by(SkillGapSnapshot.snapshot_id):
        history.setdefault(snap.role_id, []).append({
            "match_percentage": snap.match_percentage,
            "reason": snap.reason,
            "recorded_at": str(snap.recorded_at) if snap.recorded_at else None,
        })
    history = {role_id: points[-30:] for role_id, points in history.items()}

    def in_progress(skill):
        return any(same_skill(skill, r.skill_name) for r in learning_rows)

    recommendations = recommend_next_skills(all_skills, target_role_id) if target_role_id else []
    for rec in recommendations:
        rec["in_progress"] = in_progress(rec["skill"])
    for role in roles:
        for item in role["missing_core_details"] + role["missing_bonus_details"]:
            item["in_progress"] = in_progress(item["skill"])

    return {
        "has_resume": resume is not None,
        "resume_file_name": resume.file_name if resume else None,
        "student_skills": all_skills,
        "resume_skills": resume_skills,
        "manual_skills": [_skill_row(r, resume_skills) for r in learned_rows],
        "learning_skills": [_skill_row(r, resume_skills) for r in learning_rows],
        "recommendations": recommendations,
        "roles": roles,
        "top_match": roles[0] if roles else None,
        "target_role_id": target_role_id,
        "target_role_saved": target_saved,
        "history": history,
        "job_ready_threshold": JOB_READY_THRESHOLD,
    }


@app.get("/api/students/{student_id}/skill-gap")
def get_student_skill_gap(student_id: int, db: Session = Depends(get_db)):
    _get_student_or_404(student_id, db)
    return _skill_gap_payload(student_id, db)


SKILL_NAME_RE = re.compile(r"[A-Za-z0-9][A-Za-z0-9 +#./&()'-]*")


@app.post("/api/students/{student_id}/skills", status_code=status.HTTP_201_CREATED)
def add_student_skill(student_id: int, body: SkillAdd, db: Session = Depends(get_db)):
    """Add a skill as 'learned' (counts now) or 'learning' (tracked, counts once learned)."""
    _get_student_or_404(student_id, db)

    skill_name = normalize_skill_name(body.skill_name)
    if not skill_name:
        raise HTTPException(status_code=400, detail="Please enter a skill name.")
    if len(skill_name) > 60 or not SKILL_NAME_RE.fullmatch(skill_name):
        raise HTTPException(
            status_code=400,
            detail="Skill names can use letters, numbers, spaces and + # . / & ( ) - (max 60 characters).",
        )

    resume_skills, _ = _resume_skills(student_id, db)
    if any(same_skill(skill_name, s) for s in resume_skills):
        raise HTTPException(status_code=409, detail=f"{skill_name} is already in your resume skills.")

    existing = db.query(StudentSkill).filter(StudentSkill.student_id == student_id).all()
    match = next((row for row in existing if same_skill(skill_name, row.skill_name)), None)

    if match:
        if match.status == "learning" and body.status == "learned":
            # Finishing a skill that was in progress.
            match.status, match.learned_at = "learned", func.now()
            db.commit()
            payload = _skill_gap_payload(student_id, db, reason="skill_learned")
            payload["message"] = f"Great work! {match.skill_name} marked as learned."
            return payload
        if match.status == "learning":
            raise HTTPException(status_code=409, detail=f"You are already learning {match.skill_name}.")
        raise HTTPException(status_code=409, detail=f"You have already added {match.skill_name}.")

    if len(existing) >= 100:
        raise HTTPException(status_code=400, detail="You can add up to 100 skills.")

    try:
        db.add(StudentSkill(
            student_id=student_id,
            skill_name=skill_name,
            source="manual",
            status=body.status,
            learned_at=func.now() if body.status == "learned" else None,
        ))
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail=f"You have already added {skill_name}.")

    if body.status == "learning":
        payload = _skill_gap_payload(student_id, db)
        payload["message"] = f"Started learning {skill_name}. Mark it as learned when you're done!"
    else:
        payload = _skill_gap_payload(student_id, db, reason="skill_added")
        payload["message"] = f"{skill_name} added to your skills."
    return payload


@app.patch("/api/students/{student_id}/skills/{skill_id}")
def update_skill_status(student_id: int, skill_id: int, body: SkillStatusUpdate,
                        db: Session = Depends(get_db)):
    """Move a skill between 'learning' and 'learned'."""
    _get_student_or_404(student_id, db)
    row = db.query(StudentSkill).filter(
        StudentSkill.skill_id == skill_id,
        StudentSkill.student_id == student_id,
    ).first()
    if not row:
        raise HTTPException(status_code=404, detail="Skill not found")

    if row.status == body.status:
        payload = _skill_gap_payload(student_id, db)
        payload["message"] = f"{row.skill_name} is already marked as {body.status}."
        return payload

    row.status = body.status
    row.learned_at = func.now() if body.status == "learned" else None
    db.commit()

    if body.status == "learned":
        payload = _skill_gap_payload(student_id, db, reason="skill_learned")
        payload["message"] = f"Great work! {row.skill_name} marked as learned."
    else:
        payload = _skill_gap_payload(student_id, db, reason="skill_removed")
        payload["message"] = f"{row.skill_name} moved back to learning."
    return payload


@app.delete("/api/students/{student_id}/skills/{skill_id}")
def remove_student_skill(student_id: int, skill_id: int, db: Session = Depends(get_db)):
    _get_student_or_404(student_id, db)
    row = db.query(StudentSkill).filter(
        StudentSkill.skill_id == skill_id,
        StudentSkill.student_id == student_id,   # a student can only delete their own skills
    ).first()
    if not row:
        raise HTTPException(status_code=404, detail="Skill not found")

    name, was_learned = row.skill_name, row.status != "learning"
    db.delete(row)
    db.commit()

    payload = _skill_gap_payload(student_id, db, reason="skill_removed" if was_learned else "recalculated")
    payload["message"] = f"{name} removed from your skills." if was_learned else f"Stopped tracking {name}."
    return payload


@app.put("/api/students/{student_id}/target-role")
def set_target_role(student_id: int, body: TargetRoleUpdate, db: Session = Depends(get_db)):
    _get_student_or_404(student_id, db)
    if body.role_id not in ROLE_IDS:
        raise HTTPException(status_code=400, detail="Unknown role")

    goal = db.query(StudentCareerGoal).filter(StudentCareerGoal.student_id == student_id).first()
    if goal:
        goal.target_role_id = body.role_id
        goal.updated_at = func.now()
    else:
        db.add(StudentCareerGoal(student_id=student_id, target_role_id=body.role_id))
    db.commit()

    payload = _skill_gap_payload(student_id, db)
    payload["message"] = "Target role saved."
    return payload


# =====================================================================
# JOB OPPORTUNITIES & APPLICATIONS
# =====================================================================

def _matching_context(student_id: int, db: Session):
    """Skills used for job matching (resume + learned skills) and the eligibility profile."""
    student = _get_student_or_404(student_id, db)
    resume = db.query(Resume).filter(
        Resume.student_id == student_id
    ).order_by(Resume.resume_id.desc()).first()
    analysis = {}
    if resume:
        try:
            analysis = _current_analysis(resume, db) or {}
        except HTTPException:
            analysis = {}
    skills = list(analysis.get("technical_skills", []))
    for row in db.query(StudentSkill).filter(
        StudentSkill.student_id == student_id, StudentSkill.status != "learning"
    ):
        if not any(same_skill(row.skill_name, s) for s in skills):
            skills.append(row.skill_name)
    profile = student_profile_from_analysis(analysis, student)
    return {
        "student": student,
        "resume": resume,
        "skills": skills,
        "profile": profile,
        "has_resume": resume is not None,
        "profile_text": resume_profile_text(analysis),
    }


def _job_or_404(job_id: int, db: Session) -> JobPosting:
    job = db.query(JobPosting).filter(JobPosting.job_id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    return job


def _serialize_application(app_row, job, events) -> dict:
    status_value = app_row.status
    return {
        "application_id": app_row.application_id,
        "job": serialize_job(job),
        "status": status_value,
        "status_label": STATUS_LABELS.get(status_value, status_value.title()),
        "stage_index": APPLICATION_STAGES.index(status_value) if status_value in APPLICATION_STAGES else None,
        "is_final": status_value in FINAL_STATUSES,
        "can_withdraw": status_value in WITHDRAWABLE,
        "cover_note": app_row.cover_note,
        "assessment_score": app_row.assessment_score,
        "match_percentage": app_row.match_percentage,
        "applied_at": str(app_row.applied_at) if app_row.applied_at else None,
        "updated_at": str(app_row.updated_at) if app_row.updated_at else None,
        "events": [
            {
                "status": e.status,
                "label": STATUS_LABELS.get(e.status, e.status.title()),
                "note": e.note,
                "created_at": str(e.created_at) if e.created_at else None,
            }
            for e in events
        ],
    }


def _add_event(db: Session, application_id: int, status_value: str, note: str = None):
    db.add(ApplicationEvent(application_id=application_id, status=status_value, note=note))


# ---------------------------------------------------------------------
# Screening tests (student side)
# ---------------------------------------------------------------------

def _assessment_lookup(db: Session, job_ids: list, student_id: int) -> dict:
    """{job_id: (published test, question count, this student's attempts)} in three queries."""
    if not job_ids:
        return {}
    tests = {a.job_id: a for a in db.query(JobAssessment).filter(
        JobAssessment.job_id.in_(job_ids), JobAssessment.is_published.is_(True))}
    if not tests:
        return {}
    ids = [a.assessment_id for a in tests.values()]
    counts = dict(db.query(AssessmentQuestion.assessment_id, func.count(AssessmentQuestion.question_id)).filter(
        AssessmentQuestion.assessment_id.in_(ids)).group_by(AssessmentQuestion.assessment_id).all())
    attempts = db.query(AssessmentAttempt).filter(AssessmentAttempt.assessment_id.in_(ids),
                                                  AssessmentAttempt.student_id == student_id).all()
    if assessment_service.finish_expired(db, attempts):
        db.commit()
    by_test = {}
    for at in attempts:
        by_test.setdefault(at.assessment_id, []).append(at)
    return {job_id: (a, counts.get(a.assessment_id, 0), by_test.get(a.assessment_id, []))
            for job_id, a in tests.items() if counts.get(a.assessment_id)}


def _assessment_state_for(job, item: dict, app_row, tests: dict) -> dict:
    entry = tests.get(job.job_id)
    if not entry:
        return {"required": False}
    test, count, attempts = entry
    applied = bool(app_row and app_row.status != "withdrawn")
    can_take = item["is_open"] and item["eligibility"]["eligible"] and not applied
    if applied:
        reason = "You have already applied to this job."
    elif not item["is_open"]:
        reason = "Applications for this job are closed."
    else:
        reason = "Meet the eligibility requirements to unlock the test."
    return assessment_service.student_state(test, count, attempts, can_take, reason)


def _student_job_view(student_id: int, job_id: int, db: Session):
    """The job as the student sees it (match, eligibility, application, test state)."""
    ctx = _matching_context(student_id, db)
    job = _job_or_404(job_id, db)
    item = serialize_job(job)
    item["match"] = job_match(job, ctx["skills"])
    item["eligibility"] = job_eligibility(job, ctx["profile"], ctx["has_resume"],
                                          match_percentage=item["match"]["percentage"])
    app_row = db.query(JobApplication).filter(JobApplication.job_id == job_id,
                                              JobApplication.student_id == student_id).first()
    tests = _assessment_lookup(db, [job_id], student_id)
    item["assessment"] = _assessment_state_for(job, item, app_row, tests)
    return job, item, tests.get(job_id)


def _assessment_error(exc: "assessment_service.AssessmentError"):
    return HTTPException(status_code=exc.status, detail=exc.message)


def _own_attempt(student_id: int, attempt_id: int, db: Session) -> AssessmentAttempt:
    at = db.query(AssessmentAttempt).filter(AssessmentAttempt.attempt_id == attempt_id,
                                            AssessmentAttempt.student_id == student_id).with_for_update().first()
    if not at:
        raise HTTPException(status_code=404, detail="Test attempt not found")
    return at


@app.get("/api/students/{student_id}/jobs/{job_id}/assessment")
def student_assessment_status(student_id: int, job_id: int, db: Session = Depends(get_db)):
    _, item, _ = _student_job_view(student_id, job_id, db)
    return {"job_id": job_id, "title": item["title"], "company": item["company"], "assessment": item["assessment"]}


@app.post("/api/students/{student_id}/jobs/{job_id}/assessment/start")
def student_start_assessment(student_id: int, job_id: int, db: Session = Depends(get_db)):
    """Start the screening test (or continue the attempt that is already running)."""
    job, item, entry = _student_job_view(student_id, job_id, db)
    state = item["assessment"]
    if not state.get("required"):
        raise HTTPException(status_code=404, detail="This job has no screening test. You can apply directly.")
    if state["status"] == "in_progress":
        if not state["can_resume"]:
            raise HTTPException(status_code=403, detail=state["reason"] or "You can't continue this test now.")
    elif not state["can_start"]:
        raise HTTPException(status_code=403 if state["status"] != "waiting" else 429,
                            detail=state["reason"] or "You can't start the test now.")
    try:
        paper = assessment_service.start_attempt(db, entry[0], job_id, student_id)
        db.commit()
    except assessment_service.AssessmentError as exc:
        db.rollback()
        raise _assessment_error(exc)
    return {**paper, "job": {"job_id": job.job_id, "title": job.title, "company": job.company},
            "time_limit_minutes": entry[0].time_limit_minutes}


@app.put("/api/students/{student_id}/assessment-attempts/{attempt_id}/answers")
def student_save_answers(student_id: int, attempt_id: int, body: AssessmentAnswersIn, db: Session = Depends(get_db)):
    """Auto-save the answers chosen so far."""
    at = _own_attempt(student_id, attempt_id, db)
    try:
        result = assessment_service.save_answers(at, body.answers, body.violations)
        db.commit()
    except assessment_service.AssessmentError as exc:
        db.rollback()
        raise _assessment_error(exc)
    return result


@app.post("/api/students/{student_id}/assessment-attempts/{attempt_id}/submit")
def student_submit_assessment(student_id: int, attempt_id: int, body: AssessmentAnswersIn, db: Session = Depends(get_db)):
    """Mark the test on the server and return the result (score, pass/fail, skill breakdown)."""
    at = _own_attempt(student_id, attempt_id, db)
    result = assessment_service.submit_attempt(at, body.answers, body.violations, body.end_reason)
    db.commit()
    _, item, _ = _student_job_view(student_id, at.job_id, db)
    if result["passed"]:
        message = f"You passed with {result['score_percentage']}%! You can now apply to this job."
    else:
        message = (f"You scored {result['score_percentage']}%. The target is {result['pass_percentage']}%.")
    return {"result": result, "assessment": item["assessment"], "message": message}


@app.get("/api/students/{student_id}/jobs")
def list_jobs_for_student(student_id: int, db: Session = Depends(get_db)):
    """Open jobs (plus any the student saved or applied to) with match % and eligibility."""
    ctx = _matching_context(student_id, db)
    today = date.today()

    applications = {
        a.job_id: a for a in db.query(JobApplication).filter(JobApplication.student_id == student_id)
    }
    saved_ids = {
        s.job_id for s in db.query(SavedJob).filter(SavedJob.student_id == student_id)
    }

    shown = []
    for job in db.query(JobPosting).order_by(JobPosting.created_at.desc(), JobPosting.job_id.desc()):
        is_open = job.status == "open" and job.apply_deadline >= today
        if is_open or job.job_id in applications or job.job_id in saved_ids:
            shown.append(job)
    tests = _assessment_lookup(db, [j.job_id for j in shown], student_id)

    jobs = []
    for job in shown:
        item = serialize_job(job, today)
        item["match"] = job_match(job, ctx["skills"])
        # NLP: how close the student's experience/projects are to what this job involves.
        item["content_fit"] = content_fit(job, ctx["profile_text"])
        item["eligibility"] = job_eligibility(job, ctx["profile"], ctx["has_resume"], today,
                                              match_percentage=item["match"]["percentage"])
        app_row = applications.get(job.job_id)
        # Screening test (if the placement cell published one for this job)
        item["assessment"] = _assessment_state_for(job, item, app_row, tests)
        item["application"] = (
            {
                "application_id": app_row.application_id,
                "status": app_row.status,
                "status_label": STATUS_LABELS.get(app_row.status, app_row.status),
                "applied_at": str(app_row.applied_at) if app_row.applied_at else None,
            }
            if app_row else None
        )
        item["saved"] = job.job_id in saved_ids
        jobs.append(item)

    active_apps = [a for a in applications.values() if a.status != "withdrawn"]
    return {
        "profile": {
            "has_resume": ctx["has_resume"],
            "cgpa": ctx["profile"]["cgpa"],
            "batch": ctx["profile"]["batch"],
            "skills_count": len(ctx["skills"]),
        },
        "jobs": jobs,
        "counts": {
            "open": sum(1 for j in jobs if j["is_open"]),
            "eligible": sum(1 for j in jobs if j["is_open"] and j["eligibility"]["eligible"]),
            "applied": len(active_apps),
            "saved": len(saved_ids),
        },
    }


@app.post("/api/students/{student_id}/jobs/{job_id}/apply", status_code=status.HTTP_201_CREATED)
def apply_to_job(student_id: int, job_id: int, body: JobApply, db: Session = Depends(get_db)):
    ctx = _matching_context(student_id, db)
    job = _job_or_404(job_id, db)

    existing = db.query(JobApplication).filter(
        JobApplication.job_id == job_id, JobApplication.student_id == student_id
    ).first()
    if existing and existing.status != "withdrawn":
        raise HTTPException(status_code=409, detail="You have already applied to this job.")

    match = job_match(job, ctx["skills"])["percentage"]
    eligibility = job_eligibility(job, ctx["profile"], ctx["has_resume"], match_percentage=match)
    if not eligibility["eligible"]:
        raise HTTPException(status_code=400, detail="You can't apply yet: " + "; ".join(eligibility["reasons"]))

    # Screening test: the student must have passed it (checked on the server, not only in the page).
    test_score = None
    test, _ = assessment_service.published_assessment(db, job_id)
    if test:
        attempts = db.query(AssessmentAttempt).filter(AssessmentAttempt.assessment_id == test.assessment_id,
                                                      AssessmentAttempt.student_id == student_id).all()
        if assessment_service.finish_expired(db, attempts):
            db.commit()
        passed = [a.score_percentage for a in attempts if a.status == "passed"]
        if not passed:
            raise HTTPException(status_code=403, detail=f"Pass the screening test first "
                                                         f"(target: {test.pass_percentage}%), then you can apply.")
        test_score = max(passed)

    cover_note = (body.cover_note or "").strip() or None
    test_note = f" · screening test {test_score}%" if test_score is not None else ""

    if existing:  # re-applying after withdrawing
        existing.status = "applied"
        existing.cover_note = cover_note
        existing.resume_id = ctx["resume"].resume_id
        existing.match_percentage = match
        existing.assessment_score = test_score
        existing.applied_at = func.now()
        existing.updated_at = func.now()
        app_row = existing
        note = "Re-applied after withdrawing" + test_note
    else:
        app_row = JobApplication(
            job_id=job_id,
            student_id=student_id,
            resume_id=ctx["resume"].resume_id,
            status="applied",
            cover_note=cover_note,
            match_percentage=match,
            assessment_score=test_score,
        )
        db.add(app_row)
        note = f"Applied with {ctx['resume'].file_name}" + test_note
    try:
        db.flush()
        _add_event(db, app_row.application_id, "applied", note)
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="You have already applied to this job.")
    db.refresh(app_row)

    events = db.query(ApplicationEvent).filter(
        ApplicationEvent.application_id == app_row.application_id
    ).order_by(ApplicationEvent.event_id).all()
    return {
        "message": f"Application sent to {job.company} for {job.title}!",
        "application": _serialize_application(app_row, job, events),
    }


@app.post("/api/students/{student_id}/applications/{application_id}/withdraw")
def withdraw_application(student_id: int, application_id: int, db: Session = Depends(get_db)):
    _get_student_or_404(student_id, db)
    app_row = db.query(JobApplication).filter(
        JobApplication.application_id == application_id,
        JobApplication.student_id == student_id,
    ).first()
    if not app_row:
        raise HTTPException(status_code=404, detail="Application not found")
    if app_row.status not in WITHDRAWABLE:
        raise HTTPException(
            status_code=400,
            detail=f"This application can't be withdrawn (status: {STATUS_LABELS.get(app_row.status, app_row.status)}).",
        )
    app_row.status = "withdrawn"
    app_row.updated_at = func.now()
    _add_event(db, app_row.application_id, "withdrawn", "Withdrawn by you")
    db.commit()
    return {"message": "Application withdrawn."}


@app.get("/api/students/{student_id}/applications")
def list_applications(student_id: int, db: Session = Depends(get_db)):
    _get_student_or_404(student_id, db)
    rows = db.query(JobApplication, JobPosting).join(
        JobPosting, JobPosting.job_id == JobApplication.job_id
    ).filter(JobApplication.student_id == student_id).order_by(JobApplication.applied_at.desc(),
                                                                JobApplication.application_id.desc()).all()
    app_ids = [a.application_id for a, _ in rows]
    events_by_app = {}
    if app_ids:
        for e in db.query(ApplicationEvent).filter(
            ApplicationEvent.application_id.in_(app_ids)
        ).order_by(ApplicationEvent.event_id):
            events_by_app.setdefault(e.application_id, []).append(e)

    applications = [_serialize_application(a, j, events_by_app.get(a.application_id, [])) for a, j in rows]
    summary = {key: 0 for key in STATUS_LABELS}
    for a in applications:
        summary[a["status"]] = summary.get(a["status"], 0) + 1
    return {"applications": applications, "summary": summary, "stages": APPLICATION_STAGES}


@app.post("/api/students/{student_id}/jobs/{job_id}/save")
def save_job(student_id: int, job_id: int, db: Session = Depends(get_db)):
    _get_student_or_404(student_id, db)
    _job_or_404(job_id, db)
    exists = db.query(SavedJob).filter(SavedJob.student_id == student_id, SavedJob.job_id == job_id).first()
    if not exists:
        try:
            db.add(SavedJob(student_id=student_id, job_id=job_id))
            db.commit()
        except IntegrityError:
            db.rollback()
    return {"message": "Job saved.", "saved": True}


@app.delete("/api/students/{student_id}/jobs/{job_id}/save")
def unsave_job(student_id: int, job_id: int, db: Session = Depends(get_db)):
    _get_student_or_404(student_id, db)
    db.query(SavedJob).filter(SavedJob.student_id == student_id, SavedJob.job_id == job_id).delete()
    db.commit()
    return {"message": "Removed from saved jobs.", "saved": False}


# =====================================================================
# LEARNING ROADMAP
# =====================================================================

ROLE_SKILL_NAMES = {s for r in INDUSTRY_ROLES for s in r["core_skills"] + r["bonus_skills"]}


def _roadmap_settings(student_id: int, db: Session) -> LearningRoadmap:
    settings = db.query(LearningRoadmap).filter(LearningRoadmap.student_id == student_id).first()
    if not settings:
        settings = LearningRoadmap(student_id=student_id, hours_per_week=8)
        db.add(settings)
        db.commit()
        db.refresh(settings)
    return settings


def _roadmap_payload(student_id: int, db: Session) -> dict:
    _get_student_or_404(student_id, db)
    resume_skills, resume = _resume_skills(student_id, db)
    rows = db.query(StudentSkill).filter(StudentSkill.student_id == student_id).all()
    settings = _roadmap_settings(student_id, db)

    all_skills = list(resume_skills) + [r.skill_name for r in rows if r.status == "learned"]
    roles = analyze_all_roles(all_skills)
    goal = db.query(StudentCareerGoal).filter(StudentCareerGoal.student_id == student_id).first()
    target_saved = bool(goal and goal.target_role_id in ROLE_IDS)
    role_id = goal.target_role_id if target_saved else roles[0]["role_id"]

    topic_done = {}
    for p in db.query(RoadmapTopicProgress).filter(RoadmapTopicProgress.student_id == student_id):
        topic_done.setdefault(p.skill_name.lower(), {})[p.topic_key] = p.completed_at

    roadmap = build_roadmap(
        role_id=role_id,
        resume_skills=resume_skills,
        skill_rows=rows,
        topic_done=topic_done,
        hours_per_week=settings.hours_per_week,
    )
    roadmap.update({
        "has_resume": resume is not None,
        "target_role_saved": target_saved,
        "started_at": str(settings.started_at) if settings.started_at else None,
        "roles": [
            {"role_id": r["role_id"], "title": r["title"], "match_percentage": r["match_percentage"]}
            for r in roles
        ],
    })
    return roadmap


@app.get("/api/students/{student_id}/roadmap")
def get_roadmap(student_id: int, db: Session = Depends(get_db)):
    return _roadmap_payload(student_id, db)


@app.put("/api/students/{student_id}/roadmap")
def update_roadmap(student_id: int, body: RoadmapSettings, db: Session = Depends(get_db)):
    _get_student_or_404(student_id, db)
    messages = []
    if body.hours_per_week is not None:
        settings = _roadmap_settings(student_id, db)
        settings.hours_per_week = body.hours_per_week
        settings.updated_at = func.now()
        messages.append(f"Pace set to {body.hours_per_week} hours a week — dates updated.")
    if body.role_id is not None:
        if body.role_id not in ROLE_IDS:
            raise HTTPException(status_code=400, detail="Unknown role")
        goal = db.query(StudentCareerGoal).filter(StudentCareerGoal.student_id == student_id).first()
        if goal:
            goal.target_role_id = body.role_id
            goal.updated_at = func.now()
        else:
            db.add(StudentCareerGoal(student_id=student_id, target_role_id=body.role_id))
        messages.append("Roadmap rebuilt for your new target role.")
    db.commit()
    payload = _roadmap_payload(student_id, db)
    payload["message"] = " ".join(messages) or "No changes."
    return payload


@app.post("/api/students/{student_id}/roadmap/topics")
def update_roadmap_topic(student_id: int, body: RoadmapTopicUpdate, db: Session = Depends(get_db)):
    """Tick / untick a topic. First tick starts the skill; ticking all topics completes it."""
    _get_student_or_404(student_id, db)
    skill = body.skill.strip()
    if skill not in ROLE_SKILL_NAMES:
        raise HTTPException(status_code=400, detail="This skill is not part of any roadmap.")
    keys = topic_keys_for(skill)
    if body.topic_key not in keys:
        raise HTTPException(status_code=400, detail="Unknown topic for this skill.")

    resume_skills, _ = _resume_skills(student_id, db)
    if any(same_skill(skill, s) for s in resume_skills):
        raise HTTPException(status_code=409, detail=f"{skill} is already on your resume.")

    progress_q = db.query(RoadmapTopicProgress).filter(
        RoadmapTopicProgress.student_id == student_id, RoadmapTopicProgress.skill_name == skill
    )
    existing = progress_q.filter(RoadmapTopicProgress.topic_key == body.topic_key).first()
    if body.done and not existing:
        db.add(RoadmapTopicProgress(student_id=student_id, skill_name=skill, topic_key=body.topic_key))
    elif not body.done and existing:
        db.delete(existing)
    db.flush()

    done_keys = {p.topic_key for p in progress_q.all()}
    row = next((r for r in db.query(StudentSkill).filter(StudentSkill.student_id == student_id)
                if same_skill(r.skill_name, skill)), None)
    message = "Progress saved."
    reason = None
    if done_keys >= keys:
        if not row:
            row = StudentSkill(student_id=student_id, skill_name=normalize_skill_name(skill), source="roadmap")
            db.add(row)
        if row.status != "learned":
            row.status, row.learned_at = "learned", func.now()
            reason = "skill_learned"
            message = f"You completed {skill}! Your match % has been updated."
    elif done_keys:
        if not row:
            db.add(StudentSkill(student_id=student_id, skill_name=normalize_skill_name(skill),
                                source="roadmap", status="learning"))
            message = f"Started learning {skill}."
        elif row.status == "learned" and not body.done:
            row.status, row.learned_at = "learning", None
            reason = "skill_removed"
            message = f"{skill} moved back to in progress."
    db.commit()

    if reason:
        _skill_gap_payload(student_id, db, reason=reason)   # records the match % history
    payload = _roadmap_payload(student_id, db)
    payload["message"] = message
    return payload


# =====================================================================
# STUDENT DASHBOARD (Overview)
# =====================================================================

@app.get("/api/students/{student_id}/dashboard")
def student_dashboard(student_id: int, db: Session = Depends(get_db)):
    """One call with everything the Overview page shows, all from live data."""
    student = _get_student_or_404(student_id, db)
    resume = db.query(Resume).filter(Resume.student_id == student_id).order_by(Resume.resume_id.desc()).first()
    analysis = None
    if resume:
        try:
            analysis = _current_analysis(resume, db)
        except HTTPException:
            analysis = None

    gap = _skill_gap_payload(student_id, db)
    roadmap = _roadmap_payload(student_id, db)
    jobs = list_jobs_for_student(student_id, db)
    apps = list_applications(student_id, db)

    target = next((r for r in gap["roles"] if r["role_id"] == gap["target_role_id"]), None)
    history = gap["history"].get(gap["target_role_id"], []) if target else []

    open_jobs = [j for j in jobs["jobs"] if j["is_open"]]
    recommended = sorted(
        (j for j in open_jobs if j["eligibility"]["eligible"]
         and not (j["application"] and j["application"]["status"] != "withdrawn")),
        key=lambda j: (-j["match"]["percentage"], j["days_left"]),
    )[:3]
    closing_soon = sorted(
        (j for j in open_jobs if j["days_left"] <= 7 and j["eligibility"]["eligible"]
         and not (j["application"] and j["application"]["status"] != "withdrawn")),
        key=lambda j: j["days_left"],
    )[:3]

    applications = apps["applications"]
    active_apps = [a for a in applications if a["status"] in ("applied", "shortlisted", "interview")]

    # ---- next steps checklist
    score = resume.resume_score if resume else None
    roadmap_started = roadmap["summary"]["topics_done"] > 0 or any(
        i["status"] != "not_started" for i in roadmap["items"])
    steps = [
        {"key": "resume", "title": "Upload your resume", "done": resume is not None,
         "detail": f"{resume.file_name}" if resume else "Get your ATS score and skill analysis",
         "path": "/resume-upload"},
        {"key": "score", "title": "Reach an ATS score of 80+", "done": bool(score and score >= 80),
         "detail": f"Current score: {score}/100" if score is not None else "Upload a resume first",
         "path": "/resume-upload"},
        {"key": "target", "title": "Choose your target role", "done": gap["target_role_saved"],
         "detail": target["title"] if target and gap["target_role_saved"] else "Pick the role you're aiming for",
         "path": "/skill-gap"},
        {"key": "roadmap", "title": "Start your learning roadmap", "done": roadmap_started,
         "detail": f"{roadmap['summary']['progress_pct']}% complete" if roadmap_started
         else "Tick off your first topic", "path": "/roadmap"},
        {"key": "apply", "title": "Apply to your first opportunity", "done": len(applications) > 0,
         "detail": f"{len(applications)} application{'s' if len(applications) != 1 else ''}" if applications
         else f"{jobs['counts']['eligible']} openings you're eligible for", "path": "/jobs"},
    ]

    # ---- recent activity (newest first)
    activity = []
    for r in db.query(Resume).filter(Resume.student_id == student_id).order_by(Resume.resume_id.desc()).limit(3):
        activity.append({"type": "resume", "text": f"Uploaded {r.file_name}"
                         + (f" — ATS score {r.resume_score}" if r.resume_score else ""),
                         "at": str(r.uploaded_at) if r.uploaded_at else None, "path": "/resume-upload"})
    for s in db.query(StudentSkill).filter(StudentSkill.student_id == student_id):
        if s.status == "learned" and s.learned_at:
            activity.append({"type": "skill", "text": f"Learned {s.skill_name}", "at": str(s.learned_at),
                             "path": "/skill-gap"})
        elif s.status == "learning":
            activity.append({"type": "learning", "text": f"Started learning {s.skill_name}",
                             "at": str(s.added_at), "path": "/roadmap"})
    for a in applications:
        for e in a["events"]:
            activity.append({"type": "application", "text": f"{e['label']} — {a['job']['title']} at {a['job']['company']}",
                             "at": e["created_at"], "path": "/jobs?tab=applications"})
    activity = sorted((x for x in activity if x["at"]), key=lambda x: x["at"], reverse=True)[:8]

    def job_card(j):
        return {
            "job_id": j["job_id"], "title": j["title"], "company": j["company"], "job_type": j["job_type"],
            "location": j["location"], "work_mode": j["work_mode"], "compensation": j["compensation"],
            "days_left": j["days_left"], "match_percentage": j["match"]["percentage"],
            "missing_required": j["match"]["missing_required"], "is_sample": j["is_sample"],
        }

    return {
        "profile": _student_public(student),
        "resume": {
            "exists": resume is not None,
            "file_name": resume.file_name if resume else None,
            "uploaded_at": str(resume.uploaded_at) if resume and resume.uploaded_at else None,
            "score": score,
            "verdict": (analysis or {}).get("ats_verdict"),
            "skills_count": len((analysis or {}).get("technical_skills", [])),
            "top_suggestion": ((analysis or {}).get("improvement_suggestions") or [None])[0],
        },
        "career": {
            "target_role_id": gap["target_role_id"],
            "target_role": target["title"] if target else None,
            "target_saved": gap["target_role_saved"],
            "match_percentage": target["match_percentage"] if target else 0,
            "verdict": target["verdict"] if target else None,
            "missing_core": target["missing_core"][:5] if target else [],
            "skills_count": len(gap["student_skills"]),
            "learning_count": len(gap["learning_skills"]),
            "history": [{"match_percentage": p["match_percentage"], "recorded_at": p["recorded_at"]} for p in history],
            "next_skills": [
                {"skill": r["skill"], "target_gain": r["target_gain"], "weeks": r["weeks"]}
                for r in gap["recommendations"][:3]
            ],
            "job_ready_threshold": gap["job_ready_threshold"],
        },
        "roadmap": {
            "progress_pct": roadmap["summary"]["progress_pct"],
            "skills_completed": roadmap["summary"]["skills_completed"],
            "skills_total": roadmap["summary"]["skills_total"],
            "current_skill": roadmap["current_skill"],
            "job_ready_date": roadmap["job_ready_date"],
            "is_job_ready": roadmap["is_job_ready"],
            "hours_per_week": roadmap["hours_per_week"],
        },
        "jobs": {
            "open": jobs["counts"]["open"],
            "eligible": jobs["counts"]["eligible"],
            "saved": jobs["counts"]["saved"],
            "recommended": [job_card(j) for j in recommended],
            "closing_soon": [job_card(j) for j in closing_soon],
        },
        "applications": {
            "total": len(applications),
            "active": len(active_apps),
            "summary": apps["summary"],
            "recent": [
                {"application_id": a["application_id"], "title": a["job"]["title"], "company": a["job"]["company"],
                 "status": a["status"], "status_label": a["status_label"], "applied_at": a["applied_at"],
                 "stage_index": a["stage_index"]}
                for a in applications[:4]
            ],
        },
        "next_steps": steps,
        "steps_done": sum(1 for s in steps if s["done"]),
        "activity": activity,
    }


# =====================================================================
# AI CAREER ASSISTANT (chat)
# =====================================================================

def _assistant_context(student_id: int, db: Session) -> dict:
    """The student's data the assistant uses to personalise answers."""
    student = _get_student_or_404(student_id, db)
    resume = db.query(Resume).filter(Resume.student_id == student_id).order_by(Resume.resume_id.desc()).first()
    analysis = {}
    if resume:
        try:
            analysis = _current_analysis(resume, db) or {}
        except HTTPException:
            analysis = {}
    rows = db.query(StudentSkill).filter(StudentSkill.student_id == student_id).all()
    skills = list(analysis.get("technical_skills", []))
    for r in rows:
        if r.status == "learned" and not any(same_skill(r.skill_name, s) for s in skills):
            skills.append(r.skill_name)
    roles = analyze_all_roles(skills)
    goal = db.query(StudentCareerGoal).filter(StudentCareerGoal.student_id == student_id).first()
    target_id = goal.target_role_id if goal and goal.target_role_id in ROLE_IDS else (roles[0]["role_id"] if skills else None)
    target = next((r for r in roles if r["role_id"] == target_id), None)
    roadmap = {}
    if target_id:
        try:
            roadmap = _roadmap_payload(student_id, db)
        except Exception:
            roadmap = {}
    return {
        "name": student.full_name,
        "degree": student.degree,
        "college": student.college,
        "graduation_year": student.graduation_year,
        "has_resume": resume is not None,
        "resume_score": resume.resume_score if resume else None,
        "skills": skills,
        "learning": [r.skill_name for r in rows if r.status == "learning"],
        "target_role": target["title"] if target else None,
        "match_percentage": target["match_percentage"] if target else None,
        "missing_core": target["missing_core"] if target else [],
        "missing_bonus": target["missing_bonus"] if target else [],
        "current_skill": roadmap.get("current_skill"),
        "job_ready_date": roadmap.get("job_ready_date"),
        "applications": db.query(JobApplication).filter(JobApplication.student_id == student_id,
                                                         JobApplication.status != "withdrawn").count(),
        "top_suggestion": (analysis.get("improvement_suggestions") or [None])[0],
    }


def _conversation_or_404(student_id: int, conversation_id: int, db: Session) -> ChatConversation:
    conv = db.query(ChatConversation).filter(
        ChatConversation.conversation_id == conversation_id,
        ChatConversation.student_id == student_id,          # only the owner can see a conversation
    ).first()
    if not conv:
        raise HTTPException(status_code=404, detail="Conversation not found")
    return conv


def _conversation_public(c: ChatConversation) -> dict:
    return {"conversation_id": c.conversation_id, "title": c.title,
            "created_at": str(c.created_at) if c.created_at else None,
            "updated_at": str(c.updated_at) if c.updated_at else None}


def _suggested_questions(ctx: dict) -> list:
    qs = []
    role = ctx.get("target_role")
    article = "an" if role and role[0].lower() in "aeiou" else "a"
    if role and ctx.get("missing_core"):
        qs.append(f"How do I learn {ctx['missing_core'][0]} for {article} {role} role?")
    if role:
        qs.append(f"What questions are asked in {article} {role} interview?")
    if ctx.get("has_resume"):
        qs.append("How can I improve my resume's ATS score?")
    else:
        qs.append("What should a fresher's resume include?")
    if ctx.get("current_skill"):
        qs.append(f"Give me a mini project idea to practise {ctx['current_skill']}.")
    qs += ["Explain the difference between SQL and NoSQL databases with examples.",
           "How do I prepare for campus placements in 3 months?"]
    return qs[:4]


@app.get("/api/students/{student_id}/assistant")
def assistant_overview(student_id: int, db: Session = Depends(get_db)):
    """Status of the AI engine, the student's conversations and suggested questions."""
    ctx = _assistant_context(student_id, db)
    convs = db.query(ChatConversation).filter(ChatConversation.student_id == student_id).order_by(
        ChatConversation.updated_at.desc(), ChatConversation.conversation_id.desc()).all()
    return {
        "status": assistant_service.status(),
        "conversations": [_conversation_public(c) for c in convs],
        "suggestions": _suggested_questions(ctx),
        "personalised_with": [k for k in ("target_role", "missing_core", "current_skill", "resume_score") if ctx.get(k)],
    }


@app.post("/api/students/{student_id}/conversations", status_code=status.HTTP_201_CREATED)
def create_conversation(student_id: int, db: Session = Depends(get_db)):
    _get_student_or_404(student_id, db)
    conv = ChatConversation(student_id=student_id, title="New chat")
    db.add(conv)
    db.commit()
    db.refresh(conv)
    return _conversation_public(conv)


@app.get("/api/students/{student_id}/conversations/{conversation_id}")
def get_conversation(student_id: int, conversation_id: int, db: Session = Depends(get_db)):
    conv = _conversation_or_404(student_id, conversation_id, db)
    messages = db.query(ChatMessage).filter(ChatMessage.conversation_id == conversation_id).order_by(
        ChatMessage.message_id).all()
    return {
        **_conversation_public(conv),
        "messages": [{"message_id": m.message_id, "role": m.role, "content": m.content,
                      "created_at": str(m.created_at) if m.created_at else None} for m in messages],
    }


@app.delete("/api/students/{student_id}/conversations/{conversation_id}")
def delete_conversation(student_id: int, conversation_id: int, db: Session = Depends(get_db)):
    conv = _conversation_or_404(student_id, conversation_id, db)
    db.query(ChatMessage).filter(ChatMessage.conversation_id == conversation_id).delete()
    db.delete(conv)
    db.commit()
    return {"message": "Conversation deleted."}


@app.post("/api/students/{student_id}/conversations/{conversation_id}/messages")
def send_chat_message(student_id: int, conversation_id: int, body: ChatMessageIn, db: Session = Depends(get_db)):
    """Save the question, then stream the AI's answer back word by word (text/plain chunks)."""
    conv = _conversation_or_404(student_id, conversation_id, db)
    question = body.content.strip()
    if not question:
        raise HTTPException(status_code=400, detail="Please type a question.")

    st = assistant_service.status()
    if not st["available"]:
        raise HTTPException(status_code=503, detail=st["reason"])

    ctx = _assistant_context(student_id, db)
    system_prompt = assistant_service.build_system_prompt(ctx)
    previous = db.query(ChatMessage).filter(ChatMessage.conversation_id == conversation_id).order_by(
        ChatMessage.message_id.desc()).limit(assistant_service.HISTORY_MESSAGES).all()
    history = [{"role": m.role, "content": m.content} for m in reversed(previous)]
    history.append({"role": "user", "content": question})

    # Start the model first so "busy" can be reported before anything is saved.
    stop_event = threading.Event()
    stream = assistant_service.stream_reply(system_prompt, history, stop_event)
    try:
        first_piece = next(stream)
    except assistant_service.AssistantBusy:
        raise HTTPException(status_code=429,
                            detail="The assistant is answering another question. Please try again in a moment.")
    except assistant_service.AssistantUnavailable:
        raise HTTPException(status_code=503, detail="The AI engine is not responding. Make sure Ollama is running.")
    except StopIteration:
        first_piece = ""

    db.add(ChatMessage(conversation_id=conversation_id, role="user", content=question))
    if conv.title == "New chat":
        conv.title = assistant_service.make_title(question)
    conv.updated_at = func.now()
    db.commit()
    bind = db.get_bind()

    # One worker thread owns the AI stream from start to finish and hands words over a queue.
    # Only that thread ever touches the stream, so pressing Stop can always end it cleanly.
    words = queue.Queue()

    def pump():
        try:
            for piece in stream:
                if stop_event.is_set():
                    break
                words.put(piece)
        except Exception as exc:              # AI stopped unexpectedly
            words.put(exc)
        finally:
            stream.close()                    # same thread -> always allowed; frees the AI slot
            words.put(None)

    threading.Thread(target=pump, name="assistant-stream", daemon=True).start()

    async def generate():
        # Async generator: Starlette cancels it the moment the browser disconnects (Stop button),
        # so the finally-block below runs immediately and tells the worker to stop.
        parts = [first_piece] if first_piece else []
        try:
            if first_piece:
                yield first_piece
            while True:
                item = await run_in_threadpool(words.get)
                if item is None:
                    break
                if isinstance(item, Exception):
                    raise item
                parts.append(item)
                yield item
        except Exception:
            note = "\n\n_(The answer was interrupted. Please ask again.)_"
            parts.append(note)
            yield note
        finally:
            stop_event.set()                  # worker ends at its next word and frees the AI
            answer = "".join(parts).strip()
            if answer:
                # Save with a fresh session: the request's session may already be closed.
                with Session(bind=bind) as s:
                    s.add(ChatMessage(conversation_id=conversation_id, role="assistant", content=answer))
                    c = s.get(ChatConversation, conversation_id)
                    if c:
                        c.updated_at = func.now()
                    s.commit()

    return StreamingResponse(generate(), media_type="text/plain; charset=utf-8",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


# =====================================================================
# ADMIN / PLACEMENT OFFICER PORTAL
# =====================================================================

ADMIN_SESSION_HOURS = int(os.getenv("ADMIN_SESSION_HOURS", "8"))   # admin logins last one working day


def _password_version(admin) -> int:
    """Changes every time the admin's password changes. Each admin token carries it ("pwc"),
    so tokens made before a password change/reset no longer match and stop working."""
    changed = admin.password_changed_at
    return int(changed.replace(tzinfo=timezone.utc).timestamp()) if changed else 0


def _admin_token(admin) -> dict:
    return create_access_token(admin.admin_id, role="admin", hours=ADMIN_SESSION_HOURS,
                               extra={"pwc": _password_version(admin)})
MAX_FAILED_LOGINS = 5          # students: wrong passwords in a row before the account locks
LOCK_MINUTES = 15              # students: how long the lock lasts


def _env_int(name, default, low, high):
    try:
        return min(high, max(low, int(os.getenv(name, default))))
    except ValueError:
        return default


# Admins get more tries and a shorter lock. Change them in backend/.env if needed.
ADMIN_MAX_FAILED_LOGINS = _env_int("ADMIN_MAX_FAILED_LOGINS", 10, 3, 50)
ADMIN_LOCK_MINUTES = _env_int("ADMIN_LOCK_MINUTES", 5, 1, 1440)
# Used when the email does not exist, so a wrong email takes as long as a wrong password
# (attackers can't tell which emails are admin accounts by timing the response).
_DUMMY_HASH = hash_password("not-a-real-password-123")


def _utcnow():
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _admin_public(a: Admin) -> dict:
    return {
        "admin_id": a.admin_id,
        "full_name": a.full_name,
        "email": a.email,
        "role": a.role,
        "is_active": bool(a.is_active),
        "must_change_password": bool(a.must_change_password),
        "locked": bool(a.locked_until and a.locked_until > _utcnow()),
        "last_login_at": str(a.last_login_at) if a.last_login_at else None,
        "created_at": str(a.created_at) if a.created_at else None,
    }


def current_admin(request: Request, db: Session = Depends(get_db)) -> Admin:
    """Every admin endpoint depends on this: valid admin token + active account."""
    auth_header = request.headers.get("authorization", "")
    token = auth_header[7:].strip() if auth_header.lower().startswith("bearer ") else ""
    claims = decode_access_token(token) if token else None
    if not claims or claims.get("role") != "admin":
        raise HTTPException(status_code=401, detail="Your admin session has expired. Please log in again.")
    admin = db.get(Admin, int(claims["sub"]))
    if not admin or not admin.is_active:
        raise HTTPException(status_code=401, detail="This admin account is not active.")
    # Password changed or reset after this login -> this old session no longer works (e.g. leaked password).
    if int(claims.get("pwc", 0)) != _password_version(admin):
        raise HTTPException(status_code=401, detail="Your password was changed. Please log in again.")
    return admin


@app.post("/api/admin/login")
def admin_login(body: AdminLogin, db: Session = Depends(get_db)):
    email = body.email.strip().lower()
    admin = db.query(Admin).filter(func.lower(Admin.email) == email).first()
    generic = HTTPException(status_code=401, detail="Invalid email or password")

    if not admin:
        verify_password(body.password, _DUMMY_HASH)       # same work as a real check
        raise generic

    now = _utcnow()
    if admin.locked_until and admin.locked_until > now:
        minutes = max(1, int((admin.locked_until - now).total_seconds() // 60) + 1)
        raise HTTPException(status_code=423,
                            detail=f"Too many failed attempts. This account is locked for {minutes} more minute(s).")

    if not verify_password(body.password, admin.password):
        admin.failed_attempts = (admin.failed_attempts or 0) + 1
        if admin.failed_attempts >= ADMIN_MAX_FAILED_LOGINS:
            admin.failed_attempts = 0
            admin.locked_until = now + timedelta(minutes=ADMIN_LOCK_MINUTES)
            db.commit()
            raise HTTPException(status_code=423,
                                detail=f"Too many failed attempts. This account is locked for {ADMIN_LOCK_MINUTES} "
                                       f"minute{'s' if ADMIN_LOCK_MINUTES != 1 else ''}.")
        db.commit()
        raise generic

    if not admin.is_active:
        raise HTTPException(status_code=403, detail="This admin account has been disabled. Contact your super admin.")

    previous_login = admin.last_login_at            # shown as "Last login: ..." so admins notice misuse
    admin.failed_attempts = 0
    admin.locked_until = None
    admin.last_login_at = func.now()
    db.commit()
    db.refresh(admin)
    return {"message": "Login successful!", **_admin_public(admin),
            "previous_login_at": str(previous_login) if previous_login else None,
            **_admin_token(admin)}


@app.get("/api/admin/me")
def admin_me(admin: Admin = Depends(current_admin)):
    return _admin_public(admin)


@app.patch("/api/admin/me")
def admin_update_profile(body: AdminProfileUpdate, admin: Admin = Depends(current_admin), db: Session = Depends(get_db)):
    """Edit your own name and email (email = login ID, so it needs your current password)."""
    new_email = body.email.strip().lower()
    email_changed = new_email != (admin.email or "").lower()
    if email_changed:
        if not body.current_password:
            raise HTTPException(status_code=400, detail="Enter your current password to change your email.")
        if not verify_password(body.current_password, admin.password):
            raise HTTPException(status_code=400, detail="Your current password is incorrect.")
        taken = db.query(Admin).filter(func.lower(Admin.email) == new_email, Admin.admin_id != admin.admin_id).first()
        if taken:
            raise HTTPException(status_code=400, detail="Another admin account already uses this email.")
        admin.email = new_email
    name_changed = body.full_name != admin.full_name
    admin.full_name = body.full_name
    db.commit()
    db.refresh(admin)
    if not (email_changed or name_changed):
        msg = "Nothing changed."
    elif email_changed:
        msg = f"Profile updated. Use {admin.email} to log in from now on."
    else:
        msg = "Profile updated."
    return {"message": msg, **_admin_public(admin)}


@app.post("/api/admin/change-password")
def admin_change_password(body: PasswordChange, admin: Admin = Depends(current_admin), db: Session = Depends(get_db)):
    if not verify_password(body.current_password, admin.password):
        raise HTTPException(status_code=400, detail="Your current password is incorrect.")
    if body.current_password == body.new_password:
        raise HTTPException(status_code=400, detail="The new password must be different from the current one.")
    admin.password = hash_password(body.new_password)
    admin.must_change_password = False
    admin.password_changed_at = _utcnow().replace(microsecond=0)   # other devices are logged out
    db.commit()
    # New token for THIS browser, so the admin stays logged in here.
    return {"message": "Password changed successfully. Other devices were logged out.", **_admin_public(admin),
            **_admin_token(admin)}


@app.get("/api/admin/dashboard")
def admin_dashboard(admin: Admin = Depends(current_admin), db: Session = Depends(get_db)):
    """Placement cell overview, all from live data."""
    today = date.today()
    week_ago = _utcnow() - timedelta(days=7)

    # ---- students & resumes
    total_students = db.query(func.count(Student.student_id)).scalar() or 0
    new_students = db.query(func.count(Student.student_id)).filter(Student.created_at >= week_ago).scalar() or 0
    latest_ids = db.query(func.max(Resume.resume_id)).group_by(Resume.student_id)
    latest_resumes = db.query(Resume).filter(Resume.resume_id.in_(latest_ids)).all()
    scores = [r.resume_score for r in latest_resumes if r.resume_score]
    score_bands = {"80-100": 0, "65-79": 0, "0-64": 0}
    for sc in scores:
        score_bands["80-100" if sc >= 80 else "65-79" if sc >= 65 else "0-64"] += 1

    # ---- jobs
    jobs = db.query(JobPosting).all()
    open_jobs = [j for j in jobs if j.status == "open" and j.apply_deadline >= today]

    # ---- applications
    apps = db.query(JobApplication).all()
    active = [a for a in apps if a.status != "withdrawn"]
    by_status = {k: 0 for k in STATUS_LABELS}
    for a in apps:
        by_status[a.status] = by_status.get(a.status, 0) + 1
    placed = len({a.student_id for a in apps if a.status == "offered"})
    applicants_per_job = {}
    for a in active:
        applicants_per_job[a.job_id] = applicants_per_job.get(a.job_id, 0) + 1

    # ---- career goals & common skill gaps (target role, else best match)
    role_titles = {r["id"]: r["title"] for r in INDUSTRY_ROLES}
    goals = {g.student_id: g.target_role_id for g in db.query(StudentCareerGoal).all()}
    role_counts, gap_counts = {}, {}
    learned = {}
    for row in db.query(StudentSkill).filter(StudentSkill.status == "learned"):
        learned.setdefault(row.student_id, []).append(row.skill_name)
    for r in latest_resumes[:500]:
        try:
            skills = list((json.loads(r.analysis_json or "{}") or {}).get("technical_skills", []))
        except json.JSONDecodeError:
            skills = []
        skills += learned.get(r.student_id, [])
        roles = analyze_all_roles(skills)
        target_id = goals.get(r.student_id) if goals.get(r.student_id) in ROLE_IDS else roles[0]["role_id"]
        target = next(x for x in roles if x["role_id"] == target_id)
        role_counts[target["title"]] = role_counts.get(target["title"], 0) + 1
        for skill in target["missing_core"]:
            gap_counts[skill] = gap_counts.get(skill, 0) + 1

    # ---- recent activity
    recent_students = db.query(Student).order_by(Student.created_at.desc(), Student.student_id.desc()).limit(5).all()
    recent_apps = db.query(JobApplication, Student, JobPosting).join(
        Student, Student.student_id == JobApplication.student_id).join(
        JobPosting, JobPosting.job_id == JobApplication.job_id).order_by(
        JobApplication.applied_at.desc(), JobApplication.application_id.desc()).limit(6).all()

    closing = sorted((j for j in open_jobs if (j.apply_deadline - today).days <= 7), key=lambda j: j.apply_deadline)

    return {
        "admin": _admin_public(admin),
        "students": {
            "total": total_students,
            "new_this_week": new_students,
            "with_resume": len(latest_resumes),
            "without_resume": max(0, total_students - len(latest_resumes)),
            "avg_ats_score": round(sum(scores) / len(scores)) if scores else None,
            "score_bands": score_bands,
        },
        "jobs": {
            "total": len(jobs),
            "open": len(open_jobs),
            "sample": sum(1 for j in jobs if j.is_sample),
            "closing_soon": [
                {"job_id": j.job_id, "title": j.title, "company": j.company,
                 "days_left": (j.apply_deadline - today).days, "applicants": applicants_per_job.get(j.job_id, 0)}
                for j in closing[:5]
            ],
        },
        "applications": {
            "total": len(active),
            "by_status": by_status,
            "placed_students": placed,
            "placement_rate": round(100 * placed / total_students) if total_students else 0,
        },
        "target_roles": sorted(({"role": k, "students": v} for k, v in role_counts.items()), key=lambda x: -x["students"]),
        "top_skill_gaps": sorted(({"skill": k, "students": v} for k, v in gap_counts.items()),
                                 key=lambda x: -x["students"])[:8],
        "recent_students": [
            {"student_id": st.student_id, "full_name": st.full_name, "college": st.college,
             "degree": st.degree, "graduation_year": st.graduation_year,
             "created_at": str(st.created_at) if st.created_at else None}
            for st in recent_students
        ],
        "recent_applications": [
            {"application_id": a.application_id, "student": st.full_name, "job": j.title, "company": j.company,
             "status": a.status, "status_label": STATUS_LABELS.get(a.status, a.status),
             "match_percentage": a.match_percentage, "applied_at": str(a.applied_at) if a.applied_at else None}
            for a, st, j in recent_apps
        ],
    }


# ---------------------------------------------------------------------
# First-time setup: create the very first admin from the website
# ---------------------------------------------------------------------

_LOCAL_HOSTS = {"127.0.0.1", "::1", "localhost", "testclient"}


@app.get("/api/admin/setup-status")
def admin_setup_status(db: Session = Depends(get_db)):
    """Tells the login page whether to offer 'Create the first admin account'."""
    return {"needs_setup": db.query(func.count(Admin.admin_id)).scalar() == 0}


@app.post("/api/admin/setup", status_code=status.HTTP_201_CREATED)
def admin_first_setup(body: AdminSetup, request: Request, db: Session = Depends(get_db)):
    """Create the first Super Admin. Works only while no admin exists, and only from this computer."""
    if db.query(func.count(Admin.admin_id)).scalar() > 0:
        raise HTTPException(status_code=403,
                            detail="Setup is already complete. Ask your Super Admin to create an account for you.")
    client_host = request.client.host if request.client else ""
    if client_host not in _LOCAL_HOSTS:
        raise HTTPException(status_code=403, detail="The first admin account can only be created on the server itself.")
    admin = Admin(full_name=" ".join(body.full_name.split()), email=body.email.strip().lower(),
                  password=hash_password(body.password), role="super_admin")
    db.add(admin)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="Setup is already complete.")
    db.refresh(admin)
    admin.last_login_at = func.now()
    db.commit()
    db.refresh(admin)
    return {"message": "Super Admin account created.", **_admin_public(admin),
            **_admin_token(admin)}


# ---------------------------------------------------------------------
# Manage admins (Super Admin only)
# ---------------------------------------------------------------------

def super_admin(admin: Admin = Depends(current_admin)) -> Admin:
    if admin.role != "super_admin":
        raise HTTPException(status_code=403, detail="Only a Super Admin can manage admin accounts.")
    return admin


def _temporary_password() -> str:
    """Readable one-time password, e.g. 'Kd7m-x2Qp-9vRt'."""
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789"
    while True:
        pw = "-".join("".join(secrets.choice(alphabet) for _ in range(4)) for _ in range(3))
        if any(c.isdigit() for c in pw) and any(c.isalpha() for c in pw):
            return pw


def _active_super_admins(db: Session) -> int:
    return db.query(func.count(Admin.admin_id)).filter(Admin.role == "super_admin", Admin.is_active.is_(True)).scalar()


@app.get("/api/admin/admins")
def list_admins(me: Admin = Depends(super_admin), db: Session = Depends(get_db)):
    admins = db.query(Admin).order_by(Admin.admin_id).all()
    names = {a.admin_id: a.full_name for a in admins}
    return {"admins": [{**_admin_public(a), "created_by": names.get(a.created_by), "is_me": a.admin_id == me.admin_id}
                       for a in admins]}


@app.post("/api/admin/admins", status_code=status.HTTP_201_CREATED)
def create_admin_account(body: AdminCreate, me: Admin = Depends(super_admin), db: Session = Depends(get_db)):
    email = body.email.strip().lower()
    if db.query(Admin).filter(func.lower(Admin.email) == email).first():
        raise HTTPException(status_code=409, detail="An admin account with this email already exists.")
    temp = _temporary_password()
    admin = Admin(full_name=" ".join(body.full_name.split()), email=email, password=hash_password(temp),
                  role=body.role, must_change_password=True, created_by=me.admin_id)
    db.add(admin)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="An admin account with this email already exists.")
    db.refresh(admin)
    return {"message": f"Account created for {admin.full_name}.", "admin": _admin_public(admin),
            "temporary_password": temp}


@app.patch("/api/admin/admins/{admin_id}")
def update_admin_account(admin_id: int, body: AdminUpdate, me: Admin = Depends(super_admin),
                         db: Session = Depends(get_db)):
    target = db.get(Admin, admin_id)
    if not target:
        raise HTTPException(status_code=404, detail="Admin not found")
    if target.admin_id == me.admin_id and (body.is_active is False or body.role == "placement_officer"):
        raise HTTPException(status_code=400, detail="You can't deactivate or demote your own account.")
    removing_super = target.role == "super_admin" and target.is_active and (
        body.is_active is False or body.role == "placement_officer")
    if removing_super and _active_super_admins(db) <= 1:
        raise HTTPException(status_code=400, detail="There must always be at least one active Super Admin.")
    if body.is_active is not None:
        target.is_active = body.is_active
        if body.is_active:
            target.failed_attempts, target.locked_until = 0, None
    if body.role is not None:
        target.role = body.role
    db.commit()
    db.refresh(target)
    return {"message": "Account updated.", "admin": _admin_public(target)}


@app.post("/api/admin/admins/{admin_id}/reset-password")
def reset_admin_password(admin_id: int, me: Admin = Depends(super_admin), db: Session = Depends(get_db)):
    target = db.get(Admin, admin_id)
    if not target:
        raise HTTPException(status_code=404, detail="Admin not found")
    if target.admin_id == me.admin_id:
        raise HTTPException(status_code=400, detail="Use Account Settings to change your own password.")
    temp = _temporary_password()
    target.password = hash_password(temp)
    target.must_change_password = True
    target.failed_attempts, target.locked_until = 0, None
    target.password_changed_at = _utcnow().replace(microsecond=0)   # anyone still logged in as them is logged out
    db.commit()
    return {"message": f"Password reset for {target.full_name}. They have been logged out everywhere.",
            "temporary_password": temp}


# =====================================================================
# ADMIN: JOB POSTINGS
# =====================================================================

def _clean_skill_list(items):
    out = []
    for raw in items or []:
        name = normalize_skill_name(raw)
        if name and len(name) <= 60 and not any(same_skill(name, x) for x in out):
            out.append(name)
    return out


def _admin_job(job: JobPosting, counts: dict, tests: dict = None) -> dict:
    item = serialize_job(job)
    c = counts.get(job.job_id, {})
    item["applicants"] = sum(v for k, v in c.items() if k != "withdrawn")
    item["status_counts"] = c
    item["status"] = job.status
    item["assessment"] = (tests or {}).get(job.job_id) or {"exists": False}
    return item


def _test_summaries(db: Session, job_ids=None) -> dict:
    """{job_id: short screening-test summary} for the admin's job cards."""
    q = db.query(JobAssessment)
    if job_ids is not None:
        q = q.filter(JobAssessment.job_id.in_(list(job_ids)))
    tests = q.all()
    if not tests:
        return {}
    ids = [t.assessment_id for t in tests]
    counts = dict(db.query(AssessmentQuestion.assessment_id, func.count(AssessmentQuestion.question_id)).filter(
        AssessmentQuestion.assessment_id.in_(ids)).group_by(AssessmentQuestion.assessment_id).all())
    taken, passed = {}, {}
    for aid, sid, st in db.query(AssessmentAttempt.assessment_id, AssessmentAttempt.student_id,
                                 AssessmentAttempt.status).filter(AssessmentAttempt.assessment_id.in_(ids)):
        taken.setdefault(aid, set()).add(sid)
        if st == "passed":
            passed.setdefault(aid, set()).add(sid)
    return {t.job_id: {
        "exists": True,
        "is_published": bool(t.is_published) and counts.get(t.assessment_id, 0) > 0,
        "questions": counts.get(t.assessment_id, 0),
        "pass_percentage": t.pass_percentage,
        "time_limit_minutes": t.time_limit_minutes,
        "students_taken": len(taken.get(t.assessment_id, ())),
        "students_passed": len(passed.get(t.assessment_id, ())),
    } for t in tests}


def _application_counts(db: Session) -> dict:
    counts = {}
    for job_id, status_value, n in db.query(JobApplication.job_id, JobApplication.status,
                                            func.count(JobApplication.application_id)).group_by(
            JobApplication.job_id, JobApplication.status):
        counts.setdefault(job_id, {})[status_value] = n
    return counts


@app.get("/api/admin/skills")
def admin_skill_suggestions(admin: Admin = Depends(current_admin)):
    """Skill names for the posting form's autocomplete."""
    from resume_parser import _CATALOG
    names = {s for r in INDUSTRY_ROLES for s in r["core_skills"] + r["bonus_skills"]}
    names |= {entry[0] for entry in _CATALOG}
    return {"skills": sorted(names, key=str.lower)}


@app.get("/api/admin/jobs")
def admin_list_jobs(admin: Admin = Depends(current_admin), db: Session = Depends(get_db)):
    counts = _application_counts(db)
    jobs = db.query(JobPosting).order_by(JobPosting.created_at.desc(), JobPosting.job_id.desc()).all()
    tests = _test_summaries(db)
    items = [_admin_job(j, counts, tests) for j in jobs]
    return {
        "jobs": items,
        "summary": {
            "total": len(items),
            "open": sum(1 for j in items if j["is_open"]),
            "closed": sum(1 for j in items if not j["is_open"]),
            "sample": sum(1 for j in items if j["is_sample"]),
            "applicants": sum(j["applicants"] for j in items),
        },
    }


def _apply_job_fields(job: JobPosting, body: JobPostingIn):
    job.title = body.title
    job.company = body.company
    job.job_type = body.job_type
    job.location = body.location
    job.work_mode = body.work_mode
    job.compensation = (body.compensation or "").strip() or None
    job.duration = (body.duration or "").strip() or None
    job.description = body.description
    job.responsibilities = json.dumps(body.responsibilities, ensure_ascii=False)
    job.required_skills = json.dumps(_clean_skill_list(body.required_skills), ensure_ascii=False)
    job.preferred_skills = json.dumps(_clean_skill_list(body.preferred_skills), ensure_ascii=False)
    job.min_cgpa = body.min_cgpa
    job.eligible_batches = ",".join(str(y) for y in body.eligible_batches) or None
    job.openings = body.openings
    job.apply_deadline = body.apply_deadline
    job.status = body.status
    job.apply_url = body.apply_url
    job.source = (body.source or "").strip()[:60] or None
    job.min_skill_match = body.min_skill_match


@app.post("/api/admin/jobs", status_code=status.HTTP_201_CREATED)
def admin_create_job(body: JobPostingIn, admin: Admin = Depends(current_admin), db: Session = Depends(get_db)):
    if body.apply_deadline < date.today():
        raise HTTPException(status_code=400, detail="The application deadline can't be in the past.")
    if not _clean_skill_list(body.required_skills):
        raise HTTPException(status_code=400, detail="Add at least one required skill.")
    job = JobPosting(is_sample=False)
    _apply_job_fields(job, body)
    db.add(job)
    db.commit()
    db.refresh(job)
    return {"message": f"“{job.title}” at {job.company} is now live for students.", "job": _admin_job(job, {})}


@app.put("/api/admin/jobs/{job_id}")
def admin_update_job(job_id: int, body: JobPostingIn, admin: Admin = Depends(current_admin),
                     db: Session = Depends(get_db)):
    job = _job_or_404(job_id, db)
    if not _clean_skill_list(body.required_skills):
        raise HTTPException(status_code=400, detail="Add at least one required skill.")
    _apply_job_fields(job, body)
    job.is_sample = False        # once edited by the placement cell, it is a real posting
    db.commit()
    db.refresh(job)
    return {"message": "Posting updated.", "job": _admin_job(job, _application_counts(db))}


@app.patch("/api/admin/jobs/{job_id}/status")
def admin_job_status(job_id: int, body: JobStatusIn, admin: Admin = Depends(current_admin),
                     db: Session = Depends(get_db)):
    job = _job_or_404(job_id, db)
    if body.status == "open" and job.apply_deadline < date.today():
        raise HTTPException(status_code=400, detail="Extend the deadline (Edit) before reopening this posting.")
    job.status = body.status
    db.commit()
    return {"message": "Posting reopened." if body.status == "open" else "Posting closed — students can no longer apply.",
            "job": _admin_job(job, _application_counts(db))}


@app.delete("/api/admin/jobs/{job_id}")
def admin_delete_job(job_id: int, admin: Admin = Depends(current_admin), db: Session = Depends(get_db)):
    job = _job_or_404(job_id, db)
    if db.query(JobApplication).filter(JobApplication.job_id == job_id).count():
        raise HTTPException(status_code=409,
                            detail="Students have applied to this posting, so it can't be deleted. Close it instead.")
    db.query(SavedJob).filter(SavedJob.job_id == job_id).delete()
    db.delete(job)
    db.commit()
    return {"message": "Posting deleted."}


# =====================================================================
# ADMIN: SCREENING TESTS (exam a student must pass before applying)
# =====================================================================

def _admin_assessment_payload(job: JobPosting, db: Session) -> dict:
    a = db.query(JobAssessment).filter(JobAssessment.job_id == job.job_id).first()
    ai = llm_service.status()
    job_info = {"job_id": job.job_id, "title": job.title, "company": job.company, "job_type": job.job_type,
                "required_skills": serialize_job(job)["required_skills"],
                "preferred_skills": serialize_job(job)["preferred_skills"],
                "min_skill_match": job.min_skill_match or 0}
    if not a:
        return {"job": job_info, "exists": False, "ai_available": ai["available"], "ai_provider": ai["provider"],
                "settings": {"is_published": False, "pass_percentage": 60, "time_limit_minutes": 20,
                             "max_attempts": 2, "retake_wait_hours": 24, "questions_per_attempt": None,
                             "question_count": 0, "questions_in_paper": 0},
                "questions": [], "results": {"summary": {"attempts": 0, "in_progress": 0, "students": 0,
                                                         "passed_students": 0, "pass_rate": 0, "average_score": 0},
                                             "attempts": []}}
    questions = db.query(AssessmentQuestion).filter(AssessmentQuestion.assessment_id == a.assessment_id).order_by(
        AssessmentQuestion.position, AssessmentQuestion.question_id).all()
    student_ids = {sid for (sid,) in db.query(AssessmentAttempt.student_id).filter(
        AssessmentAttempt.assessment_id == a.assessment_id).distinct()}
    students = {st.student_id: {"name": st.full_name, "email": st.email}
                for st in db.query(Student).filter(Student.student_id.in_(student_ids))} if student_ids else {}
    return {
        "job": job_info,
        "exists": True,
        "ai_available": ai["available"], "ai_provider": ai["provider"],
        "settings": assessment_service.settings_public(a, len(questions)),
        "questions": [assessment_service.question_public_admin(q) for q in questions],
        "results": assessment_service.admin_results(db, a, students),
        "updated_at": str(a.updated_at) if a.updated_at else None,
    }


@app.get("/api/admin/jobs/{job_id}/assessment")
def admin_get_assessment(job_id: int, admin: Admin = Depends(current_admin), db: Session = Depends(get_db)):
    return _admin_assessment_payload(_job_or_404(job_id, db), db)


@app.put("/api/admin/jobs/{job_id}/assessment")
def admin_save_assessment(job_id: int, body: AssessmentSaveIn, admin: Admin = Depends(current_admin),
                          db: Session = Depends(get_db)):
    job = _job_or_404(job_id, db)
    try:
        a = assessment_service.save_assessment(db, job, body, admin.admin_id)
        db.commit()
    except assessment_service.AssessmentError as exc:
        db.rollback()
        raise _assessment_error(exc)
    payload = _admin_assessment_payload(job, db)
    if a.is_published:
        payload["message"] = (f"Screening test published: students must score {a.pass_percentage}% or more "
                              f"to apply to {job.title}.")
    else:
        payload["message"] = "Test saved as a draft. Students don't see it until you publish it."
    return payload


@app.post("/api/admin/jobs/{job_id}/assessment/generate")
def admin_generate_questions(job_id: int, body: AssessmentGenerateIn, admin: Admin = Depends(current_admin),
                             db: Session = Depends(get_db)):
    """AI drafts questions from the job's skills. Nothing is saved until the admin reviews and saves."""
    job = _job_or_404(job_id, db)
    a = db.query(JobAssessment).filter(JobAssessment.job_id == job_id).first()
    existing = [q.question_text for q in db.query(AssessmentQuestion).filter(
        AssessmentQuestion.assessment_id == a.assessment_id)] if a else []
    try:
        return assessment_service.generate_questions(job, body.count, body.difficulty, existing)
    except assessment_service.AssessmentError as exc:
        raise _assessment_error(exc)


@app.post("/api/admin/jobs/remove-samples")
def admin_remove_sample_jobs(admin: Admin = Depends(current_admin), db: Session = Depends(get_db)):
    """Delete sample postings nobody applied to; close the ones that already have applicants."""
    deleted = closed = 0
    for job in db.query(JobPosting).filter(JobPosting.is_sample.is_(True)).all():
        if db.query(JobApplication).filter(JobApplication.job_id == job.job_id).count():
            job.status = "closed"
            closed += 1
        else:
            db.query(SavedJob).filter(SavedJob.job_id == job.job_id).delete()
            db.delete(job)
            deleted += 1
    db.commit()
    msg = f"Removed {deleted} sample posting{'s' if deleted != 1 else ''}."
    if closed:
        msg += (f" {closed} posting{'s' if closed != 1 else ''} with applicants "
                f"{'were' if closed != 1 else 'was'} closed instead (application history is kept).")
    return {"message": msg, "deleted": deleted, "closed": closed}


# ---------------------------------------------------------------------
# ADMIN: AI JOB SEARCH (real openings from job APIs on the internet)
# ---------------------------------------------------------------------

@app.post("/api/admin/job-search/extract")
async def admin_extract_job(body: JobExtractIn, admin: Admin = Depends(current_admin), db: Session = Depends(get_db)):
    """Read the job's original page (company job board API or the page itself) and return the
    posting form already filled in: description, responsibilities, skills, salary, dates..."""
    try:
        result = await run_in_threadpool(job_extract_service.extract_job, body.url, body.company, body.title, body.source)
    except job_extract_service.ExtractError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    # CGPA / batches are the college's rules: when the page doesn't state them, use the placement defaults.
    result = {**result, "fields": dict(result["fields"]), "warnings": list(result["warnings"]), "found": list(result["found"])}
    defaults = _placement_defaults(db)
    from_page = result.get("from_page", {})
    filled = []
    if not from_page.get("min_cgpa") and defaults["default_min_cgpa"] is not None:
        result["fields"]["min_cgpa"] = defaults["default_min_cgpa"]
        filled.append(f"minimum CGPA {defaults['default_min_cgpa']}")
    if not from_page.get("eligible_batches") and defaults["default_batches"]:
        result["fields"]["eligible_batches"] = defaults["default_batches"]
        filled.append("batches " + ", ".join(str(y) for y in defaults["default_batches"]))
    if filled:
        result["warnings"].append("The page doesn't state CGPA or batch rules - filled with your placement defaults ("
                                  + "; ".join(filled) + "). Change them in Account Settings.")
        result["found"].append("eligibility (placement defaults)")
    return result


# ---------------------------------------------------------------------
# Placement defaults: the college's standard eligibility rules
# ---------------------------------------------------------------------

def _placement_defaults(db: Session) -> dict:
    row = db.get(PlacementSettings, 1)
    if not row:   # first use: a common Indian placement rule - CGPA 6.0, final + pre-final year batches
        year = date.today().year
        return {"default_min_cgpa": 6.0, "default_batches": [year, year + 1], "saved": False}
    batches = [int(y) for y in (row.default_batches or "").split(",") if y.strip().isdigit()]
    return {"default_min_cgpa": float(row.default_min_cgpa) if row.default_min_cgpa is not None else None,
            "default_batches": batches, "saved": True,
            "updated_at": str(row.updated_at) if row.updated_at else None}


@app.get("/api/admin/placement-defaults")
def get_placement_defaults(admin: Admin = Depends(current_admin), db: Session = Depends(get_db)):
    return _placement_defaults(db)


@app.put("/api/admin/placement-defaults")
def save_placement_defaults(body: PlacementDefaultsIn, admin: Admin = Depends(current_admin), db: Session = Depends(get_db)):
    row = db.get(PlacementSettings, 1) or PlacementSettings(settings_id=1)
    row.default_min_cgpa = body.default_min_cgpa
    row.default_batches = ",".join(str(y) for y in body.default_batches) or None
    row.updated_by = admin.admin_id
    row.updated_at = func.now()
    db.add(row)
    db.commit()
    return {"message": "Placement defaults saved. They will be used for imported jobs that don't state their own rules.",
            **_placement_defaults(db)}


@app.get("/api/admin/job-search/sources")
def admin_job_search_sources(admin: Admin = Depends(current_admin)):
    return {"sources": job_search_service.configured_sources(), "ai": llm_service.status()}


@app.post("/api/admin/job-search")
async def admin_job_search(body: JobSearchIn, admin: Admin = Depends(current_admin), db: Session = Depends(get_db)):
    # The chat this message belongs to (checked to be the admin's own), or a new chat.
    conv = None
    if body.conversation_id:
        conv = db.get(AdminChatConversation, body.conversation_id)
        if not conv or conv.admin_id != admin.admin_id:
            raise HTTPException(status_code=404, detail="Chat not found")
    # Runs in a thread so the server keeps answering other users while the APIs respond.
    result = await run_in_threadpool(job_search_service.search_jobs, body.query, body.use_ai, body.previous)
    _mark_imported(db, result["results"])

    # Save both messages, so the admin can open this chat again later (any computer).
    if conv is None:
        conv = AdminChatConversation(admin_id=admin.admin_id, title=assistant_service.make_title(body.query))
        db.add(conv)
        db.flush()
    db.add(AdminChatMessage(conversation_id=conv.conversation_id, role="admin", content=body.query))
    db.add(AdminChatMessage(conversation_id=conv.conversation_id, role="ai",
                            content=result.get("reply") or result.get("summary") or "",
                            result_json=json.dumps(_slim_result(result), ensure_ascii=False)))
    conv.updated_at = func.now()
    db.commit()
    return {**result, "conversation_id": conv.conversation_id, "conversation_title": conv.title}


def _mark_imported(db: Session, jobs: list):
    """'On the portal' badge: which results were already posted to students."""
    imported = {row[0]: row[1] for row in db.query(JobPosting.apply_url, JobPosting.job_id).filter(
        JobPosting.apply_url.isnot(None)).all()}
    for job in jobs:
        job["imported_job_id"] = imported.get(job.get("apply_url"))


def _slim_result(result: dict) -> dict:
    """What is stored with an AI reply: the query + up to 25 jobs (long descriptions shortened)."""
    jobs = []
    for j in (result.get("results") or [])[:25]:
        j = dict(j)
        j["description"] = (j.get("description") or "")[:1500]
        jobs.append(j)
    keep = ("query", "summary", "reply", "kind", "took_ms", "cached", "searched_at")
    return {**{k: result.get(k) for k in keep}, "results": jobs}


# ---------------------------------------------------------------------
# ADMIN: saved AI Job Assistant chats (each admin sees only their own)
# ---------------------------------------------------------------------

def _own_chat(db: Session, admin: Admin, conversation_id: int) -> AdminChatConversation:
    conv = db.get(AdminChatConversation, conversation_id)
    if not conv or conv.admin_id != admin.admin_id:
        raise HTTPException(status_code=404, detail="Chat not found")
    return conv


@app.get("/api/admin/job-chats")
def list_admin_chats(admin: Admin = Depends(current_admin), db: Session = Depends(get_db)):
    convs = db.query(AdminChatConversation).filter(AdminChatConversation.admin_id == admin.admin_id).order_by(
        AdminChatConversation.updated_at.desc(), AdminChatConversation.conversation_id.desc()).limit(100).all()
    counts = dict(db.query(AdminChatMessage.conversation_id, func.count(AdminChatMessage.message_id)).filter(
        AdminChatMessage.conversation_id.in_([c.conversation_id for c in convs] or [0])).group_by(
        AdminChatMessage.conversation_id).all())
    return {"conversations": [
        {"conversation_id": c.conversation_id, "title": c.title,
         "updated_at": str(c.updated_at) if c.updated_at else None,
         "messages": counts.get(c.conversation_id, 0)} for c in convs]}


@app.get("/api/admin/job-chats/{conversation_id}")
def get_admin_chat(conversation_id: int, admin: Admin = Depends(current_admin), db: Session = Depends(get_db)):
    conv = _own_chat(db, admin, conversation_id)
    rows = db.query(AdminChatMessage).filter(AdminChatMessage.conversation_id == conversation_id).order_by(
        AdminChatMessage.message_id).all()
    messages = []
    for m in rows:
        result = None
        if m.result_json:
            try:
                result = json.loads(m.result_json)
                _mark_imported(db, result.get("results") or [])   # refresh "On the portal" badges
            except ValueError:
                result = None
        messages.append({"id": m.message_id, "role": m.role, "text": m.content, "result": result,
                         "created_at": str(m.created_at) if m.created_at else None})
    return {"conversation_id": conv.conversation_id, "title": conv.title, "messages": messages}


@app.delete("/api/admin/job-chats/{conversation_id}")
def delete_admin_chat(conversation_id: int, admin: Admin = Depends(current_admin), db: Session = Depends(get_db)):
    conv = _own_chat(db, admin, conversation_id)
    db.query(AdminChatMessage).filter(AdminChatMessage.conversation_id == conversation_id).delete()
    db.delete(conv)
    db.commit()
    return {"message": "Chat deleted."}


# =====================================================================
# ADMIN: APPLICATIONS
# =====================================================================

def _student_snapshot(student: Student, resume, analysis: dict) -> dict:
    profile = student_profile_from_analysis(analysis, student)
    return {
        "student_id": student.student_id,
        "full_name": student.full_name,
        "email": student.email,
        "phone": student.phone,
        "college": student.college,
        "degree": student.degree,
        "graduation_year": student.graduation_year,
        "cgpa": profile["cgpa"],
        "batch": profile["batch"],
        "resume_id": resume.resume_id if resume else None,
        "resume_file": resume.file_name if resume else None,
        "ats_score": resume.resume_score if resume else None,
    }


def _latest_resumes(db: Session, student_ids=None) -> dict:
    q = db.query(func.max(Resume.resume_id)).group_by(Resume.student_id)
    if student_ids is not None:
        q = q.filter(Resume.student_id.in_(list(student_ids)))
    return {r.student_id: r for r in db.query(Resume).filter(Resume.resume_id.in_(q))}


def _analysis_of(resume) -> dict:
    if not resume or not resume.analysis_json:
        return {}
    try:
        data = json.loads(resume.analysis_json)
        return data if isinstance(data, dict) else {}
    except json.JSONDecodeError:
        return {}


def _next_statuses(current: str) -> list:
    return [s for s in ("shortlisted", "interview", "offered", "rejected") if can_transition(current, s)]


@app.get("/api/admin/applications")
def admin_list_applications(job_id: int = None, admin: Admin = Depends(current_admin), db: Session = Depends(get_db)):
    q = db.query(JobApplication, Student, JobPosting).join(
        Student, Student.student_id == JobApplication.student_id).join(
        JobPosting, JobPosting.job_id == JobApplication.job_id)
    if job_id:
        q = q.filter(JobApplication.job_id == job_id)
    rows = q.order_by(JobApplication.applied_at.desc(), JobApplication.application_id.desc()).all()
    resumes = _latest_resumes(db, {st.student_id for _, st, _ in rows})
    items = []
    for a, st, j in rows:
        resume = resumes.get(st.student_id)
        items.append({
            "application_id": a.application_id,
            "status": a.status,
            "status_label": STATUS_LABELS.get(a.status, a.status),
            "next_statuses": _next_statuses(a.status),
            "match_percentage": a.match_percentage,
            "assessment_score": a.assessment_score,
            "applied_at": str(a.applied_at) if a.applied_at else None,
            "updated_at": str(a.updated_at) if a.updated_at else None,
            "has_cover_note": bool(a.cover_note),
            "student": _student_snapshot(st, resume, _analysis_of(resume)),
            "job": {"job_id": j.job_id, "title": j.title, "company": j.company, "is_open": j.status == "open"
                    and j.apply_deadline >= date.today()},
        })
    summary = {k: 0 for k in STATUS_LABELS}
    for i in items:
        summary[i["status"]] = summary.get(i["status"], 0) + 1
    jobs = [{"job_id": j.job_id, "title": j.title, "company": j.company}
            for j in db.query(JobPosting).order_by(JobPosting.title).all()]
    return {"applications": items, "summary": summary, "jobs": jobs, "status_labels": STATUS_LABELS}


@app.get("/api/admin/applications/{application_id}")
def admin_application_detail(application_id: int, admin: Admin = Depends(current_admin), db: Session = Depends(get_db)):
    a = db.get(JobApplication, application_id)
    if not a:
        raise HTTPException(status_code=404, detail="Application not found")
    st = db.get(Student, a.student_id)
    job = db.get(JobPosting, a.job_id)
    resume = db.get(Resume, a.resume_id) if a.resume_id else _latest_resumes(db, [a.student_id]).get(a.student_id)
    analysis = _analysis_of(resume)
    skills = list(analysis.get("technical_skills", []))
    for row in db.query(StudentSkill).filter(StudentSkill.student_id == st.student_id, StudentSkill.status == "learned"):
        if not any(same_skill(row.skill_name, x) for x in skills):
            skills.append(row.skill_name)
    events = db.query(ApplicationEvent).filter(ApplicationEvent.application_id == application_id).order_by(
        ApplicationEvent.event_id).all()
    rd = analysis.get("resume_data") or {}
    return {
        **_serialize_application(a, job, events),
        "next_statuses": _next_statuses(a.status),
        "student": _student_snapshot(st, resume, analysis),
        "skills": skills,
        "match_now": job_match(job, skills),
        "education": (rd.get("education") or [])[:3],
        "projects": [p.get("name") for p in (rd.get("projects") or [])][:5],
        "experience": [f"{w.get('role')} at {w.get('company')}".strip(" at") for w in (rd.get("work_experience") or [])][:4],
        "ats_verdict": analysis.get("ats_verdict"),
    }


def _change_application_status(a: JobApplication, new_status: str, note: str, admin: Admin, db: Session):
    if not can_transition(a.status, new_status):
        return False
    a.status = new_status
    a.updated_at = func.now()
    label = (note or "").strip()
    _add_event(db, a.application_id, new_status, (label + " · " if label else "") + f"by {admin.full_name}")
    return True


@app.patch("/api/admin/applications/{application_id}/status")
def admin_update_application(application_id: int, body: ApplicationStatusIn, admin: Admin = Depends(current_admin),
                             db: Session = Depends(get_db)):
    a = db.get(JobApplication, application_id)
    if not a:
        raise HTTPException(status_code=404, detail="Application not found")
    previous = a.status
    if not _change_application_status(a, body.status, body.note, admin, db):
        allowed = ", ".join(STATUS_LABELS[x] for x in _next_statuses(previous)) or "none (final status)"
        raise HTTPException(status_code=400,
                            detail=f"Can't move from {STATUS_LABELS.get(previous, previous)} to "
                                   f"{STATUS_LABELS[body.status]}. Allowed next steps: {allowed}.")
    db.commit()
    return {"message": f"Moved to {STATUS_LABELS[body.status]}. The student can see this update now.",
            "status": a.status, "next_statuses": _next_statuses(a.status)}


@app.post("/api/admin/applications/bulk-status")
def admin_bulk_update_applications(body: BulkApplicationStatusIn, admin: Admin = Depends(current_admin),
                                   db: Session = Depends(get_db)):
    updated, skipped = 0, 0
    for a in db.query(JobApplication).filter(JobApplication.application_id.in_(body.application_ids)).all():
        if _change_application_status(a, body.status, body.note, admin, db):
            updated += 1
        else:
            skipped += 1
    db.commit()
    msg = f"{updated} application{'s' if updated != 1 else ''} moved to {STATUS_LABELS[body.status]}."
    if skipped:
        msg += f" {skipped} skipped (that step isn't allowed from their current status)."
    return {"message": msg, "updated": updated, "skipped": skipped}


@app.get("/api/admin/resumes/{resume_id}/file")
def admin_download_resume(resume_id: int, admin: Admin = Depends(current_admin), db: Session = Depends(get_db)):
    resume = db.get(Resume, resume_id)
    if not resume or not resume.file_path or not os.path.isfile(resume.file_path):
        raise HTTPException(status_code=404, detail="Resume file not found")
    return FileResponse(resume.file_path, media_type="application/pdf", filename=resume.file_name)


# =====================================================================
# ADMIN: STUDENTS
# =====================================================================

def _student_overview(st: Student, resume, analysis: dict, learned: list, goal_role: str, apps: list) -> dict:
    skills = list(analysis.get("technical_skills", []))
    for name in learned:
        if not any(same_skill(name, x) for x in skills):
            skills.append(name)
    target = None
    if skills:
        roles = analyze_all_roles(skills)
        target = next((r for r in roles if r["role_id"] == goal_role), None) or roles[0]
    snap = _student_snapshot(st, resume, analysis)
    snap.update({
        "created_at": str(st.created_at) if st.created_at else None,
        "skills_count": len(skills),
        "target_role": target["title"] if target else None,
        "target_role_id": target["role_id"] if target else None,
        "target_saved": bool(goal_role),
        "match_percentage": target["match_percentage"] if target else None,
        "applications": len([a for a in apps if a.status != "withdrawn"]),
        "offers": len([a for a in apps if a.status == "offered"]),
        "placed": any(a.status == "offered" for a in apps),
        "missing_core": target["missing_core"] if target else [],   # for the dashboard "skill gap" drill-down
    })
    return snap, skills, target


@app.get("/api/admin/students")
def admin_list_students(admin: Admin = Depends(current_admin), db: Session = Depends(get_db)):
    students = db.query(Student).order_by(Student.created_at.desc(), Student.student_id.desc()).all()
    resumes = _latest_resumes(db)
    goals = {g.student_id: g.target_role_id for g in db.query(StudentCareerGoal)}
    learned, apps = {}, {}
    for row in db.query(StudentSkill).filter(StudentSkill.status == "learned"):
        learned.setdefault(row.student_id, []).append(row.skill_name)
    for a in db.query(JobApplication):
        apps.setdefault(a.student_id, []).append(a)
    items = []
    for st in students:
        resume = resumes.get(st.student_id)
        overview, _, _ = _student_overview(st, resume, _analysis_of(resume), learned.get(st.student_id, []),
                                           goals.get(st.student_id), apps.get(st.student_id, []))
        items.append(overview)
    return {
        "students": items,
        "summary": {
            "total": len(items),
            "with_resume": sum(1 for i in items if i["resume_id"]),
            "placed": sum(1 for i in items if i["placed"]),
        },
        "roles": [{"role_id": r["id"], "title": r["title"]} for r in INDUSTRY_ROLES],
    }


@app.post("/api/admin/students/{student_id}/reset-password")
def admin_reset_student_password(student_id: int, admin: Admin = Depends(current_admin), db: Session = Depends(get_db)):
    """Forgot password: the placement cell gives the student a one-time password.
    The student must choose a new password right after logging in with it."""
    student = db.get(Student, student_id)
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")
    temp = _temporary_password()
    student.password = hash_password(temp)
    student.must_change_password = True
    student.failed_attempts, student.locked_until = 0, None
    db.commit()
    return {"message": f"Password reset for {student.full_name}. Share the temporary password with them privately - "
                       "they will be asked to set a new one when they log in.",
            "temporary_password": temp}


@app.get("/api/admin/students/{student_id}")
def admin_student_detail(student_id: int, admin: Admin = Depends(current_admin), db: Session = Depends(get_db)):
    st = db.get(Student, student_id)
    if not st:
        raise HTTPException(status_code=404, detail="Student not found")
    resume = _latest_resumes(db, [student_id]).get(student_id)
    analysis = _analysis_of(resume)
    rows = db.query(StudentSkill).filter(StudentSkill.student_id == student_id).all()
    goal = db.query(StudentCareerGoal).filter(StudentCareerGoal.student_id == student_id).first()
    app_rows = db.query(JobApplication, JobPosting).join(JobPosting, JobPosting.job_id == JobApplication.job_id).filter(
        JobApplication.student_id == student_id).order_by(JobApplication.applied_at.desc()).all()
    overview, skills, target = _student_overview(
        st, resume, analysis, [r.skill_name for r in rows if r.status == "learned"],
        goal.target_role_id if goal and goal.target_role_id in ROLE_IDS else None, [a for a, _ in app_rows])

    roadmap = None
    if target:
        topic_done = {}
        for p in db.query(RoadmapTopicProgress).filter(RoadmapTopicProgress.student_id == student_id):
            topic_done.setdefault(p.skill_name.lower(), {})[p.topic_key] = p.completed_at
        settings = db.query(LearningRoadmap).filter(LearningRoadmap.student_id == student_id).first()
        rm = build_roadmap(role_id=target["role_id"], resume_skills=list(analysis.get("technical_skills", [])),
                           skill_rows=rows, topic_done=topic_done,
                           hours_per_week=settings.hours_per_week if settings else 8)
        roadmap = {"progress_pct": rm["summary"]["progress_pct"], "skills_completed": rm["summary"]["skills_completed"],
                   "skills_total": rm["summary"]["skills_total"], "current_skill": rm["current_skill"],
                   "job_ready_date": rm["job_ready_date"], "is_job_ready": rm["is_job_ready"]}
    rd = analysis.get("resume_data") or {}
    return {
        **overview,
        "skills": skills,
        "learning": [r.skill_name for r in rows if r.status == "learning"],
        "missing_core": target["missing_core"] if target else [],
        "resume": {
            "uploaded_at": str(resume.uploaded_at) if resume and resume.uploaded_at else None,
            "verdict": analysis.get("ats_verdict"),
            "score_breakdown": analysis.get("score_breakdown"),
            "score_max": analysis.get("score_max"),
            "summary": analysis.get("summary"),
            "education": (rd.get("education") or [])[:3],
            "projects": [p.get("name") for p in (rd.get("projects") or [])][:6],
            "experience": [f"{w.get('role')} at {w.get('company')}" for w in (rd.get("work_experience") or [])][:4],
            "links": {k: v for k, v in (rd.get("personal_information") or {}).items() if k in ("linkedin", "github", "portfolio") and v},
        } if resume else None,
        "roadmap": roadmap,
        "applications_list": [
            {"application_id": a.application_id, "job": j.title, "company": j.company, "status": a.status,
             "status_label": STATUS_LABELS.get(a.status, a.status), "match_percentage": a.match_percentage,
             "applied_at": str(a.applied_at) if a.applied_at else None}
            for a, j in app_rows
        ],
    }

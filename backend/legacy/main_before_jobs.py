import os
import re
import json
from contextlib import asynccontextmanager
from io import BytesIO
from uuid import uuid4

from fastapi import FastAPI, Depends, HTTPException, status, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from pypdf import PdfReader

from database import get_db
from db_setup import ensure_schema
from models import Student, Resume, StudentSkill, StudentCareerGoal, SkillGapSnapshot
from schemas import (
    StudentCreate, StudentResponse, StudentLogin, SkillAdd, SkillStatusUpdate, TargetRoleUpdate,
)
from security import hash_password, verify_password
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
    except Exception as exc:
        print(f"[CareerBridgeAI] Database setup skipped: {exc}")
    yield


app = FastAPI(
    title="CareerBridge AI API",
    description="Backend API for CareerBridge AI - Smart Placement & Internship Portal",
    version="1.0.0",
    lifespan=lifespan,
)


app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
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


@app.get("/api/test")
def test_api():
    return {
        "message": "API connection successful!",
        "backend": "FastAPI",
        "frontend": "React"
    }


@app.post(
    "/api/students/register",
    response_model=StudentResponse,
    status_code=status.HTTP_201_CREATED
)
def register_student(student_data: StudentCreate, db: Session = Depends(get_db)):
    existing_student = db.query(Student).filter(
        Student.email == student_data.email
    ).first()

    if existing_student:
        raise HTTPException(status_code=400, detail="Email already registered")

    new_student = Student(
        full_name=student_data.full_name,
        email=student_data.email,
        phone=student_data.phone,
        college=student_data.college,
        degree=student_data.degree,
        graduation_year=student_data.graduation_year,
        password=hash_password(student_data.password)
    )

    db.add(new_student)
    db.commit()
    db.refresh(new_student)
    return new_student


@app.post("/api/students/login")
def login_student(login_data: StudentLogin, db: Session = Depends(get_db)):
    student = db.query(Student).filter(Student.email == login_data.email).first()

    if not student or not verify_password(login_data.password, student.password):
        raise HTTPException(status_code=401, detail="Invalid email or password")

    return {
        "message": "Login successful!",
        "student_id": student.student_id,
        "full_name": student.full_name,
        "email": student.email
    }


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

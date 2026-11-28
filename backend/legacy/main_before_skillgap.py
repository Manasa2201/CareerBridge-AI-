import os
import json
from io import BytesIO
from uuid import uuid4

from fastapi import FastAPI, Depends, HTTPException, status, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session
from pypdf import PdfReader

from database import get_db
from models import Student, Resume
from schemas import StudentCreate, StudentResponse, StudentLogin
from security import hash_password, verify_password
from ai_service import analyze_resume, is_current_analysis
from skill_gap_service import INDUSTRY_ROLES, analyze_all_roles

app = FastAPI(
    title="CareerBridge AI API",
    description="Backend API for CareerBridge AI - Smart Placement & Internship Portal",
    version="1.0.0"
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


@app.get("/api/students/{student_id}/skill-gap")
def get_student_skill_gap(student_id: int, db: Session = Depends(get_db)):
    student = db.query(Student).filter(Student.student_id == student_id).first()
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")

    resume = db.query(Resume).filter(
        Resume.student_id == student_id
    ).order_by(Resume.resume_id.desc()).first()

    skills = []
    has_resume = resume is not None

    if resume:
        try:
            analysis = _current_analysis(resume, db) or {}
            skills = analysis.get("technical_skills", [])
        except HTTPException:
            skills = []

    role_analysis = analyze_all_roles(skills)

    return {
        "has_resume": has_resume,
        "student_skills": skills,
        "roles": role_analysis,
        "top_match": role_analysis[0] if role_analysis else None
    }


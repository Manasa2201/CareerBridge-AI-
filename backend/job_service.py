"""
CareerBridge AI - Job Opportunities logic.

Matching, eligibility checks, application status rules and the sample
postings used until the admin portal can publish real ones.
"""
import json
import re
from datetime import date, timedelta

from skill_gap_service import analyze_role_skill_gap

# ---------------------------------------------------------------------
# Application workflow
# ---------------------------------------------------------------------
# applied -> shortlisted -> interview -> offered
#     \__________\______________\-----> rejected
# A student can withdraw while the application is still in progress.

APPLICATION_STAGES = ["applied", "shortlisted", "interview", "offered"]
FINAL_STATUSES = {"offered", "rejected", "withdrawn"}
WITHDRAWABLE = {"applied", "shortlisted", "interview"}

STATUS_LABELS = {
    "applied": "Applied",
    "shortlisted": "Shortlisted",
    "interview": "Interview",
    "offered": "Offer received",
    "rejected": "Not selected",
    "withdrawn": "Withdrawn",
}

# Allowed moves for the placement officer (used by the admin portal).
ALLOWED_TRANSITIONS = {
    "applied": {"shortlisted", "rejected"},
    "shortlisted": {"interview", "rejected"},
    "interview": {"offered", "rejected"},
    "offered": set(),
    "rejected": set(),
    "withdrawn": set(),
}


def can_transition(current: str, new: str) -> bool:
    return new in ALLOWED_TRANSITIONS.get(current, set())


# ---------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------

def _json_list(value):
    if not value:
        return []
    try:
        data = json.loads(value)
        return [str(v) for v in data] if isinstance(data, list) else []
    except (TypeError, ValueError):
        return [s.strip() for s in str(value).split(",") if s.strip()]


def _batches(value):
    return [b.strip() for b in (value or "").split(",") if b.strip()]


def student_profile_from_analysis(analysis: dict, student) -> dict:
    """CGPA (10-point scale) and graduation batch, from the resume or the student record."""
    cgpa = None
    batch = None
    education = ((analysis or {}).get("resume_data") or {}).get("education") or []
    # Use the highest qualification (first entry that is a degree, else the first entry).
    top = next((e for e in education if e.get("level") in ("Doctorate", "Master's", "Bachelor's", "Diploma")),
               education[0] if education else None)
    if top:
        score_text = top.get("cgpa_percentage") or ""
        m = re.search(r"\d+(?:\.\d+)?", score_text)
        if m:
            value = float(m.group(0))
            if "%" in score_text or value > 10:
                value = value / 10.0
            elif "/4" in score_text.replace(" ", ""):
                value = value * 2.5
            cgpa = round(value, 2)
        year = top.get("graduation_year") or ""
        if re.fullmatch(r"\d{4}", str(year)):
            batch = str(year)
    if not batch and getattr(student, "graduation_year", None):
        batch = str(student.graduation_year)
    return {"cgpa": cgpa, "batch": batch}


def job_match(job, student_skills) -> dict:
    """Skill match for one job: required skills weigh 75%, preferred 25% (same engine as Skill Gap)."""
    required = _json_list(job.required_skills)
    preferred = _json_list(job.preferred_skills)
    result = analyze_role_skill_gap(student_skills, {
        "id": f"job-{job.job_id}",
        "title": job.title,
        "category": job.job_type,
        "description": "",
        "core_skills": required,
        "bonus_skills": preferred,
        "estimated_weeks": "",
        "recommended_projects": [],
    })
    return {
        "percentage": result["match_percentage"],
        "verdict": result["verdict"],
        "matched_required": result["matched_core"],
        "missing_required": result["missing_core"],
        "matched_preferred": result["matched_bonus"],
        "missing_preferred": result["missing_bonus"],
    }


def resume_profile_text(analysis: dict) -> str:
    """The parts of a resume that describe what the student has done (for semantic matching)."""
    rd = (analysis or {}).get("resume_data") or {}
    parts = [rd.get("professional_summary"), rd.get("career_objective")]
    for w in rd.get("work_experience") or []:
        parts += [w.get("role")] + list(w.get("responsibilities") or [])
    for p in rd.get("projects") or []:
        parts += [p.get("name"), p.get("description")] + list(p.get("features") or [])
    skills = (analysis or {}).get("technical_skills") or []
    if skills:
        parts.append("Skills: " + ", ".join(skills))
    return " ".join(x for x in parts if x)


# Calibrated on real resumes vs the sample jobs: unrelated ~0.50, strong fit ~0.70+.
_FIT_LOW, _FIT_HIGH = 0.45, 0.75


def content_fit(job, profile_text: str):
    """NLP semantic similarity between what the student has done and what the job involves."""
    if not profile_text:
        return None
    try:
        import nlp_service
    except Exception:
        return None
    job_text = " ".join([job.title, job.description] + _json_list(job.responsibilities))
    sim = nlp_service.semantic_similarity(profile_text, job_text)
    if sim is None:
        return None
    pct = int(round(100 * min(1.0, max(0.0, (sim - _FIT_LOW) / (_FIT_HIGH - _FIT_LOW)))))
    label = "Strong fit" if pct >= 70 else "Good fit" if pct >= 45 else "Partial fit"
    return {"percentage": pct, "label": label, "similarity": round(sim, 3)}


def job_eligibility(job, profile: dict, has_resume: bool, today=None, match_percentage=None) -> dict:
    """Hard requirements a student must meet to apply. Returns eligible + reasons.
    match_percentage: the student's skill match for this job (checked against min_skill_match)."""
    today = today or date.today()
    checks = []

    open_now = job.status == "open" and job.apply_deadline >= today
    checks.append({
        "label": "Applications open",
        "ok": open_now,
        "detail": f"Apply by {job.apply_deadline.strftime('%d %b %Y')}" if open_now
        else "Applications for this opening are closed",
    })

    checks.append({
        "label": "Resume uploaded",
        "ok": has_resume,
        "detail": "Your latest resume will be attached" if has_resume else "Upload your resume first",
    })

    if job.min_cgpa is not None:
        min_cgpa = float(job.min_cgpa)
        cgpa = profile.get("cgpa")
        if cgpa is None:
            checks.append({"label": f"CGPA {min_cgpa:g}+", "ok": True, "unknown": True,
                           "detail": "Your CGPA wasn't found in your resume — the recruiter will verify it"})
        else:
            passed = cgpa >= min_cgpa
            checks.append({"label": f"CGPA {min_cgpa:g}+", "ok": passed,
                           "detail": f"Your CGPA: {cgpa:g}" if passed
                           else f"Minimum CGPA is {min_cgpa:g} (yours: {cgpa:g})"})

    batches = _batches(job.eligible_batches)
    if batches:
        batch = profile.get("batch")
        if not batch:
            checks.append({"label": f"Batch {', '.join(batches)}", "ok": True, "unknown": True,
                           "detail": "Your graduation year wasn't found — the recruiter will verify it"})
        else:
            passed = batch in batches
            checks.append({"label": f"Batch {', '.join(batches)}", "ok": passed,
                           "detail": f"Your batch: {batch}" if passed
                           else f"Open to the {', '.join(batches)} batch only (yours: {batch})"})

    # Minimum skill match set by the placement cell (0 = no limit)
    min_match = int(getattr(job, "min_skill_match", 0) or 0)
    if min_match > 0 and match_percentage is not None:
        passed = match_percentage >= min_match
        checks.append({"label": f"Skill match {min_match}%+", "ok": passed,
                       "detail": f"Your skill match: {match_percentage}%" if passed
                       else f"You need at least {min_match}% skill match (yours: {match_percentage}%) — "
                            "learn the missing required skills first"})

    blocking = [c for c in checks if not c["ok"]]
    return {
        "eligible": not blocking,
        "checks": checks,
        "reasons": [c["detail"] for c in blocking],
    }


def serialize_job(job, today=None) -> dict:
    today = today or date.today()
    return {
        "job_id": job.job_id,
        "title": job.title,
        "company": job.company,
        "job_type": job.job_type,
        "location": job.location,
        "work_mode": job.work_mode,
        "compensation": job.compensation,
        "duration": job.duration,
        "description": job.description,
        "responsibilities": _json_list(job.responsibilities),
        "required_skills": _json_list(job.required_skills),
        "preferred_skills": _json_list(job.preferred_skills),
        "min_cgpa": float(job.min_cgpa) if job.min_cgpa is not None else None,
        "eligible_batches": _batches(job.eligible_batches),
        "openings": job.openings,
        "apply_deadline": job.apply_deadline.isoformat(),
        "days_left": (job.apply_deadline - today).days,
        "is_open": job.status == "open" and job.apply_deadline >= today,
        "is_sample": bool(job.is_sample),
        "apply_url": getattr(job, "apply_url", None),
        "source": getattr(job, "source", None),
        "min_skill_match": int(getattr(job, "min_skill_match", 0) or 0),
        "posted_at": str(job.created_at) if job.created_at else None,
    }


# ---------------------------------------------------------------------
# Sample postings (fictional companies) until the admin portal exists
# ---------------------------------------------------------------------

def _sample(title, company, job_type, location, work_mode, compensation, duration, description,
            responsibilities, required, preferred, min_cgpa, batches, openings, days_open):
    return {
        "title": title, "company": company, "job_type": job_type, "location": location,
        "work_mode": work_mode, "compensation": compensation, "duration": duration,
        "description": description, "responsibilities": json.dumps(responsibilities),
        "required_skills": json.dumps(required), "preferred_skills": json.dumps(preferred),
        "min_cgpa": min_cgpa, "eligible_batches": batches, "openings": openings,
        "days_open": days_open,
    }


SAMPLE_JOBS = [
    _sample("Full Stack Developer Intern", "NovaByte Labs", "Internship", "Hyderabad", "Hybrid",
            "₹20,000/month", "6 months",
            "Join a small product team building a web platform for local businesses. You will ship "
            "features end to end, from database tables to React screens, with code reviews from senior engineers.",
            ["Build React pages and reusable components", "Write REST endpoints in Node.js",
             "Design SQL tables and queries", "Fix bugs and write tests for your features"],
            ["JavaScript", "React", "Node.js", "SQL", "Git"], ["TypeScript", "MongoDB", "Docker"],
            7.0, "2026,2027", 3, 21),
    _sample("Python Backend Developer", "Quantiva Systems", "Full-time", "Bengaluru", "On-site",
            "₹6–8 LPA", None,
            "Quantiva builds billing software used by mid-size retailers. As a backend developer you will "
            "design and maintain FastAPI services and the databases behind them.",
            ["Develop and document REST APIs with FastAPI", "Model data in SQL databases",
             "Improve performance of slow endpoints", "Take part in code reviews and on-call rotation"],
            ["Python", "FastAPI", "SQL", "RESTful APIs", "Git"], ["Docker", "PostgreSQL", "Redis"],
            7.0, "2025,2026", 2, 14),
    _sample("Frontend Developer Intern", "PixelCraft Studio", "Internship", "Remote", "Remote",
            "₹15,000/month", "3 months",
            "PixelCraft designs websites for startups. You'll turn Figma designs into fast, responsive "
            "pages and learn how a design agency ships work to clients.",
            ["Convert Figma designs into responsive React pages", "Improve accessibility and page speed",
             "Collaborate with designers on UI details"],
            ["HTML", "CSS", "JavaScript", "React"], ["Tailwind CSS", "TypeScript", "Figma"],
            None, "", 2, 10),
    _sample("Data Analyst Trainee", "InsightGrid Analytics", "Full-time", "Chennai", "Hybrid",
            "₹4.5–5.5 LPA", None,
            "Help clients make sense of their sales and operations data. Training is provided for the first "
            "two months, after which you'll own weekly reports for two client accounts.",
            ["Clean and analyse data with Python and SQL", "Build dashboards for client teams",
             "Present findings in weekly review calls"],
            ["Python", "SQL", "Pandas", "Excel", "Data Visualization"], ["Power BI", "Tableau", "Statistics"],
            6.5, "2025,2026", 4, 18),
    _sample("Machine Learning Intern", "CogniWave AI", "Internship", "Hyderabad", "On-site",
            "₹25,000/month", "6 months",
            "Work with the applied ML team on demand-forecasting and document-classification models, "
            "from data preparation to evaluation.",
            ["Prepare datasets and engineer features", "Train and evaluate scikit-learn models",
             "Experiment with deep learning baselines", "Write clear experiment reports"],
            ["Python", "Machine Learning", "Scikit-Learn", "Pandas", "NumPy"],
            ["Deep Learning", "PyTorch", "TensorFlow", "OpenCV"],
            7.5, "2026,2027", 2, 12),
    _sample("Cloud & DevOps Intern", "StratusOps", "Internship", "Pune", "Hybrid",
            "₹18,000/month", "6 months",
            "StratusOps manages cloud infrastructure for SaaS companies. You'll help automate deployments "
            "and keep services healthy.",
            ["Containerise services with Docker", "Write CI/CD pipelines", "Monitor AWS resources and costs",
             "Document runbooks"],
            ["Linux", "Git", "Docker", "AWS"], ["Kubernetes", "CI/CD", "Terraform"],
            None, "2026,2027", 2, 25),
    _sample("Associate Software Engineer", "BrightPath Technologies", "Full-time", "Hyderabad", "On-site",
            "₹5–7 LPA", None,
            "A graduate program for freshers: three months of structured training, then placement into a "
            "product team based on your strengths.",
            ["Complete the graduate training program", "Write and review production code",
             "Solve problems with sound data structures and algorithms"],
            ["Python", "Data Structures & Algorithms", "OOP", "SQL", "Git"], ["JavaScript", "React"],
            6.0, "2026", 10, 30),
    _sample("Computer Vision Engineer Intern", "VisionForge Robotics", "Internship", "Remote", "Remote",
            "₹22,000/month", "4 months",
            "VisionForge builds inspection robots for factories. Help improve the camera models that "
            "detect defects on production lines.",
            ["Train and tune object-detection models", "Optimise models for edge devices",
             "Label data and analyse failure cases"],
            ["Python", "OpenCV", "Computer Vision", "Deep Learning"], ["PyTorch", "Raspberry Pi", "IoT"],
            7.0, "", 1, 9),
    _sample("Angular Developer", "TeleStream Networks", "Full-time", "Noida", "Hybrid",
            "₹5–6.5 LPA", None,
            "Build the dashboards network engineers use to monitor alerts, incidents and inventory across "
            "thousands of sites.",
            ["Develop Angular modules for monitoring dashboards", "Integrate REST APIs",
             "Write unit tests and fix UI issues"],
            ["Angular", "TypeScript", "HTML", "CSS", "RESTful APIs"], ["Git", "Agile"],
            6.5, "2025,2026", 3, 20),
    _sample("Business Intelligence Intern", "MetricLane", "Internship", "Remote", "Remote",
            "₹12,000/month", "2 months",
            "A short, project-based internship building Power BI dashboards for a retail client.",
            ["Gather reporting requirements", "Build Power BI dashboards", "Write SQL queries for reports"],
            ["Excel", "SQL", "Power BI"], ["Tableau", "Statistics"],
            None, "", 2, 7),
]


def seed_sample_jobs(session_factory):
    """Insert the sample postings once — only on a fresh install (no jobs AND no admin yet).

    As soon as an admin exists, the placement cell manages real postings, so samples
    are never re-created (even if every job is deleted).
    """
    from models import Admin, JobPosting

    db = session_factory()
    try:
        if db.query(JobPosting).count() > 0 or db.query(Admin).count() > 0:
            return 0
        today = date.today()
        for item in SAMPLE_JOBS:
            data = dict(item)
            days_open = data.pop("days_open")
            db.add(JobPosting(**data, apply_deadline=today + timedelta(days=days_open),
                              status="open", is_sample=True))
        db.commit()
        return len(SAMPLE_JOBS)
    finally:
        db.close()

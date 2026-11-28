"""
CareerBridge AI - Screening tests (online exam before applying to a job).

The placement cell builds a multiple-choice test for a job (AI drafts questions, the admin
reviews them) and sets the rules: target marks, time limit, attempts and the wait between
attempts. A student must pass it before the Apply button unlocks.

How it stays fair, like a real hiring test:
- The answer key never leaves the server; marking happens here.
- Every attempt gets its own shuffled paper (question order, option order and, if the pool is
  bigger than the paper, a random subset). The paper is saved with the attempt, so editing the
  test later never changes anyone's result.
- The timer runs on the server. Answers are auto-saved while the student works; when time runs
  out the saved answers are submitted automatically (even if the tab was closed).
- Results show the score and a per-skill breakdown, never the correct answers, so retakes
  cannot be passed by memorising.
"""
import json
import random
import re
from datetime import datetime, timedelta, timezone

import llm_service
from models import AssessmentAttempt, AssessmentQuestion, JobAssessment

GRACE_SECONDS = 30            # network delay allowed after the timer reaches 0
MAX_VIOLATIONS = 3           # leaving full screen / switching tab this many times submits the test
MIN_QUESTIONS_TO_PUBLISH = 3


class AssessmentError(Exception):
    """A rule was broken; status is the HTTP code to return."""

    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status
        self.message = message


def utcnow():
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _iso(dt):
    return dt.replace(tzinfo=timezone.utc).isoformat().replace("+00:00", "Z") if dt else None


def _loads(text, default):
    try:
        value = json.loads(text) if text else default
        return value if isinstance(value, type(default)) else default
    except (TypeError, ValueError):
        return default


# =====================================================================
# Admin side: questions
# =====================================================================

def question_public_admin(q: AssessmentQuestion) -> dict:
    return {
        "question_id": q.question_id,
        "question_text": q.question_text,
        "options": _loads(q.options_json, []),
        "correct_index": q.correct_index,
        "skill": q.skill,
        "explanation": q.explanation,
        "source": q.source,
    }


def settings_public(a: JobAssessment, question_count: int) -> dict:
    per_attempt = min(a.questions_per_attempt or question_count, question_count) if question_count else 0
    return {
        "assessment_id": a.assessment_id,
        "is_published": bool(a.is_published),
        "pass_percentage": a.pass_percentage,
        "time_limit_minutes": a.time_limit_minutes,
        "max_attempts": a.max_attempts,
        "retake_wait_hours": a.retake_wait_hours,
        "questions_per_attempt": a.questions_per_attempt,
        "question_count": question_count,
        "questions_in_paper": per_attempt,
    }


def save_assessment(db, job, body, admin_id: int) -> JobAssessment:
    """Create or replace the test of a job from the admin's editor."""
    for i, q in enumerate(body.questions, start=1):
        if q.correct_index >= len(q.options):
            raise AssessmentError(400, f"Question {i}: choose which answer option is correct.")
    seen = set()
    for i, q in enumerate(body.questions, start=1):
        key = q.question_text.lower()
        if key in seen:
            raise AssessmentError(400, f"Question {i} is a duplicate of an earlier question.")
        seen.add(key)
    if body.is_published and len(body.questions) < MIN_QUESTIONS_TO_PUBLISH:
        raise AssessmentError(400, f"Add at least {MIN_QUESTIONS_TO_PUBLISH} questions before publishing the test.")
    if body.questions_per_attempt and body.questions_per_attempt > len(body.questions):
        raise AssessmentError(400, f"Questions per attempt ({body.questions_per_attempt}) can't be more than "
                                   f"the {len(body.questions)} questions in the test.")

    a = db.query(JobAssessment).filter(JobAssessment.job_id == job.job_id).with_for_update().first()
    if not a:
        a = JobAssessment(job_id=job.job_id)
        db.add(a)
        db.flush()
    a.is_published = body.is_published
    a.pass_percentage = body.pass_percentage
    a.time_limit_minutes = body.time_limit_minutes
    a.max_attempts = body.max_attempts
    a.retake_wait_hours = body.retake_wait_hours
    a.questions_per_attempt = body.questions_per_attempt
    a.updated_by = admin_id
    a.updated_at = utcnow()

    existing = {q.question_id: q for q in db.query(AssessmentQuestion).filter(
        AssessmentQuestion.assessment_id == a.assessment_id)}
    kept = set()
    for pos, q in enumerate(body.questions):
        row = existing.get(q.question_id) if q.question_id else None
        if row is None:
            row = AssessmentQuestion(assessment_id=a.assessment_id)
            db.add(row)
        else:
            kept.add(row.question_id)
        row.position = pos
        row.question_text = q.question_text
        row.options_json = json.dumps(q.options, ensure_ascii=False)
        row.correct_index = q.correct_index
        row.skill = (q.skill or "").strip()[:60] or None
        row.explanation = (q.explanation or "").strip() or None
        row.source = q.source
    for qid, row in existing.items():
        if qid not in kept:
            db.delete(row)          # attempts keep their own copy of the paper, so this is safe
    return a


# ---------------------------------------------------------------------
# AI question drafts
# ---------------------------------------------------------------------

_SYSTEM = (
    "You are a technical recruiter who writes fair multiple-choice screening tests for campus hiring in India. "
    "Questions must test real job knowledge (concepts, reading code, choosing the right tool), not trivia. "
    "Each question has exactly 4 options and exactly one correct answer. Wrong options must be plausible. "
    "Never use 'All of the above' or 'None of the above'. Keep questions short and unambiguous. "
    "Reply with JSON only."
)


def _draft_prompt(job, skills, count, difficulty, avoid):
    level = {"easy": "fundamentals a fresher must know",
             "medium": "practical, job-level questions for a fresher or intern",
             "hard": "in-depth questions that separate strong candidates"}[difficulty]
    avoid_text = ("\nDo NOT repeat these existing questions:\n- " + "\n- ".join(avoid[:25])) if avoid else ""
    return (
        f"Write {count} multiple-choice questions for the screening test of this job.\n"
        f"Job: {job.title} at {job.company} ({job.job_type})\n"
        f"Skills to test (spread the questions across them): {', '.join(skills)}\n"
        f"Difficulty: {difficulty} - {level}\n"
        f"Job description: {(job.description or '')[:1200]}\n"
        f"{avoid_text}\n\n"
        'JSON format: {"questions": [{"question": "...", "options": ["...", "...", "...", "..."], '
        '"correct_index": 0, "skill": "one of the skills above", "explanation": "one line why"}]}\n'
        "Put the correct answer at different positions (0-3) across the questions."
    )


def _clean_draft(raw, skills):
    if not isinstance(raw, dict):
        return None
    text = " ".join(str(raw.get("question") or raw.get("question_text") or "").split())
    options = raw.get("options")
    if not text or len(text) < 5 or not isinstance(options, list):
        return None
    options = [" ".join(str(o).split()) for o in options][:6]
    options = [re.sub(r"^[A-Da-d][).:]\s+", "", o) for o in options]     # "A) Flask" -> "Flask"
    if len(options) < 2 or any(not o or len(o) > 300 for o in options):
        return None
    if len({o.lower() for o in options}) != len(options):
        return None
    if any(re.search(r"\b(all|none) of the above\b", o, re.I) for o in options):
        return None
    try:
        correct = int(raw.get("correct_index"))
    except (TypeError, ValueError):
        return None
    if not 0 <= correct < len(options):
        return None
    skill = " ".join(str(raw.get("skill") or "").split())[:60]
    match = next((s for s in skills if s.lower() == skill.lower()), None)
    return {
        "question_id": None,
        "question_text": text[:1000],
        "options": options,
        "correct_index": correct,
        "skill": match or (skill or None),
        "explanation": " ".join(str(raw.get("explanation") or "").split())[:1000] or None,
        "source": "ai",
    }


def generate_questions(job, count: int, difficulty: str, existing_texts: list) -> dict:
    """Ask the AI for draft questions. Nothing is saved: the admin reviews them first."""
    skills = _loads(job.required_skills, []) + _loads(job.preferred_skills, [])
    skills = list(dict.fromkeys(s for s in skills if s))[:12]
    if not skills:
        raise AssessmentError(400, "Add the job's required skills first, so the AI knows what to test.")
    prompt = _draft_prompt(job, skills, count, difficulty, existing_texts)

    data, provider, error = None, None, None
    if llm_service.gemini_enabled():
        try:
            out = llm_service.gemini_generate(prompt, _SYSTEM, json_mode=True, max_tokens=320 * count + 400,
                                              temperature=0.5, timeout=90)
            data, provider = json.loads(out["text"]), "Google Gemini"
        except (llm_service.LLMError, ValueError) as exc:
            error = str(exc)
    if data is None:
        try:
            text = llm_service._ollama(prompt, _SYSTEM, json_mode=True, max_tokens=300 * count + 300,
                                       temperature=0.5, timeout=300)
            data, provider = json.loads(text), "Ollama (local)"
        except Exception:
            pass
    if data is None:
        raise AssessmentError(503, (error or "No AI engine is available.")
                              + " You can still write the questions yourself with “Add question”.")

    items = data.get("questions") if isinstance(data, dict) else data
    if not isinstance(items, list):
        items = []
    seen = {t.lower() for t in existing_texts}
    questions = []
    for raw in items:
        q = _clean_draft(raw, skills)
        if q and q["question_text"].lower() not in seen:
            seen.add(q["question_text"].lower())
            questions.append(q)
    if not questions:
        raise AssessmentError(502, "The AI's answer could not be used. Please try again.")
    return {"questions": questions[:count], "provider": provider,
            "message": f"{len(questions[:count])} draft questions generated by {provider}. "
                       "Check every question and its correct answer before publishing."}


# =====================================================================
# Student side: attempts
# =====================================================================

def published_assessment(db, job_id):
    a = db.query(JobAssessment).filter(JobAssessment.job_id == job_id,
                                       JobAssessment.is_published.is_(True)).first()
    if not a:
        return None, 0
    count = db.query(AssessmentQuestion).filter(AssessmentQuestion.assessment_id == a.assessment_id).count()
    return (a, count) if count else (None, 0)


def _grade(attempt: AssessmentAttempt, answers: dict, auto: bool, when=None, reason=None):
    paper = _loads(attempt.paper_json, [])
    correct, breakdown = 0, {}
    for item in paper:
        chosen = answers.get(item["key"])
        ok = isinstance(chosen, int) and chosen == item["answer"]
        correct += ok
        skill = item.get("skill") or "General"
        b = breakdown.setdefault(skill, {"correct": 0, "total": 0})
        b["total"] += 1
        b["correct"] += ok
    total = len(paper) or 1
    pct = round(100 * correct / total)
    attempt.correct_count = correct
    attempt.score_percentage = pct
    attempt.status = "passed" if pct >= attempt.pass_percentage else "failed"
    attempt.submitted_at = when or utcnow()
    attempt.auto_submitted = auto
    attempt.end_reason = "time_up" if auto else (reason or "submitted")
    attempt.answers_json = json.dumps(answers)
    attempt.skill_breakdown_json = json.dumps(breakdown)


def finish_expired(db, attempts):
    """Time is up: submit the answers saved so far (works even if the student closed the tab)."""
    now = utcnow()
    changed = False
    for at in attempts:
        if at.status == "in_progress" and now > at.expires_at + timedelta(seconds=GRACE_SECONDS):
            _grade(at, _loads(at.answers_json, {}), auto=True, when=at.expires_at)
            changed = True
    return changed


def attempt_result(at: AssessmentAttempt) -> dict:
    return {
        "attempt_id": at.attempt_id,
        "attempt_no": at.attempt_no,
        "status": at.status,
        "passed": at.status == "passed",
        "score_percentage": at.score_percentage,
        "correct_count": at.correct_count,
        "total_questions": at.total_questions,
        "pass_percentage": at.pass_percentage,
        "auto_submitted": bool(at.auto_submitted),
        "started_at": _iso(at.started_at),
        "submitted_at": _iso(at.submitted_at),
        "skill_breakdown": _loads(at.skill_breakdown_json, {}),
        "violations": at.violations or 0,
        "end_reason": at.end_reason,
    }


def student_state(a: JobAssessment, question_count: int, attempts: list, can_take: bool, block_reason: str = None) -> dict:
    """Everything the Jobs page needs to show the test step for one job.
    can_take/block_reason: whether the student may sit it (eligible, not applied yet)."""
    if not a:
        return {"required": False}
    now = utcnow()
    attempts = sorted(attempts, key=lambda x: x.attempt_no)
    in_progress = next((x for x in attempts if x.status == "in_progress"), None)
    passed = [x for x in attempts if x.status == "passed"]
    finished = [x for x in attempts if x.status != "in_progress"]
    used = len(attempts)
    left = max(0, a.max_attempts - used)
    best = max(passed or finished, key=lambda x: x.score_percentage or 0, default=None)
    last = finished[-1] if finished else None

    next_allowed = None
    if last and not passed and a.retake_wait_hours:
        next_allowed = (last.submitted_at or last.expires_at) + timedelta(hours=a.retake_wait_hours)
        if next_allowed <= now:
            next_allowed = None

    if passed:
        status, reason = "passed", None
    elif in_progress:
        status, reason = "in_progress", None
    elif left == 0:
        status, reason = "locked", (f"You used all {a.max_attempts} attempt{'s' if a.max_attempts != 1 else ''} "
                                    "without reaching the target marks, so you can't apply to this job.")
    elif next_allowed:
        status, reason = "waiting", "You can retake the test after the waiting time."
    elif finished:
        status, reason = "failed", None
    else:
        status, reason = "not_started", None

    can_start = status in ("not_started", "failed") and can_take
    if status in ("not_started", "failed") and not can_take:
        reason = block_reason
    return {
        "required": True,
        "status": status,
        "can_start": can_start,
        "can_resume": bool(in_progress) and can_take,
        "reason": reason,
        "pass_percentage": a.pass_percentage,
        "time_limit_minutes": a.time_limit_minutes,
        "questions": min(a.questions_per_attempt or question_count, question_count),
        "max_attempts": a.max_attempts,
        "attempts_used": used,
        "attempts_left": left,
        "retake_wait_hours": a.retake_wait_hours,
        "next_attempt_at": _iso(next_allowed),
        "seconds_until_next": int((next_allowed - now).total_seconds()) if next_allowed else 0,
        "best_score": best.score_percentage if best else None,
        "passed_score": max(x.score_percentage for x in passed) if passed else None,
        "last_result": attempt_result(last) if last else None,
        "in_progress_attempt_id": in_progress.attempt_id if in_progress else None,
    }


def _public_paper(at: AssessmentAttempt) -> dict:
    """The paper as the student sees it: no answer key."""
    now = utcnow()
    paper = _loads(at.paper_json, [])
    return {
        "attempt_id": at.attempt_id,
        "attempt_no": at.attempt_no,
        "pass_percentage": at.pass_percentage,
        "total_questions": at.total_questions,
        "expires_at": _iso(at.expires_at),
        "seconds_left": max(0, int((at.expires_at - now).total_seconds())),
        "answers": _loads(at.answers_json, {}),
        "violations": at.violations or 0,
        "max_violations": MAX_VIOLATIONS,
        "questions": [{"key": q["key"], "text": q["text"], "options": q["options"], "skill": q.get("skill")}
                      for q in paper],
    }


def start_attempt(db, a: JobAssessment, job_id: int, student_id: int) -> dict:
    """Start a new attempt, or return the one already running (refresh / second tab)."""
    # Lock the test row so two clicks at the same moment can't start two attempts.
    db.query(JobAssessment).filter(JobAssessment.assessment_id == a.assessment_id).with_for_update().first()
    attempts = db.query(AssessmentAttempt).filter(AssessmentAttempt.assessment_id == a.assessment_id,
                                                  AssessmentAttempt.student_id == student_id).all()
    if finish_expired(db, attempts):
        db.flush()
    running = next((x for x in attempts if x.status == "in_progress"), None)
    if running:
        return _public_paper(running)

    questions = db.query(AssessmentQuestion).filter(AssessmentQuestion.assessment_id == a.assessment_id).all()
    state = student_state(a, len(questions), attempts, can_take=True)
    if state["status"] == "passed":
        raise AssessmentError(409, "You have already passed this test. You can apply now.")
    if not state["can_start"]:
        if state["status"] == "waiting":
            raise AssessmentError(429, f"You can retake the test after {state['retake_wait_hours']} hours.")
        raise AssessmentError(403, state["reason"] or "You can't take this test now.")

    picked = random.sample(questions, min(a.questions_per_attempt or len(questions), len(questions)))
    paper = []
    for n, q in enumerate(picked, start=1):
        options = _loads(q.options_json, [])
        order = list(range(len(options)))
        random.shuffle(order)
        paper.append({
            "key": f"q{n}",
            "question_id": q.question_id,
            "text": q.question_text,
            "options": [options[i] for i in order],
            "answer": order.index(q.correct_index),     # position of the right option after shuffling
            "skill": q.skill,
        })
    now = utcnow().replace(microsecond=0)
    at = AssessmentAttempt(
        assessment_id=a.assessment_id, job_id=job_id, student_id=student_id,
        attempt_no=len(attempts) + 1, status="in_progress",
        started_at=now, expires_at=now + timedelta(minutes=a.time_limit_minutes),
        pass_percentage=a.pass_percentage, total_questions=len(paper),
        paper_json=json.dumps(paper, ensure_ascii=False), answers_json="{}",
    )
    db.add(at)
    db.flush()
    return _public_paper(at)


def _clean_answers(at: AssessmentAttempt, answers: dict) -> dict:
    paper = {q["key"]: len(q["options"]) for q in _loads(at.paper_json, [])}
    out = {}
    for key, value in (answers or {}).items():
        if key in paper and isinstance(value, int) and not isinstance(value, bool) and 0 <= value < paper[key]:
            out[key] = value
    return out


def _record_violations(at: AssessmentAttempt, violations):
    if violations is not None:
        at.violations = max(at.violations or 0, min(int(violations), 1000))   # never goes down


def save_answers(at: AssessmentAttempt, answers: dict, violations=None) -> dict:
    """Auto-save while the student answers (so a refresh or closed tab loses nothing)."""
    if at.status != "in_progress":
        raise AssessmentError(409, "This attempt is already submitted.")
    if utcnow() > at.expires_at + timedelta(seconds=GRACE_SECONDS):
        raise AssessmentError(410, "Time is up for this attempt.")
    _record_violations(at, violations)
    clean = _clean_answers(at, answers)
    at.answers_json = json.dumps(clean)
    return {"saved": len(clean), "seconds_left": max(0, int((at.expires_at - utcnow()).total_seconds()))}


def submit_attempt(at: AssessmentAttempt, answers: dict, violations=None, reason=None) -> dict:
    if at.status != "in_progress":
        return attempt_result(at)              # already marked (double click / auto-submit)
    _record_violations(at, violations)
    now = utcnow()
    if now > at.expires_at + timedelta(seconds=GRACE_SECONDS):
        # Late: only the answers that were auto-saved in time count.
        _grade(at, _loads(at.answers_json, {}), auto=True, when=at.expires_at)
    else:
        _grade(at, _clean_answers(at, answers), auto=now > at.expires_at, when=min(now, at.expires_at),
               reason="violations" if reason == "violations" or (at.violations or 0) >= MAX_VIOLATIONS else None)
    return attempt_result(at)


# =====================================================================
# Admin side: results
# =====================================================================

def admin_results(db, a: JobAssessment, students: dict) -> dict:
    attempts = db.query(AssessmentAttempt).filter(AssessmentAttempt.assessment_id == a.assessment_id).order_by(
        AssessmentAttempt.attempt_id.desc()).all()
    if finish_expired(db, attempts):
        db.commit()
    done = [x for x in attempts if x.status != "in_progress"]
    passed_students = {x.student_id for x in done if x.status == "passed"}
    return {
        "summary": {
            "attempts": len(done),
            "in_progress": sum(1 for x in attempts if x.status == "in_progress"),
            "students": len({x.student_id for x in attempts}),
            "passed_students": len(passed_students),
            "pass_rate": round(100 * len(passed_students) / len({x.student_id for x in done})) if done else 0,
            "average_score": round(sum(x.score_percentage or 0 for x in done) / len(done)) if done else 0,
        },
        "attempts": [
            {**attempt_result(x), "student_id": x.student_id,
             "student_name": students.get(x.student_id, {}).get("name", f"Student #{x.student_id}"),
             "student_email": students.get(x.student_id, {}).get("email")}
            for x in attempts[:100]
        ],
    }

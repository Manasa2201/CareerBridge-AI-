"""
CareerBridge AI - AI Career Assistant.

A chat assistant students can ask their doubts (career, skills, programming,
interviews, resume). It runs on a local LLM through Ollama (llama3.2:3b by
default), so it is free, private and works offline. Replies are streamed
word by word, and every answer is personalised with the student's own data
(target role, skill gaps, roadmap, resume score).

.env options
------------
OLLAMA_URL=http://localhost:11434/api/chat
OLLAMA_MODEL=llama3.2:3b
ASSISTANT_MAX_TOKENS=500      # longest answer (words ~ tokens * 0.75)
"""
import json
import os
import re
import threading

import requests
from dotenv import load_dotenv

load_dotenv()

OLLAMA_CHAT_URL = os.getenv("OLLAMA_URL", "http://localhost:11434/api/chat")
OLLAMA_BASE = OLLAMA_CHAT_URL.rsplit("/api/", 1)[0]
MODEL = os.getenv("OLLAMA_MODEL", "llama3.2:3b")
MAX_TOKENS = int(os.getenv("ASSISTANT_MAX_TOKENS", "500"))
HISTORY_MESSAGES = 10            # earlier turns sent with each question (keeps answers fast)

# The laptop CPU can only generate one answer at a time without slowing to a crawl.
_generation_slot = threading.BoundedSemaphore(1)


class AssistantUnavailable(Exception):
    """Ollama is not running or the model is not installed."""


class AssistantBusy(Exception):
    """Another answer is being generated right now."""


# ---------------------------------------------------------------------
# Availability
# ---------------------------------------------------------------------

def status() -> dict:
    try:
        r = requests.get(f"{OLLAMA_BASE}/api/tags", timeout=2)
        r.raise_for_status()
        names = [m.get("name", "") for m in r.json().get("models", [])]
    except Exception:
        return {"available": False, "model": MODEL,
                "reason": "The AI engine (Ollama) is not running. Start it with: ollama serve"}
    if not any(n == MODEL or n.split(":")[0] == MODEL.split(":")[0] for n in names):
        return {"available": False, "model": MODEL,
                "reason": f"The AI model is not installed. Run: ollama pull {MODEL}"}
    return {"available": True, "model": MODEL, "reason": None}


def warm_up_in_background():
    """Load the model into memory at server start so the first answer is quick."""
    def _warm():
        try:
            requests.post(OLLAMA_CHAT_URL, json={
                "model": MODEL, "stream": False, "keep_alive": "30m",
                "messages": [{"role": "user", "content": "hi"}], "options": {"num_predict": 1},
            }, timeout=(2, 120))
        except Exception:
            pass
    threading.Thread(target=_warm, name="assistant-warmup", daemon=True).start()


# ---------------------------------------------------------------------
# Prompt
# ---------------------------------------------------------------------

def build_system_prompt(ctx: dict) -> str:
    """Instructions + the student's own data, so answers are personal and on-topic."""
    lines = [
        "You are CareerBridge Assistant, a friendly and practical career mentor inside the CareerBridge AI "
        "placement portal for college students in India.",
        "Help with: career guidance, choosing roles, learning plans, programming and computer-science doubts, "
        "projects, internships, interview preparation (technical and HR), resumes and placement process.",
        "Style: clear, encouraging, practical. Prefer short paragraphs and bullet points. Give concrete steps, "
        "examples or small code snippets when useful. Keep answers under about 200 words unless the student "
        "asks for more detail.",
        "Use the student's profile below to personalise advice (mention their target role, gaps or roadmap "
        "when relevant). Never invent facts about the student that are not in the profile.",
        "If you are not sure about something, say so.",
        "NEVER list job openings, vacancies, internships that are open, companies that are hiring, job links, "
        "recruitment drives or company-specific salaries - only the placement cell shares job information. "
        "If the student asks for any of these, tell them to open the Job Opportunities page in the portal, "
        "where the placement cell posts verified openings, and offer to help them prepare instead.",
        "If a question is unrelated to studies or careers, answer briefly and politely steer back. Refuse "
        "anything harmful, unethical or cheating-related (for example writing exam answers to submit as their own).",
        "",
        "STUDENT PROFILE:",
    ]
    def add(label, value):
        if value not in (None, "", []):
            lines.append(f"- {label}: {value}")

    add("Name", ctx.get("name"))
    add("Degree", ctx.get("degree"))
    add("College", ctx.get("college"))
    add("Graduation year", ctx.get("graduation_year"))
    add("Resume uploaded", "yes" if ctx.get("has_resume") else "no")
    add("ATS resume score (out of 100)", ctx.get("resume_score"))
    add("Skills", ", ".join(ctx.get("skills", [])[:25]))
    add("Skills currently learning", ", ".join(ctx.get("learning", [])))
    add("Target role", ctx.get("target_role"))
    if ctx.get("target_role"):
        add("Match with target role (%)", ctx.get("match_percentage"))
        add("Missing core skills for target role", ", ".join(ctx.get("missing_core", [])))
        add("Missing bonus skills", ", ".join(ctx.get("missing_bonus", [])[:6]))
    add("Current roadmap step", ctx.get("current_skill"))
    add("Projected Job Ready date", ctx.get("job_ready_date"))
    add("Job applications sent", ctx.get("applications"))
    add("Top resume improvement suggestion", ctx.get("top_suggestion"))
    return "\n".join(lines)


# ---------------------------------------------------------------------
# Job information is for the admin only
# ---------------------------------------------------------------------
# Students must not get job openings, hiring companies or job links from the AI: only the placement
# cell (admin portal -> AI Job Assistant / Job Postings) shares job information, through the
# Job Opportunities page. These checks run BEFORE the AI, so the AI is never asked.
# Career help is still allowed: "how to prepare for a data analyst job interview", "which job role suits me".

_CITIES = (r"hyderabad|bengaluru|bangalore|chennai|mumbai|pune|delhi|new delhi|noida|gurugram|gurgaon|kolkata|"
           r"ahmedabad|kochi|coimbatore|visakhapatnam|vizag|vijayawada|guntur|jaipur|indore|chandigarh|india")
_NOT_A_LISTING = r"(?!\s*(roles?|profiles?|titles?|paths?|domains?|fields?|descriptions?|interviews?|ready|readiness|market|skills?))"
_JOB_REQUEST_PATTERNS = [
    # openings, vacancies, job links, drives
    r"\b(openings?|vacanc(y|ies)|job (links?|lists?|listings?|posts?|postings?|alerts?|portals?|sites?|websites?)|"
    r"walk-?ins?|(off[\s-]?)?campus drives?|placement drives?|recruitment drives?|hiring drives?)\b",
    # who / which companies are hiring
    r"\b(compan(y|ies)|startups?|mncs?|firms?|organi[sz]ations?)\b.{0,40}\b(hiring|recruit\w*|offering (jobs?|internships?))\b",
    r"\b(hiring|recruit\w*)\b.{0,40}\b(compan(y|ies)|startups?|mncs?|firms?|freshers?|now|right now|currently)\b",
    r"\bwho('?s| is| are) hiring\b",
    r"\b(is|are)\s+[a-z0-9&.]+(\s+[a-z0-9&.]+){0,3}\s+(hiring|recruiting)\b",   # "is Google hiring?", "are Amazon and TCS recruiting?"
    # jobs/internships somewhere / for someone / to apply
    rf"\b(jobs?|internships?){_NOT_A_LISTING}\b.{{0,30}}\b(available|near me|in ({_CITIES})|for freshers|for me|links?|to apply|apply)\b",
    # "give me / find / suggest some jobs"
    rf"\b(find|search|give|show|share|send|get me|list|suggest|recommend|provide|tell)\b.{{0,25}}\b(jobs?|internships?){_NOT_A_LISTING}\b",
    rf"\b(need|want|looking for|searching for)\s+(a |an |some |any )?(new )?(jobs?|internships?){_NOT_A_LISTING}\b\s*(in|at|near|links?|$|[.!?])",
    # company-specific pay or "where can I apply"
    r"\b(salary|salaries|package|ctc|lpa|stipend)\b.{0,25}\b(at|in|of|by)\s+(?!a\b|an\b|the\b|india\b)[a-z]+",
    r"\bwhere (can|should|do) i apply\b",
]
_JOB_REQUEST_RE = re.compile("|".join(f"(?:{p})" for p in _JOB_REQUEST_PATTERNS), re.I)

JOB_REQUEST_REPLY = (
    "I can't share job openings, hiring companies or job links here - job information comes only from your "
    "**placement cell**, so every opening you see is verified.\n\n"
    "👉 Open **Job Opportunities** in the sidebar to see the jobs and internships your placement cell has posted, "
    "check your match % and apply in one click.\n\n"
    "I can still help you get ready for them:\n"
    "- improve your resume for a role\n"
    "- close the skill gaps for your target role\n"
    "- prepare for technical and HR interviews\n\n"
    "What would you like to work on?"
)


def is_job_request(question: str) -> bool:
    """True when the student asks for job openings / hiring companies / job links (admin-only information)."""
    return bool(_JOB_REQUEST_RE.search(" ".join((question or "").lower().split())))


# ---------------------------------------------------------------------
# Streaming reply
# ---------------------------------------------------------------------

def stream_reply(system_prompt: str, history: list, stop_event: threading.Event = None):
    """
    Yield the answer piece by piece.
    history = [{"role": "user"|"assistant", "content": "..."}, ...] ending with the new question.
    stop_event: set it (e.g. when the student presses Stop) and generation ends at the next word,
    closing the connection so Ollama stops working too.
    """
    # Job openings are admin-only: answer with the fixed message and never ask the AI.
    if history and history[-1].get("role") == "user" and is_job_request(history[-1].get("content", "")):
        for word in re.findall(r"\S+\s*", JOB_REQUEST_REPLY):   # word by word, like a normal answer
            if stop_event is not None and stop_event.is_set():
                return
            yield word
        return
    if not _generation_slot.acquire(blocking=False):
        raise AssistantBusy()
    try:
        payload = {
            "model": MODEL,
            "stream": True,
            "keep_alive": "30m",
            "messages": [{"role": "system", "content": system_prompt}] + history[-HISTORY_MESSAGES:],
            "options": {"temperature": 0.5, "num_predict": MAX_TOKENS, "num_ctx": 4096},
        }
        try:
            resp = requests.post(OLLAMA_CHAT_URL, json=payload, stream=True, timeout=(3, 180))
            resp.raise_for_status()
        except requests.RequestException as exc:
            raise AssistantUnavailable(str(exc)) from exc
        with resp:
            for line in resp.iter_lines():
                if stop_event is not None and stop_event.is_set():
                    break
                if not line:
                    continue
                data = json.loads(line)
                piece = data.get("message", {}).get("content", "")
                if piece:
                    yield piece
                if data.get("done"):
                    break
    finally:
        _generation_slot.release()


def make_title(first_question: str) -> str:
    """Conversation title from the first question (no extra AI call needed)."""
    text = " ".join(first_question.split())
    return text if len(text) <= 60 else text[:57].rsplit(" ", 1)[0] + "…"

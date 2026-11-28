"""
CareerBridge AI - Resume analysis service.

The resume parser (resume_parser.py) produces the full report instantly and
deterministically from the resume text. Ollama is optional: when enabled in
.env it only rewrites the short executive summary in natural language, under a
strict time limit, so a slow or offline model can never block or corrupt the
report.

.env options
------------
RESUME_AI_ENABLED=false        # true to let Ollama polish the summary
OLLAMA_URL=http://localhost:11434/api/chat
OLLAMA_MODEL=llama3.2:3b
RESUME_AI_TIMEOUT=25           # seconds; the parser result is used if exceeded

(The previous LLM-first implementation is kept in legacy/ai_service_v1.py.)
"""

import json
import os
import re
from datetime import datetime, timezone

import requests
from dotenv import load_dotenv

from resume_parser import ANALYSIS_VERSION, analyze_resume_text

load_dotenv()

OLLAMA_URL = os.getenv("OLLAMA_URL", "http://localhost:11434/api/chat")
MODEL_NAME = os.getenv("OLLAMA_MODEL", "llama3.2:3b")
AI_ENABLED = os.getenv("RESUME_AI_ENABLED", "false").strip().lower() in ("1", "true", "yes", "on")
AI_TIMEOUT = float(os.getenv("RESUME_AI_TIMEOUT", "25"))


def extract_json_from_ai_text(text: str) -> dict:
    """Parse JSON from an LLM reply, tolerating code fences and trailing commas."""
    if not text or not text.strip():
        raise ValueError("Empty AI response text")
    cleaned = re.sub(r"```(?:json)?\s*", "", text, flags=re.I)
    cleaned = re.sub(r"```\s*$", "", cleaned).strip()
    match = re.search(r"\{.*\}", cleaned, re.DOTALL)
    if match:
        cleaned = match.group(0)
    cleaned = re.sub(r",(\s*[\]}])", r"\1", cleaned)
    return json.loads(cleaned)


def _ai_polish_summary(report: dict) -> str:
    """Ask the local LLM for a 2-3 sentence summary using ONLY parsed facts."""
    data = report["resume_data"]
    facts = {
        "name": data["personal_information"]["full_name"],
        "education": report["education"][:2],
        "experience": report["experience"][:3],
        "projects": report["projects"][:4],
        "skills": report["technical_skills"][:15],
        "best_fit_roles": report["suitable_job_roles"][:2],
    }
    prompt = (
        "Write a 2-3 sentence professional resume summary in third person using ONLY these "
        "facts. Do not add any company, skill, number or claim that is not listed.\n"
        f"FACTS: {json.dumps(facts, ensure_ascii=False)}\n"
        'Reply as JSON: {"summary": "..."}'
    )
    payload = {
        "model": MODEL_NAME,
        "messages": [{"role": "user", "content": prompt}],
        "stream": False,
        "format": "json",
        "keep_alive": "10m",
        "options": {"num_predict": 160, "temperature": 0.2},
    }
    response = requests.post(OLLAMA_URL, json=payload, timeout=(3, AI_TIMEOUT))
    response.raise_for_status()
    summary = extract_json_from_ai_text(response.json()["message"]["content"]).get("summary", "")
    return summary.strip() if isinstance(summary, str) else ""


def analyze_resume(resume_text):
    """Analyze resume text and return the full report (never raises for bad input)."""
    if not resume_text or not resume_text.strip():
        return {"error": "No readable text was extracted from this resume."}

    try:
        report = analyze_resume_text(resume_text)
    except Exception as exc:  # defensive: a parser bug must not crash the endpoint
        print(f"[CareerBridgeAI] Resume parser failed: {exc!r}")
        return {"error": "We could not analyze this resume. Please check the PDF and try again."}

    if AI_ENABLED:
        try:
            polished = _ai_polish_summary(report)
            if polished:
                report["summary"] = polished
                report["analysis_engine"] = f"CareerBridge Resume Parser + {MODEL_NAME}"
        except Exception as exc:
            print(f"[CareerBridgeAI] AI summary skipped ({exc.__class__.__name__}); using parser summary.")

    report["analyzed_at"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
    return report


def is_current_analysis(analysis) -> bool:
    """True when a saved analysis was produced by the current parser version."""
    return isinstance(analysis, dict) and analysis.get("analysis_version") == ANALYSIS_VERSION

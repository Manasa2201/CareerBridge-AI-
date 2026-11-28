"""
AI Job Search for the admin portal (finds REAL openings on the internet).

How it works:
  1. UNDERSTAND - the admin types a request in plain English, e.g.
     "React internships in Hyderabad posted this week". The local AI (Ollama)
     turns it into search filters: keywords, location, job type, remote, days.
     If the AI is not running, simple rules do the same job.
  2. SEARCH     - the filters are sent to real job APIs at the same time:
        JSearch  - Google for Jobs (has listings from LinkedIn, Naukri, Indeed,
                   Glassdoor and company career pages). Needs a free key.
        Adzuna   - Indian job board aggregator. Needs a free key.
        Remotive, Arbeitnow, RemoteOK - free public APIs (remote / global jobs).
  3. CLEAN      - every result is converted to the same shape, HTML is removed,
                  duplicates are merged, skills are detected with the same skill
                  scanner the resume analyzer uses, and only http(s) links are kept.

The AI never invents jobs - it only understands the request. Every job and every
link comes from a real job API.

LinkedIn and Superset are not called directly: LinkedIn forbids scraping and
Superset has no public API. LinkedIn jobs still appear through Google for Jobs.
"""

import hashlib
import html
import json
import os
import re
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from urllib.parse import urlparse

import requests
from dotenv import load_dotenv

import india_jobs_service
import llm_service
from resume_parser import scan_skills

load_dotenv()

TIMEOUT = 12                 # seconds per job API
CACHE_SECONDS = 600          # same search within 10 minutes is served from memory
MAX_RESULTS = 60
USER_AGENT = "CareerBridgeAI-PlacementPortal/1.0"

OLLAMA_CHAT_URL = os.getenv("OLLAMA_URL", "http://localhost:11434/api/chat")
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "llama3.2:3b")

_cache = {}

GENERIC_WORDS = {
    "developer", "developers", "engineer", "engineers", "engineering", "software", "senior", "junior", "sr", "jr",
    "trainee", "associate", "specialist", "professional", "executive", "programmer", "lead", "staff", "it", "tech",
}

INDIAN_CITIES = [
    "Hyderabad", "Bengaluru", "Bangalore", "Chennai", "Mumbai", "Pune", "Delhi", "New Delhi", "Noida",
    "Gurugram", "Gurgaon", "Kolkata", "Ahmedabad", "Kochi", "Coimbatore", "Visakhapatnam", "Vizag",
    "Vijayawada", "Guntur", "Jaipur", "Indore", "Chandigarh", "Thiruvananthapuram", "Mysuru", "Mysore",
    "Nagpur", "Bhubaneswar", "Lucknow", "Warangal", "Tirupati", "Madurai", "Mangaluru", "Ongole",
]
COUNTRIES = ["India", "USA", "United States", "UK", "United Kingdom", "Germany", "Canada", "Singapore", "Remote"]
CITY_ALIASES = {"bangalore": "Bengaluru", "gurgaon": "Gurugram", "vizag": "Visakhapatnam", "mysore": "Mysuru"}

STOP_WORDS = {
    "find", "search", "show", "get", "me", "for", "jobs", "job", "openings", "opening", "roles", "role",
    "positions", "position", "vacancies", "vacancy", "in", "at", "near", "the", "a", "an", "and", "or", "with",
    "of", "to", "please", "pls", "latest", "new", "recent", "real", "any", "some", "all", "which", "are",
    "posted", "this", "last", "past", "week", "month", "today", "days", "day", "internship", "internships",
    "intern", "interns", "full", "time", "fulltime", "full-time", "remote", "wfh", "work", "from", "home",
    "hybrid", "onsite", "on-site", "fresher", "freshers", "students", "student", "graduates", "entry", "level",
    "india", "on", "linkedin", "google", "naukri", "superset", "indeed", "that", "can", "apply", "hiring",
    "companies", "company", "good", "best", "top", "2025", "2026", "2027", "batch",
    # chat words ("hi, can you give me links for...", "now only internships", "show remote ones")
    "hi", "hello", "hey", "thanks", "thank", "you", "ok", "okay", "i", "we", "us", "our", "my", "need", "want",
    "looking", "look", "give", "list", "links", "link", "suggest", "could", "would", "like", "there", "what",
    "about", "how", "is", "do", "only", "now", "ones", "one", "same", "instead", "also", "more", "just", "them",
    "those", "these", "it", "be", "will", "should", "around", "located", "based", "opportunities", "opportunity",
    "available", "openings?", "where", "help", "tell", "send", "provide", "kindly", "sir", "madam", "any",
    "graduate", "genuine", "verified", "actual", "legit", "who", "plz", "juniors",
    # friendly words people add in chat ("in india i need boss")
    "boss", "bro", "bhai", "anna", "akka", "yaar", "dear", "guys", "plss", "pls.", "ji", "mam", "maam",
}

# Words that mean the same thing when matching a job title / skills.
SYNONYMS = {
    "ai": ["ai", "artificial intelligence", "generative ai", "genai", "llm", "llms", "machine learning"],
    "agentic": ["agentic", "ai agent", "ai agents", "autonomous agents", "multi-agent", "langchain", "langgraph",
                "crewai", "autogen"],
    "genai": ["genai", "generative ai", "llm", "llms"],
    "ml": ["ml", "machine learning"],
    "frontend": ["frontend", "front-end", "front end"],
    "backend": ["backend", "back-end", "back end"],
    "fullstack": ["fullstack", "full-stack", "full stack"],
    "node": ["node", "node.js", "nodejs"],
    "js": ["js", "javascript"],
    "ui": ["ui", "user interface"],
    "ux": ["ux", "user experience"],
    "qa": ["qa", "quality assurance", "testing", "tester"],
}
# Used for fresher searches: senior titles and "3+ years" jobs are not for freshers.
SENIOR_TITLE = re.compile(r"\b(senior|sr\.?|lead|principal|staff|head|director|manager|architect|vp|"
                          r"vice president|chief|cto|ceo|cfo|expert|ii|iii)\b", re.I)
MANY_YEARS = re.compile(r"\b([3-9]|1[0-9])\s*\+?\s*(?:-|to)?\s*\d*\s*\+?\s*(years|yrs)\b", re.I)
ENTRY_TITLE = re.compile(r"\b(junior|jr\.?|graduate|grad|trainee|entry|fresher|freshers|intern|internship|"
                         r"associate|apprentice|werkstudent|praktikum|working student|new grad|student)\b", re.I)
JOB_WORDS = re.compile(r"\b(jobs?|openings?|internships?|interns?|roles?|positions?|vacanc(y|ies)|hiring|"
                       r"opportunit(y|ies)|careers?)\b", re.I)


# =====================================================================
# Which sources are switched on
# =====================================================================

def configured_sources() -> list:
    jsearch = bool(os.getenv("JSEARCH_API_KEY"))
    adzuna = bool(os.getenv("ADZUNA_APP_ID") and os.getenv("ADZUNA_APP_KEY"))
    return [
        {"id": "india_companies",
         "name": "Indian company career pages (Razorpay, Paytm, Bosch, Groww, Meesho…)",
         "enabled": True, "needs_key": False,
         "covers": f"India · {india_jobs_service.company_count()} companies' official job boards"},
        {"id": "google_ai", "name": "Google Search via Gemini AI (LinkedIn, Naukri, career pages…)",
         "enabled": llm_service.google_search_available(), "needs_key": True,
         "covers": "India & worldwide · live Google results",
         "setup": (llm_service.SEARCH_BLOCKED_MESSAGE if llm_service.gemini_enabled() else
                   "Free key from aistudio.google.com → Get API key. Add GEMINI_API_KEY=... to backend/.env")},
        {"id": "jsearch", "name": "Google for Jobs (LinkedIn, Naukri, Indeed…)", "enabled": jsearch,
         "needs_key": True, "covers": "India & worldwide · all job types",
         "setup": "Free key from rapidapi.com → JSearch. Add JSEARCH_API_KEY=... to backend/.env"},
        {"id": "adzuna", "name": "Adzuna India", "enabled": adzuna, "needs_key": True,
         "covers": "India · all job types",
         "setup": "Free key from developer.adzuna.com. Add ADZUNA_APP_ID=... and ADZUNA_APP_KEY=... to backend/.env"},
        {"id": "remotive", "name": "Remotive", "enabled": True, "needs_key": False, "covers": "Remote · worldwide"},
        {"id": "arbeitnow", "name": "Arbeitnow", "enabled": True, "needs_key": False, "covers": "Europe & remote"},
        {"id": "remoteok", "name": "Remote OK", "enabled": True, "needs_key": False, "covers": "Remote · worldwide"},
    ]


# =====================================================================
# STEP 1: UNDERSTAND THE REQUEST
# =====================================================================

def _rule_parse(text: str) -> dict:
    low = " " + text.lower() + " "
    job_type = None
    if re.search(r"\bintern(ship)?s?\b", low):
        job_type = "Internship"
    elif re.search(r"\bfull[\s-]?time\b|\bpermanent\b", low):
        job_type = "Full-time"
    # "Fresher" is an experience level, not a job type (freshers can take jobs or internships).
    experience = "fresher" if re.search(
        r"\bfreshers?\b|\bentry[\s-]?level\b|\bgraduates?\b|\bjuniors?\b|\bno experience\b|\b0\s*-\s*[12] ?y|"
        r"\bstudents?\b|\bcampus\b|\bbeginners?\b|\bnew grads?\b", low) else None
    remote = bool(re.search(r"\bremote\b|\bwfh\b|work from home", low))

    location = None
    for place in INDIAN_CITIES + COUNTRIES:
        if re.search(rf"\b{re.escape(place.lower())}\b", low) and place != "Remote":
            location = CITY_ALIASES.get(place.lower(), place)
            break

    days = None
    if re.search(r"\btoday\b|\b24 ?h", low):
        days = 1
    elif re.search(r"\b(this|last|past) week\b|\b7 days\b", low):
        days = 7
    elif re.search(r"\b(this|last|past) month\b|\b30 days\b", low):
        days = 30
    m = re.search(r"\b(last|past)\s+(\d{1,2})\s+days?\b", low)
    if m:
        days = int(m.group(2))

    words = [w.strip("./-") for w in re.findall(r"[a-zA-Z][a-zA-Z0-9+#./-]*", re.sub(r"\.{2,}", " ", text))]
    place_words = {w.lower() for p in INDIAN_CITIES + COUNTRIES for w in p.split()}
    keywords = [w for w in words if w.lower() not in STOP_WORDS and w.lower() not in place_words]
    return {
        "keywords": " ".join(keywords[:6]).strip(),
        "location": location,
        "job_type": job_type,
        "remote": remote,
        "posted_within_days": days,
        "experience": experience,
    }


def _ai_parse(text: str):
    """Ask the local AI to turn the request into filters. Returns None if it isn't available."""
    prompt = (
        "Extract job search filters from the request. Reply with JSON only, keys: "
        '"keywords" (job title or skills, short, no location), "location" (city or country or null), '
        '"job_type" ("Internship" or "Full-time" or null), "remote" (true/false), '
        '"posted_within_days" (number or null).\n'
        f"Request: {text}"
    )
    data, provider = llm_service.ask_json(prompt, max_tokens=150)   # Google Gemini, else local Ollama
    if data:
        data["_provider"] = provider
    return data


def _has_filter(rules):
    return any(rules.get(k) for k in ("location", "job_type", "remote", "posted_within_days", "experience"))


def understand_query(text: str, use_ai: bool = True, previous: dict = None) -> dict:
    rules = _rule_parse(text)
    parsed, understood_by = dict(rules), "rules"
    parsed["generic"] = False
    had_search = bool(previous and (previous.get("keywords") or previous.get("generic")))
    # A follow-up in the chat ("only internships", "now in Pune") changes a filter but names no new role:
    # keep the last search and change only what the admin mentioned. No AI call needed.
    if not rules["keywords"] and had_search and _has_filter(rules):
        parsed["keywords"] = str(previous.get("keywords") or "")[:80]
        parsed["generic"] = bool(previous.get("generic"))
        for key in ("location", "job_type", "posted_within_days", "experience"):
            if not parsed[key] and previous.get(key):
                parsed[key] = previous[key]
        parsed["remote"] = rules["remote"] or bool(previous.get("remote") and not rules["location"])
        parsed["understood_by"] = "follow_up"
        return parsed
    ai = _ai_parse(text) if use_ai and rules["keywords"] else None
    if ai:
        understood_by = "ai"
        parsed["ai_provider"] = ai.get("_provider")
        place_words = {w.lower() for p in INDIAN_CITIES + COUNTRIES for w in p.split()}
        kw = " ".join(w for w in re.findall(r"[a-zA-Z][a-zA-Z0-9+#./-]*", str(ai.get("keywords") or ""))
                      if w.lower() not in STOP_WORDS and w.lower() not in place_words)
        if 1 < len(kw) <= 80:
            parsed["keywords"] = kw
        loc = ai.get("location")
        if isinstance(loc, str) and 1 < len(loc) <= 60 and loc.lower() not in ("null", "none", "remote", "any"):
            parsed["location"] = CITY_ALIASES.get(loc.strip().lower(), loc.strip().title())
        # Job type, remote and date filters come only from words the admin really typed
        # (a small AI model sometimes adds filters nobody asked for, which hides good jobs).
        if rules["location"]:
            parsed["location"] = rules["location"]
    # "Jobs for freshers" with no role named: search entry-level jobs in every field.
    if not parsed["keywords"] and (_has_filter(rules) or JOB_WORDS.search(text)):
        parsed["generic"] = True
        if not parsed["experience"] and not parsed["job_type"]:
            parsed["experience"] = "fresher"
    parsed["understood_by"] = understood_by
    return parsed


# =====================================================================
# STEP 2: CALL THE JOB APIs
# =====================================================================

def _plain(text, limit=None):
    if not text:
        return ""
    text = str(text)
    if "Ã" in text or "â€" in text:                 # fix double-encoded UTF-8 (RemoteOK)
        try:
            text = text.encode("latin-1").decode("utf-8")
        except (UnicodeEncodeError, UnicodeDecodeError):
            pass
    text = re.sub(r"<(br|/p|/li|/h\d)\s*/?>", "\n", text, flags=re.I)
    text = re.sub(r"<li[^>]*>", "\n• ", text, flags=re.I)
    text = html.unescape(re.sub(r"<[^>]+>", " ", text))
    text = re.sub(r"[ \t\xa0]+", " ", text)
    text = re.sub(r"\n\s*\n+", "\n\n", text).strip()
    return text[:limit].rstrip() + "…" if limit and len(text) > limit else text


def _safe_url(url):
    url = (url or "").strip()
    return url if re.match(r"^https?://[^\s\"'<>]+$", url) else None


def _iso(value):
    if value in (None, ""):
        return None
    try:
        if isinstance(value, (int, float)):
            return datetime.fromtimestamp(value, tz=timezone.utc).isoformat()
        return datetime.fromisoformat(str(value).replace("Z", "+00:00")).isoformat()
    except (ValueError, OSError):
        return None


def _job(source, publisher, title, company, location, remote, job_type, salary, posted, description, url):
    title = " ".join(_plain(title).split())[:150]
    company = " ".join(_plain(company).split())[:150] or "Company not listed"
    location = " ".join(_plain(location).split())
    desc = _plain(description)
    t = (job_type or "").lower()
    if "intern" in t or re.search(r"\bintern(ship)?\b", title.lower()):
        jtype = "Internship"
    elif any(x in t for x in ("full", "permanent", "regular")) or not t:
        jtype = "Full-time"
    else:
        jtype = (job_type or "").replace("_", " ").title()[:20]
    skills = scan_skills(f"{title}\n{desc[:3000]}")
    return {
        "id": hashlib.sha1(f"{source}|{url}|{title}|{company}".encode()).hexdigest()[:16],
        "source": source,
        "publisher": publisher,
        "title": title,
        "company": company,
        "location": location[:100] or ("Remote" if remote else "Not specified"),
        "work_mode": "Remote" if remote else "On-site",
        "job_type": jtype,
        "salary": _plain(salary)[:60] or None,
        "posted_at": _iso(posted),
        "snippet": desc[:420] + ("…" if len(desc) > 420 else ""),
        "description": desc[:4800],
        "skills": skills[:15],
        "apply_url": _safe_url(url),
    }


def _get(url, **kw):
    headers = {"User-Agent": USER_AGENT, "Accept": "application/json", **kw.pop("headers", {})}
    r = requests.get(url, headers=headers, timeout=TIMEOUT, **kw)
    if r.status_code in (401, 403):
        raise RuntimeError("API key rejected - check the key in backend/.env")
    if r.status_code == 429:
        raise RuntimeError("Free monthly limit reached for this API")
    r.raise_for_status()
    return r.json()


def _search_jsearch(q):
    query = (q["keywords"] or ("fresher" if q.get("experience") else "graduate")) + (" internship" if q["job_type"] == "Internship" and "intern" not in q["keywords"].lower() else "")
    query += f" in {q['location']}" if q["location"] else (" in India" if not q["remote"] else "")
    params = {"query": query, "page": 1, "num_pages": 2}
    if q["remote"]:
        params["work_from_home"] = "true"
    days = q["posted_within_days"]
    if days:
        params["date_posted"] = "today" if days <= 1 else "3days" if days <= 3 else "week" if days <= 7 else "month"
    if q["job_type"] == "Internship":
        params["employment_types"] = "INTERN"
    elif q["job_type"] == "Full-time":
        params["employment_types"] = "FULLTIME"
    data = _get("https://jsearch.p.rapidapi.com/search", params=params, headers={
        "X-RapidAPI-Key": os.getenv("JSEARCH_API_KEY"), "X-RapidAPI-Host": "jsearch.p.rapidapi.com"})
    out = []
    for j in data.get("data") or []:
        loc = ", ".join(x for x in [j.get("job_city"), j.get("job_state"), j.get("job_country")] if x)
        lo, hi = j.get("job_min_salary"), j.get("job_max_salary")
        salary = None
        if lo or hi:
            period = (j.get("job_salary_period") or "").lower()
            salary = f"{j.get('job_salary_currency') or ''} {lo or ''}{'–' if lo and hi else ''}{hi or ''}{(' / ' + period) if period else ''}".strip()
        out.append(_job("jsearch", j.get("job_publisher") or "Google for Jobs", j.get("job_title"), j.get("employer_name"),
                        loc, j.get("job_is_remote"), j.get("job_employment_type"), salary,
                        j.get("job_posted_at_datetime_utc"), j.get("job_description"),
                        j.get("job_apply_link") or j.get("job_google_link")))
    return out


def _search_adzuna(q):
    what = (q["keywords"] or "graduate") + (" intern" if q["job_type"] == "Internship" and "intern" not in q["keywords"].lower() else "")
    params = {"app_id": os.getenv("ADZUNA_APP_ID"), "app_key": os.getenv("ADZUNA_APP_KEY"),
              "what": what, "results_per_page": 30, "sort_by": "date", "content-type": "application/json"}
    if q["location"] and q["location"].lower() != "india":
        params["where"] = q["location"]
    if q["posted_within_days"]:
        params["max_days_old"] = q["posted_within_days"]
    if q["job_type"] == "Full-time":
        params["full_time"] = 1
    data = _get("https://api.adzuna.com/v1/api/jobs/in/search/1", params=params)
    out = []
    for j in data.get("results") or []:
        lo, hi = j.get("salary_min"), j.get("salary_max")
        salary = f"₹{int(lo):,}–₹{int(hi):,} / year" if lo and hi and lo != hi else (f"₹{int(lo or hi):,} / year" if lo or hi else None)
        out.append(_job("adzuna", "Adzuna", j.get("title"), (j.get("company") or {}).get("display_name"),
                        (j.get("location") or {}).get("display_name"), "remote" in (j.get("title") or "").lower(),
                        j.get("contract_time"), salary, j.get("created"), j.get("description"), j.get("redirect_url")))
    return out


def _search_term(q):
    """Word sent to the free job boards (an entry-level search has no role word)."""
    return q["keywords"] or ("intern" if q["job_type"] == "Internship" else "junior")


def _search_remotive(q):
    data = _get("https://remotive.com/api/remote-jobs", params={"search": _search_term(q), "limit": 40})
    return [_job("remotive", "Remotive", j.get("title"), j.get("company_name"),
                 f"Remote · {j.get('candidate_required_location') or 'Worldwide'}", True, j.get("job_type"),
                 j.get("salary"), j.get("publication_date"), j.get("description"), j.get("url"))
            for j in data.get("jobs") or []]


def _maybe_relevant(q, title, description):
    """Quick text check used before the full job is built (saves the slow skill scan)."""
    title = (title or "").lower()
    if q.get("generic"):
        return bool(ENTRY_TITLE.search(title) or re.search(r"fresher|graduate|entry.level|no experience",
                                                           (description or "")[:4000].lower()))
    text = f"{title} {(description or '')[:6000].lower()}"
    words = [w for w in re.findall(r"[a-z0-9+#.]+", q["keywords"].lower())
             if len(w) > 1 and w not in STOP_WORDS and w not in GENERIC_WORDS]
    def present(v):   # short words like "ai" must be whole words ("ai" is inside "email")
        return re.search(rf"(?<![a-z0-9]){re.escape(v)}(?![a-z0-9])", text) if len(v) < 4 else v in text
    return not words or any(present(v) for w in words for v in SYNONYMS.get(w, [w]))


def _search_arbeitnow(q):
    data = _get("https://www.arbeitnow.com/api/job-board-api", params={"search": _search_term(q)})
    return [_job("arbeitnow", "Arbeitnow", j.get("title"), j.get("company_name"), j.get("location"), j.get("remote"),
                 ", ".join(j.get("job_types") or []), None, j.get("created_at"), j.get("description"), j.get("url"))
            for j in data.get("data") or [] if _maybe_relevant(q, j.get("title"), j.get("description"))]


def _search_remoteok(q):
    tag = re.sub(r"[^a-z0-9+#-]", "", _search_term(q).split()[0].lower())
    data = _get("https://remoteok.com/api", params={"tag": tag} if tag else {})
    out = []
    for j in data if isinstance(data, list) else []:
        if not isinstance(j, dict) or not j.get("position"):
            continue
        lo, hi = j.get("salary_min"), j.get("salary_max")
        out.append(_job("remoteok", "Remote OK", j.get("position"), j.get("company"),
                        f"Remote · {j.get('location') or 'Worldwide'}", True, "",
                        f"${lo:,}–${hi:,} / year" if lo and hi else None, j.get("date"), j.get("description"),
                        j.get("url") or j.get("apply_url")))
    return out


INDIA_SOURCES = ("india_companies", "google_ai", "jsearch", "adzuna")

CITY_NAMES = {
    "bengaluru": ["bengaluru", "bangalore"], "gurugram": ["gurugram", "gurgaon"], "mysuru": ["mysuru", "mysore"],
    "new delhi": ["delhi", "new delhi", "ncr"], "delhi": ["delhi", "new delhi", "ncr"],
    "visakhapatnam": ["visakhapatnam", "vizag"], "thiruvananthapuram": ["thiruvananthapuram", "trivandrum"],
    "noida": ["noida", "ncr"],
}
_built_jobs = {}     # url -> finished job (skills are detected once per job)


def _search_india_companies(q):
    """Official company job boards with openings in India (see india_jobs_service.py)."""
    raw = india_jobs_service.cached_jobs()
    raw += india_jobs_service.search_smartrecruiters(q["keywords"] or ("intern" if q["job_type"] == "Internship" else ""))
    place = (q["location"] or "").lower()
    names = CITY_NAMES.get(place, [place])
    if len(_built_jobs) > 8000:
        _built_jobs.clear()
    out = []
    for r in raw:
        if not r["url"]:
            continue
        if place and place != "india" and not any(n in r["location"].lower() for n in names):
            continue
        if q["remote"] and not r["remote"]:
            continue
        if not _maybe_relevant(q, r["title"], r["description"]):
            continue
        job = _built_jobs.get(r["url"])
        if job is None:
            job = _job("india_companies", f"{r['company']} careers", r["title"], r["company"], r["location"],
                       r["remote"], r["job_type"], None, r["posted"], r["description"], r["url"])
            _built_jobs[r["url"]] = job
        out.append(job)
    return out

PUBLISHERS = {
    "linkedin.": "LinkedIn", "naukri.": "Naukri", "indeed.": "Indeed", "glassdoor.": "Glassdoor",
    "internshala.": "Internshala", "foundit.": "Foundit", "wellfound.": "Wellfound", "instahyre.": "Instahyre",
    "shine.com": "Shine", "timesjobs.": "TimesJobs", "cutshort.": "Cutshort", "hirist.": "Hirist", "apna.co": "Apna",
    "unstop.": "Unstop", "freshersworld.": "Freshersworld", "monster": "Monster",
}


def _publisher_for(url, fallback):
    host = (urlparse(url).hostname or "").lower()
    if host.startswith("www."):
        host = host[4:]
    if "vertexaisearch" in host:
        host = (fallback or "").lower()
    for part, name in PUBLISHERS.items():
        if part in host:
            return name
    return host or "Google Search"


def _resolve_link(uri):
    """Google's grounding links are redirect links - follow one hop to show the real job page."""
    if "grounding-api-redirect" not in uri:
        return uri
    try:
        r = requests.get(uri, allow_redirects=False, timeout=6, headers={"User-Agent": USER_AGENT})
        loc = r.headers.get("Location")
        return loc if _safe_url(loc) else uri
    except requests.RequestException:
        return uri


def _search_google_ai(q):
    """Gemini searches Google live. A job is kept only if Google returned a real web page for it."""
    what = [q["keywords"] or "entry-level"]
    if q["job_type"]:
        what.append(q["job_type"].lower())
    if q.get("experience") == "fresher":
        what.append("for freshers (0-2 years experience)")
    where = q["location"] or ("remote" if q["remote"] else "India")
    days = q["posted_within_days"] or 30
    prompt = (
        f"Use Google Search to find up to 12 real job openings that are open now: {' '.join(what)} jobs in {where}, "
        f"posted in the last {days} days. Prefer listings on LinkedIn, Naukri, Indeed, Internshala, Glassdoor, "
        "Foundit, Wellfound and official company career pages. Only list openings you actually found in the "
        "search results - never guess or make one up.\n"
        "Write exactly one line per job in this format and nothing else:\n"
        "JOB: <job title> | <company> | <city or Remote> | <Internship or Full-time> | <experience required> | <salary or ->"
    )
    out = llm_service.gemini_generate(prompt, google_search=True, max_tokens=1500, temperature=0, timeout=45)
    chunks = out["grounding"].get("groundingChunks") or []
    supports = out["grounding"].get("groundingSupports") or []

    found = []
    for line in out["text"].splitlines():
        line = line.strip().lstrip("*-•0123456789. ").strip()
        if not line.upper().startswith("JOB:"):
            continue
        f = [x.strip() for x in line[4:].split("|")]
        if len(f) < 3 or not f[0] or not f[1]:
            continue
        # Which Google results back up this line? No source page = not verified = dropped.
        idx = []
        for sp in supports:
            seg = ((sp.get("segment") or {}).get("text") or "").strip()
            if seg and (seg in line or f[0] in seg):
                idx.extend(sp.get("groundingChunkIndices") or [])
        pages = [chunks[i]["web"] for i in idx if i < len(chunks) and (chunks[i].get("web") or {}).get("uri")]
        if pages:
            found.append((f, pages[0]))

    with ThreadPoolExecutor(max_workers=8) as pool:
        links = list(pool.map(lambda item: _resolve_link(item[1]["uri"]), found))

    jobs = []
    for (f, page), link in zip(found, links):
        title, company, location = f[0], f[1], f[2]
        job_type = f[3] if len(f) > 3 else ""
        exp = f[4] if len(f) > 4 else ""
        salary = f[5] if len(f) > 5 and f[5] not in ("-", "—", "N/A", "Not specified", "Not disclosed") else None
        publisher = _publisher_for(link, page.get("title"))
        desc = f"{title} at {company}, {location}. Experience: {exp or 'not stated'}. Found by Google Search on {publisher}."
        jobs.append(_job("google_ai", publisher, title, company, location, "remote" in location.lower(),
                         job_type, salary, None, desc, link))
    return jobs


PROVIDERS = {
    "india_companies": _search_india_companies, "google_ai": _search_google_ai, "jsearch": _search_jsearch, "adzuna": _search_adzuna, "remotive": _search_remotive,
    "arbeitnow": _search_arbeitnow, "remoteok": _search_remoteok,
}


# =====================================================================
# STEP 3: FILTER, RANK AND SUMMARISE
# =====================================================================

def _relevant(job, q, strict=True):
    """Keep a result only if it really matches the request (strict=False: a close match is enough)."""
    title = job["title"].lower()
    desc = job["description"][:3000].lower()
    fresher = q.get("experience") == "fresher"

    # Fresher searches: no senior titles and no "3+ years of experience" jobs.
    if fresher and (SENIOR_TITLE.search(title) or MANY_YEARS.search(title) or MANY_YEARS.search(desc)
                    or re.search(r"experience level: (mid-senior|senior|director|executive)", desc)):
        return False

    if q.get("generic"):
        # Entry-level search in any field: the title (or the text) must say it is for juniors / graduates.
        if not (ENTRY_TITLE.search(title) or re.search(r"\b(fresh graduates?|freshers?|no experience required|"
                                                        r"entry[\s-]level|0\s*-\s*[12]\s*years?)\b", desc)):
            return False
    else:
        words = [w for w in re.findall(r"[a-z0-9+#.]+", q["keywords"].lower()) if len(w) > 1 and w not in STOP_WORDS]
        # Match on the job title and its detected skills only - a word buried in a long
        # description ("we use AI tools") does not make a "Programme Director" an AI job.
        hay = f"{title} | {' | '.join(job['skills']).lower()}"
        found = lambda w, text: any(re.search(rf"(?<![a-z0-9]){re.escape(v)}(?![a-z0-9])", text)
                                    for v in SYNONYMS.get(w, [w]))
        specific = [w for w in words if w not in GENERIC_WORDS]
        # Specific words (React, Java, agentic, analyst...) must all match; generic ones (developer, engineer) need one.
        # A close match only needs one specific word in the job title.
        if strict and specific and not all(found(w, hay) for w in specific):
            return False
        if not strict and specific and not any(found(w, title) for w in specific):
            return False
        if not specific and words and not any(found(w, f"{hay} {desc}") for w in words):
            return False
    if q["job_type"] == "Internship" and job["job_type"] != "Internship":
        return False
    if q["job_type"] == "Full-time" and job["job_type"] == "Internship":
        return False
    if q["remote"] and job["work_mode"] != "Remote" and "remote" not in job["location"].lower():
        return False
    # Free sources are mostly remote/abroad: for a city search keep only jobs open to that place.
    if q["location"] and job["source"] in ("remotive", "arbeitnow", "remoteok") and not q["remote"]:
        loc = job["location"].lower()
        place = q["location"].lower()
        open_to = place in loc or (place in [c.lower() for c in INDIAN_CITIES] + ["india"]
                                   and any(x in loc for x in ("india", "worldwide", "anywhere", "asia", "apac")))
        if not open_to:
            return False
    if q["posted_within_days"] and job["posted_at"]:
        try:
            posted = datetime.fromisoformat(job["posted_at"])
            if posted.tzinfo is None:
                posted = posted.replace(tzinfo=timezone.utc)
            if posted < datetime.now(timezone.utc) - timedelta(days=q["posted_within_days"]):
                return False
        except ValueError:
            pass
    return True


def _score(job, q):
    words = [w for w in re.findall(r"[a-z0-9+#.]+", q["keywords"].lower()) if w not in STOP_WORDS]
    title = job["title"].lower()
    title_hits = sum(3 if w not in GENERIC_WORDS else 1 for w in words
                     if re.search(rf"(?<![a-z0-9]){re.escape(w)}(?![a-z0-9])", title))
    loc_hit = 1 if q["location"] and q["location"].lower() in job["location"].lower() else 0
    keyed = 1 if job["source"] in INDIA_SOURCES else 0
    return (title_hits * 3 + loc_hit * 2 + keyed, job["posted_at"] or "")


def _summary(results, q, source_status):
    if not results:
        india_ok = any(s["status"] == "ok" and s["id"] in INDIA_SOURCES for s in source_status)
        if india_ok:
            what = _label(q) + (" internship" if q["job_type"] == "Internship" else "")
            where = f" in {q['location']}" if q["location"] else ""
            return (f"No {what} openings{where} right now on the {india_jobs_service.company_count()} company career "
                    "pages and job boards I search. Try a related role (for example “business analyst” instead of "
                    "“data analyst”), a bigger city, or remove “internship”.")
        missing = [s["name"].split(" (")[0] for s in source_status if s["status"] == "not_configured"]
        if missing and q["location"] and not q["remote"]:
            return (f"No openings found for {q['location']} in the free sources (they mostly list remote and overseas jobs). "
                    f"Connect {' and '.join(missing)} to search Indian city jobs from LinkedIn, Naukri, Indeed and Google - "
                    "or try the same search with “remote”.")
        return "No real openings matched this request right now. Try fewer words, a nearby city, or remove the date filter."
    by_pub = {}
    for r in results:
        by_pub[r["publisher"]] = by_pub.get(r["publisher"], 0) + 1
    top_pub = ", ".join(f"{n} from {p}" for p, n in sorted(by_pub.items(), key=lambda x: -x[1])[:4])
    skill_count = {}
    for r in results:
        for s in r["skills"]:
            skill_count[s] = skill_count.get(s, 0) + 1
    top_skills = [s for s, _ in sorted(skill_count.items(), key=lambda x: -x[1])[:6]]
    companies = len({r["company"].lower() for r in results})
    what = q["keywords"] + (f" {q['job_type'].lower()}" if q["job_type"] else "") + (f" in {q['location']}" if q["location"] else "")
    text = f"Found {len(results)} real openings for “{what}” at {companies} companies ({top_pub})."
    if top_skills:
        text += f" Skills employers ask for most: {', '.join(top_skills)}."
    return text


def _label(q):
    return q["keywords"] or "entry-level"


def _coverage_note(q):
    """Be honest when only the free international boards are connected."""
    if any(s["enabled"] for s in configured_sources() if s["id"] in INDIA_SOURCES) or q.get("remote"):
        return ""
    how = ("turn on billing for Google Search in Google AI Studio, or add the free JSearch key (blue bar above)"
           if llm_service.gemini_enabled() else "add the free Google Gemini or JSearch key (blue bar above)")
    return (" Note: right now I can only search free international job boards (mostly Europe and remote jobs). "
            f"To get Indian jobs from LinkedIn, Naukri and Google, {how}.")


# ---------------------------------------------------------------------
# Chat messages that are not job searches ("hi", "are these real?", questions)
# ---------------------------------------------------------------------

HELLO = ("Hi! Tell me which jobs you want and I'll find real openings with their links. For example: "
         "“React internships in Hyderabad”, “Python jobs for freshers posted this week”, "
         "“jobs for freshers” or “remote data analyst jobs”.")
GREETING = re.compile(r"^\s*(hi+|hello+|hey+|hai|good (morning|afternoon|evening)|namaste)\b[\s!.,a-z]{0,12}$", re.I)
THANKS = re.compile(r"\b(thanks|thank you|thx|great|nice|cool|ok|okay|super|good)\b", re.I)
REAL_Q = re.compile(r"\b(real|genuine|fake|legit|legitimate|trust\w*|verified|scam|authentic|original)\b", re.I)
SOURCE_Q = re.compile(r"\b(where|which (site|website|source)s?|from where|how do you|how did you)\b.*"
                      r"\b(come|get|find|source|sources|from|search|take)\b", re.I)
QUESTION = re.compile(r"^\s*(what|how|why|which|should|can|could|is|are|do|does|will|when|who)\b|\?\s*$", re.I)
REQUEST = re.compile(r"\b(need|want|find|give|show|search|get me|looking for|list|send|suggest|fetch)\b", re.I)


def _source_names():
    return ", ".join(s["name"].split(" (")[0] for s in configured_sources() if s["enabled"])


def _real_answer():
    text = ("Yes, they are real. I never make up jobs: every result comes live from public job-board APIs "
            f"({_source_names()}). Each link opens the original post on that website, where you can read the full "
            "details and apply. Before posting a job to students, open the link and check the company and the last "
            "date, and never share a job that asks students to pay a fee.")
    note = _coverage_note({})
    return text + (" One limitation:" + note.split("Note:", 1)[1] if note else "")


def _advice(text, use_ai):
    """General placement questions ("which skills do freshers need for AI?") answered by the local AI."""
    if use_ai:
        answer, _provider = llm_service.ask_text(text, system=(
            "You help a college placement officer in India. Answer in under 120 words, in simple English, "
            "with short bullet points when useful. Never name or invent job openings, companies or links, and "
            "do not mention job searching at all - the app adds that note itself."), max_tokens=350)
        if answer:
            return answer + "\n\nWant real openings for this? Just ask, e.g. “agentic AI jobs for freshers”."
    return ("I'm best at finding real job openings. Tell me a role, skill or city - for example "
            "“Python internships in Bengaluru” or “jobs for freshers posted this week”.")


def chat_reply(text, use_ai=True):
    """Returns an answer for messages that are not job searches, or None to run a search."""
    low = text.strip()
    words = re.findall(r"[a-z]+", low.lower())
    if GREETING.match(low):
        return HELLO
    if THANKS.search(low) and len(words) <= 5 and not JOB_WORDS.search(low):
        return "You're welcome! Ask me for more jobs any time - for example “only internships” or “now in Bengaluru”."
    if REAL_Q.search(low) and not REQUEST.search(low) and (QUESTION.search(low) or len(words) <= 8):
        return _real_answer()
    if SOURCE_Q.search(low) and not REQUEST.search(low):
        return ("I search these live job sites at the same time: " + _source_names() + ". I clean the results, remove "
                "duplicates and keep only jobs that match your message, each with its original link." + _coverage_note({}))
    if QUESTION.search(low) and not JOB_WORDS.search(low) and not REQUEST.search(low):
        return _advice(text, use_ai)
    return None


def _reply(results, q, status_list):
    """The AI's chat message shown above the job links."""
    if not results:
        if q.get("generic") or q.get("experience"):
            what = _label(q) + (" internship" if q["job_type"] == "Internship" else " fresher")
            tip = ("Try a broader role like “Python” or “data analyst”, or say “any experience level”."
                   if q["job_type"] == "Internship" else
                   "Try a broader role like “Python” or “data analyst”, or ask for “internships”.")
            return (f"I couldn't find {what} openings right now - most jobs on the free boards ask for experience. "
                    + tip + _coverage_note(q))
        return _summary(results, q, status_list)
    what = _label(q) + (f" {q['job_type'].lower()}" if q["job_type"] else "")
    if q.get("experience") == "fresher":
        what += " fresher-friendly"
    where = f" in {q['location']}" if q["location"] else (" (remote)" if q["remote"] else "")
    when = f", posted in the last {q['posted_within_days']} day{'s' if q['posted_within_days'] > 1 else ''}" if q["posted_within_days"] else ""
    lead = "Updated your last search. " if q.get("understood_by") == "follow_up" else ""
    if q.get("broadened"):
        lead += "There were only a few exact matches, so I've also included closely related jobs. "
    text = f"{lead}I found {len(results)} real {what} opening{'s' if len(results) != 1 else ''}{where}{when}. "
    by_pub = {}
    skill_count = {}
    for r in results:
        by_pub[r["publisher"]] = by_pub.get(r["publisher"], 0) + 1
        for sk in r["skills"]:
            skill_count[sk] = skill_count.get(sk, 0) + 1
    ranked = sorted(by_pub.items(), key=lambda x: -x[1])
    text += "Sources: " + ", ".join(f"{p} ({n})" for p, n in ranked[:5])
    text += (f" and {len(ranked) - 5} more." if len(ranked) > 5 else ".")
    top = [sk for sk, _ in sorted(skill_count.items(), key=lambda x: -x[1])[:5]]
    if top:
        text += f" Most asked skills: {', '.join(top)}."
    text = text.strip() + " Each link opens the original job post. Tap “Post to students” to share one on the portal."
    text += " You can reply with things like “only internships”, “now in Pune” or “posted this week”."
    if q.get("experience") == "fresher":
        text += " I removed senior roles and jobs asking for 3+ years of experience."
    return text + _coverage_note(q)


def search_jobs(text: str, use_ai: bool = True, previous: dict = None) -> dict:
    started = time.time()
    answer = chat_reply(text, use_ai=use_ai)
    q = None if answer else understand_query(text, use_ai=use_ai, previous=previous)
    if answer or not (q["keywords"] or q["generic"]):
        return {"kind": "chat", "results": [], "sources": [], "summary": "", "query": None, "cached": False,
                "took_ms": int((time.time() - started) * 1000), "searched_at": datetime.now(timezone.utc).isoformat(),
                "reply": answer or HELLO}
    q["searched"] = True
    q["label"] = _label(q)
    key = json.dumps({k: q.get(k) for k in ("keywords", "location", "job_type", "remote", "posted_within_days",
                                            "experience", "generic")}, sort_keys=True)
    hit = _cache.get(key)
    if hit and time.time() - hit[0] < CACHE_SECONDS:
        q["broadened"] = hit[1].get("broadened", False)
        return {**hit[1], "kind": "search", "query": q, "cached": True, "reply": _reply(hit[1]["results"], q, hit[1]["sources"]),
                "took_ms": int((time.time() - started) * 1000)}

    sources = configured_sources()
    active = [s for s in sources if s["enabled"]]
    status_list = []

    def run(src):
        t0 = time.time()
        try:
            found = PROVIDERS[src["id"]](q)
            return src, found, None, time.time() - t0
        except Exception as exc:  # one source failing must not break the others
            msg = str(exc) if isinstance(exc, RuntimeError) else "Source did not respond"
            return src, [], msg, time.time() - t0

    raw, fetched_all = [], []
    with ThreadPoolExecutor(max_workers=len(active) or 1) as pool:
        for src, found, err, secs in pool.map(run, active):
            usable = [j for j in found if j["apply_url"] and j["title"]]
            kept = [j for j in usable if _relevant(j, q)]
            raw.extend(kept)
            fetched_all.extend(usable)
            status_list.append({"id": src["id"], "name": src["name"], "status": "error" if err else "ok",
                                "message": err, "fetched": len(found), "matched": len(kept), "seconds": round(secs, 1)})
    # Very few exact matches: also offer close matches (e.g. "Product Designer" for "UI UX designer").
    q["broadened"] = False
    if len(raw) < 5:
        exact = {id(j) for j in raw}
        extra = [j for j in fetched_all if id(j) not in exact and _relevant(j, q, strict=False)]
        if extra:
            raw.extend(extra)
            q["broadened"] = True
    for s in sources:
        if not s["enabled"]:
            status_list.append({"id": s["id"], "name": s["name"], "status": "not_configured",
                                "message": s["setup"], "fetched": 0, "matched": 0, "seconds": 0})

    seen, results = set(), []
    for job in sorted(raw, key=lambda j: _score(j, q), reverse=True):
        k = (re.sub(r"\W+", "", job["title"].lower()), re.sub(r"\W+", "", job["company"].lower()))
        if k in seen:
            continue
        seen.add(k)
        results.append(job)
        if len(results) >= MAX_RESULTS:
            break

    payload = {"results": results, "sources": status_list, "summary": _summary(results, q, status_list),
               "broadened": q["broadened"],
               "searched_at": datetime.now(timezone.utc).isoformat()}
    if any(s["status"] == "ok" for s in status_list):
        _cache[key] = (time.time(), payload)
    return {**payload, "kind": "search", "query": q, "cached": False, "reply": _reply(results, q, status_list),
            "took_ms": int((time.time() - started) * 1000)}

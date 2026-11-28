"""
Real job openings in India from companies' own career pages (no API key needed).

Many companies publish their openings through job-board systems that have free, official,
public APIs meant for showing their jobs on other websites:
    Greenhouse       boards-api.greenhouse.io     (Databricks, Stripe, Razorpay, Groww, MongoDB...)
    Lever            api.lever.co                 (Paytm, Meesho, CRED, Zeta...)
    Ashby            api.ashbyhq.com              (OpenAI, Sarvam AI, Atlan...)
    SmartRecruiters  api.smartrecruiters.com      (Bosch, ServiceNow, Freshworks, LinkedIn...)

Every job links to the company's own apply page.

Speed: Greenhouse / Lever / Ashby boards are downloaded in the background and kept for
30 minutes, so a search only filters jobs that are already in memory. SmartRecruiters
is searched live because it supports a keyword + country filter.
"""

import re
import threading
import time
from concurrent.futures import ThreadPoolExecutor

import requests

USER_AGENT = "CareerBridgeAI-PlacementPortal/1.0"
TIMEOUT = 15
CACHE_SECONDS = 30 * 60

INDIA = re.compile(r"\b(india|bengaluru|bangalore|hyderabad|pune|mumbai|chennai|gurugram|gurgaon|noida|"
                   r"new delhi|delhi|kolkata|ahmedabad|kochi|coimbatore|jaipur|indore|chandigarh|"
                   r"thiruvananthapuram|trivandrum|mysuru|mysore|nagpur|visakhapatnam|vizag)\b", re.I)

# company board id -> name shown to students (checked live: all had openings in India)
GREENHOUSE = {
    "databricks": "Databricks", "stripe": "Stripe", "coinbase": "Coinbase", "mongodb": "MongoDB", "twilio": "Twilio",
    "rubrik": "Rubrik", "samsara": "Samsara", "okta": "Okta", "elastic": "Elastic", "datadog": "Datadog",
    "groww": "Groww", "druva": "Druva", "razorpaysoftwareprivatelimited": "Razorpay", "gitlab": "GitLab",
    "hackerrank": "HackerRank", "airbnb": "Airbnb", "figma": "Figma", "purestorage": "Pure Storage", "toast": "Toast",
    "anthropic": "Anthropic", "scaleai": "Scale AI", "zscaler": "Zscaler", "highradius": "HighRadius",
    "simpplr": "Simpplr", "observeai": "Observe.AI", "yugabyte": "Yugabyte", "sigmoid": "Sigmoid",
}
LEVER = {
    "cred": "CRED", "meesho": "Meesho", "zeta": "Zeta", "paytm": "Paytm", "fampay": "FamPay", "netomi": "Netomi",
    "spotify": "Spotify", "tala": "Tala", "nium": "Nium",
}
ASHBY = {
    "notion": "Notion", "openai": "OpenAI", "atlan": "Atlan", "sarvam": "Sarvam AI", "elevenlabs": "ElevenLabs",
    "harvey": "Harvey", "writer": "Writer",
}
SMARTRECRUITERS = {
    "Freshworks": "Freshworks", "BoschGroup": "Bosch", "Ubisoft2": "Ubisoft", "Experian": "Experian",
    "ServiceNow": "ServiceNow", "LinkedIn3": "LinkedIn", "AbbVie": "AbbVie",
}

_cache = {"at": 0.0, "jobs": [], "boards_ok": 0, "boards_failed": 0}
_lock = threading.Lock()
_refreshing = threading.Event()


def _get(url, **kw):
    r = requests.get(url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"}, timeout=TIMEOUT, **kw)
    r.raise_for_status()
    return r.json()


def _record(company, board, title, location, job_type, description, url, posted, remote=False, level=None):
    """One raw job (skills are detected later, only for jobs that match a search)."""
    return {"company": company, "board": board, "title": title or "", "location": location or "India",
            "job_type": job_type or "", "description": description or "", "url": url, "posted": posted,
            "remote": bool(remote), "level": level}


def _greenhouse(slug, name):
    out = []
    for j in _get(f"https://boards-api.greenhouse.io/v1/boards/{slug}/jobs").get("jobs", []):
        loc = (j.get("location") or {}).get("name", "")
        if INDIA.search(loc):
            out.append(_record(name, "Greenhouse", j.get("title"), loc, "", "", j.get("absolute_url"),
                               j.get("first_published") or j.get("updated_at"), "remote" in loc.lower()))
    return out


def _lever(slug, name):
    out = []
    for j in _get(f"https://api.lever.co/v0/postings/{slug}", params={"mode": "json"}):
        cat = j.get("categories") or {}
        locs = [cat.get("location") or ""] + (cat.get("allLocations") or [])
        india_locs = [l for l in locs if l and INDIA.search(l)]
        if india_locs:
            out.append(_record(name, "Lever", j.get("text"), india_locs[0], cat.get("commitment"),
                               (j.get("descriptionPlain") or "")[:3000], j.get("hostedUrl"), j.get("createdAt") / 1000
                               if j.get("createdAt") else None, j.get("workplaceType") == "remote"))
    return out


def _ashby(slug, name):
    out = []
    for j in _get(f"https://api.ashbyhq.com/posting-api/job-board/{slug}").get("jobs", []):
        locs = [j.get("location") or ""] + [x.get("location", "") for x in j.get("secondaryLocations") or []]
        india_locs = [l for l in locs if l and INDIA.search(l)]
        if india_locs and j.get("isListed", True):
            out.append(_record(name, "Ashby", j.get("title"), india_locs[0], j.get("employmentType"),
                               (j.get("descriptionPlain") or "")[:3000], j.get("jobUrl"), j.get("publishedAt"),
                               j.get("isRemote")))
    return out


def refresh_cache():
    """Download all boards again (runs in the background)."""
    if _refreshing.is_set():
        return
    _refreshing.set()
    try:
        tasks = ([(_greenhouse, s, n) for s, n in GREENHOUSE.items()] + [(_lever, s, n) for s, n in LEVER.items()]
                 + [(_ashby, s, n) for s, n in ASHBY.items()])

        def run(task):
            fn, slug, name = task
            try:
                return fn(slug, name), True
            except Exception:          # one company failing must not break the rest
                return [], False

        jobs, ok, failed = [], 0, 0
        with ThreadPoolExecutor(max_workers=16) as pool:
            for found, good in pool.map(run, tasks):
                jobs.extend(found)
                ok, failed = ok + good, failed + (not good)
        with _lock:
            if jobs or not _cache["jobs"]:
                _cache.update(at=time.time(), jobs=jobs, boards_ok=ok, boards_failed=failed)
    finally:
        _refreshing.clear()


def warm_up_in_background():
    threading.Thread(target=refresh_cache, daemon=True, name="india-jobs-cache").start()


def cached_jobs(wait_seconds=25):
    """Jobs from the background cache. The very first search waits for the first download."""
    with _lock:
        fresh = time.time() - _cache["at"] < CACHE_SECONDS
        have = bool(_cache["jobs"])
    if not fresh:
        if have:
            warm_up_in_background()              # serve the old copy now, refresh quietly
        else:
            if not _refreshing.is_set():
                warm_up_in_background()
            deadline = time.time() + wait_seconds
            while time.time() < deadline and not _cache["jobs"]:
                time.sleep(0.3)
    with _lock:
        return list(_cache["jobs"])


def search_smartrecruiters(keyword):
    """Live search (keyword + India) on SmartRecruiters boards."""
    def run(item):
        slug, name = item
        try:
            params = {"country": "in", "limit": 100}
            if keyword:
                params["q"] = keyword
            data = _get(f"https://api.smartrecruiters.com/v1/companies/{slug}/postings", params=params)
        except Exception:
            return []
        out = []
        for j in data.get("content", []):
            loc = j.get("location") or {}
            place = ", ".join(x for x in [loc.get("city"), "India"] if x)
            level = (j.get("experienceLevel") or {}).get("label")
            out.append(_record(name, "SmartRecruiters", j.get("name"), place,
                               (j.get("typeOfEmployment") or {}).get("label"),
                               f"Experience level: {level}." if level else "",
                               f"https://jobs.smartrecruiters.com/{slug}/{j.get('id')}", j.get("releasedDate"),
                               loc.get("remote"), level))
        return out

    with ThreadPoolExecutor(max_workers=len(SMARTRECRUITERS)) as pool:
        return [job for chunk in pool.map(run, SMARTRECRUITERS.items()) for job in chunk]


def company_count():
    return len(GREENHOUSE) + len(LEVER) + len(ASHBY) + len(SMARTRECRUITERS)

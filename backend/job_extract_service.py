"""
Auto-fill a job posting from the job's ORIGINAL web page (admin: AI Job Assistant -> "Post to students").

How it works:
  1. READ   - Company job boards have official, public "job detail" APIs, which give clean data:
                Greenhouse, Lever, Ashby, SmartRecruiters.
              Any other website: most job pages embed a schema.org "JobPosting" block for Google
              (title, description, employment type, salary, apply-by date). If that is missing,
              the visible text of the page is used.
  2. SPLIT  - The description is split into sections by its headings ("What you'll do",
              "What you bring", "Nice to have"...), so bullet points become RESPONSIBILITIES and
              the requirements section gives the REQUIRED skills (bonus section -> nice-to-have).
  3. DETECT - Salary, work mode, internship duration, minimum CGPA, eligible batches, number of
              openings and years of experience are found with simple patterns.

Safety: only public http(s) websites are fetched (no localhost / private network addresses),
with a time limit and a size limit, so the server can't be tricked into reading internal pages.
"""

import html
import ipaddress
import json
import re
import socket
import time
from datetime import date, datetime, timedelta
from html.parser import HTMLParser
from urllib.parse import parse_qs, urljoin, urlparse

import requests

from resume_parser import scan_skills

USER_AGENT = "Mozilla/5.0 (compatible; CareerBridgeAI-PlacementPortal/1.0)"
TIMEOUT = 12
MAX_BYTES = 3 * 1024 * 1024
CACHE_SECONDS = 30 * 60
_cache = {}


class ExtractError(Exception):
    """Readable reason why the page could not be read (shown to the admin)."""


# =====================================================================
# Safe fetching (public websites only)
# =====================================================================

def _check_public(url):
    parts = urlparse(url)
    if parts.scheme not in ("http", "https") or not parts.hostname:
        raise ExtractError("Only http:// or https:// job links can be read.")
    try:
        infos = socket.getaddrinfo(parts.hostname, parts.port or (443 if parts.scheme == "https" else 80))
    except socket.gaierror:
        raise ExtractError("That website could not be found.")
    for info in infos:
        ip = ipaddress.ip_address(info[4][0])
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast or ip.is_unspecified:
            raise ExtractError("That link points to a private network address, so it can't be read.")


def _fetch(url, accept="text/html,application/json"):
    """GET with redirects checked hop by hop and a size limit."""
    for _ in range(5):
        _check_public(url)
        try:
            r = requests.get(url, headers={"User-Agent": USER_AGENT, "Accept": accept}, timeout=TIMEOUT,
                             allow_redirects=False, stream=True)
        except requests.RequestException:
            raise ExtractError("The job website did not respond.")
        if r.is_redirect or r.status_code in (301, 302, 303, 307, 308):
            url = urljoin(url, r.headers.get("Location", ""))
            r.close()
            continue
        if r.status_code == 404:
            raise ExtractError("The job page no longer exists - the opening may have closed.")
        if r.status_code >= 400:
            raise ExtractError(f"The job website refused the request ({r.status_code}).")
        body = b""
        for chunk in r.iter_content(64 * 1024):
            body += chunk
            if len(body) > MAX_BYTES:
                break
        r.close()
        r._content = body
        return r, url
    raise ExtractError("Too many redirects on the job link.")


def _json(url):
    r, _ = _fetch(url, accept="application/json")
    try:
        return json.loads(r.content.decode("utf-8", "replace"))
    except ValueError:
        raise ExtractError("The job board sent data we could not read.")


# =====================================================================
# HTML -> blocks (headings, bullet points, paragraphs)
# =====================================================================

class _Blocks(HTMLParser):
    """Turns HTML into [(kind, text)], kind = heading | item | para."""

    BLOCK = {"p", "div", "section", "article", "h1", "h2", "h3", "h4", "h5", "h6", "li", "tr", "br", "ul", "ol"}
    SKIP = {"script", "style", "noscript", "svg", "nav", "footer", "header", "form", "button", "select"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.blocks, self.buf, self.bold_chars = [], [], 0
        self.tag_kind, self.li_depth, self.skip_depth, self.bold_depth = None, 0, 0, 0

    def _flush(self):
        text = " ".join("".join(self.buf).split())
        if text:
            all_bold = self.bold_chars >= len(text.replace(" ", "")) * 0.9
            kind = self.tag_kind or "para"
            if kind == "para" and all_bold and len(text) <= 90:
                kind = "heading"                       # <p><strong>WHAT YOU'LL DO</strong></p>
            elif kind == "para" and len(text) <= 60 and text.endswith(":") and not self.li_depth:
                kind = "heading"                       # "Requirements:" on its own line
            elif kind == "para" and 3 < len(text) <= 50 and text.isupper():
                kind = "heading"
            self.blocks.append((kind, text))
        self.buf, self.bold_chars, self.tag_kind = [], 0, ("item" if self.li_depth else None)

    def handle_starttag(self, tag, attrs):
        if tag in self.SKIP:
            self.skip_depth += 1
            return
        if tag in ("strong", "b"):
            self.bold_depth += 1
        if tag == "li":
            self._flush()
            self.li_depth += 1
            self.tag_kind = "item"
        elif tag in self.BLOCK and not self.li_depth:  # inside a bullet, <p> does not start a new block
            self._flush()
            if tag in ("h1", "h2", "h3", "h4", "h5", "h6"):
                self.tag_kind = "heading"

    def handle_endtag(self, tag):
        if tag in self.SKIP:
            self.skip_depth = max(0, self.skip_depth - 1)
            return
        if tag in ("strong", "b"):
            self.bold_depth = max(0, self.bold_depth - 1)
        if tag == "li":
            self._flush()
            self.li_depth = max(0, self.li_depth - 1)
            self.tag_kind = "item" if self.li_depth else None
        elif tag in self.BLOCK and not self.li_depth:
            self._flush()

    def handle_data(self, data):
        if self.skip_depth:
            return
        self.buf.append(data)
        if self.bold_depth:
            self.bold_chars += len(data.replace(" ", "").replace("\n", ""))


def _split_run_on(text):
    """'Embedded SoftwareStrong knowledge of CUnderstanding of...' -> separate lines (lost formatting)."""
    pieces = [x.strip() for x in re.split(r"(?<=[a-z0-9\)])(?=[A-Z][a-z])", text) if x.strip()]
    return pieces if len(pieces) >= 3 else [text]


BULLET_CHARS = "-•*·–—▪●◦► "


def _blocks(html_text):
    p = _Blocks()
    try:
        p.feed(html_text or "")
        p.close()
    except Exception:
        pass
    p._flush()
    out = []
    for kind, text in p.blocks:
        text = text.lstrip(BULLET_CHARS).strip()
        if not text:
            continue
        # a long paragraph with almost no full stops is usually a list that lost its formatting
        if kind == "para" and len(text) > 250 and text.count(". ") < 2:
            parts = _split_run_on(text)
            if len(parts) > 1:
                out.extend(("item", x) for x in parts)
                continue
        # plain-text bullets inside one paragraph ("- Build APIs - Write tests")
        if kind == "para" and re.search(r"(?:^|\s)[•▪●]\s", text):
            parts = [x.strip(BULLET_CHARS) for x in re.split(r"\s*[•▪●]\s+", text) if x.strip(BULLET_CHARS)]
            if len(parts) >= 3:
                out.extend(("item", x) for x in parts)
                continue
        out.append((kind, text))
    return out


# =====================================================================
# Each source -> one "raw" record
# =====================================================================

def _raw(title="", company="", location="", remote=None, employment="", html_text="", salary=None,
         deadline=None, source="", hybrid=None):
    return {"title": title or "", "company": company or "", "location": location or "", "remote": remote,
            "hybrid": hybrid, "employment": employment or "", "html": html_text or "", "salary": salary,
            "deadline": deadline, "source": source}


def _greenhouse(slug, job_id):
    d = _json(f"https://boards-api.greenhouse.io/v1/boards/{slug}/jobs/{job_id}?content=true&pay_transparency=true")
    pay = None
    for p in d.get("pay_input_ranges") or []:
        lo, hi = p.get("min_cents"), p.get("max_cents")
        if lo and hi:
            pay = f"{p.get('currency_type') or ''} {lo // 100:,}–{hi // 100:,}".strip()
            break
    return _raw(d.get("title"), d.get("company_name"), (d.get("location") or {}).get("name"), None, "",
                html.unescape(d.get("content") or ""), pay, d.get("application_deadline"), "Greenhouse job board")


def _lever(slug, job_id):
    d = _json(f"https://api.lever.co/v0/postings/{slug}/{job_id}?mode=json")
    cat = d.get("categories") or {}
    parts = [d.get("description") or ""]
    for lst in d.get("lists") or []:
        parts.append(f"<h3>{html.escape(lst.get('text') or '')}</h3><ul>{lst.get('content') or ''}</ul>")
    parts.append(d.get("additional") or "")
    sal = d.get("salaryRange") or {}
    salary = f"{sal.get('currency') or ''} {sal.get('min'):,}–{sal.get('max'):,}".strip() if sal.get("min") and sal.get("max") else None
    return _raw(d.get("text"), slug.replace("-", " ").title(), cat.get("location"), d.get("workplaceType") == "remote",
                cat.get("commitment"), "".join(parts), salary, None, "Lever job board",
                hybrid=d.get("workplaceType") == "hybrid")


def _ashby(slug, job_id):
    d = _json(f"https://api.ashbyhq.com/posting-api/job-board/{slug}?includeCompensation=true")
    job = next((j for j in d.get("jobs", []) if j.get("id") == job_id or (j.get("jobUrl") or "").endswith(job_id)), None)
    if not job:
        raise ExtractError("This opening is no longer listed on the company's job board.")
    comp = (job.get("compensation") or {}).get("scrapeableCompensationSalarySummary") or \
        (job.get("compensation") or {}).get("compensationTierSummary")
    return _raw(job.get("title"), slug.replace("-", " ").title(), job.get("location"), job.get("isRemote"),
                job.get("employmentType"), job.get("descriptionHtml") or "", comp, None, "Ashby job board",
                hybrid=job.get("workplaceType") == "Hybrid")


def _smartrecruiters(company, job_id):
    d = _json(f"https://api.smartrecruiters.com/v1/companies/{company}/postings/{job_id}")
    sections = (d.get("jobAd") or {}).get("sections") or {}
    parts = []
    for key in ("companyDescription", "jobDescription", "qualifications", "additionalInformation"):
        sec = sections.get(key) or {}
        if sec.get("text"):
            parts.append(f"<h3>{html.escape(sec.get('title') or '')}</h3>{sec['text']}")
    loc = d.get("location") or {}
    place = ", ".join(x for x in [(loc.get("city") or "").title(), "India" if loc.get("country") == "in" else (loc.get("country") or "").upper()] if x)
    level = (d.get("experienceLevel") or {}).get("label")
    html_text = "".join(parts) + (f"<p>Experience level: {html.escape(level)}</p>" if level else "")
    return _raw(d.get("name"), (d.get("company") or {}).get("name"), place, loc.get("remote"),
                (d.get("typeOfEmployment") or {}).get("label"), html_text, None, None, "SmartRecruiters job board",
                hybrid=loc.get("hybrid"))


def _json_ld_job(page_html):
    for block in re.findall(r'<script[^>]+type=["\']application/ld\+json["\'][^>]*>(.*?)</script>', page_html, re.S | re.I):
        try:
            data = json.loads(block.strip())
        except ValueError:
            continue
        stack = data if isinstance(data, list) else [data]
        while stack:
            item = stack.pop()
            if isinstance(item, dict):
                kinds = item.get("@type")
                if kinds == "JobPosting" or (isinstance(kinds, list) and "JobPosting" in kinds):
                    return item
                stack.extend(item.get("@graph", []) if isinstance(item.get("@graph"), list) else [])
            elif isinstance(item, list):
                stack.extend(item)
    return None


def _generic(url):
    r, final_url = _fetch(url)
    page = r.content.decode(r.encoding or "utf-8", "replace") if r.content else ""
    job = _json_ld_job(page)
    if job:
        loc = job.get("jobLocation")
        loc = loc[0] if isinstance(loc, list) and loc else loc
        addr = (loc or {}).get("address") if isinstance(loc, dict) else None
        addr = addr if isinstance(addr, dict) else {}
        country = addr.get("addressCountry")
        country = country.get("name") if isinstance(country, dict) else country
        place = ", ".join(x for x in [addr.get("addressLocality"), addr.get("addressRegion"), country] if x)
        sal = job.get("baseSalary") or {}
        val = sal.get("value") if isinstance(sal, dict) else None
        salary = None
        if isinstance(val, dict) and (val.get("minValue") or val.get("value")):
            lo, hi = val.get("minValue") or val.get("value"), val.get("maxValue")
            unit = (val.get("unitText") or "").lower()
            salary = f"{sal.get('currency') or ''} {lo}{f'–{hi}' if hi else ''}{f' / {unit}' if unit else ''}".strip()
        emp = job.get("employmentType")
        emp = ", ".join(emp) if isinstance(emp, list) else (emp or "")
        org = job.get("hiringOrganization")
        org = org.get("name") if isinstance(org, dict) else org
        return _raw(job.get("title"), org, place, "TELECOMMUTE" in str(job.get("jobLocationType", "")).upper(),
                    emp, html.unescape(job.get("description") or ""), salary, job.get("validThrough"),
                    "Job page (structured data)")
    # No structured data: use the readable text of the page
    title = re.search(r"<title[^>]*>(.*?)</title>", page, re.S | re.I)
    body = re.search(r"<(main|article)[^>]*>(.*)</\1>", page, re.S | re.I)
    return _raw(html.unescape(title.group(1)).strip() if title else "", "", "", None, "",
                body.group(2) if body else page, None, None, "Job page text")


def _read_source(url, company_hint):
    """Pick the best way to read this job link."""
    parts = urlparse(url)
    host, path = (parts.hostname or "").lower(), [x for x in parts.path.split("/") if x]
    query = parse_qs(parts.query)
    # Greenhouse: job-boards.greenhouse.io/<slug>/jobs/<id>  or a company site with ?gh_jid=<id>
    if "greenhouse.io" in host and "jobs" in path:
        i = path.index("jobs")
        if i >= 1 and i + 1 < len(path):
            return _greenhouse(path[i - 1], path[i + 1].split("-")[0])
    if "greenhouse.io" in host and query.get("for") and query.get("token"):
        return _greenhouse(query["for"][0], query["token"][0])
    if query.get("gh_jid"):
        slug = _greenhouse_slug_for(company_hint)
        if slug:
            return _greenhouse(slug, query["gh_jid"][0])
    if host == "jobs.lever.co" and len(path) >= 2:
        return _lever(path[0], path[1])
    if host == "jobs.ashbyhq.com" and len(path) >= 2:
        return _ashby(path[0], path[1])
    if host == "jobs.smartrecruiters.com" and len(path) >= 2:
        return _smartrecruiters(path[0], path[1].split("-")[0])
    return _generic(url)


def _greenhouse_slug_for(company):
    try:
        import india_jobs_service
    except Exception:
        return None
    name = (company or "").lower().replace(" careers", "").strip()
    for slug, display in india_jobs_service.GREENHOUSE.items():
        if display.lower() == name:
            return slug
    return None


# =====================================================================
# Raw record -> form fields
# =====================================================================

DUTY_HEAD = re.compile(r"responsib|what you('|’)?ll do|what you will do|day[- ]to[- ]day|duties|key tasks|you will|"
                       r"your impact|what you('|’)?ll be doing|key result|in this role|your day|accountabilit", re.I)
ROLE_HEAD = re.compile(r"the role|your role|role overview|job description|about the job|about the role|position summary|"
                       r"job purpose|your mission|overview|job summary|the opportunity|role summary", re.I)
REQ_HEAD = re.compile(r"requirement|qualification|what you bring|what we('|’)?re looking for|what we look for|must[- ]have|"
                      r"who you are|you have|you bring|skills|experience|basic qual|minimum qual|eligibility|"
                      r"about you|your profile|ideal candidate", re.I)
PREF_HEAD = re.compile(r"nice[- ]to[- ]have|preferred|bonus|good[- ]to[- ]have|plus|desired|added advantage|"
                       r"would be great|extra credit|optional", re.I)
STOP_HEAD = re.compile(r"benefit|what we offer|what you can expect|perks|why join|about us|about the company|"
                       r"equal opportunity|diversity|accommodation|privacy|how to apply|our values|workplace model|"
                       r"compensation|salary|location", re.I)


def _sections(blocks):
    """Group blocks under their headings: [(heading, [blocks...])]."""
    out, current = [], ("", [])
    for kind, text in blocks:
        if kind == "heading":
            if current[0] or current[1]:
                out.append(current)
            current = (text.rstrip(":").strip(), [])
        else:
            current[1].append((kind, text))
    if current[0] or current[1]:
        out.append(current)
    return out


def _shorten(text, limit=300):
    text = " ".join(text.split())
    return text if len(text) <= limit else text[: limit - 1].rsplit(" ", 1)[0].rstrip(",;:") + "…"


def _section_kind(heading):
    if PREF_HEAD.search(heading):
        return "pref"
    if STOP_HEAD.search(heading):
        return "stop"
    if DUTY_HEAD.search(heading) and not re.search(r"requirement|qualification|skills|experience", heading, re.I):
        return "duty"
    if ROLE_HEAD.search(heading):
        return "role"
    if REQ_HEAD.search(heading):
        return "req"
    return "other"


# Tools often named in job posts that the resume skill list doesn't know yet (found as whole words).
EXTRA_TECH = [
    "LangGraph", "Amazon Bedrock", "Snowflake", "Datadog", "Langfuse", "Databricks", "Apache Spark", "Kafka",
    "Airflow", "Terraform", "Grafana", "Prometheus", "Elasticsearch", "Tableau", "Looker", "BigQuery", "dbt",
    "Salesforce", "SAP", "Jira", "Selenium", "Playwright", "Cypress", "GraphQL", "gRPC", "Vertex AI",
    "Azure OpenAI", "Hugging Face", "LlamaIndex", "Pinecone", "RAG", "MCP", "Kotlin", "Swift", "Flutter",
    "Unity", "Embedded C", "RTOS", "AUTOSAR", "MATLAB", "Simulink", "Verilog", "VHDL", "PLC", "AutoCAD",
]
_EXTRA_RE = [(name, re.compile(rf"(?<![A-Za-z0-9]){re.escape(name)}(?![A-Za-z0-9])", re.I if len(name) > 3 else 0))
             for name in EXTRA_TECH]


def _skills_in(text):
    """Catalog skills (same scanner as the resume analyzer) + extra job-post tools, in order found."""
    found = scan_skills(text or "")
    low_found = {s.lower() for s in found}
    for name, pattern in _EXTRA_RE:
        if name.lower() not in low_found and pattern.search(text or "") and not scan_skills(name):
            found.append(name)
            low_found.add(name.lower())
    return found


SALARY_RE = re.compile(
    r"((?:₹|\bINR|\bRs\.?)\s?\d[\d,.]*\s?(?:L|LPA|lakhs?|k|K)?(?:\s?(?:-|–|to)\s?(?:₹|INR|Rs\.?)?\s?\d[\d,.]*\s?(?:L|LPA|lakhs?|k|K)?)?"
    r"(?:\s?(?:per|/)\s?(?:month|annum|year|yr|mo))?"
    r"|\b\d{1,2}(?:\.\d)?\s?(?:-|–|to)\s?\d{1,2}(?:\.\d)?\s?LPA\b|\b\d{1,2}(?:\.\d)?\s?LPA\b"
    r"|\$\s?[\d,]+(?:k|K)?\s?(?:-|–|to)\s?\$?\s?[\d,]+(?:k|K)?(?:\s?(?:per|/)\s?(?:year|annum|hour|month))?)", re.I)
CGPA_RE = re.compile(r"(?:cgpa|gpa|cpi)\s*(?:of|above|>=|≥|:|minimum|min\.?|at least)?\s*(\d(?:\.\d{1,2})?)|"
                     r"(\d(?:\.\d{1,2})?)\s*(?:/\s*10)?\s*\+?\s*(?:cgpa|gpa|cpi)", re.I)
YEARS_RE = re.compile(r"(\d{1,2})\s*\+?\s*(?:-|to|–)?\s*(\d{1,2})?\s*\+?\s*(?:years?|yrs?)(?:\s+of)?(?:\s+\w+){0,3}\s+experience", re.I)
OPENINGS_RE = re.compile(r"(\d{1,3})\s+(?:openings|positions|vacancies|roles available|hires)", re.I)
DURATION_RE = re.compile(r"(\d{1,2})\s*(?:-|to|–)?\s*(\d{1,2})?\s*months?\b", re.I)


def _build_fields(raw, url, company_hint, title_hint, publisher_hint):
    blocks = _blocks(raw["html"])
    text = "\n".join(t for _, t in blocks)
    low = text.lower()
    found, warnings = [], []

    title = " ".join((raw["title"] or title_hint or "").split())[:150]
    company = " ".join((company_hint or raw["company"] or "").replace(" careers", "").split())[:150]
    if title:
        found.append("title")

    # ---- sections -> responsibilities + skills
    secs = _sections(blocks)
    resp, role_items, loose_items = [], [], []
    req_text, pref_text, role_intro, other_intro = [], [], [], []
    seen_main = False
    for heading, content in secs:
        kind = _section_kind(heading) if heading else "other"
        items = [t for k, t in content if k == "item"]
        paras = [t for k, t in content if k == "para"]
        if kind == "role":                        # "The role" / "Job description" -> the description text
            role_intro.extend(p for p in paras if len(p) > 30)
            role_items.extend(items)
        elif kind == "duty":                      # "What you'll do" -> responsibilities
            seen_main = True
            resp.extend(items or [p for p in paras if len(p) > 25])
        elif kind == "req":                       # "What you bring" -> required skills
            seen_main = True
            req_text.append(heading + "\n" + "\n".join(items + paras))
        elif kind == "pref":                      # "Nice to have" -> bonus skills
            pref_text.append("\n".join(items + paras))
        elif kind == "other" and not seen_main:   # text before the main sections (company / role intro)
            other_intro.extend(p for p in paras if len(p) > 40)
            loose_items.extend(items)
    if not resp:
        resp = role_items or loose_items
    resp = [_shorten(r) for r in resp if len(r) > 15][:8]
    if resp:
        found.append(f"{len(resp)} responsibilities")
    else:
        warnings.append("No clear list of responsibilities on the page - add the main tasks.")

    # Required = skills in the requirements section. Nice-to-have = the "nice to have / preferred" section
    # plus other technologies the page mentions (e.g. in the responsibilities) that are not required.
    everything = _skills_in(f"{title}\n{text}")
    required = _skills_in("\n".join(req_text))[:10] if req_text else []
    preferred = [s for s in _skills_in("\n".join(pref_text)) if s not in required] if pref_text else []
    if not required:
        required = everything[:8]
    preferred += [s for s in everything if s not in required and s not in preferred]
    required, preferred = required[:15], preferred[:15]
    if required:
        found.append(f"{len(required)} required skills")
    else:
        warnings.append("No skills were found on the page - add at least one required skill.")
    if preferred:
        found.append(f"{len(preferred)} nice-to-have skills")

    # ---- description: the intro / "The role" text (fallback: start of the page text)
    # role overview first; add the company intro only if the overview is short
    description = " ".join(role_intro)
    company_intro = " ".join(p for p in other_intro if not STOP_HEAD.search(p[:40]))
    if not description and resp:
        # postings with only bullet points: "<title> at <company>. Key points: a; b; c. About the company: ..."
        key_points = "; ".join(x.rstrip(".") for x in resp[:3])
        description = f"{title} at {company}. Key points: {key_points}."
        if company_intro:
            description += " About the company: " + _shorten(company_intro, 500)
    elif len(description) < 200:
        description = (description + " " + company_intro).strip()
    if len(description) < 120:
        description = " ".join(t for k, t in blocks if k == "para" and len(t) > 40)
    description = _shorten(description, 1500) if description else ""
    if len(description) >= 20:
        found.append("description")
    else:
        description = f"{title} at {company}. See the original listing for full details."
        warnings.append("The page had very little description text - please check it.")

    # ---- job type, work mode, location
    emp = (raw["employment"] or "").lower()
    job_type = "Internship" if ("intern" in emp or re.search(r"\bintern(ship)?\b", title.lower())) else "Full-time"
    if raw["employment"] or "intern" in title.lower():
        found.append("job type")
    if raw["remote"] or re.search(r"\b(fully remote|100% remote|remote[- ]first|work from home)\b", low):
        work_mode = "Remote"
    elif raw["hybrid"] or re.search(r"\bhybrid\b", low):
        work_mode = "Hybrid"
    else:
        work_mode = "On-site"
    location = " ".join((raw["location"] or "").split())[:100]
    if not location:
        location = "Remote" if work_mode == "Remote" else ""
        warnings.append("Location not found - please add it.")
    else:
        found.append("location")
    found.append("work mode")

    # ---- salary, duration, openings, CGPA, batches, experience
    salary = raw["salary"]
    if not salary:
        m = SALARY_RE.search(text)
        salary = m.group(0).strip() if m else None
    if salary:
        found.append("salary")
    else:
        warnings.append("Salary is not mentioned on the page - add it if you know it.")
    duration = None
    if job_type == "Internship":
        m = DURATION_RE.search(text)
        if m:
            duration = f"{m.group(1)}{'–' + m.group(2) if m.group(2) else ''} months"
            found.append("duration")
    m = OPENINGS_RE.search(text)
    openings = min(500, int(m.group(1))) if m and int(m.group(1)) > 0 else 1
    min_cgpa = None
    m = CGPA_RE.search(text) or re.search(r"\b(\d{2})\s?%\s*(?:or above|and above|throughout|aggregate|marks)", text, re.I)
    if m:
        val = float(m.group(1) or (m.group(2) if m.lastindex and m.lastindex >= 2 else 0) or 0)
        if 40 <= val <= 100:                   # "60% or above" -> 6.0 on a 10-point scale
            val = round(val / 10, 1)
        if 4 <= val <= 10:
            min_cgpa = val
            found.append("minimum CGPA")
    this_year = date.today().year
    batches = sorted({int(y) for y in re.findall(r"\b(20[2-3]\d)\b(?=[^.\n]{0,25}\b(?:batch|graduat|pass[- ]?out|passing))", text, re.I)
                      if this_year - 2 <= int(y) <= this_year + 4})
    if batches:
        found.append("eligible batches")
    m = YEARS_RE.search(text)
    if m and int(m.group(1)) >= 2:
        warnings.append(f"The job asks for {int(m.group(1))}+ years of experience - it may not suit freshers.")
    elif re.search(r"\b(senior|sr\.?|lead|principal|staff|head|director|manager|architect)\b", title, re.I):
        warnings.append("This looks like a senior role - it may not suit freshers.")

    # ---- apply-by date
    deadline = None
    if raw["deadline"]:
        try:
            d = datetime.fromisoformat(str(raw["deadline"]).replace("Z", "+00:00")).date()
            if d >= date.today():
                deadline = d
                found.append("apply-by date")
        except ValueError:
            pass
    if not deadline:
        deadline = date.today() + timedelta(days=21)
        warnings.append("No closing date on the page - set to 21 days from today. Change it if needed.")

    return {
        "fields": {
            "title": title, "company": company, "job_type": job_type, "work_mode": work_mode, "location": location,
            "compensation": (salary or "")[:60], "duration": duration or "", "description": description[:5000],
            "responsibilities": resp, "required_skills": required, "preferred_skills": preferred,
            "min_cgpa": min_cgpa, "eligible_batches": batches, "openings": openings,
            "apply_deadline": deadline.isoformat(), "apply_url": url, "source": publisher_hint or raw["source"],
        },
        "found": found,
        "warnings": warnings,
        "read_from": raw["source"],
        # which eligibility rules the page itself stated (otherwise the placement cell defaults are used)
        "from_page": {"min_cgpa": min_cgpa is not None, "eligible_batches": bool(batches)},
    }


def extract_job(url, company_hint=None, title_hint=None, publisher_hint=None):
    url = (url or "").strip()
    if not re.match(r"^https?://", url):
        raise ExtractError("This job has no valid original link to read.")
    hit = _cache.get(url)
    if hit and time.time() - hit[0] < CACHE_SECONDS:
        return hit[1]
    raw = _read_source(url, company_hint)
    if not (raw["html"] or raw["title"]):
        raise ExtractError("The job page had no readable details.")
    result = _build_fields(raw, url, company_hint, title_hint, publisher_hint)
    _cache[url] = (time.time(), result)
    return result

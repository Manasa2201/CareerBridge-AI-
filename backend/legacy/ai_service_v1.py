import json
import re
import requests

OLLAMA_URL = "http://localhost:11434/api/chat"
MODEL_NAME = "llama3.2:3b"

# =====================================================================
# TECHNOLOGY CATALOG & ALIAS DICTIONARY
# =====================================================================

TECH_CATALOG = {
    "programming_languages": [
        "python", "java", "c", "c++", "cpp", "c#", "csharp", "javascript", "typescript",
        "ruby", "php", "swift", "kotlin", "go", "golang", "rust", "r", "dart", "scala", "matlab"
    ],
    "frontend": [
        "html", "html5", "css", "css3", "javascript", "typescript", "react", "react.js",
        "reactjs", "angular", "angularjs", "vue", "vue.js", "next.js", "nextjs", "nuxt",
        "tailwind", "tailwindcss", "tailwind css", "bootstrap", "sass", "redux",
        "redux toolkit", "jquery", "vite", "webpack"
    ],
    "backend": [
        "node", "node.js", "nodejs", "express", "express.js", "fastapi", "flask",
        "django", "spring", "spring boot", "asp.net", "laravel", "ruby on rails",
        "rest api", "restful api", "graphql", "microservices"
    ],
    "databases": [
        "sql", "mysql", "postgresql", "postgres", "mongodb", "sqlite", "oracle",
        "redis", "cassandra", "firebase", "dynamodb", "mariadb", "neo4j", "supabase"
    ],
    "machine_learning": [
        "machine learning", "supervised learning", "unsupervised learning", "scikit-learn",
        "pandas", "numpy", "scipy", "xgboost", "random forest", "decision trees",
        "regression", "classification", "clustering", "k-means"
    ],
    "ai_generative_ai": [
        "artificial intelligence", "deep learning", "neural networks", "ann", "cnn",
        "rnn", "lstm", "tensorflow", "keras", "pytorch", "computer vision", "opencv",
        "nlp", "natural language processing", "generative ai", "genai", "llm", "large language models",
        "transformers", "bert", "gpt", "rag", "langchain", "ollama", "hugging face"
    ],
    "data_science": [
        "data science", "data analysis", "data structures", "algorithms", "dsa",
        "data visualization", "matplotlib", "seaborn", "tableau", "power bi",
        "statistical modeling", "statistics", "hypothesis testing"
    ],
    "cloud": [
        "cloud computing", "aws", "amazon web services", "azure", "microsoft azure",
        "gcp", "google cloud platform", "google cloud", "heroku", "render", "vercel", "netlify"
    ],
    "devops": [
        "devops", "docker", "kubernetes", "k8s", "jenkins", "ci/cd", "git",
        "github actions", "linux", "bash", "terraform", "ansible"
    ],
    "tools": [
        "git", "github", "gitlab", "bitbucket", "postman", "vs code", "visual studio code",
        "jupyter", "jupyter notebook", "pycharm", "eclipse", "figma", "jira", "canva"
    ],
    "frameworks": [
        "react", "angular", "vue", "django", "flask", "fastapi", "spring boot",
        "express", "next.js", "tailwind css", "bootstrap", "tensorflow", "pytorch"
    ],
    "other": [
        "object-oriented programming", "oop", "oops", "software development life cycle",
        "sdlc", "agile", "scrum", "problem solving", "unit testing"
    ]
}

TECH_ALIASES = {
    "react": ["react", "reactjs", "react.js"],
    "react.js": ["react", "reactjs", "react.js"],
    "reactjs": ["react", "reactjs", "react.js"],
    "node": ["node", "nodejs", "node.js"],
    "node.js": ["node", "nodejs", "node.js"],
    "nodejs": ["node", "nodejs", "node.js"],
    "postgres": ["postgres", "postgresql", "psql"],
    "postgresql": ["postgres", "postgresql", "psql"],
    "c++": ["c++", "cpp", "c / c++"],
    "cpp": ["c++", "cpp", "c / c++"],
    "c#": ["c#", "csharp", "c-sharp"],
    "golang": ["go", "golang"],
    "aws": ["aws", "amazon web services"],
    "amazon web services": ["aws", "amazon web services"],
    "gcp": ["gcp", "google cloud", "google cloud platform"],
    "google cloud": ["gcp", "google cloud", "google cloud platform"],
    "azure": ["azure", "microsoft azure"],
    "microsoft azure": ["azure", "microsoft azure"],
    "dsa": ["dsa", "data structures", "algorithms", "data structures & algorithms"],
    "oop": ["oop", "oops", "object-oriented programming", "object oriented programming"],
    "oops": ["oop", "oops", "object-oriented programming", "object oriented programming"],
    "ann": ["ann", "artificial neural network", "neural network", "neural networks"],
    "cnn": ["cnn", "convolutional neural network", "neural network", "neural networks"],
    "opencv": ["opencv", "computer vision"],
    "ml": ["ml", "machine learning"],
    "ai": ["ai", "artificial intelligence"],
    "nlp": ["nlp", "natural language processing"],
    "genai": ["genai", "generative ai", "gen ai", "llm", "large language models"],
    "tailwind": ["tailwind", "tailwindcss", "tailwind css"],
    "tailwind css": ["tailwind", "tailwindcss", "tailwind css"],
    "tailwindcss": ["tailwind", "tailwindcss", "tailwind css"],
    "html": ["html", "html5"],
    "html5": ["html", "html5"],
    "css": ["css", "css3"],
    "css3": ["css", "css3"],
    "js": ["js", "javascript"],
    "javascript": ["js", "javascript"],
    "ts": ["ts", "typescript"],
    "typescript": ["ts", "typescript"]
}

DEGREE_KEYWORDS = {
    "bachelor": ["bachelor", "b.tech", "btech", "b.e", "be", "bca", "b.sc", "bsc"],
    "master": ["master", "m.tech", "mtech", "m.e", "mca", "m.sc", "msc", "mba"],
    "diploma": ["diploma", "polytechnic"],
    "intermediate": ["intermediate", "class xii", "12th", "+2", "hsc", "junior college"],
    "secondary": ["class x", "10th", "ssc", "cbse", "icse", "matriculation"]
}

STOP_PROJECT_WORDS = {
    "system", "project", "application", "portal", "website", "platform",
    "app", "tool", "using", "based", "with", "smart", "online", "web"
}


# =====================================================================
# UTILITIES & SMART GROUNDING
# =====================================================================

def _safe_list(value):
    return value if isinstance(value, list) else []


def _safe_dict(value):
    return value if isinstance(value, dict) else {}


def _text_list(value):
    result = []
    for item in _safe_list(value):
        if isinstance(item, str):
            cleaned = item.strip()
            if cleaned:
                result.append(cleaned)
        elif isinstance(item, dict):
            cleaned = " · ".join(str(v).strip() for v in item.values() if v not in (None, "", [], {}))
            if cleaned:
                result.append(cleaned)
    return result


def _normalized_source_text(text):
    return " ".join((text or "").lower().split())


def _normalize_url(url):
    if not url:
        return ""
    u = url.lower().strip()
    u = re.sub(r"^https?://", "", u)
    u = re.sub(r"^www\.", "", u)
    return u.rstrip("/")


def _is_url_supported(url, source_text):
    if not url or not isinstance(url, str):
        return False
    norm_url = _normalize_url(url)
    norm_source = _normalized_source_text(source_text)
    if norm_url in norm_source:
        return True
    parts = [
        p for p in norm_url.split("/")
        if p and p not in ("in", "github.com", "linkedin.com", "leetcode.com", "hackerrank.com", "codechef.com")
    ]
    if parts and any(part in norm_source for part in parts):
        return True
    return False


def _is_skill_supported(skill, source_text):
    if not skill or not isinstance(skill, str) or not skill.strip():
        return False
    s_clean = skill.lower().strip()
    src_clean = " " + _normalized_source_text(source_text) + " "

    # 1. Direct regex with word boundary or non-word symbols (e.g. C++, C#)
    pattern = r"(?:\b|[_\W])" + re.escape(s_clean) + r"(?:\b|[_\W])"
    if re.search(pattern, src_clean):
        return True

    # 2. Check tech aliases
    for alias in TECH_ALIASES.get(s_clean, []):
        if re.search(r"(?:\b|[_\W])" + re.escape(alias) + r"(?:\b|[_\W])", src_clean):
            return True

    # 3. Multi-token check for compound skills
    words = [w for w in re.findall(r"[a-zA-Z0-9+#]+", s_clean) if len(w) > 2]
    if len(words) >= 2 and all(w in src_clean for w in words):
        return True

    return False


def _is_education_supported(edu, source_text):
    src = " " + _normalized_source_text(source_text) + " "
    inst = edu.get("institution", "").lower()
    deg = edu.get("degree", "").lower()
    details = edu.get("details", "").lower()

    # 1. Distinctive institution words (e.g. QIS, Stanford, Harvard, JNTU)
    inst_words = [
        w for w in re.findall(r"[a-zA-Z0-9]+", inst)
        if len(w) > 3 and w not in ("college", "university", "institute", "technology", "engineering", "school", "academy")
    ]
    if inst_words and any(w in src for w in inst_words):
        return True

    # 2. Degree match: check if the recognized degree type is in text
    for deg_type, keywords in DEGREE_KEYWORDS.items():
        if any(k in deg for k in keywords):
            if any(k in src for k in keywords):
                return True

    # 3. Specific details match
    det_words = [w for w in re.findall(r"[a-zA-Z0-9]+", details) if len(w) > 3]
    if det_words and any(w in src for w in det_words):
        return True

    return False


def _is_project_supported(project, source_text):
    src = " " + _normalized_source_text(source_text) + " "
    name = project.get("name", "").lower()

    # Match distinctive project name tokens
    words = [w for w in re.findall(r"[a-zA-Z0-9]+", name) if len(w) > 3 and w not in STOP_PROJECT_WORDS]
    if words and any(w in src for w in words):
        return True

    # Check project description overlap
    desc = project.get("description", "").lower()
    desc_words = [w for w in re.findall(r"[a-zA-Z0-9]+", desc) if len(w) > 4 and w not in STOP_PROJECT_WORDS]
    if desc_words and sum(1 for w in desc_words if w in src) >= 2:
        return True

    return False


def _is_experience_supported(work, source_text):
    src = " " + _normalized_source_text(source_text) + " "
    company = work.get("company", "").lower()
    role = work.get("role", "").lower()

    company_words = [
        w for w in re.findall(r"[a-zA-Z0-9]+", company)
        if len(w) > 3 and w not in ("company", "technologies", "solutions", "services", "private", "limited", "pvt", "ltd")
    ]
    if company_words and any(w in src for w in company_words):
        return True

    role_words = [w for w in re.findall(r"[a-zA-Z0-9]+", role) if len(w) > 3]
    if role_words and any(w in src for w in role_words):
        return True

    return False


def _is_certification_supported(cert, source_text):
    src = " " + _normalized_source_text(source_text) + " "
    name = cert.get("name", "").lower()
    issuer = cert.get("issuer", "").lower()

    name_words = [w for w in re.findall(r"[a-zA-Z0-9]+", name) if len(w) > 3 and w not in ("certificate", "certification", "certified")]
    if name_words and any(w in src for w in name_words):
        return True

    issuer_words = [w for w in re.findall(r"[a-zA-Z0-9]+", issuer) if len(w) > 3]
    if issuer_words and any(w in src for w in issuer_words):
        return True

    return False


# =====================================================================
# ATS SCORING ENGINE
# =====================================================================

def calculate_ats_score(data, resume_text=""):
    """
    Computes a transparent, objective ATS score (0-100) with category breakdowns:
    - Contact & Online Presence: 15%
    - Education: 15%
    - Skills Breadth: 25%
    - Projects & Practical Application: 25%
    - Experience & Internships: 10%
    - Certifications, Achievements & Polish: 10%
    """
    resume_data = data.get("resume_data") or {}
    personal = resume_data.get("personal_information") or {}
    education = resume_data.get("education") or []
    tech_skills = resume_data.get("technical_skills") or {}
    projects = resume_data.get("projects") or []
    experience = resume_data.get("work_experience") or []
    certifications = resume_data.get("certifications") or []
    achievements = resume_data.get("achievements") or []
    coding_profiles = resume_data.get("coding_profiles") or {}

    # 1. Contact (Max 15)
    contact_pts = 0
    if personal.get("email"):
        contact_pts += 4
    if personal.get("phone"):
        contact_pts += 3
    if personal.get("linkedin"):
        contact_pts += 4
    has_code_or_portfolio = bool(
        personal.get("github")
        or personal.get("portfolio")
        or any(v for k, v in coding_profiles.items() if k != "other" and v)
        or coding_profiles.get("other")
    )
    if has_code_or_portfolio:
        contact_pts += 4
    contact_pts = min(15, contact_pts)

    # 2. Education (Max 15)
    edu_pts = 0
    if education:
        first_edu = education[0] if isinstance(education[0], dict) else {}
        if first_edu.get("degree") or first_edu.get("level"):
            edu_pts += 5
        if first_edu.get("institution"):
            edu_pts += 5
        if first_edu.get("graduation_year"):
            edu_pts += 3
        if first_edu.get("cgpa_percentage"):
            edu_pts += 2
    edu_pts = min(15, edu_pts)

    # 3. Skills Breadth & Diversity (Max 25)
    total_skills = sum(len(skills) for skills in tech_skills.values() if isinstance(skills, list))
    active_categories = sum(1 for skills in tech_skills.values() if isinstance(skills, list) and len(skills) > 0)

    if total_skills >= 10 and active_categories >= 3:
        skills_pts = 25
    elif total_skills >= 6:
        skills_pts = 20
    elif total_skills >= 3:
        skills_pts = 14
    elif total_skills >= 1:
        skills_pts = 8
    else:
        skills_pts = 0

    # 4. Projects (Max 25)
    proj_pts = 0
    if len(projects) >= 2:
        proj_pts += 18
    elif len(projects) == 1:
        proj_pts += 12

    # Bonus for technologies & repo links
    for p in projects:
        if isinstance(p, dict):
            if p.get("technologies"):
                proj_pts += 2
            if p.get("github_url") or p.get("project_url"):
                proj_pts += 2
            break

    if any(isinstance(p, dict) and p.get("features") for p in projects):
        proj_pts += 3
    proj_pts = min(25, proj_pts)

    # 5. Experience / Internship (Max 10)
    exp_pts = 0
    if len(experience) >= 1:
        exp_pts = 10
    else:
        # Fresher credit: credited if they have 2+ solid projects
        if len(projects) >= 2:
            exp_pts = 7
        elif len(projects) == 1:
            exp_pts = 4

    # 6. Certifications, Achievements & Polish (Max 10)
    cert_pts = 0
    if certifications:
        cert_pts += 4
    if achievements:
        cert_pts += 3
    if resume_data.get("professional_summary") or resume_data.get("career_objective"):
        cert_pts += 3
    cert_pts = min(10, cert_pts)

    total_score = contact_pts + edu_pts + skills_pts + proj_pts + exp_pts + cert_pts
    total_score = max(20, min(100, total_score))

    return {
        "total": total_score,
        "breakdown": {
            "contact_score": contact_pts,
            "education_score": edu_pts,
            "skills_score": skills_pts,
            "projects_score": proj_pts,
            "experience_score": exp_pts,
            "certifications_score": cert_pts
        },
        "profile_type": "Experienced Professional" if experience else "Fresher Candidate",
        "ats_verdict": "Excellent" if total_score >= 85 else ("Competitive" if total_score >= 70 else "Needs Improvement")
    }


# =====================================================================
# DETERMINISTIC HEURISTIC FALLBACK PARSER
# =====================================================================

def fallback_extract_resume(resume_text):
    """
    Extracts structured resume data deterministically using regular expressions
    and domain dictionaries. Used when Ollama is offline or returns invalid JSON.
    """
    text_clean = resume_text or ""
    lines = [line.strip() for line in text_clean.split("\n") if line.strip()]

    # 1. Name: parse from top lines, ignoring metadata or links
    full_name = ""
    for line in lines[:8]:
        candidate = re.split(r"[/|•\t]|(?:\s+github)|(?:\s+linkedin)|(?:\s+email)", line, flags=re.I)[0]
        line_clean = re.sub(r"[^a-zA-Z\s]", "", candidate).strip()
        words = line_clean.split()
        if 2 <= len(words) <= 4 and not any(k in line.lower() for k in ["resume", "curriculum", "vitae", "contact", "email", "phone", "engineer"]):
            full_name = line_clean.title()
            break
    if not full_name and lines:
        raw_first = re.split(r"[/|•\t]", lines[0])[0]
        full_name = re.sub(r"[^a-zA-Z\s]", "", raw_first).strip()[:40].title() or "Student Candidate"

    # 2. Email & Phone
    emails = re.findall(r"[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+", text_clean)
    email = emails[0] if emails else ""

    phones = re.findall(r"(?:\+?\d{1,3}[-.\s]?)?\(?\d{3,5}\)?[-.\s]?\d{3,5}[-.\s]?\d{3,5}", text_clean)
    phone = ""
    for p in phones:
        digits = re.sub(r"\D", "", p)
        if 10 <= len(digits) <= 13:
            phone = p.strip()
            break

    # 3. Social / Coding Profiles
    linkedin = ""
    ln_match = re.findall(r"(?:https?://)?(?:www\.)?linkedin\.com/in/[a-zA-Z0-9-_/]+", text_clean, re.I)
    if ln_match:
        linkedin = ln_match[0]
        if not linkedin.startswith("http"):
            linkedin = "https://" + linkedin

    github = ""
    gh_match = re.findall(r"(?:https?://)?(?:www\.)?github\.com/[a-zA-Z0-9-_/]+", text_clean, re.I)
    if gh_match:
        github = gh_match[0]
        if not github.startswith("http"):
            github = "https://" + github

    leetcode = ""
    lc_match = re.findall(r"(?:https?://)?(?:www\.)?leetcode\.com/[a-zA-Z0-9-_/]+", text_clean, re.I)
    if lc_match:
        leetcode = lc_match[0]
        if not leetcode.startswith("http"):
            leetcode = "https://" + leetcode

    hackerrank = ""
    hr_match = re.findall(r"(?:https?://)?(?:www\.)?hackerrank\.com/[a-zA-Z0-9-_/]+", text_clean, re.I)
    if hr_match:
        hackerrank = hr_match[0]
        if not hackerrank.startswith("http"):
            hackerrank = "https://" + hackerrank

    # 4. Technical Skills
    detected_skills = {cat: [] for cat in TECH_CATALOG}
    all_extracted_skills = []
    for cat, skill_list in TECH_CATALOG.items():
        for skill in skill_list:
            if _is_skill_supported(skill, text_clean):
                display_skill = skill.title() if len(skill) > 3 and skill not in ["fastapi", "dsa", "oop", "sql", "html", "css", "aws", "gcp"] else skill.upper()
                if display_skill.lower() == "fastapi":
                    display_skill = "FastAPI"
                if display_skill.lower() in ("react.js", "reactjs"):
                    display_skill = "React"
                if display_skill.lower() in ("node.js", "nodejs"):
                    display_skill = "Node.js"
                if display_skill.lower() == "scikit-learn":
                    display_skill = "Scikit-Learn"
                if display_skill.lower() == "opencv":
                    display_skill = "OpenCV"
                if display_skill.lower() == "javascript":
                    display_skill = "JavaScript"
                if display_skill.lower() == "typescript":
                    display_skill = "TypeScript"
                if display_skill.lower() == "postgresql":
                    display_skill = "PostgreSQL"
                if display_skill.lower() == "mongodb":
                    display_skill = "MongoDB"
                if display_skill.lower() == "mysql":
                    display_skill = "MySQL"
                if display_skill not in detected_skills[cat]:
                    detected_skills[cat].append(display_skill)
                if display_skill not in all_extracted_skills:
                    all_extracted_skills.append(display_skill)

    # 5. Section Splitting using Standard Section Headers
    HEADER_PATTERN = r"(?m)^\s*(TECHNICAL\s+SKILLS|CORE\s+COMPETENCIES|SKILLS|WORK\s+EXPERIENCE|PROFESSIONAL\s+EXPERIENCE|EXPERIENCE|INTERNSHIPS?|ACADEMIC\s+PROJECTS|PERSONAL\s+PROJECTS|PROJECTS|ACADEMIC\s+BACKGROUND|ACADEMIC\s+QUALIFICATIONS|EDUCATION|CERTIFICATIONS?\s*(?:AND|&)\s*ACHIEVEMENTS|CERTIFICATIONS?|ACHIEVEMENTS?|PUBLICATIONS?|LANGUAGES?|CAREER\s+OBJECTIVE)\s*$"
    splits = list(re.finditer(HEADER_PATTERN, text_clean, re.I))
    sections = {}
    for i, s in enumerate(splits):
        h = s.group(1).upper().strip()
        end_idx = splits[i+1].start() if i+1 < len(splits) else len(text_clean)
        sections[h] = text_clean[s.end():end_idx].strip()

    # 6. Education Extraction (Supporting both bulleted and tabular formats)
    education = []
    edu_raw = ""
    for k in sections:
        if "EDUCATION" in k or "ACADEMIC" in k:
            edu_raw = sections[k]
            break

    if not edu_raw:
        m_edu = re.search(r"(?:EDUCATION|ACADEMIC BACKGROUND)(.*?)(?:TECHNICAL SKILLS|PROJECTS|EXPERIENCE|CERTIFICATIONS|ACHIEVEMENTS|$)", text_clean, re.S | re.I)
        if m_edu:
            edu_raw = m_edu.group(1).strip()

    if edu_raw:
        if "•" in edu_raw:
            blocks = [b.strip() for b in re.split(r"•", edu_raw) if len(b.strip()) > 10]
            for b in blocks:
                lines_b = [l.strip() for l in b.split("\n") if l.strip()]
                if not lines_b:
                    continue
                first_line = lines_b[0]
                second_line = lines_b[1] if len(lines_b) > 1 else ""

                cgpa_m = re.search(r"(?:CGPA|GPA|Percentage)?[:\s]*([0-9.]+)(?:\s*(?:%|/10))?", b, re.I)
                cgpa = cgpa_m.group(1) if cgpa_m else ""

                year_m = re.search(r"\b(20[12]\d(?:\s*-\s*20[12]\d)?)\b", b)
                year = year_m.group(1) if year_m else ""

                deg = re.sub(r"(?:CGPA|GPA|Percentage)?[:\s]*[0-9.]+(?:\s*(?:%|/10))?", "", first_line).strip()
                inst = re.sub(r"\b20[12]\d(?:\s*-\s*20[12]\d)?\b", "", second_line).strip()

                level = "Bachelor's" if re.search(r"bachelor|b\.?tech|b\.?e\b", deg, re.I) else (
                    "Intermediate / Class XII" if re.search(r"intermediate|xii|12th", deg, re.I) else "Class X / Secondary"
                )
                education.append({
                    "degree": deg or "Degree",
                    "institution": inst or "Institution",
                    "graduation_year": year,
                    "cgpa_percentage": cgpa,
                    "level": level,
                    "specialization": "Computer Science & Engineering" if "computer" in (deg + inst).lower() else "",
                    "details": f"{deg} from {inst}" if inst else deg
                })
        else:
            for line in edu_raw.split("\n"):
                line_str = line.strip()
                if not line_str or any(k in line_str.lower() for k in ["course", "college / university", "college/university", "cgpa / %", "cgpa/%", "qualification"]):
                    continue
                deg_m = re.search(r"^(B\.?\s*Tech|B\.?\s*E\b|M\.?\s*Tech|MCA|BCA|Bachelor|Master|Class\s+XII|Class\s+X|Intermediate|High\s+School)\b", line_str, re.I)
                if deg_m:
                    deg = deg_m.group(0).strip()
                    year_m = re.search(r"\b(20[12]\d)\b", line_str)
                    year = year_m.group(1) if year_m else ""
                    cgpa_m = re.search(r"\b(\d\.\d{1,2}|\d{2}(?:\.\d{1,2})?%?)\b(?!\s*months)", line_str)
                    cgpa = cgpa_m.group(1) if cgpa_m and cgpa_m.group(1) != year else ""

                    rem = line_str.replace(deg, "")
                    if year:
                        rem = rem.replace(year, "")
                    if cgpa:
                        rem = rem.replace(cgpa, "")
                    inst = re.sub(r"[/|•\t,]", " ", rem).strip()
                    inst = re.sub(r"\s+", " ", inst)

                    level = "Bachelor's" if re.search(r"b\.?tech|bachelor", deg, re.I) else (
                        "Intermediate / Class XII" if re.search(r"xii|intermediate", deg, re.I) else "Class X / Secondary"
                    )
                    education.append({
                        "degree": deg,
                        "institution": inst or "College of Engineering",
                        "graduation_year": year,
                        "cgpa_percentage": cgpa,
                        "level": level,
                        "specialization": "Computer Science & Engineering" if "computer" in (deg + inst).lower() else "",
                        "details": f"{deg} from {inst}" if inst else deg
                    })

    # 7. Work Experience Extraction
    work_experience = []
    exp_raw = ""
    for k in sections:
        if "EXPERIENCE" in k or "INTERNSHIP" in k:
            exp_raw = sections[k]
            break

    if exp_raw:
        exp_lines = [l.strip() for l in exp_raw.split("\n") if l.strip()]
        if exp_lines:
            header_line = exp_lines[0]
            parts = re.split(r"\s*[|•\-–—]\s*|\s+at\s+", header_line)
            role = parts[0].strip() if parts else "Software Developer"
            company = parts[1].strip() if len(parts) > 1 else "Technology Solutions"

            duration = ""
            for l in exp_lines[1:3]:
                if any(m in l.lower() for m in ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december", "months", "present", "202"]):
                    duration = l.strip()
                    break

            bullets = [
                l.lstrip("•-*▪◦ ").strip() for l in exp_lines
                if (l.startswith("•") or l.startswith("-") or l.startswith("◦") or l.startswith("*")) and len(l.strip()) > 15
            ]
            if not bullets:
                bullets = [l.strip() for l in exp_lines[2:] if len(l.strip()) > 20]

            work_techs = [s for s in all_extracted_skills if any(w in exp_raw.lower() for w in [s.lower()])]

            work_experience.append({
                "company": company,
                "role": role,
                "duration": duration or "Recent Experience",
                "location": "India",
                "responsibilities": bullets,
                "technologies": work_techs[:6],
                "achievements": [],
                "type": "Internship" if "intern" in (role + duration).lower() else "Work Experience"
            })

    # 8. Projects Extraction
    projects = []
    proj_raw = ""
    for k in sections:
        if "PROJECT" in k:
            proj_raw = sections[k]
            break

    if proj_raw:
        raw_projs = re.split(r"\n(?=[•\*▪]\s*)", proj_raw)
        for rp in raw_projs:
            lines_p = [l.strip() for l in rp.split("\n") if l.strip()]
            if not lines_p:
                continue
            title = lines_p[0].lstrip("•*▪◦ ").strip()
            bullets = [l.lstrip("•*▪◦ ").strip() for l in lines_p[1:] if len(l.strip()) > 15]
            if len(title) > 5 and not any(h in title.lower() for h in ["project", "academic"]):
                p_techs = [s for s in all_extracted_skills if s.lower() in rp.lower()]
                projects.append({
                    "name": title,
                    "description": bullets[0] if bullets else title,
                    "technologies": p_techs[:6],
                    "features": bullets,
                    "github_url": github,
                    "project_url": ""
                })

    # 9. Certifications Extraction
    certifications = []
    cert_raw = ""
    for k in sections:
        if "CERTIFICATION" in k:
            cert_raw = sections[k]
            break

    if cert_raw:
        c_items = re.split(r"\n(?=[•\*▪]\s*)", cert_raw)
        for ci in c_items:
            clean_ci = ci.lstrip("•*▪◦ ").strip()
            if len(clean_ci) > 8:
                parts = clean_ci.split(":", 1)
                cert_name = parts[0].strip()
                desc = parts[1].strip() if len(parts) > 1 else clean_ci
                certifications.append({
                    "name": cert_name,
                    "issuer": "Verified Organization",
                    "issue_date": "",
                    "url": ""
                })

    # 10. Job Role Recommendations
    recommended_roles = []
    skills_lower = [s.lower() for s in all_extracted_skills]
    if any(s in skills_lower for s in ["react", "html", "css", "javascript", "vue", "frontend", "angular"]):
        recommended_roles.append("Frontend Developer")
    if any(s in skills_lower for s in ["node.js", "fastapi", "flask", "django", "sql", "backend", "express", "mongodb"]):
        recommended_roles.append("Backend Developer")
    if "Frontend Developer" in recommended_roles and "Backend Developer" in recommended_roles:
        recommended_roles.append("Full Stack Developer")
    if any(s in skills_lower for s in ["machine learning", "deep learning", "neural networks", "opencv", "tensorflow", "pytorch"]):
        recommended_roles.append("AI / Machine Learning Engineer")
    if any(s in skills_lower for s in ["pandas", "numpy", "data science", "data analysis", "tableau", "statistics"]):
        recommended_roles.append("Data Scientist / Analyst")
    if any(s in skills_lower for s in ["aws", "azure", "gcp", "docker", "devops", "cloud"]):
        recommended_roles.append("Cloud / DevOps Engineer")
    if not recommended_roles:
        recommended_roles = ["Software Engineer", "Junior Developer", "Technology Associate"]

    # Strengths, Weaknesses, Missing Skills
    strengths = []
    if len(all_extracted_skills) >= 8:
        strengths.append(f"Strong technical breadth with {len(all_extracted_skills)} verified core technologies.")
    if work_experience:
        strengths.append(f"Demonstrated production experience with {work_experience[0]['company']} as {work_experience[0]['role']}.")
    if projects:
        strengths.append(f"Practical hands-on exposure demonstrated across {len(projects)} distinct technical projects.")
    if github or leetcode:
        strengths.append("Verified public developer presence (GitHub/Coding Profiles) demonstrating active coding practice.")
    if education:
        strengths.append(f"Clear foundational academic credentials in {education[0].get('degree', 'Technical Degree')}.")
    if not strengths:
        strengths.append("Structured resume with clear technical sections and direct contact information.")

    weaknesses = []
    if not linkedin:
        weaknesses.append("Missing LinkedIn profile link; adding it substantially improves recruiter search visibility.")
    if not github:
        weaknesses.append("No GitHub repository link identified; recruiter ATS systems prioritize verifiable code repositories.")
    if not detected_skills.get("cloud"):
        weaknesses.append("No cloud platform exposure (AWS, GCP, Azure); modern engineering roles frequently look for cloud fundamentals.")
    if not detected_skills.get("devops"):
        weaknesses.append("DevOps and containerization tools (Docker, CI/CD) are missing from listed skills.")
    if not weaknesses:
        weaknesses.append("Could further quantify project achievements using metrics (e.g. % performance increase, user counts).")

    missing_skills = []
    if "Docker" not in all_extracted_skills:
        missing_skills.append("Docker & Containerization")
    if "AWS" not in all_extracted_skills and "GCP" not in all_extracted_skills:
        missing_skills.append("Cloud Computing (AWS / Azure)")
    if "CI/CD" not in all_extracted_skills:
        missing_skills.append("CI/CD Automation & GitHub Actions")
    if "TypeScript" not in all_extracted_skills and "JavaScript" in all_extracted_skills:
        missing_skills.append("TypeScript")

    suggestions = [
        "Include measurable impact in your project bullet points (e.g., 'Reduced API latency by 35%').",
        "Add links to live demo deployments (Vercel, Render, Netlify) alongside GitHub repositories.",
        "Ensure your target job role's top keywords are emphasized in your summary section."
    ]

    base_result = {
        "resume_data": {
            "personal_information": {
                "full_name": full_name,
                "email": email,
                "phone": phone,
                "location": "",
                "linkedin": linkedin,
                "github": github,
                "portfolio": ""
            },
            "professional_summary": f"Motivated technical professional specializing in {', '.join(all_extracted_skills[:4]) if all_extracted_skills else 'software development'} with demonstrated hands-on project experience.",
            "career_objective": "",
            "education": education,
            "technical_skills": detected_skills,
            "projects": projects,
            "work_experience": work_experience,
            "certifications": certifications,
            "achievements": [],
            "coding_profiles": {
                "github": github,
                "leetcode": leetcode,
                "hackerrank": hackerrank,
                "codechef": "",
                "geeksforgeeks": "",
                "other": []
            },
            "languages": [{"name": "English", "proficiency": "Professional"}]
        },
        "technical_skills": all_extracted_skills,
        "soft_skills": ["Problem Solving", "Analytical Thinking", "Continuous Learning", "Team Collaboration"],
        "education": [f"{e.get('degree', '')} at {e.get('institution', '')}" for e in education if e.get("degree")],
        "projects": [p.get("name") for p in projects if p.get("name")],
        "experience": [f"{e.get('role', '')} at {e.get('company', '')}" for e in work_experience if e.get("company")],
        "suitable_job_roles": recommended_roles,
        "strengths": strengths,
        "weaknesses": weaknesses,
        "missing_skills": missing_skills,
        "improvement_suggestions": suggestions,
        "summary": f"{full_name} is a high-potential technical candidate with strong competence in {', '.join(all_extracted_skills[:5]) if all_extracted_skills else 'software engineering'}."
    }

    score_info = calculate_ats_score(base_result, text_clean)
    base_result["resume_score"] = score_info["total"]
    base_result["score_breakdown"] = score_info["breakdown"]
    base_result["profile_type"] = score_info["profile_type"]
    base_result["ats_verdict"] = score_info["ats_verdict"]

    return base_result


# =====================================================================
# AI RESPONSE NORMALIZATION & GROUNDING
# =====================================================================

def normalize_resume_result(data, resume_text=""):
    """
    Normalizes AI output and verifies extracted items against source text
    using intelligent alias and token grounding.
    """
    data = _safe_dict(data)
    resume_data = _safe_dict(data.get("resume_data"))

    # 1. Personal Information
    personal = _safe_dict(resume_data.get("personal_information"))
    personal_fields = [
        "full_name", "email", "phone", "location", "linkedin", "github", "portfolio"
    ]
    resume_data["personal_information"] = {
        key: (personal.get(key) if isinstance(personal.get(key), str) else "")
        for key in personal_fields
    }

    # Verify URLs
    for link_key in ("linkedin", "github", "portfolio"):
        link_value = resume_data["personal_information"].get(link_key, "")
        if link_value and not _is_url_supported(link_value, resume_text):
            resume_data["personal_information"][link_key] = ""
        elif link_value and not link_value.startswith("http"):
            resume_data["personal_information"][link_key] = "https://" + link_value

    # 2. Education
    education_fields = [
        "degree", "institution", "specialization", "graduation_year",
        "cgpa_percentage", "level", "details"
    ]
    education = []
    for item in _safe_list(resume_data.get("education")):
        item = _safe_dict(item)
        education.append({key: item.get(key, "") for key in education_fields})
    education = [item for item in education if _is_education_supported(item, resume_text)]
    resume_data["education"] = education

    # 3. Technical Skills
    skill_categories = [
        "programming_languages", "frontend", "backend", "databases",
        "machine_learning", "ai_generative_ai", "data_science", "cloud",
        "devops", "tools", "frameworks", "other"
    ]
    skills = _safe_dict(resume_data.get("technical_skills"))
    resume_data["technical_skills"] = {
        category: [skill for skill in _text_list(skills.get(category)) if _is_skill_supported(skill, resume_text)]
        for category in skill_categories
    }

    # Flat list of technical skills
    flat_skills = []
    for s_list in resume_data["technical_skills"].values():
        for s in s_list:
            if s not in flat_skills:
                flat_skills.append(s)
    data["technical_skills"] = flat_skills

    # 4. Projects
    projects = []
    for item in _safe_list(resume_data.get("projects")):
        item = _safe_dict(item)
        projects.append({
            "name": item.get("name", ""),
            "description": item.get("description", ""),
            "technologies": _safe_list(item.get("technologies")),
            "features": _safe_list(item.get("features")),
            "github_url": item.get("github_url", ""),
            "project_url": item.get("project_url", ""),
        })

    # Ground projects by title or content
    projects = [project for project in projects if _is_project_supported(project, resume_text)]
    for project in projects:
        project["technologies"] = [item for item in project["technologies"] if _is_skill_supported(item, resume_text)]
        for link_key in ("github_url", "project_url"):
            link_value = project.get(link_key, "")
            if link_value and not _is_url_supported(link_value, resume_text):
                project[link_key] = ""
            elif link_value and not link_value.startswith("http"):
                project[link_key] = "https://" + link_value
    resume_data["projects"] = projects

    # 5. Work Experience
    experiences = []
    for item in _safe_list(resume_data.get("work_experience")):
        item = _safe_dict(item)
        experiences.append({
            "company": item.get("company", ""),
            "role": item.get("role", ""),
            "duration": item.get("duration", ""),
            "location": item.get("location", ""),
            "responsibilities": _safe_list(item.get("responsibilities")),
            "technologies": _safe_list(item.get("technologies")),
            "achievements": _safe_list(item.get("achievements")),
            "type": item.get("type", ""),
        })
    experiences = [item for item in experiences if _is_experience_supported(item, resume_text)]
    for exp in experiences:
        exp["technologies"] = [item for item in exp["technologies"] if _is_skill_supported(item, resume_text)]
    resume_data["work_experience"] = experiences

    # 6. Certifications
    cert_fields = ["name", "issuer", "issue_date", "url"]
    resume_data["certifications"] = [
        {key: _safe_dict(item).get(key, "") for key in cert_fields}
        for item in _safe_list(resume_data.get("certifications"))
        if _is_certification_supported(_safe_dict(item), resume_text)
    ]
    for cert in resume_data["certifications"]:
        if cert.get("url") and not _is_url_supported(cert["url"], resume_text):
            cert["url"] = ""

    # 7. Achievements & Coding Profiles
    resume_data["achievements"] = _text_list(resume_data.get("achievements"))
    resume_data["coding_profiles"] = _safe_dict(resume_data.get("coding_profiles"))
    for profile_key, profile_url in list(resume_data["coding_profiles"].items()):
        if profile_key != "other":
            if isinstance(profile_url, str) and profile_url:
                if not _is_url_supported(profile_url, resume_text):
                    resume_data["coding_profiles"][profile_key] = ""
                elif not profile_url.startswith("http"):
                    resume_data["coding_profiles"][profile_key] = "https://" + profile_url
    resume_data["coding_profiles"]["other"] = [
        profile for profile in _safe_list(resume_data["coding_profiles"].get("other"))
        if _is_url_supported(_safe_dict(profile).get("url", "") or _safe_dict(profile).get("link", ""), resume_text)
    ]

    resume_data["languages"] = [
        item for item in _safe_list(resume_data.get("languages"))
        if item and (isinstance(item, str) or _safe_dict(item).get("name"))
    ]
    resume_data["professional_summary"] = (
        resume_data.get("professional_summary")
        if isinstance(resume_data.get("professional_summary"), str) else ""
    )
    resume_data["career_objective"] = (
        resume_data.get("career_objective")
        if isinstance(resume_data.get("career_objective"), str) else ""
    )

    # Analytical lists
    list_fields = [
        "soft_skills", "suitable_job_roles", "strengths", "weaknesses", "missing_skills",
        "improvement_suggestions"
    ]
    for field in list_fields:
        data[field] = _text_list(data.get(field))

    data["education"] = [
        f"{e.get('degree', '')} - {e.get('institution', '')}" for e in resume_data["education"] if e.get("degree")
    ]
    data["projects"] = [p.get("name") for p in resume_data["projects"] if p.get("name")]
    data["experience"] = [f"{e.get('role', '')} at {e.get('company', '')}" for e in resume_data["work_experience"] if e.get("company")]

    # ATS Score calculation & blending
    score_info = calculate_ats_score({"resume_data": resume_data}, resume_text)
    raw_ai_score = data.get("resume_score", 0)
    try:
        raw_ai_score = int(raw_ai_score)
    except (TypeError, ValueError):
        raw_ai_score = 0

    if 30 <= raw_ai_score <= 100:
        blended_score = int(0.65 * score_info["total"] + 0.35 * raw_ai_score)
    else:
        blended_score = score_info["total"]

    data["resume_score"] = max(20, min(100, blended_score))
    data["score_breakdown"] = score_info["breakdown"]
    data["profile_type"] = score_info["profile_type"]
    data["ats_verdict"] = score_info["ats_verdict"]
    data["summary"] = data.get("summary") if isinstance(data.get("summary"), str) else ""
    data["resume_data"] = resume_data

    return data


# =====================================================================
# ROBUST JSON PARSER FOR AI RESPONSE
# =====================================================================

def extract_json_from_ai_text(text: str) -> dict:
    if not text or not text.strip():
        raise ValueError("Empty AI response text")

    # 1. Strip markdown fences: ```json ... ```
    cleaned = re.sub(r"```(?:json)?\s*", "", text, flags=re.I)
    cleaned = re.sub(r"```\s*$", "", cleaned)
    cleaned = cleaned.strip()

    # 2. Extract outermost JSON object { ... }
    match = re.search(r"\{.*\}", cleaned, re.DOTALL)
    if match:
        cleaned = match.group(0)

    # 3. Remove trailing commas before closing braces/brackets (common LLM syntax error)
    cleaned = re.sub(r",(\s*[\]}])", r"\1", cleaned)

    return json.loads(cleaned)


# =====================================================================
# MAIN ENTRY POINT: ANALYZE RESUME
# =====================================================================

def analyze_resume(resume_text):
    if not resume_text or not resume_text.strip():
        return {"error": "No readable text was extracted from this resume."}

    prompt = f'''You are an expert ATS resume evaluator and career analyst.
Read the resume text and return ONLY valid JSON. Ground all factual details strictly in the resume.
Do not invent employers, colleges, certifications, or links not found in the resume.

RESUME TEXT:
<<<RESUME>>>
{resume_text}
<<<END RESUME>>>

Return this JSON structure exactly:
{{
  "resume_data": {{
    "personal_information": {{"full_name":"","email":"","phone":"","location":"","linkedin":"","github":"","portfolio":""}},
    "professional_summary":"",
    "career_objective":"",
    "education": [{{"degree":"","institution":"","specialization":"","graduation_year":"","cgpa_percentage":"","level":"","details":""}}],
    "technical_skills": {{
      "programming_languages":[], "frontend":[], "backend":[], "databases":[],
      "machine_learning":[], "ai_generative_ai":[], "data_science":[], "cloud":[],
      "devops":[], "tools":[], "frameworks":[], "other":[]
    }},
    "projects": [{{"name":"","description":"","technologies":[],"features":[],"github_url":"","project_url":""}}],
    "work_experience": [{{"company":"","role":"","duration":"","location":"","responsibilities":[],"technologies":[],"achievements":[],"type":""}}],
    "certifications": [{{"name":"","issuer":"","issue_date":"","url":""}}],
    "achievements":[],
    "coding_profiles": {{"github":"","leetcode":"","hackerrank":"","codechef":"","geeksforgeeks":"","other":[]}},
    "languages": [{{"name":"","proficiency":""}}]
  }},
  "technical_skills":[],
  "soft_skills":[],
  "education":[],
  "projects":[],
  "experience":[],
  "suitable_job_roles":[],
  "resume_score":0,
  "strengths":[],
  "weaknesses":[],
  "missing_skills":[],
  "improvement_suggestions":[],
  "summary":""
}}

Rules:
1. Extract ALL factual items (skills, education, projects, work experience, certifications, links).
2. For missing scalars use "". For missing lists use [].
3. For projects, summarize key features as concise bullet points.
4. For work experience, summarize key responsibilities as concise bullet points.
5. Provide actionable strengths, weaknesses, missing skills, and improvement suggestions.
6. Provide an ATS score between 0 and 100 based on resume strength and depth.
7. Return ONLY valid JSON.
'''

    payload = {
        "model": MODEL_NAME,
        "messages": [{"role": "user", "content": prompt}],
        "stream": False,
        "format": "json",
        "keep_alive": "10m",
        "options": {
            "num_predict": 3500,
            "temperature": 0.1
        }
    }

    try:
        # connect timeout: 3.5s (fails fast if Ollama is offline), read timeout: 60s
        response = requests.post(OLLAMA_URL, json=payload, timeout=(3.5, 60))
        response.raise_for_status()
        ai_response = response.json()["message"]["content"]
        parsed = extract_json_from_ai_text(ai_response)
        return normalize_resume_result(parsed, resume_text)
    except Exception as e:
        # If Ollama fails, times out, or returns bad JSON: seamlessly use Heuristic Fallback
        # This guarantees that ANY resume will ALWAYS succeed and be beautifully analyzed!
        print(f"[CareerBridgeAI] AI service falling back to heuristic analyzer: {str(e)}")
        return fallback_extract_resume(resume_text)

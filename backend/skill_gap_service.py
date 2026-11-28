import re

INDUSTRY_ROLES = [
    {
        "id": "full-stack-developer",
        "title": "Full Stack Developer",
        "category": "Web Engineering",
        "description": "Architects, develops, and maintains both client-side and server-side web applications, APIs, and databases.",
        "core_skills": ["JavaScript", "React", "Node.js", "Python", "SQL", "RESTful APIs", "HTML", "CSS", "Git"],
        "bonus_skills": ["TypeScript", "Docker", "MongoDB", "FastAPI", "Next.js", "CI/CD", "Redis", "Tailwind CSS"],
        "estimated_weeks": "3 - 5 weeks",
        "recommended_projects": [
            "Full-Stack Web Platform with JWT Auth, Payment Processing, and Relational Database",
            "Interactive Real-Time Dashboard integrating RESTful APIs and Responsive UI"
        ]
    },
    {
        "id": "frontend-developer",
        "title": "Frontend Developer",
        "category": "Web Engineering",
        "description": "Specializes in building responsive, high-performance, and visually engaging user interfaces.",
        "core_skills": ["HTML", "CSS", "JavaScript", "React", "TypeScript", "Tailwind CSS", "Git", "RESTful APIs"],
        "bonus_skills": ["Next.js", "Redux", "Vite", "Vue.js", "Angular", "Responsive Design", "Figma", "Web Performance"],
        "estimated_weeks": "2 - 4 weeks",
        "recommended_projects": [
            "Interactive Analytics Dashboard with Recharts, Dark Mode, and Filtering",
            "High-Performance Modern Single Page Application with Clean State Management"
        ]
    },
    {
        "id": "backend-developer",
        "title": "Backend Developer",
        "category": "Software Engineering",
        "description": "Builds secure, scalable APIs, business logic, microservices, and database architectures.",
        "core_skills": ["Python", "FastAPI", "SQL", "MySQL", "PostgreSQL", "RESTful APIs", "Git", "Object-Oriented Programming (OOP)"],
        "bonus_skills": ["Docker", "MongoDB", "Redis", "Linux", "Microservices", "CI/CD", "AWS", "Node.js"],
        "estimated_weeks": "3 - 6 weeks",
        "recommended_projects": [
            "High-Throughput Microservice with Token Authentication, Caching, and Rate Limiting",
            "Scalable Event Management API with Database Aggregations and Background Tasks"
        ]
    },
    {
        "id": "ai-ml-engineer",
        "title": "AI / Machine Learning Engineer",
        "category": "Artificial Intelligence",
        "description": "Designs, trains, and deploys predictive machine learning and deep learning models into production.",
        "core_skills": ["Python", "Machine Learning", "Scikit-Learn", "Pandas", "NumPy", "Data Science", "SQL", "Git"],
        "bonus_skills": ["Deep Learning", "TensorFlow", "PyTorch", "Computer Vision", "OpenCV", "NLP", "Generative AI", "FastAPI", "Docker", "MLOps"],
        "estimated_weeks": "4 - 8 weeks",
        "recommended_projects": [
            "Computer Vision Edge Detection & Object Recognition System",
            "End-to-End Machine Learning Pipeline with Model Serving via FastAPI REST API"
        ]
    },
    {
        "id": "data-scientist",
        "title": "Data Scientist & Analyst",
        "category": "Data Science",
        "description": "Extracts actionable business insights, builds statistical models, and creates data visualizations.",
        "core_skills": ["Python", "SQL", "Pandas", "NumPy", "Data Analysis", "Data Visualization", "Matplotlib", "Seaborn", "Statistics"],
        "bonus_skills": ["Machine Learning", "Tableau", "Power BI", "Scikit-Learn", "Hypothesis Testing", "Exploratory Data Analysis (EDA)", "PySpark"],
        "estimated_weeks": "3 - 5 weeks",
        "recommended_projects": [
            "Customer Churn & Revenue Analytics Dashboard with Statistical Forecasting",
            "Exploratory Data Analysis and Cohort Retention Model on Real-World Datasets"
        ]
    },
    {
        "id": "cloud-devops-engineer",
        "title": "Cloud & DevOps Engineer",
        "category": "Infrastructure & Cloud",
        "description": "Automates continuous integration, containerization, cloud infrastructure, and deployment pipelines.",
        "core_skills": ["Linux", "Git", "Docker", "CI/CD", "AWS", "Bash", "Networking Fundamentals"],
        "bonus_skills": ["Kubernetes", "Terraform", "GitHub Actions", "Azure", "GCP", "Python", "Prometheus", "Ansible"],
        "estimated_weeks": "4 - 8 weeks",
        "recommended_projects": [
            "Automated Multi-Stage CI/CD Pipeline deploying Containerized Apps to Cloud",
            "Infrastructure-as-Code Setup with Terraform and Dockerized Microservices"
        ]
    }
]

from resume_parser import canonical_skill

# Having the skill on the left implies the student also has the skills on the right.
# (Someone who lists MySQL knows SQL; Matplotlib is data visualization, etc.)
SKILL_IMPLIES = {
    "MySQL": ["SQL"], "PostgreSQL": ["SQL"], "SQLite": ["SQL"], "Oracle Database": ["SQL"],
    "PL/SQL": ["SQL"], "MariaDB": ["SQL"],
    "Matplotlib": ["Data Visualization"], "Seaborn": ["Data Visualization"],
    "Plotly": ["Data Visualization"], "Power BI": ["Data Visualization"],
    "Tableau": ["Data Visualization"],
    "GitHub Actions": ["CI/CD"], "Jenkins": ["CI/CD"],
    "GitHub": ["Git"], "GitLab": ["Git"], "Bitbucket": ["Git"],
    "EDA": ["Data Analysis"], "Data Cleaning": ["Data Analysis"],
    "OpenCV": ["Computer Vision"], "YOLO": ["Computer Vision"],
    "CNN": ["Deep Learning", "Neural Networks"], "RNN": ["Deep Learning", "Neural Networks"],
    "LSTM": ["Deep Learning", "Neural Networks"], "Neural Networks": ["Deep Learning"],
    "Scikit-learn": ["Machine Learning"], "XGBoost": ["Machine Learning"],
    "Supervised Learning": ["Machine Learning"], "Unsupervised Learning": ["Machine Learning"],
    "Next.js": ["React"], "Express.js": ["Node.js"], "React Native": ["React"],
    "LLMs": ["Generative AI"], "LangChain": ["Generative AI"], "RAG": ["Generative AI"],
    "Kubernetes": ["Docker"], "Tailwind CSS": ["CSS"], "SASS": ["CSS"], "Bootstrap": ["CSS"],
}


def _normalize(skill) -> str:
    """Catalog name for known skills, lower-case text otherwise."""
    return canonical_skill(str(skill)) or str(skill).strip().lower()


def _candidate_set(candidate_skills: list) -> set:
    result = set()
    for skill in candidate_skills or []:
        name = _normalize(skill)
        result.add(name)
        result.update(SKILL_IMPLIES.get(name, []))
    return result


def _match_single_skill(target_skill: str, candidate_skills) -> bool:
    """Exact match on normalized names (no substring tricks: 'C' must not match 'JavaScript')."""
    candidates = candidate_skills if isinstance(candidate_skills, set) else _candidate_set(candidate_skills)
    return _normalize(target_skill) in candidates


JOB_READY_THRESHOLD = 85
CORE_WEIGHT = 0.75
BONUS_WEIGHT = 0.25

# Typical weeks for a student to become comfortable with a skill (part-time study)
# and an official place to start learning it. Unknown skills default to 2 weeks.
SKILL_LEARNING = {
    "Python": (3, "https://docs.python.org/3/tutorial/"),
    "JavaScript": (3, "https://developer.mozilla.org/en-US/docs/Learn/JavaScript"),
    "TypeScript": (2, "https://www.typescriptlang.org/docs/"),
    "HTML": (1, "https://developer.mozilla.org/en-US/docs/Learn/HTML"),
    "CSS": (2, "https://developer.mozilla.org/en-US/docs/Learn/CSS"),
    "React": (3, "https://react.dev/learn"),
    "Next.js": (2, "https://nextjs.org/learn"),
    "Vue.js": (2, "https://vuejs.org/guide/introduction.html"),
    "Angular": (3, "https://angular.dev/tutorials"),
    "Redux": (1, "https://redux.js.org/tutorials/essentials/part-1-overview-concepts"),
    "Vite": (1, "https://vite.dev/guide/"),
    "Tailwind CSS": (1, "https://tailwindcss.com/docs"),
    "Responsive Design": (1, "https://developer.mozilla.org/en-US/docs/Learn/CSS/CSS_layout/Responsive_Design"),
    "Node.js": (3, "https://nodejs.org/en/learn"),
    "FastAPI": (2, "https://fastapi.tiangolo.com/tutorial/"),
    "RESTful APIs": (2, "https://developer.mozilla.org/en-US/docs/Learn/Server-side/First_steps"),
    "Microservices": (3, "https://microservices.io/patterns/microservices.html"),
    "SQL": (2, "https://www.postgresql.org/docs/current/tutorial.html"),
    "MySQL": (2, "https://dev.mysql.com/doc/refman/8.0/en/tutorial.html"),
    "PostgreSQL": (2, "https://www.postgresql.org/docs/current/tutorial.html"),
    "MongoDB": (2, "https://www.mongodb.com/docs/manual/tutorial/getting-started/"),
    "Redis": (1, "https://redis.io/docs/latest/"),
    "Git": (1, "https://git-scm.com/book/en/v2"),
    "Object-Oriented Programming (OOP)": (2, "https://docs.python.org/3/tutorial/classes.html"),
    "Docker": (2, "https://docs.docker.com/get-started/"),
    "Kubernetes": (3, "https://kubernetes.io/docs/tutorials/"),
    "CI/CD": (2, "https://docs.github.com/en/actions"),
    "GitHub Actions": (1, "https://docs.github.com/en/actions"),
    "Linux": (2, "https://linuxjourney.com/"),
    "Bash": (1, "https://www.gnu.org/software/bash/manual/"),
    "AWS": (4, "https://aws.amazon.com/getting-started/"),
    "Azure": (4, "https://learn.microsoft.com/en-us/training/azure/"),
    "GCP": (4, "https://cloud.google.com/docs"),
    "Terraform": (2, "https://developer.hashicorp.com/terraform/tutorials"),
    "Ansible": (2, "https://docs.ansible.com/"),
    "Prometheus": (1, "https://prometheus.io/docs/introduction/overview/"),
    "Networking Fundamentals": (2, "https://developer.mozilla.org/en-US/docs/Learn/Common_questions/Web_mechanics/How_does_the_Internet_work"),
    "Machine Learning": (6, "https://www.kaggle.com/learn/intro-to-machine-learning"),
    "Scikit-Learn": (2, "https://scikit-learn.org/stable/tutorial/index.html"),
    "Pandas": (2, "https://pandas.pydata.org/docs/getting_started/index.html"),
    "NumPy": (1, "https://numpy.org/learn/"),
    "Data Science": (6, "https://www.kaggle.com/learn"),
    "Data Analysis": (3, "https://www.kaggle.com/learn/pandas"),
    "Data Visualization": (2, "https://www.kaggle.com/learn/data-visualization"),
    "Matplotlib": (1, "https://matplotlib.org/stable/users/index.html"),
    "Seaborn": (1, "https://seaborn.pydata.org/tutorial.html"),
    "Statistics": (4, "https://www.khanacademy.org/math/statistics-probability"),
    "Hypothesis Testing": (2, "https://www.khanacademy.org/math/statistics-probability"),
    "Exploratory Data Analysis (EDA)": (2, "https://www.kaggle.com/learn/pandas"),
    "Tableau": (2, "https://www.tableau.com/learn/training"),
    "Power BI": (2, "https://learn.microsoft.com/en-us/training/powerplatform/power-bi"),
    "PySpark": (3, "https://spark.apache.org/docs/latest/api/python/getting_started/index.html"),
    "Deep Learning": (6, "https://www.kaggle.com/learn/intro-to-deep-learning"),
    "TensorFlow": (3, "https://www.tensorflow.org/tutorials"),
    "PyTorch": (3, "https://pytorch.org/tutorials/"),
    "Computer Vision": (4, "https://www.kaggle.com/learn/computer-vision"),
    "OpenCV": (2, "https://docs.opencv.org/4.x/d9/df8/tutorial_root.html"),
    "NLP": (4, "https://huggingface.co/learn/nlp-course"),
    "Generative AI": (3, "https://huggingface.co/learn"),
    "MLOps": (4, "https://ml-ops.org/"),
    "Figma": (1, "https://help.figma.com/hc/en-us"),
    "Web Performance": (1, "https://web.dev/learn/performance"),
}


def learning_info(skill: str) -> dict:
    weeks, url = SKILL_LEARNING.get(skill, (2, ""))
    return {"skill": skill, "weeks": weeks, "learn_url": url}


def _score(core_hits: int, core_total: int, bonus_hits: int, bonus_total: int) -> int:
    """Weighted match: core skills carry 75%, bonus skills 25%."""
    core_pct = core_hits / max(1, core_total) * 100
    bonus_pct = bonus_hits / max(1, bonus_total) * 100 if bonus_total else 100
    return max(0, min(100, int(round(CORE_WEIGHT * core_pct + BONUS_WEIGHT * bonus_pct))))


def _verdict(match: int):
    if match >= JOB_READY_THRESHOLD:
        return "Job Ready", "emerald"
    if match >= 65:
        return "Competitive - Minor Gaps", "indigo"
    return "Upskilling Recommended", "amber"


def _steps_to_job_ready(core_hits, core_total, bonus_hits, bonus_total):
    """Fewest extra skills needed to reach the Job Ready threshold.

    Tries the smallest total first; for equal totals prefers more core skills
    (core skills are what recruiters screen for).
    """
    core_left, bonus_left = core_total - core_hits, bonus_total - bonus_hits
    for total in range(core_left + bonus_left + 1):
        for extra_core in range(min(total, core_left), -1, -1):
            extra_bonus = total - extra_core
            if extra_bonus > bonus_left:
                continue
            if _score(core_hits + extra_core, core_total,
                      bonus_hits + extra_bonus, bonus_total) >= JOB_READY_THRESHOLD:
                return {"core": extra_core, "bonus": extra_bonus}
    return {"core": core_left, "bonus": bonus_left}


def analyze_role_skill_gap(candidate_skills, role: dict) -> dict:
    core_skills = role.get("core_skills", [])
    bonus_skills = role.get("bonus_skills", [])
    candidates = candidate_skills if isinstance(candidate_skills, set) else _candidate_set(candidate_skills)

    matched_core = [s for s in core_skills if _match_single_skill(s, candidates)]
    missing_core = [s for s in core_skills if s not in matched_core]
    matched_bonus = [s for s in bonus_skills if _match_single_skill(s, candidates)]
    missing_bonus = [s for s in bonus_skills if s not in matched_bonus]

    overall_match = _score(len(matched_core), len(core_skills), len(matched_bonus), len(bonus_skills))
    verdict, badge_color = _verdict(overall_match)
    steps = _steps_to_job_ready(len(matched_core), len(core_skills), len(matched_bonus), len(bonus_skills))

    # Learning plan: every missing core skill, then just enough bonus skills for Job Ready.
    plan = [dict(learning_info(s), priority="core") for s in missing_core]
    plan += [dict(learning_info(s), priority="bonus") for s in missing_bonus[:steps["bonus"]]]
    weeks_to_ready = sum(item["weeks"] for item in plan[:steps["core"]] if item["priority"] == "core")
    weeks_to_ready += sum(item["weeks"] for item in plan if item["priority"] == "bonus")
    weeks_core_gaps = sum(item["weeks"] for item in plan if item["priority"] == "core")

    return {
        "role_id": role["id"],
        "title": role["title"],
        "category": role["category"],
        "description": role["description"],
        "match_percentage": overall_match,
        "verdict": verdict,
        "badge_color": badge_color,
        # Kept for compatibility: typical prep time for the role in general.
        "estimated_weeks": role["estimated_weeks"],
        # Personalised: time to close THIS student's gaps.
        "weeks_to_close_core_gaps": weeks_core_gaps,
        "weeks_to_job_ready": weeks_to_ready,
        "skills_to_job_ready": steps,
        "core_match": f"{len(matched_core)}/{len(core_skills)}",
        "matched_core": matched_core,
        "missing_core": missing_core,
        "matched_bonus": matched_bonus,
        "missing_bonus": missing_bonus,
        "missing_core_details": [learning_info(s) for s in missing_core],
        "missing_bonus_details": [learning_info(s) for s in missing_bonus],
        "total_matched": len(matched_core) + len(matched_bonus),
        "total_required": len(core_skills) + len(bonus_skills),
        "recommended_projects": role["recommended_projects"],
    }


def analyze_all_roles(candidate_skills: list) -> list:
    candidates = _candidate_set(candidate_skills)
    results = [analyze_role_skill_gap(candidates, role) for role in INDUSTRY_ROLES]
    # Highest match first; ties keep the catalog order (stable sort).
    results.sort(key=lambda x: x["match_percentage"], reverse=True)
    return results


ROLE_IDS = {role["id"] for role in INDUSTRY_ROLES}
ROLE_TITLES = {role["id"]: role["title"] for role in INDUSTRY_ROLES}


def recommend_next_skills(skills: list, target_role_id: str, limit: int = 6) -> list:
    """Rank every missing skill by what learning it would actually change.

    For each candidate we re-run the real scoring with that one skill added, so the
    numbers shown ("+8% for Full Stack Developer") are exact, not guesses.
    Order: biggest gain for the target role, then number of roles it helps,
    then fastest to learn.
    """
    base_roles = analyze_all_roles(skills)
    base = {r["role_id"]: r["match_percentage"] for r in base_roles}

    candidates, seen = [], set()
    for role in INDUSTRY_ROLES:
        if role["id"] != target_role_id:
            continue
        for skill in role["core_skills"] + role["bonus_skills"]:
            candidates.append(skill)
    for role in INDUSTRY_ROLES:
        for skill in role["core_skills"] + role["bonus_skills"]:
            candidates.append(skill)

    ranked = []
    have = _candidate_set(skills)
    for skill in candidates:
        key = _normalize(skill)
        if key in seen or key in have:
            continue
        seen.add(key)
        # Prerequisites first: don't suggest Kubernetes before Docker, Next.js before React.
        if any(pre not in have for pre in SKILL_IMPLIES.get(key, [])):
            continue
        after = {r["role_id"]: r["match_percentage"] for r in analyze_all_roles(list(skills) + [skill])}
        gains = {rid: after[rid] - base[rid] for rid in base if after[rid] > base[rid]}
        if not gains:
            continue
        target_role = next((r for r in INDUSTRY_ROLES if r["id"] == target_role_id), None)
        info = learning_info(skill)
        ranked.append({
            **info,
            "target_gain": gains.get(target_role_id, 0),
            "is_core_for_target": bool(target_role and skill in target_role["core_skills"]),
            "roles_helped": len(gains),
            "role_titles": [ROLE_TITLES[rid] for rid in base if rid in gains],
            "best_gain": max(gains.values()),
        })

    ranked.sort(key=lambda r: (-r["target_gain"], -r["roles_helped"], r["weeks"], -r["best_gain"]))
    return ranked[:limit]


def normalize_skill_name(raw: str) -> str:
    """Clean a skill typed by a student: 'react.js ' -> 'React', 'kafka' -> 'Kafka'."""
    cleaned = " ".join((raw or "").split()).strip(" ,.;")
    if not cleaned:
        return ""
    known = canonical_skill(cleaned)
    if known:
        return known
    # Also accept the role-catalog spellings (e.g. "Networking Fundamentals").
    for role in INDUSTRY_ROLES:
        for skill in role["core_skills"] + role["bonus_skills"]:
            if skill.lower() == cleaned.lower():
                return skill
    return cleaned if not cleaned.islower() else cleaned.title()


def same_skill(a: str, b: str) -> bool:
    return _normalize(a) == _normalize(b)

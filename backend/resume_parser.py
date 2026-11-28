"""
CareerBridge AI - Resume Parser & Insight Engine
================================================

Turns the plain text of any text-based resume PDF into a structured,
resume-grounded report in well under a second:

    text  ->  sections  ->  structured resume_data  ->  ATS score + insights

Design rules
------------
* Everything shown to the student must come from the resume itself.
  Nothing is invented (no fake summaries, issuers, or links).
* Works for the common resume layouts: ALL-CAPS or Title Case headings,
  tables or bullet lists for education, one- or two-level bullets,
  wrapped lines, and icon fonts that leak junk characters.
* Deterministic: the same resume always gives the same result.
"""

import re

ANALYSIS_VERSION = 6   # 6 = score_details (click a rubric score to see each check); 4 = NLP layer (spaCy + sentence embeddings); 5 = table education, keyword headings, tool lines

# =====================================================================
# SKILL CATALOG
# =====================================================================
# Each entry: (canonical name, category, aliases, strict aliases)
#   aliases        -> matched anywhere in the resume (projects, experience...)
#   strict aliases -> ambiguous words ("C", "Go", "React" the verb...) that are
#                     only accepted when listed in the Skills section itself.

SKILL_CATEGORIES = [
    "programming_languages", "frontend", "backend", "databases",
    "machine_learning", "ai_generative_ai", "data_science", "cloud",
    "devops", "tools", "frameworks", "other",
]

_CATALOG = [
    # ---- Programming languages
    ("Python", "programming_languages", ["python"], []),
    ("Java", "programming_languages", ["java", "core java"], []),
    ("C", "programming_languages", [], ["c", "c language", "c programming"]),
    ("C++", "programming_languages", ["c++", "cpp"], []),
    ("C#", "programming_languages", ["c#", "csharp"], []),
    ("JavaScript", "programming_languages", ["javascript", "es6"], ["js"]),
    ("TypeScript", "programming_languages", ["typescript"], ["ts"]),
    ("Kotlin", "programming_languages", ["kotlin"], []),
    ("Swift", "programming_languages", [], ["swift"]),
    ("Go", "programming_languages", ["golang"], ["go"]),
    ("Rust", "programming_languages", [], ["rust"]),
    ("R", "programming_languages", [], ["r", "r programming"]),
    ("PHP", "programming_languages", ["php"], []),
    ("Ruby", "programming_languages", [], ["ruby"]),
    ("Dart", "programming_languages", [], ["dart"]),
    ("Scala", "programming_languages", [], ["scala"]),
    ("MATLAB", "programming_languages", ["matlab"], []),
    # ---- Frontend
    ("HTML", "frontend", ["html", "html5"], []),
    ("CSS", "frontend", ["css", "css3"], []),
    ("React", "frontend", ["react.js", "reactjs"], ["react"]),
    ("Angular", "frontend", ["angular", "angularjs", "angular.js"], []),
    ("Vue.js", "frontend", ["vue.js", "vuejs"], ["vue"]),
    ("Next.js", "frontend", ["next.js", "nextjs"], []),
    ("Tailwind CSS", "frontend", ["tailwind css", "tailwindcss", "tailwind"], []),
    ("Bootstrap", "frontend", ["bootstrap"], []),
    ("Redux", "frontend", ["redux", "redux toolkit"], []),
    ("jQuery", "frontend", ["jquery"], []),
    ("SASS", "frontend", ["sass", "scss"], []),
    ("Vite", "frontend", ["vite"], []),
    ("Webpack", "frontend", ["webpack"], []),
    ("Responsive Design", "frontend", ["responsive design", "responsive web design"], []),
    ("React Native", "frontend", ["react native"], []),
    ("Flutter", "frontend", ["flutter"], []),
    ("Material UI", "frontend", ["material ui", "material-ui", "mui"], []),
    # ---- Backend
    ("Node.js", "backend", ["node.js", "nodejs"], ["node"]),
    ("Express.js", "backend", ["express.js", "expressjs"], ["express"]),
    ("Django", "backend", ["django"], []),
    ("Flask", "backend", ["flask"], []),
    ("FastAPI", "backend", ["fastapi", "fast api"], []),
    ("Spring Boot", "backend", ["spring boot", "springboot"], ["spring"]),
    ("ASP.NET", "backend", ["asp.net"], []),
    (".NET", "backend", [".net", "dotnet"], []),
    ("Laravel", "backend", ["laravel"], []),
    ("Ruby on Rails", "backend", ["ruby on rails", "rails"], []),
    ("GraphQL", "backend", ["graphql"], []),
    ("REST APIs", "backend", ["rest api", "rest apis", "restful api", "restful apis", "restful", "rest"], []),
    ("Microservices", "backend", ["microservices", "microservice"], []),
    ("JWT Authentication", "backend", ["jwt"], []),
    ("Socket.IO", "backend", ["socket.io", "websockets", "websocket"], []),
    # ---- Databases
    ("SQL", "databases", ["sql"], []),
    ("MySQL", "databases", ["mysql"], []),
    ("PostgreSQL", "databases", ["postgresql", "postgres"], []),
    ("MongoDB", "databases", ["mongodb", "mongo db", "mongoose"], ["mongo"]),
    ("SQLite", "databases", ["sqlite"], []),
    ("Oracle Database", "databases", ["oracle database", "oracle db", "oracle sql"], ["oracle"]),
    ("Redis", "databases", ["redis"], []),
    ("Firebase", "databases", ["firebase", "firestore"], []),
    ("DynamoDB", "databases", ["dynamodb"], []),
    ("Cassandra", "databases", ["cassandra"], []),
    ("MariaDB", "databases", ["mariadb"], []),
    ("Neo4j", "databases", ["neo4j"], []),
    ("Supabase", "databases", ["supabase"], []),
    ("PL/SQL", "databases", ["pl/sql", "plsql"], []),
    ("DBMS", "databases", ["dbms", "database management systems", "database management system"], []),
    # ---- Machine learning
    ("Machine Learning", "machine_learning", ["machine learning", "ml"], []),
    ("Supervised Learning", "machine_learning", ["supervised learning"], []),
    ("Unsupervised Learning", "machine_learning", ["unsupervised learning"], []),
    ("Reinforcement Learning", "machine_learning", ["reinforcement learning"], []),
    ("Scikit-learn", "machine_learning", ["scikit-learn", "scikit learn", "sklearn"], []),
    ("XGBoost", "machine_learning", ["xgboost"], []),
    ("Random Forest", "machine_learning", ["random forest", "random forests"], []),
    ("Decision Trees", "machine_learning", ["decision tree", "decision trees"], []),
    ("Regression", "machine_learning", ["linear regression", "logistic regression"], ["regression"]),
    ("Classification", "machine_learning", [], ["classification"]),
    ("Clustering", "machine_learning", ["clustering"], []),
    ("K-Means", "machine_learning", ["k-means", "kmeans", "k means"], []),
    ("Feature Engineering", "machine_learning", ["feature engineering"], []),
    ("Time-Series Forecasting", "machine_learning", ["time-series forecasting", "time series forecasting", "time series analysis"], []),
    ("ARIMA", "machine_learning", ["arima"], []),
    ("Statistical Modeling", "machine_learning", ["statistical modeling", "statistical modelling"], []),
    ("Predictive Modeling", "machine_learning", ["predictive modeling", "predictive modelling"], []),
    ("MLOps", "machine_learning", ["mlops"], []),
    # ---- AI / Generative AI
    ("Deep Learning", "ai_generative_ai", ["deep learning"], []),
    ("Neural Networks", "ai_generative_ai", ["neural network", "neural networks", "artificial neural network"], ["ann"]),
    ("CNN", "ai_generative_ai", ["cnn", "convolutional neural network", "convolutional neural networks"], []),
    ("RNN", "ai_generative_ai", ["rnn", "recurrent neural network"], []),
    ("LSTM", "ai_generative_ai", ["lstm"], []),
    ("TensorFlow", "ai_generative_ai", ["tensorflow"], []),
    ("Keras", "ai_generative_ai", ["keras"], []),
    ("PyTorch", "ai_generative_ai", ["pytorch"], []),
    ("Computer Vision", "ai_generative_ai", ["computer vision"], []),
    ("OpenCV", "ai_generative_ai", ["opencv"], []),
    ("MediaPipe", "ai_generative_ai", ["mediapipe", "media pipe"], []),
    ("Open3D", "ai_generative_ai", ["open3d"], []),
    ("Image Processing", "ai_generative_ai", ["image processing", "digital image processing"], []),
    ("YOLO", "ai_generative_ai", ["yolo", "yolov5", "yolov8"], []),
    ("NLP", "ai_generative_ai", ["nlp", "natural language processing"], []),
    ("Generative AI", "ai_generative_ai", ["generative ai", "genai", "gen ai"], []),
    ("LLMs", "ai_generative_ai", ["llm", "llms", "large language models", "large language model"], []),
    ("Transformers", "ai_generative_ai", ["hugging face transformers"], ["transformers"]),
    ("Hugging Face", "ai_generative_ai", ["hugging face", "huggingface"], []),
    ("LangChain", "ai_generative_ai", ["langchain"], []),
    ("RAG", "ai_generative_ai", ["retrieval augmented generation", "retrieval-augmented generation"], ["rag"]),
    ("Prompt Engineering", "ai_generative_ai", ["prompt engineering"], []),
    ("OpenAI API", "ai_generative_ai", ["openai api", "chatgpt api", "gpt api"], []),
    ("OpenAI Codex", "ai_generative_ai", ["openai codex"], []),
    ("Cursor AI", "ai_generative_ai", ["cursor ai"], ["cursor"]),
    ("Ollama", "ai_generative_ai", ["ollama"], []),
    # ---- Data science
    ("Data Science", "data_science", ["data science"], []),
    ("Data Analysis", "data_science", ["data analysis", "data analytics"], []),
    ("EDA", "data_science", ["eda", "exploratory data analysis"], []),
    ("Data Visualization", "data_science", ["data visualization", "data visualisation"], []),
    ("Data Cleaning", "data_science", ["data cleaning", "data preprocessing", "data pre-processing"], []),
    ("Outlier Detection", "data_science", ["outlier detection"], []),
    ("Pandas", "data_science", ["pandas"], []),
    ("NumPy", "data_science", ["numpy"], []),
    ("SciPy", "data_science", ["scipy"], []),
    ("Matplotlib", "data_science", ["matplotlib"], []),
    ("Seaborn", "data_science", ["seaborn"], []),
    ("Plotly", "data_science", ["plotly"], []),
    ("Power BI", "data_science", ["power bi", "powerbi"], []),
    ("Tableau", "data_science", ["tableau"], []),
    ("Excel", "data_science", ["ms excel", "microsoft excel", "advanced excel"], ["excel"]),
    ("Statistics", "data_science", [], ["statistics"]),
    ("Probability", "data_science", [], ["probability"]),
    ("Hypothesis Testing", "data_science", ["hypothesis testing"], []),
    ("PySpark", "data_science", ["pyspark"], []),
    ("Apache Spark", "data_science", ["apache spark"], ["spark"]),
    ("Hadoop", "data_science", ["hadoop"], []),
    ("Big Data", "data_science", ["big data"], []),
    # ---- Cloud
    ("AWS", "cloud", ["aws", "amazon web services", "ec2", "s3"], []),
    ("Azure", "cloud", ["azure", "microsoft azure"], []),
    ("GCP", "cloud", ["gcp", "google cloud", "google cloud platform"], []),
    ("Cloud Computing", "cloud", ["cloud computing"], []),
    ("Heroku", "cloud", ["heroku"], []),
    ("Vercel", "cloud", ["vercel"], []),
    ("Netlify", "cloud", ["netlify"], []),
    ("Render", "cloud", [], ["render"]),
    # ---- DevOps
    ("Docker", "devops", ["docker", "containerization"], []),
    ("Kubernetes", "devops", ["kubernetes", "k8s"], []),
    ("Jenkins", "devops", ["jenkins"], []),
    ("CI/CD", "devops", ["ci/cd", "ci cd", "continuous integration"], []),
    ("GitHub Actions", "devops", ["github actions"], []),
    ("Linux", "devops", ["linux", "ubuntu"], []),
    ("Bash", "devops", ["bash"], []),
    ("Shell Scripting", "devops", ["shell scripting", "shell script"], []),
    ("Terraform", "devops", ["terraform"], []),
    ("Ansible", "devops", ["ansible"], []),
    ("Nginx", "devops", ["nginx"], []),
    ("Prometheus", "devops", ["prometheus"], []),
    # ---- Tools
    ("Git", "tools", ["git"], []),
    ("GitHub", "tools", ["github"], []),
    ("GitLab", "tools", ["gitlab"], []),
    ("Bitbucket", "tools", ["bitbucket"], []),
    ("VS Code", "tools", ["vs code", "visual studio code", "vscode"], []),
    ("Jupyter Notebook", "tools", ["jupyter notebook", "jupyter"], []),
    ("Google Colab", "tools", ["google colab", "colab"], []),
    ("Postman", "tools", ["postman"], []),
    ("Figma", "tools", ["figma"], []),
    ("Jira", "tools", ["jira"], []),
    ("Canva", "tools", ["canva"], []),
    ("PyCharm", "tools", ["pycharm"], []),
    ("IntelliJ IDEA", "tools", ["intellij"], []),
    ("Eclipse", "tools", [], ["eclipse"]),
    ("Android Studio", "tools", ["android studio"], []),
    # ---- Frameworks / libraries
    ("Streamlit", "frameworks", ["streamlit"], []),
    ("Tkinter", "frameworks", ["tkinter"], []),
    ("Hibernate", "frameworks", ["hibernate"], []),
    # ---- Other technical
    ("OOP", "other", ["oop", "oops", "object-oriented programming", "object oriented programming"], []),
    ("Data Structures & Algorithms", "other", ["dsa", "data structures and algorithms", "data structures & algorithms", "data structures"], ["algorithms"]),
    ("Operating Systems", "other", ["operating systems", "operating system"], []),
    ("Computer Networks", "other", ["computer networks", "computer networking", "networking fundamentals"], ["networking"]),
    ("Agile", "other", ["agile"], []),
    ("Scrum", "other", ["scrum"], []),
    ("SDLC", "other", ["sdlc", "software development life cycle"], []),
    ("Unit Testing", "other", ["unit testing", "pytest", "junit"], []),
    ("Regex", "other", ["regex", "regular expressions", "regular expression"], []),
    ("IoT", "other", ["iot", "internet of things"], []),
    ("Raspberry Pi", "other", ["raspberry pi"], []),
    ("Arduino", "other", ["arduino"], []),
    ("NodeMCU", "other", ["nodemcu", "esp8266", "esp32"], []),
    ("Embedded Systems", "other", ["embedded systems", "embedded c"], []),
    ("Blockchain", "other", ["blockchain"], []),
    ("Cybersecurity", "other", ["cybersecurity", "cyber security"], []),
    ("PDF/DOCX Parsing", "other", ["pdf/docx parsing", "pdf parsing"], []),
]

_SKILL_CATEGORY = {}
_ALIAS_TO_SKILL = {}          # every alias (incl. strict) -> canonical
_SCAN_PATTERNS = []           # (compiled regex, canonical) for free-text scanning

for _name, _cat, _aliases, _strict in _CATALOG:
    _SKILL_CATEGORY[_name] = _cat
    _ALIAS_TO_SKILL[_name.lower()] = _name
    for _a in _aliases + _strict:
        _ALIAS_TO_SKILL[_a.lower()] = _name
    for _a in _aliases:
        _SCAN_PATTERNS.append((
            re.compile(r"(?<![a-z0-9_.+#])" + re.escape(_a) + r"(?![a-z0-9_+#])"),
            _name,
        ))

SOFT_SKILL_HINTS = [
    ("Team Collaboration", r"\b(team ?work|collaborat\w*|cross-functional|team player)\b"),
    ("Communication", r"\b(communication|presentation skills|public speaking|elocution)\b"),
    ("Leadership", r"\b(leadership|led a team|team lead|organi[sz]ed|coordinated|captain|head of)\b"),
    ("Problem Solving", r"\b(problem[- ]solving|troubleshoot\w*|debugg\w*)\b"),
    ("Time Management", r"\b(time management|deadlines?)\b"),
    ("Adaptability", r"\b(adaptab\w*|quick learner|fast learner|eager to learn)\b"),
    ("Critical Thinking", r"\b(critical thinking|analytical)\b"),
    ("Decision Making", r"\b(decision[- ]making)\b"),
    ("Creativity", r"\b(creativ\w*|innovative)\b"),
]

ACTION_VERBS = {
    "developed", "built", "designed", "implemented", "created", "engineered", "led",
    "managed", "integrated", "optimized", "optimised", "architected", "automated",
    "deployed", "trained", "analyzed", "analysed", "collaborated", "consumed",
    "debugged", "applied", "improved", "reduced", "increased", "launched", "achieved",
    "provided", "offers", "implements", "established", "maintained", "migrated",
    "configured", "tested", "researched", "conducted", "organized", "organised",
    "delivered", "wrote", "authored", "contributed", "coordinated", "leveraged",
    "utilized", "used", "constructed", "programmed", "devised", "streamlined",
    "enhanced", "refactored", "documented", "mentored", "participated", "worked",
    "added", "secured", "completed", "successfully", "earned", "won", "published",
    "presented", "spearheaded", "initiated", "drove", "handled", "monitored",
}

# =====================================================================
# SECTION HEADINGS
# =====================================================================

_HEADER_ALIASES = {
    "summary": [
        "summary", "professional summary", "profile", "profile summary", "about me",
        "career summary", "personal profile", "professional profile", "about",
        "executive summary", "overview",
    ],
    "objective": ["objective", "career objective", "professional objective", "career goal"],
    "education": [
        "education", "academic background", "academic qualifications", "academic qualification",
        "educational qualifications", "educational qualification", "academics",
        "education details", "educational background", "academic details", "qualifications",
        "academic profile", "education and training",
    ],
    "skills": [
        "skills summary", "skill summary", "technical skills summary", "summary of skills",
        "skills and abilities", "technical skills and tools", "tools and technologies",
        "skills", "technical skills", "core competencies", "key skills", "technical expertise",
        "skill set", "skillset", "technical skill set", "technologies", "tech stack",
        "skills and tools", "skills and technologies", "technical proficiency",
        "areas of expertise", "it skills", "computer skills", "core skills", "technical summary",
    ],
    "experience": [
        "experience", "work experience", "professional experience", "employment history",
        "employment", "work history", "internship", "internships", "internship experience",
        "experience and internships", "industrial experience", "industry experience",
        "professional background", "training and internships", "internships and training",
    ],
    "projects": [
        "projects", "academic projects", "personal projects", "key projects", "project work",
        "major projects", "project", "technical projects", "mini projects", "notable projects",
        "project experience", "projects undertaken", "selected projects",
    ],
    "certifications": [
        "certifications", "certification", "certificates", "certificate", "courses",
        "certifications and courses", "licenses and certifications", "online courses",
        "trainings", "training", "courses and certifications", "professional certifications",
    ],
    "certifications_achievements": [
        "certifications and achievements", "achievements and certifications",
        "certifications and awards", "awards and certifications", "certificates and achievements",
    ],
    "achievements": [
        "achievements", "awards", "honors", "honours", "accomplishments", "awards and achievements",
        "achievements and awards", "honors and awards", "awards and honors", "recognition",
        "extracurricular activities", "extra-curricular activities", "extra curricular activities",
        "co-curricular activities", "activities", "positions of responsibility", "leadership",
        "hackathons", "competitions",
    ],
    "languages": ["languages", "languages known", "language proficiency", "spoken languages"],
    "soft_skills": ["soft skills", "strengths", "personal skills", "interpersonal skills"],
    "ignore": [
        "declaration", "hobbies", "interests", "hobbies and interests", "personal details",
        "personal information", "references", "reference", "personal data",
    ],
}

_HEADER_LOOKUP = {}
for _section, _names in _HEADER_ALIASES.items():
    for _n in _names:
        _HEADER_LOOKUP[_n] = _section

# Headings we have no exact alias for ("SKILLS SUMMARY", "Projects Highlights") are matched by
# keyword, but only when EVERY word is a typical heading word. That keeps a project title like
# "Smart Skill Gap Analyzer" from being mistaken for a "skills" heading.
_HEADING_VOCAB = {
    "skills", "skill", "technical", "summary", "key", "core", "professional", "competencies",
    "competency", "technologies", "technology", "tools", "tool", "and", "my", "project", "projects",
    "academic", "academics", "personal", "work", "experience", "experiences", "internships",
    "internship", "education", "educational", "qualifications", "qualification", "details",
    "certifications", "certification", "certificates", "certificate", "courses", "course",
    "achievements", "achievement", "awards", "award", "honors", "honours", "objective", "career",
    "profile", "overview", "highlights", "expertise", "areas", "of", "relevant", "selected", "other",
    "additional", "it", "computer", "software", "programming", "languages", "language", "set",
    "stack", "tech", "extra", "curricular", "co", "activities", "training", "trainings",
    "background", "history", "employment", "industrial", "industry", "major", "minor", "mini",
    "notable", "recent", "featured", "soft", "interpersonal", "abilities", "proficiency",
}
_HEADING_KEYWORDS = [
    ("soft skill", "soft_skills"), ("programming", "skills"), ("skill", "skills"),
    ("technolog", "skills"), ("tech stack", "skills"), ("competenc", "skills"), ("expertise", "skills"),
    ("project", "projects"), ("internship", "experience"), ("experience", "experience"),
    ("employment", "experience"), ("certif", "certifications"), ("course", "certifications"),
    ("education", "education"), ("academic", "education"), ("qualification", "education"),
    ("achievement", "achievements"), ("award", "achievements"), ("honor", "achievements"),
    ("honour", "achievements"), ("objective", "objective"), ("summary", "summary"),
    ("profile", "summary"), ("language", "languages"),
]


def _keyword_heading(key):
    """'skills summary' -> 'skills'. None unless the line is made only of heading words."""
    words = re.findall(r"[a-z]+", key)
    if not words or not all(w in _HEADING_VOCAB for w in words):
        return None
    if any(w.startswith("certif") for w in words) and any(w.startswith(("achiev", "award")) for w in words):
        return "certifications_achievements"
    for keyword, section in _HEADING_KEYWORDS:
        if keyword in key:
            return section
    return None

# =====================================================================
# REGEX HELPERS
# =====================================================================

_MONTH = (r"(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|"
          r"aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)")
_DATE = rf"(?:{_MONTH}\.?\s*(?:\d{{1,2}},?\s*)?(?:19|20)\d{{2}}|\d{{1,2}}/(?:19|20)\d{{2}}|(?:19|20)\d{{2}})"
_DATE_RANGE_RE = re.compile(
    rf"{_DATE}\s*(?:-|–|—|to|till)\s*(?:{_DATE}|present|current|now|till date|ongoing)"
    rf"(?:\s*\(\s*\d+\+?\s*(?:months?|years?|weeks?)\s*\))?",
    re.I,
)
_SINGLE_DATE_RE = re.compile(rf"{_MONTH}\.?\s*(?:\d{{1,2}},?\s*)?(?:19|20)\d{{2}}", re.I)
_DURATION_RE = re.compile(r"\(?\s*\d+\+?\s*(?:months?|years?|weeks?)\s*\)?", re.I)
_YEAR_RE = re.compile(r"\b(19[89]\d|20\d{2})\b")
_EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
_PHONE_RE = re.compile(r"(?<!\d)(?:\+?\d{1,3}[\s.-]?)?\(?\d{3,5}\)?[\s.-]?\d{3,5}[\s.-]?\d{0,5}(?!\d)")
_URL_RE = re.compile(
    r"(?:https?://|www\.)[^\s|,<>\"]+|"
    r"(?:linkedin\.com|github\.com|leetcode\.com|hackerrank\.com|codechef\.com|"
    r"geeksforgeeks\.org|kaggle\.com|behance\.net|dribbble\.com|medium\.com|"
    r"[a-z0-9-]+\.(?:github\.io|vercel\.app|netlify\.app|onrender\.com|herokuapp\.com))"
    r"[^\s|,<>\"]*",
    re.I,
)
_QUANTIFIED_RE = re.compile(
    r"\d+(?:\.\d+)?\s*(?:%|percent\b|x\b|\+|k\b|users?\b|customers?\b|clients?\b|ms\b|"
    r"seconds?\b|hours?\b|times\b|records\b|requests\b|students\b|members\b|downloads\b|"
    r"participants\b|teams?\b|accuracy\b|lakh|crore|million|thousand)"
    # "12 Power BI dashboards", "3 years of data", "1,000 records"
    r"|\b\d+(?:,\d{3})*(?:\.\d+)?\+?\s+(?:[a-z]+\s+){0,2}[a-z]{3,}s\b",
    re.I,
)

_MAIN_BULLETS = "•●■▪►➢✓✔❖◆➤→⦿\x7f*"
_SUB_BULLETS = "◦○▫◇·"
_DASH_BULLETS = "-–—"

_ROLE_WORDS = re.compile(
    r"\b(intern|internship|developer|engineer|analyst|designer|manager|consultant|trainee|"
    r"associate|lead|scientist|specialist|assistant|executive|administrator|architect|"
    r"programmer|tester|officer|volunteer|fellow|researcher|coordinator|technician|"
    r"tutor|teacher|ambassador|freelancer|freelance|apprentice|member|head|representative)\b",
    re.I,
)

_INSTITUTION_WORDS = re.compile(
    r"\b(college|university|institute|institution|school|academy|vidyalaya|vidyalayam|"
    r"iit|nit|iiit|polytechnic|campus|board|cbse|icse)\b",
    re.I,
)

# Ordered from highest to lowest so "Class XII" wins over "Class X".
_DEGREE_LEVELS = [
    ("Doctorate", re.compile(r"\b(ph\.?\s?d|doctorate)\b", re.I)),
    ("Master's", re.compile(
        r"\b(m\.?\s?tech|mca|m\.?\s?sc|mba|m\.?\s?com|m\.\s?e\.?|m\.\s?a\.?|"
        r"master'?s?|post[\s-]?graduat\w*)(?![a-z])", re.I)),
    ("Bachelor's", re.compile(
        r"\b(b\.?\s?tech|bca|b\.?\s?sc|b\.?\s?com|bba|b\.\s?e\.?|b\.\s?a\.?|"
        r"bachelor'?s?|under[\s-]?graduat\w*)(?![a-z])", re.I)),
    ("Diploma", re.compile(r"\b(diploma|polytechnic)\b", re.I)),
    ("Intermediate / Class XII", re.compile(
        r"\b(intermediate|inter|class\s*xii|xii(?:th)?|12th|hsc|higher\s+secondary|"
        r"senior\s+secondary|puc|pre-university|\+2|"
        # Indian intermediate streams written as the degree: MPC, BiPC, MEC, CEC, HEC
        r"mpc|bi\.?pc|mec|cec|hec)(?![a-z])", re.I)),
    ("Class X / Secondary", re.compile(
        r"\b(ssc|class\s*x|x(?:th)?|10th|sslc|matriculation|secondary\s+school|"
        r"secondary\s+education)(?![a-z])", re.I)),
]
# Plain upper-case "BE"/"BA"/"ME" only count when written in capitals.
_DEGREE_CAPS = re.compile(r"\b(BE|BA|ME|MS|BS)\b")

_SCORE_RE = re.compile(
    r"\b(?:c\.?g\.?p\.?a|g\.?p\.?a|cpi|sgpa|percentage|marks|score|aggregate|grade)\s*"
    r"[:\-–]?\s*(\d{1,2}(?:\.\d{1,2})?)\s*(%|/\s*10(?:\.0)?|/\s*4(?:\.0)?)?",
    re.I,
)
# Number first, label after: "7.5 CPI", "9.8 GPA", "8.2/10 CGPA"
_SCORE_AFTER_RE = re.compile(
    r"\b(\d{1,2}(?:\.\d{1,2})?)\s*(?:/\s*10(?:\.0)?\s*)?(c\.?g\.?p\.?a|g\.?p\.?a|cpi|sgpa)\b",
    re.I,
)
_PERCENT_RE = re.compile(r"\b(\d{2}(?:\.\d{1,2})?)\s*%")

_KNOWN_ISSUERS = [
    "Coursera", "Udemy", "NPTEL", "HackerRank", "CodeTantra", "EduSkills", "Cisco", "IBM",
    "Google", "Microsoft", "AWS", "Amazon", "Infosys Springboard", "Infosys", "TCS iON", "TCS",
    "Great Learning", "Simplilearn", "LinkedIn Learning", "freeCodeCamp", "GeeksforGeeks",
    "Geeks For Geeks", "Cognitive Class", "Oracle", "Salesforce", "Udacity", "edX", "Forage",
    "Internshala", "Hunar", "AICTE", "Kaggle", "DataCamp", "Meta", "Wipro", "Accenture",
    "Deloitte", "Scaler", "Coding Ninjas", "Unstop", "Red Hat", "Postman", "MongoDB University",
    "Smart Interviews", "IIT", "Skill India", "SWAYAM", "Code Tantra", "Eduskills Academy",
]

# =====================================================================
# SMALL UTILITIES
# =====================================================================


def _clean_spaces(text):
    return re.sub(r"\s+", " ", text or "").strip()


def _unique(items):
    seen, out = set(), []
    for item in items:
        key = item.lower() if isinstance(item, str) else item
        if item and key not in seen:
            seen.add(key)
            out.append(item)
    return out


def _starts_with_action_verb(text):
    first = re.split(r"[\s,:;]", text.strip().lower(), maxsplit=1)[0] if text.strip() else ""
    return first in ACTION_VERBS


_HYPHEN_SUFFIXES = ("ming", "ing", "tion", "tions", "ment", "ments", "ed", "er", "ers",
                    "ity", "al", "ly", "ness", "ance", "ence", "able", "ible", "ive",
                    "ous", "ize", "ise", "ure", "sion", "ies", "ated", "ation")


def _join_wrapped(prev, nxt):
    """Join a wrapped line onto the previous one, repairing hyphenation."""
    nxt = nxt.strip()
    if prev.endswith("-") and nxt[:1].islower():
        fragment = re.match(r"[a-z]+", nxt)
        if fragment and fragment.group(0) in _HYPHEN_SUFFIXES:
            return prev[:-1] + nxt          # "program-" + "ming" -> "programming"
        return prev + nxt                   # "service-" + "impacting" -> "service-impacting"
    return prev + " " + nxt


def canonical_skill(name):
    """Map any spelling of a skill ("React.js", "restful apis") to its catalog name."""
    if not name or not isinstance(name, str):
        return None
    key = _clean_spaces(name).lower().strip(" .,:;")
    if key in _ALIAS_TO_SKILL:
        return _ALIAS_TO_SKILL[key]
    # "Object-Oriented Programming (OOP)" -> try the parts
    without_parens = _clean_spaces(re.sub(r"\(.*?\)", "", key))
    if without_parens in _ALIAS_TO_SKILL:
        return _ALIAS_TO_SKILL[without_parens]
    for inner in re.findall(r"\((.*?)\)", key):
        if inner.strip() in _ALIAS_TO_SKILL:
            return _ALIAS_TO_SKILL[inner.strip()]
    return None


def skill_category(name):
    return _SKILL_CATEGORY.get(name)


def scan_skills(text):
    """Find catalog skills mentioned anywhere in free text (strict words excluded)."""
    low = " " + _clean_spaces(text).lower() + " "
    low = re.sub(r"\bjava\s+script\b", "javascript", low)
    # Also read "machine-learning" / "image-processing" as normal words.
    unhyphened = re.sub(r"(?<=[a-z])-(?=[a-z])", " ", low)
    found = []
    for pattern, name in _SCAN_PATTERNS:
        if name not in found and (pattern.search(low) or pattern.search(unhyphened)):
            found.append(name)
    return found


# =====================================================================
# STEP 1: CLEAN TEXT AND SPLIT INTO LINES
# =====================================================================


def _prepare(raw_text):
    text = raw_text or ""
    embedded = []
    if "[DETECTED_EMBEDDED_LINKS]" in text:
        text, links_block = text.split("[DETECTED_EMBEDDED_LINKS]", 1)
        embedded = [l.strip() for l in links_block.splitlines() if l.strip()]

    text = text.replace("\r\n", "\n").replace("\r", "\n").replace("\t", "    ")
    text = text.replace(" ", " ").replace("​", "")
    # Icon-font junk: private-use glyphs and symbols that precede contact details.
    text = re.sub(r"[-]", lambda m: "•" if m.group(0) in "" else " ", text)
    text = re.sub(r"[♂♀✉☎📞📧📱🔗🌐📍]", " ", text)
    text = re.sub(r"(?<![\w.])(phone|mobile|tel|email|mail)(?=[+\d])", " ", text, flags=re.I)
    # "/githubgithub.com/x" (icon name glued to the link) and "Title/github" labels.
    text = re.sub(r"/(github|linkedin|gitlab)(?=(?:github|linkedin|gitlab)\.com)", " ", text, flags=re.I)
    text = re.sub(r"(?<=[A-Za-z0-9)])/(github|gitlab|link|demo|live)\b(?![./])", " ", text, flags=re.I)
    text = re.sub(r"\bjava\s+script\b", "JavaScript", text, flags=re.I)

    lines = []
    for raw in text.split("\n"):
        if not raw.strip():
            lines.append(None)       # keep blank lines as soft separators
            continue
        indent = len(raw) - len(raw.lstrip(" "))
        body = raw.strip()
        marker = None
        if body[0] in _MAIN_BULLETS and not body.startswith("**"):
            marker = "main"
        elif body[0] in _SUB_BULLETS:
            marker = "sub"
        elif body[0] in _DASH_BULLETS and len(body) > 2 and not re.match(r"[-–—]\s*\d", body):
            marker = "dash"
        if marker:
            body = body[1:].strip()
            if not body:
                continue
        # Collapse the big gaps PDF layout mode adds, but remember them as columns.
        lines.append({"indent": indent, "marker": marker, "text": body})
    return lines, embedded


def _header_key(text):
    t = text.strip().strip(":").strip()
    t = re.sub(r"[_=~#*]+", "", t)
    t = t.replace("&", " and ")
    t = _clean_spaces(t).lower()
    return t


_SMALL_WORDS = {"i", "i've", "i'm", "my", "of", "and", "&", "the", "a", "an", "in", "to", "for", "on", "at", "with"}


def _looks_like_heading(line):
    """A standalone line formatted like a section title (checked before asking NLP)."""
    text = line["text"].strip().rstrip(":")
    if line["marker"] or not text or len(text) > 40:
        return False
    if re.search(r"\S\s{3,}\S", text):
        return False      # wide gaps = a table row ("Degree   Institute   Year"), not a title
    if re.search(r"[\d@|/]|https?:|www\.", text) or text.endswith((".", ",", ";")):
        return False
    words = text.replace("&", " & ").split()
    if not 1 <= len(words) <= 5:
        return False
    return text.isupper() or all(w[:1].isupper() or w.lower() in _SMALL_WORDS for w in words)


def _split_sections(lines, nlp_headings=None):
    sections = {"header": []}
    order = ["header"]
    current = "header"
    for line in lines:
        if line is None:
            sections[current].append(None)
            continue
        key = _header_key(line["text"])
        section = None
        if not line["marker"] and len(key) <= 45 and len(key.split()) <= 6 and key in _HEADER_LOOKUP:
            section = _HEADER_LOOKUP[key]
        elif _looks_like_heading(line):
            # Rules first: "SKILLS SUMMARY" -> skills (only heading words, see _keyword_heading).
            section = _keyword_heading(key)
            # NLP: understand headings we have never seen ("What I've Built" -> projects).
            guess = None
            if not section:
                try:
                    import nlp_service
                    guess = nlp_service.classify_heading(line["text"])
                except Exception:
                    guess = None
            if guess:
                section = guess[0]
                if nlp_headings is not None:
                    nlp_headings.append({"heading": line["text"].strip(), "section": guess[0],
                                         "confidence": guess[1]})
        if section:
            current = section
            if current not in sections:
                sections[current] = []
                order.append(current)
            else:
                sections[current].append(None)
            continue
        sections[current].append(line)
    return sections


def _logical_lines(lines):
    """Merge wrapped physical lines into logical lines (one per bullet/statement)."""
    lines = [l for l in lines]
    has_main = any(l and l["marker"] == "main" for l in lines)
    out = []
    for line in lines:
        if line is None:
            if out:
                out[-1]["blank_after"] = True
            continue
        marker = line["marker"]
        if marker == "dash":
            marker = "sub" if has_main else "main"
        text = line["text"]
        if marker is None and out:
            prev = out[-1]
            prev_text = prev["text"]
            continues = (
                text[:1].islower()
                or text[:1] in "(&,;:)"
                or prev_text.endswith(("-", ",", "&", "/", "(", " and", " of", " the", " with",
                                       " in", " to", " for", " a", " an", " using", " on"))
                # Hanging indent under a long, unfinished bullet = wrapped text.
                or (prev["marker"] and line["indent"] > 0 and len(_clean_spaces(prev_text)) >= 70
                    and not prev_text.endswith((".", "!", "?", ":"))
                    and not _starts_with_action_verb(text))
            )
            # Never glue a new action-verb statement onto a title line.
            if continues and not (prev.get("blank_after") and not text[:1].islower()):
                prev["text"] = _join_wrapped(prev_text, text)
                continue
        out.append({"indent": line["indent"], "marker": marker, "text": text})
    for item in out:
        item["text"] = _clean_spaces(item["text"])
    return out


# =====================================================================
# STEP 2: SECTION PARSERS
# =====================================================================


def _classify_link(url):
    u = url.strip().rstrip(").,;|/")
    low = re.sub(r"^https?://", "", u.lower())
    low = re.sub(r"^www\.", "", low)
    if low.startswith(("mailto:", "tel:")):
        return None, None
    full = u if re.match(r"^https?://", u, re.I) else "https://" + u
    parts = [p for p in low.split("/") if p]
    domain = parts[0] if parts else ""
    if "linkedin.com" in domain and len(parts) >= 3 and parts[1] in ("in", "pub"):
        return "linkedin", full
    if domain == "github.com":
        if len(parts) == 2:
            return "github", full
        if len(parts) >= 3:
            return "repo", full.removesuffix(".git")
        return None, None
    for key, dom in (("leetcode", "leetcode.com"), ("hackerrank", "hackerrank.com"),
                     ("codechef", "codechef.com"), ("geeksforgeeks", "geeksforgeeks.org")):
        if dom in domain and len(parts) >= 2:
            return key, full
    if "kaggle.com" in domain and len(parts) >= 2:
        return "kaggle", full
    if any(s in low for s in ("credly.com", "coursera.org/verify", "coursera.org/account",
                              "udemy.com/certificate", "/certificate", "verify", "drive.google")):
        return "certificate", full
    if any(s in domain for s in ("vercel.app", "netlify.app", "onrender.com", "herokuapp.com",
                                 "streamlit.app", "web.app", "firebaseapp.com")):
        return "live", full
    if domain.endswith("github.io") or "portfolio" in low:
        return "portfolio", full
    if "." in domain and not domain.endswith((".pdf",)):
        return "website", full
    return None, None


def _parse_contact(header_lines, all_text, embedded):
    header_text = "\n".join(l["text"] for l in header_lines if l)
    info = {"full_name": "", "email": "", "phone": "", "location": "",
            "linkedin": "", "github": "", "portfolio": ""}

    # ---- Name: first short, purely alphabetic chunk at the top
    for line in header_lines[:8]:
        if not line:
            continue
        text = re.sub(r"^\s*name\s*[:\-]\s*", "", line["text"], flags=re.I)
        chunk = re.split(r"\s{3,}|\s*\|\s*|\s*•\s*|\s{2,}(?=[+\d])", text)[0].strip()
        if (re.fullmatch(r"[A-Za-z][A-Za-z.' -]{1,60}", chunk)
                and 1 <= len(chunk.split()) <= 5
                and not re.search(r"resume|curriculum|vitae|email|phone|linkedin|github|contact|address",
                                  chunk, re.I)):
            info["full_name"] = chunk.title() if chunk.isupper() else chunk
            break

    # ---- Email / phone
    emails = _EMAIL_RE.findall(header_text) or _EMAIL_RE.findall(all_text)
    mail_links = [l[7:] for l in embedded if l.lower().startswith("mailto:")]
    info["email"] = (emails or mail_links or [""])[0].strip(".")

    def _find_phone(text):
        for match in _PHONE_RE.finditer(text):
            digits = re.sub(r"\D", "", match.group(0))
            if 10 <= len(digits) <= 13 and not _YEAR_RE.fullmatch(digits[:4] or ""):
                return match.group(0).strip(" -.")
            if 10 <= len(digits) <= 13:
                return match.group(0).strip(" -.")
        return ""

    info["phone"] = _find_phone(header_text) or next(
        (l[4:] for l in embedded if l.lower().startswith("tel:")), "") or _find_phone(all_text[:600])

    # ---- Location: "City, State" chunk in the header, or "Location:/Address:" line
    loc = re.search(r"(?:location|address|city)\s*[:\-]\s*([^\n|]{3,60})", all_text, re.I)
    if loc:
        info["location"] = _clean_spaces(loc.group(1))
    else:
        for line in header_lines[:8]:
            if not line:
                continue
            for chunk in re.split(r"\s{3,}|\s*\|\s*|\s*•\s*", line["text"]):
                chunk = chunk.strip()
                if (re.fullmatch(r"[A-Za-z][A-Za-z .]+,\s*[A-Za-z][A-Za-z .]+", chunk)
                        and len(chunk) < 45 and chunk.lower() != info["full_name"].lower()):
                    info["location"] = chunk
                    break
            if info["location"]:
                break

    # ---- Links
    links = {"linkedin": [], "github": [], "repo": [], "leetcode": [], "hackerrank": [],
             "codechef": [], "geeksforgeeks": [], "kaggle": [], "portfolio": [], "live": [],
             "website": [], "certificate": []}
    seen = set()
    for url in embedded + _URL_RE.findall(all_text):
        kind, full = _classify_link(url)
        if not kind:
            continue
        key = re.sub(r"^https?://(www\.)?", "", full.lower()).rstrip("/")
        if key in seen:
            continue
        seen.add(key)
        links[kind].append(full)

    info["linkedin"] = (links["linkedin"] or [""])[0]
    info["github"] = (links["github"] or [""])[0]
    if not info["github"] and links["repo"]:
        user = re.match(r"(https://(?:www\.)?github\.com/[^/]+)", links["repo"][0], re.I)
        info["github"] = user.group(1) if user else ""
    info["portfolio"] = (links["portfolio"] or links["website"] or [""])[0]
    return info, links


def _split_skill_items(text):
    """'Python (NumPy, Pandas), SQL' -> ['Python', 'NumPy', 'Pandas', 'SQL']."""
    items = []
    inner_groups = re.findall(r"\(([^)]*)\)", text)
    outer = re.sub(r"\([^)]*\)", ",", text)
    for chunk in [outer] + inner_groups:
        for part in re.split(r"[,;|•]|\s+\band\b\s+(?=[A-Z])", chunk):
            part = _clean_spaces(part).strip(" .:-–")
            if not part:
                continue
            # "Supervised & Unsupervised Learning" -> both
            m = re.fullmatch(r"(\w+)\s*&\s*(\w+)\s+(\w+)", part)
            if m and not canonical_skill(part):
                items += [f"{m.group(1)} {m.group(3)}", f"{m.group(2)} {m.group(3)}"]
                continue
            # "PyTorch/TensorFlow", "C/C++" -> split only when every piece is a known skill
            if "/" in part and not canonical_skill(part):
                pieces = [p.strip() for p in part.split("/") if p.strip()]
                if pieces and all(canonical_skill(p) for p in pieces):
                    items += pieces
                    continue
            items.append(part)
    return items


_LABEL_CATEGORY_HINTS = [
    ("soft", "soft"), ("language", "programming_languages"), ("database", "databases"),
    ("db", "databases"), ("front", "frontend"), ("web", "frontend"), ("back", "backend"),
    ("framework", "frameworks"), ("librar", "frameworks"), ("tool", "tools"), ("ide", "tools"),
    ("platform", "tools"), ("cloud", "cloud"), ("devops", "devops"), ("deep", "ai_generative_ai"),
    ("vision", "ai_generative_ai"), ("ai", "ai_generative_ai"), ("machine", "machine_learning"),
    ("ml", "machine_learning"), ("statist", "data_science"), ("data", "data_science"),
    ("analytic", "data_science"),
]


def _label_category(label):
    low = (label or "").lower()
    for hint, cat in _LABEL_CATEGORY_HINTS:
        if re.search(r"\b" + re.escape(hint), low):
            return cat
    return "other"


def _parse_skills_section(lines):
    """Return (explicit skills [(name, category)], soft skills)."""
    entries = []   # [label, text]
    for line in lines:
        if not line:
            continue
        # Two labels on one line: "Programming: Python    Database: SQL" -> two entries
        pieces = re.split(r"\s{3,}(?=[A-Za-z][A-Za-z &/+().-]{1,45}?\s*:)", line["text"])
        for n, text in enumerate(pieces):
            text = text.strip()
            if not text:
                continue
            m = re.match(r"^([A-Za-z][A-Za-z &/+().-]{1,45}?)\s*:\s*(.*)$", text)
            if m and not canonical_skill(m.group(1)):
                entries.append([m.group(1).strip(), m.group(2).strip()])
            elif line["marker"] or not entries or n > 0:
                entries.append(["", text])
            else:
                entries[-1][1] = _join_wrapped(entries[-1][1], text)   # wrapped line

    explicit, soft = [], []
    for label, text in entries:
        label_cat = _label_category(label)
        for item in _split_skill_items(text):
            if label_cat == "soft":
                soft.append(item[:1].upper() + item[1:])
                continue
            name = canonical_skill(item)
            if name:
                explicit.append((name, _SKILL_CATEGORY[name]))
                continue
            found = scan_skills(item)
            if found:
                explicit += [(f, _SKILL_CATEGORY[f]) for f in found]
            elif 1 <= len(item.split()) <= 4 and len(item) <= 40 and not _starts_with_action_verb(item):
                # A skill the candidate listed that is not in our catalog: keep it.
                explicit.append((item, label_cat))
    return explicit, soft


def _title_like(text):
    t = text.strip()
    if not t or len(t) > 120 or len(t.split()) > 18:
        return False
    if t.endswith(".") and not re.search(r"\b[A-Z][a-z]*\.$", t):
        return False
    if _starts_with_action_verb(t):
        return False
    if re.fullmatch(r"(github|git hub|live|demo|link|github link|live demo|project link|source code)\b.*",
                    t, re.I) and len(t) < 25:
        return False
    return True


def _is_link_label(text):
    return bool(re.fullmatch(r"(github|git hub|code|repo|repository|live|demo|link|source code|"
                             r"github link|live demo|live link|project link|website)\s*(link)?\s*[:|]?.*",
                             text.strip(), re.I)) and len(text) < 40


def _group_entries(llines, allow_date_titles=False):
    """Group logical lines into entries (projects / jobs) by finding the title lines."""
    usable = [l for l in llines if not _is_link_label(l["text"])]
    if not usable:
        return []

    def is_date_only(text):
        stripped = _DATE_RANGE_RE.sub("", text)
        stripped = _SINGLE_DATE_RE.sub("", stripped)
        stripped = _DURATION_RE.sub("", stripped)
        stripped = _YEAR_RE.sub("", stripped)
        return len(re.sub(r"[\W_]", "", stripped)) <= 2

    has_sub = any(l["marker"] == "sub" for l in usable)
    main_lines = [l for l in usable if l["marker"] == "main"]
    plain_lines = [l for l in usable if l["marker"] is None and not is_date_only(l["text"])]

    if has_sub and main_lines:
        title_ids = {id(l) for l in main_lines}
    elif not main_lines:
        title_ids = {id(l) for l in plain_lines if _title_like(l["text"])}
    elif not plain_lines:
        # Every bullet is a whole entry: "• Name – short description"
        title_ids = {id(l) for l in main_lines}
    else:
        main_score = sum(_title_like(l["text"]) for l in main_lines) / len(main_lines)
        plain_score = sum(_title_like(l["text"]) for l in plain_lines) / len(plain_lines)
        if plain_score > main_score:
            title_ids = {id(l) for l in plain_lines if _title_like(l["text"])}
        else:
            title_ids = {id(l) for l in main_lines}

    entries = []
    for line in usable:
        text = line["text"]
        if id(line) in title_ids:
            entries.append({"title": text, "subtitle": [], "dates": [], "bullets": []})
            continue
        if not entries:
            continue
        current = entries[-1]
        if line["marker"] is None and is_date_only(text):
            current["dates"].append(text)
        elif line["marker"] is None and not current["bullets"]:
            current["subtitle"].append(text)
        else:
            current["bullets"].append(text)
    return entries


def _extract_dates(text):
    """Split 'Title   Jan 2024 – Mar 2024' into ('Title', 'Jan 2024 – Mar 2024')."""
    m = _DATE_RANGE_RE.search(text)
    if not m:
        m = _SINGLE_DATE_RE.search(text)
    if not m:
        m = re.search(r"(?:\(|\s|\|\s*)((?:19|20)\d{2})\)?\s*$", text)
        if m:
            date = m.group(1)
            return _clean_spaces(text[:m.start()]).strip(" |,-–—("), date
        return text, ""
    date = _clean_spaces(m.group(0))
    rest = (text[:m.start()] + " " + text[m.end():])
    dur = _DURATION_RE.search(rest)
    if dur:
        date += " " + _clean_spaces(dur.group(0))
        rest = rest[:dur.start()] + rest[dur.end():]
    return _clean_spaces(rest).strip(" |,-–—()"), date


def _match_links_to_titles(titles, urls):
    """Assign repo/live links to the project whose title shares the most words."""
    assigned = {}
    used = set()
    stop = {"the", "and", "for", "with", "using", "based", "system", "app", "application",
            "project", "web", "of", "a", "an", "in", "on", "to"}
    for idx, title in enumerate(titles):
        title_tokens = {t for t in re.findall(r"[a-z0-9]+", title.lower()) if len(t) >= 3 and t not in stop}
        best, best_score = None, 0
        for url in urls:
            if url in used:
                continue
            tail = url.rstrip("/").split("/")[-1].lower()
            tail = re.sub(r"\.git$", "", tail)
            url_tokens = {t for t in re.findall(r"[a-z0-9]+", tail) if len(t) >= 3 and t not in stop}
            if not url_tokens:
                # vercel/netlify sub-domain: use the host name
                host = re.sub(r"^https?://", "", url.lower()).split("/")[0].split(".")[0]
                url_tokens = {t for t in re.findall(r"[a-z0-9]+", host) if len(t) >= 3}
            score = len(title_tokens & url_tokens)
            if score > best_score:
                best, best_score = url, score
        if best:
            assigned[idx] = best
            used.add(best)
    return assigned


# "Tech Stack:", "Tools used:", "Tools/Technologies:", "Languages & Tools:", "Built with:"
_TECH_WORD = r"(?:tech(?:nolog(?:y|ies))?|tools?|languages?|frameworks?|librar(?:y|ies)|platforms?)"
_TECH_LINE_RE = re.compile(
    rf"^({_TECH_WORD}(?:\s*(?:/|&|and|,)\s*{_TECH_WORD})*(?:\s*(?:stack|used))?|built with|stack)"
    r"\s*[:\-–]\s*(.+)$",
    re.I,
)


def _tech_from_item(item):
    """'and 3D libraries such as Open3D' -> ['Open3D'];  'optionally Tkinter for a UI' -> ['Tkinter']."""
    t = _clean_spaces(item).strip(" .;:")
    m = re.search(r"\b(?:such as|like|e\.g\.?|including)\s+(.+)$", t, re.I)
    if m:
        t = m.group(1)
    for _ in range(2):
        t = re.sub(r"^(?:and|or|optionally|also|plus|with)\s+", "", t, flags=re.I)
    t = re.split(r"\s+(?:for|to|with|in|on|via|as)\s+", t, maxsplit=1)[0].strip(" .;:")
    if not t:
        return []
    name = canonical_skill(t)
    if name:
        return [name]
    found = scan_skills(t)
    if found:
        return found
    # A tool we don't know ("hashlib", "os/pathlib"): keep it only if it looks like a name.
    if len(t.split()) <= 2 and len(t) <= 25 and not _starts_with_action_verb(t):
        return [t]
    return []


def _parse_projects(lines, links):
    llines = _logical_lines(lines)
    entries = _group_entries(llines)
    projects = []
    for entry in entries:
        title, date = _extract_dates(entry["title"])
        if not date and entry["dates"]:
            date = _clean_spaces(entry["dates"][0])
        techs = []
        # "Title | Python, Flask, MySQL"  or  "Title (Python, Flask)"
        if "|" in title:
            head, _, tail = title.partition("|")
            tail_skills = [canonical_skill(s) for s in _split_skill_items(tail)]
            if tail_skills and sum(1 for s in tail_skills if s) >= max(1, len(tail_skills) // 2):
                title, techs = head.strip(), [s for s in tail_skills if s]
        features, description_parts = [], list(entry["subtitle"])
        for bullet in entry["bullets"]:
            m = _TECH_LINE_RE.match(bullet)
            if m:
                # A list of tools is not an achievement bullet: keep it out of features.
                for item in _split_skill_items(m.group(2)):
                    techs += _tech_from_item(item)
            else:
                features.append(bullet)
        title = re.sub(r"\s*[|:\-–]\s*$", "", title).strip()
        if len(title) < 3:
            continue
        body = " ".join([title] + description_parts + features)
        techs = _unique(techs + scan_skills(body))
        description = " ".join(description_parts) or (features[0] if features else "")
        projects.append({
            "name": title,
            "description": description,
            "technologies": techs,
            "features": features,
            "duration": date,
            "github_url": "",
            "project_url": "",
        })

    repo_map = _match_links_to_titles([p["name"] for p in projects], links.get("repo", []))
    live_map = _match_links_to_titles([p["name"] for p in projects], links.get("live", []))
    for idx, project in enumerate(projects):
        project["github_url"] = repo_map.get(idx, "")
        project["project_url"] = live_map.get(idx, "")
    return projects


def _split_role_company(text):
    for sep in (r"\s+\|\s+", r"\s+[–—]\s+", r"\s+-\s+", r"\s+at\s+", r"\s+@\s+", r"\s{3,}", r",\s+"):
        parts = [p.strip(" ,|") for p in re.split(sep, text, maxsplit=1)]
        if len(parts) == 2 and all(parts):
            a, b = parts
            a_role, b_role = bool(_ROLE_WORDS.search(a)), bool(_ROLE_WORDS.search(b))
            if b_role and not a_role:
                return b, a
            return a, b
    return text.strip(), ""


def _parse_experience(lines, section_is_internship=False):
    llines = _logical_lines(lines)
    entries = _group_entries(llines)
    jobs = []
    for entry in entries:
        header, date = _extract_dates(entry["title"])
        role, company = _split_role_company(header)
        subtitle = list(entry["subtitle"])
        if not company and subtitle:
            company, sub_date = _extract_dates(subtitle.pop(0))
            date = date or sub_date
        if not date:
            for candidate in entry["dates"] + subtitle:
                _, found = _extract_dates(candidate)
                if found:
                    date = found
                    break
        location = ""
        loc = re.search(r",\s*([A-Z][a-zA-Z]+(?:,\s*[A-Z][a-zA-Z]+)?)\s*$", company)
        if loc and len(company.split(",")) >= 2:
            location = loc.group(1)
            company = company[:loc.start()].strip()
        responsibilities = [b for b in entry["bullets"]]
        body = " ".join([header] + subtitle + responsibilities)
        is_intern = section_is_internship or bool(re.search(r"\bintern(ship)?\b", role + " " + company, re.I))
        jobs.append({
            "company": company,
            "role": role,
            "duration": date,
            "location": location,
            "responsibilities": responsibilities,
            "technologies": scan_skills(body),
            "achievements": [r for r in responsibilities if _QUANTIFIED_RE.search(r)],
            "type": "Internship" if is_intern else "Work Experience",
        })
    return [j for j in jobs if j["role"] or j["company"]]


def _degree_level(text):
    for level, pattern in _DEGREE_LEVELS:
        if pattern.search(text):
            return level
    if _DEGREE_CAPS.search(text):
        word = _DEGREE_CAPS.search(text).group(1)
        return "Master's" if word in ("ME", "MS") else "Bachelor's"
    return ""


def _extract_score(text):
    m = _SCORE_RE.search(text)
    if m:
        value, suffix = m.group(1), (m.group(2) or "").replace(" ", "")
        if suffix == "%" or (not suffix and float(value) > 10):
            return f"{value}%"
        if suffix:
            return f"{value}{suffix}"
        return f"{value} CGPA" if re.search(r"c\.?g\.?p\.?a|g\.?p\.?a|cpi|sgpa", m.group(0), re.I) else value
    m = _SCORE_AFTER_RE.search(text)
    if m:
        return f"{m.group(1)} {m.group(2).replace('.', '').upper()}"
    m = _PERCENT_RE.search(text)
    return f"{m.group(1)}%" if m else ""


def _is_ongoing(text):
    """'2022-Present', 'Aug 2023 – Current' -> True (the course is not finished yet)."""
    m = _DATE_RANGE_RE.search(text or "")
    return bool(m and re.search(r"present|current|now|till date|ongoing", m.group(0), re.I))


def _clean_degree(text):
    t = _SCORE_RE.sub("", text)
    t = _SCORE_AFTER_RE.sub("", t)
    t = _PERCENT_RE.sub("", t)
    t = _DATE_RANGE_RE.sub("", t)
    t = _YEAR_RE.sub("", t)
    t = re.sub(r"\b(?:c\.?g\.?p\.?a|g\.?p\.?a|percentage)\s*[:\-]?\s*$", "", t, flags=re.I)
    return _clean_spaces(t).strip(" |,-–—:")


def _specialization(degree_text):
    m = re.search(r"\bin\s+([A-Z][A-Za-z&,.\s]+)$", degree_text)
    if m:
        return m.group(1).strip(" ,.")
    m = re.search(r"\s[–—-]\s+([A-Z][A-Za-z&\s]+)$", degree_text)
    if m:
        return m.group(1).strip()
    m = re.search(r"\(([A-Za-z&.\s]{2,40})\)", degree_text)
    if m:
        return m.group(1).strip()
    return ""


def _finish_education(entry):
    degree = entry.get("degree", "")
    years = entry.get("years", [])
    level = _degree_level(degree) or _degree_level(entry.get("institution", ""))
    if entry.get("ongoing"):
        # "2022 – Present": 2022 is the start year, not the graduation year.
        grad_year = ""
        period = f"{min(years)} – Present" if years else "Present"
    else:
        grad_year = max(years) if years else ""
        period = f"{min(years)} – {max(years)}" if len(set(years)) >= 2 else grad_year
    return {
        "degree": degree,
        "institution": entry.get("institution", ""),
        "specialization": entry.get("specialization") or _specialization(degree),
        "graduation_year": grad_year,
        "duration": period,
        "cgpa_percentage": entry.get("score", ""),
        "level": level,
        "details": "",
    }


_EDU_COLUMN_WORDS = [
    ("degree", r"degree|qualification|course|class|exam(?:ination)?|level|program(?:me)?|standard"),
    ("specialization", r"speciali[sz]ation|branch|stream|major|discipline|subjects?|group"),
    ("institution", r"institut\w*|college|universit\w*|school|board|name of"),
    ("year", r"years?|duration|passing|passed|batch|session|period"),
    ("score", r"score|c?gpa|cpi|percentage|marks|grade|result|aggregate|%"),
]


def _cells_with_pos(line):
    """Cells of a layout-mode table row, with the character column where each one starts."""
    return [(line["indent"] + m.start(), m.group(0))
            for m in re.finditer(r"\S+(?: \S+)*", line["text"])]


def _edu_header_columns(line):
    """'Degree   Specialization   Institute   Year   Score' -> [(start, 'degree'), ...]."""
    cells = _cells_with_pos(line)
    if len(cells) < 3:
        return None
    columns = []
    for start, text in cells:
        low = text.lower().strip(" :")
        kind = next((k for k, pattern in _EDU_COLUMN_WORDS if re.match(rf"(?:{pattern})\b", low)), None)
        if not kind:
            return None
        columns.append((start, kind))
    kinds = [k for _, k in columns]
    return columns if "degree" in kinds and len(set(kinds)) >= 3 else None


def _parse_education_table(llines):
    """Read an education table using the column positions of its header row."""
    header_idx = next((i for i, l in enumerate(llines) if _edu_header_columns(l)), None)
    if header_idx is None:
        return None
    columns = _edu_header_columns(llines[header_idx])
    degree_col = next(i for i, (_, k) in enumerate(columns) if k == "degree")

    def column_of(pos):
        return min(range(len(columns)), key=lambda i: abs(columns[i][0] - pos))

    rows = []
    for line in llines[header_idx + 1:]:
        cells = [(column_of(pos), text) for pos, text in _cells_with_pos(line)]
        if not cells:
            continue
        first_col, first_text = cells[0]
        new_row = first_col == degree_col and (len(cells) >= 2 or _degree_level(first_text))
        if new_row or not rows:
            rows.append({})
        for col, text in cells:
            kind = columns[col][1]
            rows[-1][kind] = _clean_spaces(f"{rows[-1].get(kind, '')} {text}")   # wrapped cell text

    results = []
    for row in rows:
        degree = row.get("degree", "")
        if not degree:
            continue
        year_text = row.get("year", "")
        score_text = row.get("score", "")
        score = _extract_score(score_text)
        if not score and re.fullmatch(r"\d{1,3}(?:\.\d{1,2})?", score_text.strip()):
            value = float(score_text)
            score = f"{score_text}%" if value > 10 else f"{score_text} CGPA"
        specialization = row.get("specialization", "").strip(" -–—")
        results.append(_finish_education({
            "degree": degree,
            "specialization": specialization,
            "institution": row.get("institution", "").strip(" -–—"),
            "years": _YEAR_RE.findall(year_text),
            "ongoing": _is_ongoing(year_text),
            "score": score or score_text,
        }))
    return results or None


def _parse_education(lines):
    llines = [l for l in lines if l]
    results = []

    # ---- Table with a header row: "Degree   Specialization   Institute   Year   Score"
    table = _parse_education_table(llines)
    if table:
        return table

    # ---- Table layout: "B.Tech     QIS College ...     2026     8.5"
    table_rows = []          # [cells, score found on the line below]
    for line in llines:
        # Columns are separated by wide gaps or by "|"
        cells = [c.strip() for c in re.split(r"\s{2,}|\s*\|\s*", line["text"]) if c.strip()]
        if len(cells) >= 3 and _degree_level(cells[0]):
            table_rows.append([cells, ""])
        elif table_rows and not table_rows[-1][1]:
            table_rows[-1][1] = _extract_score(line["text"])     # "CGPA: 7.52/10" on its own line
    if len(table_rows) >= 1 and len(table_rows) >= len([l for l in llines if _degree_level(l["text"])]) - 1:
        for cells, score_below in table_rows:
            degree = cells[0]
            years, score, inst_parts, ongoing = [], "", [], False
            for cell in cells[1:]:
                found_years = _YEAR_RE.findall(cell)
                if found_years and (len(re.sub(r"[\d\s\-–—to]", "", cell)) <= 2 or _is_ongoing(cell)):
                    years += found_years
                    ongoing = ongoing or _is_ongoing(cell)
                elif _SCORE_AFTER_RE.fullmatch(cell.strip()):
                    score = _extract_score(cell)                  # "7.5 CPI", "9.8 GPA"
                elif re.fullmatch(r"\d{1,2}(?:\.\d{1,2})?\s*(%|/\s*10)?|(?:c?gpa|percentage)\s*[:\-]?\s*[\d.]+%?",
                                  cell, re.I):
                    score = _extract_score(cell)
                    if not score:
                        value = float(re.sub(r"[^\d.]", "", cell) or 0)
                        score = cell if not re.fullmatch(r"[\d.]+", cell) else (
                            f"{cell}%" if value > 10 else f"{cell} CGPA")
                else:
                    inst_parts.append(cell)
            results.append(_finish_education({
                "degree": degree, "institution": " ".join(p for p in inst_parts if p.strip(" -–—")),
                "years": years, "score": score or score_below, "ongoing": ongoing,
            }))
        return results

    # ---- Block layout: degree line, institution line, dates/scores anywhere
    entry = None
    for line in llines:
        text = line["text"]
        if re.match(r"^(course|degree|qualification)\b.*\b(year|cgpa|percentage|university|college)", text, re.I):
            continue
        level = _degree_level(_INSTITUTION_WORDS.sub("", text))
        starts_new = line["marker"] == "main" or (level and (entry is None or entry.get("degree")))
        if starts_new or entry is None:
            if entry and (entry.get("degree") or entry.get("institution")):
                results.append(_finish_education(entry))
            entry = {"degree": "", "institution": "", "years": [], "score": "", "ongoing": False}
        entry["years"] += _YEAR_RE.findall(text)
        entry["ongoing"] = entry.get("ongoing") or _is_ongoing(text)
        entry["score"] = entry["score"] or _extract_score(text)
        cleaned = _clean_degree(text)
        if not cleaned:
            continue
        if not entry["degree"] and level:
            # "B.Tech, QIS College of Engineering" on one line
            if _INSTITUTION_WORDS.search(cleaned) and re.search(r",|\s[–—|]\s", cleaned):
                head, inst = re.split(r",|\s[–—|]\s", cleaned, maxsplit=1)
                if _INSTITUTION_WORDS.search(inst):
                    entry["degree"], entry["institution"] = head.strip(), inst.strip()
                    continue
            entry["degree"] = cleaned
        elif not entry["institution"]:
            entry["institution"] = cleaned
    if entry and (entry.get("degree") or entry.get("institution")):
        results.append(_finish_education(entry))
    return results


_CERT_WORDS = re.compile(r"\b(certif\w*|course|completed|internship|training|workshop|nptel|"
                         r"credential|bootcamp|program(?:me)?|specialization)\b", re.I)
_ACHIEVEMENT_WORDS = re.compile(r"\b(won|winner|secured|rank(?:ed)?|prize|award\w*|first place|"
                                r"hackathon|top\s+\d|top positions?|selected|finalist|published|"
                                r"scholarship|medal|champion|organi[sz]ed|participated|led)\b", re.I)


def _find_issuer(text):
    for issuer in _KNOWN_ISSUERS:
        if re.search(r"(?<![A-Za-z])" + re.escape(issuer) + r"(?![A-Za-z])", text, re.I):
            return issuer
    return ""


def _parse_cert_item(text, issuer_line=""):
    text = _clean_spaces(text)
    name, issuer, description = text, "", ""
    if ":" in text[:100]:
        name, description = [p.strip() for p in text.split(":", 1)]
    elif len(text) > 100:
        # Sentence style: "Successfully completed Python course from CodeTantra, gaining ..."
        first_clause = re.split(r",\s|;\s|\.\s", text)[0]
        name = re.sub(r"^(successfully\s+)?(completed|achieved|earned|obtained|received|"
                      r"awarded|certified in|did)\s+(an?\s+|the\s+)?", "", first_clause, flags=re.I)
        name = name[:1].upper() + name[1:]
        description = text
    else:
        m = re.match(r"^(.+?)\s+[–—|-]\s+(.+)$", text)
        if m:
            name, issuer = m.group(1).strip(), m.group(2).strip()
    issuer_hint = issuer_line or issuer
    known_in_name = _find_issuer(name)
    if issuer_hint and known_in_name and not _find_issuer(issuer_hint):
        # "TCS iON Career Edge" / "Young Professional": the sub-line is part of the title.
        name, issuer_hint = f"{name} – {issuer_hint}", known_in_name
    issuer = issuer_hint or _find_issuer(text)
    date_m = _SINGLE_DATE_RE.search(text) or re.search(r"\((?:19|20)\d{2}\)", text)
    return {
        "name": name.strip(" .")[:150],
        "issuer": issuer.strip(" .()"),
        "issue_date": date_m.group(0).strip("()") if date_m else "",
        "url": "",
        "description": description if description != name else "",
    }


def _bullet_items(lines):
    """Logical items of a list section; a short non-bullet line under a short
    bullet is treated as that item's issuer/sub-line (e.g. '•Python' / ' Code Tantra')."""
    llines = _logical_lines(lines)
    items = []
    for line in llines:
        if (items and line["marker"] is None and len(line["text"]) <= 80
                and len(items[-1]["text"]) <= 70 and not items[-1]["sub"]
                and not _starts_with_action_verb(line["text"])
                and any(l["marker"] for l in llines)):
            items[-1]["sub"] = line["text"]
            continue
        items.append({"text": line["text"], "sub": ""})
    return items


def _parse_certs_and_achievements(cert_lines, ach_lines, combined_lines, cert_links):
    certifications, achievements = [], []
    for item in _bullet_items(cert_lines):
        certifications.append(_parse_cert_item(item["text"], item["sub"]))
    for item in _bullet_items(ach_lines):
        achievements.append(_clean_spaces(item["text"] + (f" ({item['sub']})" if item["sub"] else "")))
    for item in _bullet_items(combined_lines):
        text = item["text"]
        if _CERT_WORDS.search(text) or not _ACHIEVEMENT_WORDS.search(text):
            certifications.append(_parse_cert_item(text, item["sub"]))
        else:
            achievements.append(text)
    # Attach certificate links in order when counts line up.
    for cert, url in zip(certifications, cert_links):
        cert["url"] = url
    return [c for c in certifications if len(c["name"]) >= 2], _unique(achievements)


def _parse_languages(lines, all_text):
    langs = []
    text = " , ".join(l["text"] for l in lines if l)
    m = re.search(r"languages?\s+known\s*[:\-]\s*([^\n]+)", all_text, re.I)
    if m:
        text += " , " + m.group(1)
    for part in re.split(r"[,;|/•]", text):
        part = _clean_spaces(part)
        if not part:
            continue
        prof = re.search(r"\(([^)]+)\)|[-–:]\s*(\w[\w ]+)$", part)
        name = re.sub(r"\(.*?\)|[-–:].*$", "", part).strip()
        if name and len(name) <= 25 and not canonical_skill(name):
            langs.append({"name": name.title() if name.islower() else name,
                          "proficiency": (prof.group(1) or prof.group(2)).strip() if prof else ""})
    seen, out = set(), []
    for lang in langs:
        if lang["name"].lower() not in seen:
            seen.add(lang["name"].lower())
            out.append(lang)
    return out


def _paragraph(lines):
    return _clean_spaces(" ".join(l["text"] for l in _logical_lines(lines)))


# =====================================================================
# STEP 3: BUILD STRUCTURED RESUME DATA
# =====================================================================


def parse_resume(raw_text):
    lines, embedded = _prepare(raw_text)
    all_text = "\n".join(l["text"] for l in lines if l)
    nlp_headings = []
    sections = _split_sections(lines, nlp_headings)

    personal, links = _parse_contact(sections.get("header", []), all_text, embedded)

    # NLP (Named Entity Recognition) fills gaps the rules missed.
    header_text = "\n".join(l["text"] for l in sections.get("header", []) if l)
    entities = {}
    try:
        import nlp_service
        if not personal["full_name"]:
            personal["full_name"] = nlp_service.person_name(header_text) or ""
        if not personal["location"]:
            places = nlp_service.extract_entities(header_text, labels=("GPE",)).get("GPE", [])
            personal["location"] = places[0] if places else ""
        body_for_ner = " ".join(l["text"] for l in sections.get("experience", []) if l)
        entities = nlp_service.extract_entities(body_for_ner, labels=("ORG", "GPE"))
        # The small spaCy model tags some tech words / acronyms as organisations: drop them.
        entities["ORG"] = [
            o for o in entities.get("ORG", [])
            if not canonical_skill(o) and not scan_skills(o)
            and not (len(o) <= 4 and o.isupper())
            and not re.search(r"\b(system|systems|robot|developed|designed|built|app|application|"
                              r"dashboard|platform|module|modules|api|apis|ui|ux)\b", o, re.I)
        ]
    except Exception:
        entities = {}

    # ---- Skills: listed in the skills section + mentioned in projects/experience
    explicit, soft_listed = _parse_skills_section(sections.get("skills", []))
    soft_listed += [l["text"] for l in _logical_lines(sections.get("soft_skills", []))
                    if len(l["text"]) <= 40]
    body_text = " ".join(
        # Certificates are proof too: "Python for Data Science - IBM" -> Data Science
        l["text"] for key in ("experience", "projects", "summary", "objective",
                              "certifications", "certifications_achievements")
        for l in sections.get(key, []) if l
    )
    mentioned = scan_skills(body_text)
    if not sections.get("skills"):
        # No skills heading at all: scan the whole document instead.
        mentioned = _unique(mentioned + scan_skills(all_text))

    technical_skills = {cat: [] for cat in SKILL_CATEGORIES}
    flat = []
    for name, cat in explicit + [(m, _SKILL_CATEGORY[m]) for m in mentioned]:
        if name.lower() in (f.lower() for f in flat):
            continue
        flat.append(name)
        technical_skills[cat if cat in technical_skills else "other"].append(name)
    explicit_names = {n.lower() for n, _ in explicit}

    experience = _parse_experience(sections.get("experience", []))
    projects = _parse_projects(sections.get("projects", []), links)
    education = _parse_education(sections.get("education", []))
    certifications, achievements = _parse_certs_and_achievements(
        sections.get("certifications", []), sections.get("achievements", []),
        sections.get("certifications_achievements", []), links.get("certificate", []),
    )

    coding_profiles = {
        "github": personal["github"],
        "leetcode": (links["leetcode"] or [""])[0],
        "hackerrank": (links["hackerrank"] or [""])[0],
        "codechef": (links["codechef"] or [""])[0],
        "geeksforgeeks": (links["geeksforgeeks"] or [""])[0],
        "other": [{"name": "Kaggle", "url": u} for u in links["kaggle"]],
    }

    resume_data = {
        "personal_information": personal,
        "professional_summary": _paragraph(sections.get("summary", [])),
        "career_objective": _paragraph(sections.get("objective", [])),
        "education": education,
        "technical_skills": technical_skills,
        "projects": projects,
        "work_experience": experience,
        "certifications": certifications,
        "achievements": achievements,
        "coding_profiles": coding_profiles,
        "languages": _parse_languages(sections.get("languages", []), all_text),
    }
    meta = {
        "sections_found": [k for k in sections if k not in ("header", "ignore") and any(sections[k])],
        "skills_listed": len(explicit_names),
        "skills_from_body": [s for s in flat if s.lower() not in explicit_names],
        "soft_skills_listed": _unique(soft_listed),
        "all_text": all_text,
        "nlp_headings": nlp_headings,
        "entities": entities,
    }
    return resume_data, flat, meta


# =====================================================================
# STEP 4: ATS SCORE
# =====================================================================

SCORE_MAX = {
    "contact_score": 15,
    "education_score": 15,
    "skills_score": 20,
    "projects_score": 20,
    "experience_score": 15,
    "certifications_score": 15,
}


def _all_bullets(resume_data):
    bullets = []
    for p in resume_data["projects"]:
        bullets += p["features"]
    for w in resume_data["work_experience"]:
        bullets += w["responsibilities"]
    return bullets


def score_resume(resume_data, flat_skills, nlp_items=None):
    personal = resume_data["personal_information"]
    education = resume_data["education"]
    projects = resume_data["projects"]
    experience = resume_data["work_experience"]
    bullets = _all_bullets(resume_data)
    quantified = [b for b in bullets if _QUANTIFIED_RE.search(b)]
    verb_led = [b for b in bullets if _starts_with_action_verb(b)]
    if nlp_items:
        # NLP: spaCy POS tagging finds action verbs, NER finds numbers / percents / amounts.
        with_metric = {i["text"] for i in nlp_items if i["metrics"]}
        with_verb = {i["text"] for i in nlp_items if i["action_verb"]}
        quantified = [b for b in bullets if b in with_metric or _QUANTIFIED_RE.search(b)]
        verb_led = [b for b in bullets if b in with_verb or _starts_with_action_verb(b)]
    coding = resume_data["coding_profiles"]

    # Every point comes from one named check, so the report can show exactly
    # what earned points, what is missing, and how to get the missing points.
    details = {key: [] for key in SCORE_MAX}

    def check(category, label, earned, maximum, found, tip=""):
        details[category].append({
            "label": label, "earned": earned, "max": maximum,
            "status": "full" if earned >= maximum else "partial" if earned > 0 else "missing",
            "found": found, "tip": "" if earned >= maximum else tip,
        })
        return earned

    def names(items, limit=3):
        items = [i for i in items if i]
        more = f" +{len(items) - limit} more" if len(items) > limit else ""
        return ", ".join(items[:limit]) + more

    # ---- Contact & profiles
    profile_links = [("GitHub", personal["github"]), ("Portfolio", personal["portfolio"])]
    profile_links += [(k.title(), v) for k, v in coding.items() if k != "other" and v and k != "github"]
    profile_links += [(o.get("name") or "Profile", o.get("url")) for o in coding["other"]]
    profile_links = [(n, u) for n, u in profile_links if u]
    contact = 0
    contact += check("contact_score", "Email address", 4 if personal["email"] else 0, 4,
                     personal["email"] or "Not found", "Add a professional email address in the header.")
    contact += check("contact_score", "Phone number", 3 if personal["phone"] else 0, 3,
                     personal["phone"] or "Not found", "Add your mobile number (with +91) in the header.")
    contact += check("contact_score", "LinkedIn profile", 4 if personal["linkedin"] else 0, 4,
                     personal["linkedin"] or "Not found",
                     "Add your LinkedIn URL (linkedin.com/in/your-name) next to your email.")
    contact += check("contact_score", "GitHub, portfolio or coding profile", 4 if profile_links else 0, 4,
                     names([n for n, _ in profile_links]) or "Not found",
                     "Add your GitHub (or LeetCode / portfolio) link so recruiters can see your work.")

    # ---- Education
    edu = 0
    top = education[0] if education else None
    if not top:
        check("education_score", "Education section", 0, 15, "No education entries found",
              "Add an Education section with degree, college, years and CGPA.")
    else:
        degree = top["degree"] or top["level"]
        edu += check("education_score", "Degree / qualification", 5 if degree else 0, 5,
                     (f"{degree} ({top['specialization']})" if top.get("specialization") else degree) or "Not found",
                     "Write your degree clearly, e.g. “B.Tech in Computer Science”.")
        edu += check("education_score", "College / university", 4 if top["institution"] else 0, 4,
                     top["institution"] or "Not found", "Add the full name of your college or university.")
        # Full credit for a graduation year; part credit for "2022 – Present" (start year only).
        year_points = 3 if top["graduation_year"] else (2 if top["duration"] else 0)
        edu += check("education_score", "Graduation year", year_points, 3,
                     top["graduation_year"] or (f"{top['duration']} (start year only)" if top["duration"] else "Not found"),
                     "Write your expected graduation year, e.g. “2022 – 2026” instead of “2022 – Present”."
                     if top["duration"] else "Add the years of your degree, e.g. “2022 – 2026”.")
        edu += check("education_score", "CGPA / percentage", 3 if top["cgpa_percentage"] else 0, 3,
                     top["cgpa_percentage"] or "Not found",
                     "Mention your CGPA or percentage (recruiters filter by it, e.g. “CGPA: 8.2/10”).")

    # ---- Technical skills
    active_cats = sum(1 for v in resume_data["technical_skills"].values() if v)
    skill_points = min(12, round(len(flat_skills) * 0.8))
    area_points = min(8, active_cats * 2)
    check("skills_score", "Number of technical skills", skill_points, 12,
          f"{len(flat_skills)} skills: {names(flat_skills, 6)}" if flat_skills else "No technical skills found",
          f"List more skills you really know (15 skills earn full marks; you have {len(flat_skills)}).")
    area_names = [_CATEGORY_LABELS[c] for c, v in resume_data["technical_skills"].items() if v]
    check("skills_score", "Range of skill areas", area_points, 8,
          f"{active_cats} area{'s' if active_cats != 1 else ''}: {names(area_names, 5)}" if active_cats else "None",
          "Cover more areas (e.g. languages, frameworks, databases, tools) — 4 areas earn full marks.")
    skills = skill_points + area_points

    # ---- Projects
    linked = [p["name"] for p in projects if p["github_url"] or p["project_url"]]
    with_tech = [p["name"] for p in projects if p["technologies"]]
    proj = check("projects_score", "Number of projects", {0: 0, 1: 7, 2: 12}.get(len(projects), 14), 14,
                 f"{len(projects)} project{'s' if len(projects) != 1 else ''}: {names([p['name'] for p in projects])}"
                 if projects else "No projects found",
                 "Add 3 projects (1 project = 7, 2 = 12, 3 or more = 14 points).")
    proj += check("projects_score", "GitHub or live demo link", 3 if linked else 0, 3,
                  f"Linked: {names(linked)}" if linked else "No project has a link",
                  "Add a GitHub repo or live-demo link under at least one project.")
    proj += check("projects_score", "Technologies listed for projects", 3 if with_tech else 0, 3,
                  f"Listed for {len(with_tech)} of {len(projects)} projects" if projects else "No projects",
                  "Write the tech stack for each project, e.g. “Tech: React, FastAPI, MySQL”.")

    # ---- Experience
    with_results = [w for w in experience if w["achievements"]]
    if experience:
        exp = check("experience_score", "Internships / work experience", 10 if len(experience) == 1 else 13, 13,
                    names([f"{w['role']} at {w['company']}" if w["company"] else w["role"] for w in experience]),
                    "Add a second internship or role (1 entry = 10, 2 or more = 13 points).")
        exp += check("experience_score", "Measurable results in experience", 2 if with_results else 0, 2,
                     f"{len(with_results)} role{'s' if len(with_results) != 1 else ''} with numbers" if with_results
                     else "No numbers or results found",
                     "Add a result with a number to a role, e.g. “cut API response time by 30%”.")
    else:
        check("experience_score", "Internships / work experience", 0, 13, "No internship or job listed",
              "Add any internship (even a short or virtual one) with dates and 2–4 bullets — worth up to 13 points.")
        check("experience_score", "Measurable results in experience", 0, 2, "No experience yet",
              "Once you add experience, include at least one result with a number.")
        # Fresher credit for hands-on project work (counts only while no experience is listed)
        exp = check("experience_score", "Fresher credit for project work", 3 if len(projects) >= 2 else 0, 3,
                    f"{len(projects)} projects (2+ needed)",
                    "Freshers with 2 or more projects get 3 points here until they add experience.")

    # ---- Certifications & impact
    certs = resume_data["certifications"]
    summary = resume_data["professional_summary"] or resume_data["career_objective"]
    verb_share = round(100 * len(verb_led) / len(bullets)) if bullets else 0
    polish = 0
    polish += check("certifications_score", "Summary or career objective", 3 if summary else 0, 3,
                    "Found" if summary else "Not found",
                    "Add a 2–3 line summary at the top naming your target role and top skills.")
    polish += check("certifications_score", "Certifications", {0: 0, 1: 2}.get(len(certs), 4), 4,
                    f"{len(certs)}: {names([c.get('name') for c in certs])}" if certs else "None found",
                    "Add certifications (1 = 2 points, 2 or more = 4), e.g. NPTEL, Coursera, HackerRank.")
    polish += check("certifications_score", "Achievements / awards", 3 if resume_data["achievements"] else 0, 3,
                    f"{len(resume_data['achievements'])} found" if resume_data["achievements"] else "None found",
                    "Add achievements: hackathons, ranks, prizes, published work or positions of responsibility.")
    polish += check("certifications_score", "Numbers in bullet points", 3 if len(quantified) >= 2 else (1 if quantified else 0), 3,
                    f"{len(quantified)} of {len(bullets)} bullets have numbers",
                    "Add numbers to at least 2 bullets, e.g. “served 500+ users” or “95% accuracy”.")
    polish += check("certifications_score", "Bullets start with action verbs",
                    2 if bullets and len(verb_led) / len(bullets) >= 0.6 else 0, 2,
                    f"{len(verb_led)} of {len(bullets)} bullets ({verb_share}%)" if bullets else "No bullet points",
                    "Start at least 60% of bullets with a strong verb: Built, Designed, Implemented, Optimised.")

    breakdown = {
        "contact_score": min(SCORE_MAX["contact_score"], contact),
        "education_score": min(SCORE_MAX["education_score"], edu),
        "skills_score": min(SCORE_MAX["skills_score"], skills),
        "projects_score": min(SCORE_MAX["projects_score"], proj),
        "experience_score": min(SCORE_MAX["experience_score"], exp),
        "certifications_score": min(SCORE_MAX["certifications_score"], polish),
    }
    total = sum(breakdown.values())
    has_job = any(w["type"] != "Internship" for w in experience)
    profile_type = ("Experienced Professional" if has_job
                    else "Fresher with Internship Experience" if experience else "Fresher Candidate")
    verdict = "Excellent" if total >= 80 else "Competitive" if total >= 65 else "Needs Improvement"
    metrics = {
        "bullet_points": len(bullets),
        "quantified_bullets": len(quantified),
        "action_verb_bullets": len(verb_led),
        "skill_count": len(flat_skills),
        "skill_categories": active_cats,
    }
    return total, breakdown, profile_type, verdict, metrics, details


# =====================================================================
# STEP 5: PERSONALISED INSIGHTS
# =====================================================================

_CATEGORY_LABELS = {
    "programming_languages": "programming languages", "frontend": "frontend",
    "backend": "backend", "databases": "databases", "machine_learning": "machine learning",
    "ai_generative_ai": "AI / deep learning", "data_science": "data science",
    "cloud": "cloud", "devops": "DevOps", "tools": "developer tools",
    "frameworks": "frameworks", "other": "CS fundamentals",
}


def _short(name, limit=45):
    """Short display name for a project: text before ':' and at most ~45 chars."""
    # "Snap to Structure - AI-Driven 3D Reconstruction" -> "Snap to Structure"
    base = re.split(r":\s|\s[–—]\s|\s-\s(?=[A-Z0-9])", name)[0].strip()
    if len(base) <= limit:
        return base
    words = base[:limit].rsplit(" ", 1)[0].split()
    while words and words[-1].lower() in ("using", "with", "for", "and", "&", "of", "the",
                                          "in", "on", "via", "based", "a", "an", "to"):
        words.pop()
    return " ".join(words)


def _plural(n, word, plural=None):
    return f"{n} {word if n == 1 else (plural or word + 's')}"


def _numeric_score(score_text):
    m = re.search(r"\d+(?:\.\d+)?", score_text or "")
    if not m:
        return None
    value = float(m.group(0))
    if "%" in score_text or value > 10:
        return value / 10.0          # 85% -> 8.5 on a 10 scale
    if "/4" in score_text.replace(" ", ""):
        return value * 2.5
    return value


def build_insights(resume_data, flat_skills, metrics, meta, nlp=None):
    from skill_gap_service import analyze_all_roles   # local import avoids a cycle

    personal = resume_data["personal_information"]
    education = resume_data["education"]
    projects = resume_data["projects"]
    experience = resume_data["work_experience"]
    certs = resume_data["certifications"]
    skills_by_cat = resume_data["technical_skills"]

    roles = analyze_all_roles(flat_skills)
    top_roles = [r for r in roles if r["match_percentage"] > 0][:3]
    suitable_roles = [f"{r['title']} — {r['match_percentage']}% skill match" for r in top_roles]

    # ---------------- Strengths
    strengths = []
    strong_cats = sorted(((c, v) for c, v in skills_by_cat.items() if v), key=lambda x: -len(x[1]))
    if flat_skills:
        cat_text = ", ".join(_CATEGORY_LABELS[c] for c, _ in strong_cats[:3])
        strengths.append(f"Broad technical toolkit: {len(flat_skills)} skills across "
                         f"{len(strong_cats)} areas, strongest in {cat_text}.")
    for job in experience[:2]:
        what = f"{job['role']} at {job['company']}" if job["company"] else job["role"]
        span = f", {job['duration']}" if job["duration"] else ""
        tech = f" — worked with {', '.join(job['technologies'][:4])}" if job["technologies"] else ""
        kind = "Internship" if job["type"] == "Internship" else "Industry"
        strengths.append(f"{kind} experience: {what}{span}{tech}.")
    if projects:
        names = ", ".join(_short(p["name"]) for p in projects[:3])
        strengths.append(f"Hands-on portfolio of {_plural(len(projects), 'project')} "
                         f"({names}) showing practical application of your skills.")
    if education:
        top = education[0]
        gpa = _numeric_score(top["cgpa_percentage"])
        if gpa and gpa >= 8:
            strengths.append(f"Strong academic record: {top['cgpa_percentage']} in "
                             f"{top['degree'] or top['level']}.")
    if metrics["quantified_bullets"]:
        q = metrics["quantified_bullets"]
        strengths.append(f"{_plural(q, 'bullet point')} already {'shows' if q == 1 else 'show'} "
                         f"measurable results — recruiters look for exactly this.")
    if len(certs) >= 2:
        strengths.append(f"{len(certs)} certifications show continuous, self-driven learning.")
    if resume_data["achievements"]:
        strengths.append("Achievements and activities beyond coursework make your profile stand out.")
    if personal["github"] or any(p["github_url"] for p in projects):
        strengths.append("Public GitHub presence lets recruiters verify your code.")

    # ---------------- Areas to improve
    weaknesses, suggestions = [], []
    if not personal["linkedin"]:
        weaknesses.append("No LinkedIn profile link found — most recruiters check LinkedIn first.")
        suggestions.append("Add your LinkedIn URL to the header next to your email and phone.")
    if not personal["github"]:
        weaknesses.append("No GitHub profile link found, so your code can't be verified.")
        suggestions.append("Add your GitHub profile URL to the header and pin your best repositories.")
    unlinked = [_short(p["name"]) for p in projects if not p["github_url"] and not p["project_url"]]
    if projects and unlinked:
        weaknesses.append(f"{len(unlinked)} of {_plural(len(projects), 'project')} "
                          f"{'has' if len(unlinked) == 1 else 'have'} no repository or live link "
                          f"({', '.join(unlinked[:3])}).")
        suggestions.append(f"Link each project to its GitHub repo or a live demo — start with {unlinked[0]}.")
    if metrics["bullet_points"] and metrics["quantified_bullets"] < 2:
        total_b, q = metrics["bullet_points"], metrics["quantified_bullets"]
        if q == 0:
            weaknesses.append(f"None of your {total_b} bullet points include numbers or measurable impact.")
        else:
            weaknesses.append(f"Only 1 of {total_b} bullet points includes numbers or measurable impact.")
        suggestions.append("Quantify results in your bullets, e.g. 'reduced page load time by 40%' or "
                           "'served 500+ users'.")
    if not experience:
        weaknesses.append("No internship or work experience listed yet.")
        suggestions.append("Apply for internships (even short virtual ones) and list them in an "
                           "'Experience' section with dates and 2–4 impact bullets.")
    if not (resume_data["professional_summary"] or resume_data["career_objective"]):
        weaknesses.append("No summary or career objective at the top of the resume.")
        target = top_roles[0]["title"] if top_roles else "your target role"
        suggestions.append(f"Add a 2–3 line summary aimed at {target}, naming your top skills.")
    if len(projects) < 2:
        weaknesses.append(f"Only {len(projects)} project{'s' if len(projects) != 1 else ''} listed — "
                          f"2–3 strong projects is the norm for freshers.")
    if not certs:
        weaknesses.append("No certifications listed.")
    if not skills_by_cat["cloud"] and not skills_by_cat["devops"]:
        weaknesses.append("No cloud or DevOps skills (AWS, Docker, CI/CD) — increasingly expected even "
                          "for entry-level roles.")
        if projects:
            suggestions.append(f"Containerise one project with Docker and deploy it to a cloud platform "
                               f"(e.g. {_short(projects[0]['name'])} on Render or AWS).")
    if education and not education[0]["graduation_year"]:
        start = re.match(r"\d{4}", education[0]["duration"] or "")
        if "Present" in (education[0]["duration"] or "") and start:
            suggestions.append(f"Write your expected graduation year (e.g. '{start.group(0)} – "
                               f"{int(start.group(0)) + 4}' instead of '{start.group(0)} – Present') — "
                               f"recruiters filter candidates by batch.")
        else:
            suggestions.append("Add your graduation year to the education section.")
    if education and not education[0]["cgpa_percentage"]:
        suggestions.append("Mention your CGPA / percentage if it is 7.0 / 70% or above.")
    if meta["skills_from_body"]:
        sample = ", ".join(meta["skills_from_body"][:5])
        pronoun = "it" if len(meta["skills_from_body"]) == 1 else "them"
        suggestions.append(f"You use {sample} in your projects, experience or certificates but don't list {pronoun} in "
                           f"Technical Skills — add {pronoun} so ATS keyword filters pick {pronoun} up.")
    if metrics["bullet_points"] and metrics["action_verb_bullets"] / metrics["bullet_points"] < 0.6:
        suggestions.append("Start every bullet with a strong action verb (Built, Designed, Implemented, "
                           "Optimised...).")

    # ---------------- Missing skills (from the best-fit roles)
    missing = []
    for role in top_roles[:2]:
        for skill in role["missing_core"]:
            entry = f"{skill} — core skill for {role['title']}"
            if not any(m.startswith(skill + " —") for m in missing):
                missing.append(entry)
    if top_roles and len(missing) < 4:
        for skill in top_roles[0]["missing_bonus"][:4 - len(missing)]:
            missing.append(f"{skill} — valued for {top_roles[0]['title']}")
    missing = missing[:6]

    # ---------------- Soft skills (only evidence from the resume)
    soft = list(meta["soft_skills_listed"])
    low_text = meta["all_text"].lower()
    for name, pattern in SOFT_SKILL_HINTS:
        already_listed = any(re.search(pattern, s.lower()) or s.lower() == name.lower() for s in soft)
        if re.search(pattern, low_text) and not already_listed:
            soft.append(name)

    # ---------------- Summary
    name = personal["full_name"] or "This candidate"
    parts = []
    if education:
        top = education[0]
        degree = top["degree"] or top["level"]
        spec = top.get("specialization") or ""
        if spec and spec.lower() not in degree.lower():
            degree = f"{degree} ({spec})"
        if "Present" in (top.get("duration") or ""):
            # Still studying: "a B.Tech (AI & DS) student at X (2022 – Present)"
            where = f" at {top['institution']}" if top["institution"] else ""
            parts.append(f"{name} is a {degree} student{where} ({top['duration']})")
        else:
            year = f" ({top['graduation_year']})" if top["graduation_year"] else ""
            parts.append(f"{name} is a {degree}{year} candidate" + (f" from {top['institution']}" if top["institution"] else ""))
    else:
        parts.append(f"{name} is a candidate")
    if experience:
        job = experience[0]
        where = f"{job['role']} at {job['company']}" if job["company"] else job["role"]
        kind = "internship" if job["type"] == "Internship" else "industry"
        parts.append(f"with {kind} experience as {where}")
    sentence = " ".join(parts) + "."
    if flat_skills:
        sentence += f" Key skills include {', '.join(flat_skills[:6])}."
    if projects:
        sentence += f" Has built {_plural(len(projects), 'project')}, including {_short(projects[0]['name'])}."
    if top_roles:
        sentence += f" Best aligned with {top_roles[0]['title']} roles ({top_roles[0]['match_percentage']}% skill match)."

    # ---------------- NLP findings
    if nlp:
        inferred = nlp.get("inferred_skills") or []
        if inferred:
            names = ", ".join(i["skill"] for i in inferred[:4])
            one = len(inferred) == 1
            suggestions.insert(0, f"NLP found {names} in what your bullet points describe, but "
                                  f"{'it is' if one else 'they are'} not listed as skills — add "
                                  f"{'it' if one else 'them'} to Technical Skills.")
        writing = nlp.get("writing") or {}
        if writing.get("total"):
            if writing.get("passive_count"):
                n = writing["passive_count"]
                weaknesses.append(f"{_plural(n, 'bullet point')} {'uses' if n == 1 else 'use'} passive voice "
                                  f"(e.g. “was developed by me”) — recruiters prefer active voice.")
            if writing.get("weak_count"):
                n = writing["weak_count"]
                weaknesses.append(f"{_plural(n, 'bullet')} {'starts' if n == 1 else 'start'} with a weak phrase "
                                  f"like “Responsible for” or “Worked on”.")
            if writing.get("repeated_verbs"):
                suggestions.append("Vary your action verbs — you repeat "
                                   + ", ".join(f"“{v}”" for v in writing["repeated_verbs"][:3])
                                   + " often. Try Engineered, Designed, Optimised, Led.")
            if writing.get("score", 0) >= 80:
                strengths.append(f"Clear, well-written bullet points: {writing['score']}% are strong, "
                                 f"action-led and in active voice (NLP writing check).")

    return {
        "suitable_job_roles": suitable_roles,
        "strengths": strengths[:6],
        "weaknesses": weaknesses[:6],
        "improvement_suggestions": _unique(suggestions)[:9],
        "missing_skills": missing,
        "soft_skills": _unique(soft)[:8],
        "summary": sentence,
        "role_matches": [
            {"title": r["title"], "match_percentage": r["match_percentage"], "verdict": r["verdict"]}
            for r in roles
        ],
    }


# =====================================================================
# PUBLIC ENTRY POINT
# =====================================================================


def _nlp_layer(resume_data, flat_skills, meta):
    """Run the NLP models (if installed) over the parsed resume. Returns (report, per-bullet items)."""
    try:
        import nlp_service
    except Exception:
        return None, None
    if not (nlp_service.has_spacy() or nlp_service.has_embeddings()):
        return None, None
    bullets = _all_bullets(resume_data)
    writing, items = nlp_service.analyze_bullets(bullets, with_items=True) if bullets else (None, None)
    sentences = list(bullets)
    sentences += [p["description"] for p in resume_data["projects"] if p.get("description")]
    for para in (resume_data["professional_summary"], resume_data["career_objective"]):
        sentences += [x for x in re.split(r"(?<=[.!?])\s+", para or "") if x]
    inferred = nlp_service.infer_skills(sentences, flat_skills)
    st = nlp_service.status()
    report = {
        "enabled": True,
        "engine": " + ".join(x for x in (
            f"spaCy {st['spacy_model']}" if st["spacy"] else "",
            "BGE-small sentence embeddings" if st["embeddings"] else "") if x),
        "headings_detected": meta.get("nlp_headings", []),
        "inferred_skills": inferred,
        "writing": writing,
        "entities": {
            "organizations": meta.get("entities", {}).get("ORG", [])[:10],
            "locations": meta.get("entities", {}).get("GPE", [])[:10],
        },
    }
    return report, items


def analyze_resume_text(raw_text):
    """Full pipeline. Returns the report dict used by the API and frontend."""
    resume_data, flat_skills, meta = parse_resume(raw_text)
    nlp, nlp_items = _nlp_layer(resume_data, flat_skills, meta)
    total, breakdown, profile_type, verdict, metrics, score_details = score_resume(resume_data, flat_skills, nlp_items)
    insights = build_insights(resume_data, flat_skills, metrics, meta, nlp)

    return {
        "analysis_version": ANALYSIS_VERSION,
        "analysis_engine": "CareerBridge NLP Resume Parser" if nlp else "CareerBridge Resume Parser",
        "nlp": nlp or {"enabled": False},
        "resume_data": resume_data,
        "technical_skills": flat_skills,
        "soft_skills": insights["soft_skills"],
        "education": [
            f"{e['degree'] or e['level']} - {e['institution']}".strip(" -")
            for e in resume_data["education"]
        ],
        "projects": [p["name"] for p in resume_data["projects"]],
        "experience": [
            f"{w['role']} at {w['company']}" if w["company"] else w["role"]
            for w in resume_data["work_experience"]
        ],
        "suitable_job_roles": insights["suitable_job_roles"],
        "role_matches": insights["role_matches"],
        "resume_score": total,
        "score_breakdown": breakdown,
        "score_max": SCORE_MAX,
        "score_details": score_details,     # every check behind each rubric score
        "profile_type": profile_type,
        "ats_verdict": verdict,
        "metrics": metrics,
        "strengths": insights["strengths"],
        "weaknesses": insights["weaknesses"],
        "missing_skills": insights["missing_skills"],
        "improvement_suggestions": insights["improvement_suggestions"],
        "summary": insights["summary"],
    }

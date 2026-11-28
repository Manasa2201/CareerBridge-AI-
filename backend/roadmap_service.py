"""
CareerBridge AI - Learning Roadmap.

Turns a student's skill gaps for their target role into an ordered, dated plan.
Each skill step has concrete topics to tick off and a mini project.
"""
import math
import re
from datetime import date, timedelta

from skill_gap_service import (
    INDUSTRY_ROLES, JOB_READY_THRESHOLD, SKILL_IMPLIES, _normalize,
    _steps_to_job_ready, analyze_role_skill_gap, learning_info,
)

BASE_HOURS_PER_WEEK = 8          # SKILL_LEARNING week estimates assume ~8 study hours a week
PACE_OPTIONS = [5, 8, 12, 20]

# skill -> (topics, mini project)
CURRICULUM = {
    "Python": (["Variables, data types and control flow", "Functions, modules and error handling",
                "Lists, dicts, sets and comprehensions", "Classes, files and virtual environments"],
               "Build a command-line expense tracker that saves data to a CSV file."),
    "JavaScript": (["Variables, functions and scope", "Arrays, objects and ES6 syntax",
                    "DOM manipulation and events", "Promises, async/await and fetch"],
                   "Build a to-do app in plain JavaScript that saves tasks to localStorage."),
    "TypeScript": (["Basic types, interfaces and type aliases", "Functions, generics and unions",
                    "Typing React props and API responses", "tsconfig and migrating a JS file"],
                   "Convert one of your JavaScript projects to TypeScript with no `any` types."),
    "HTML": (["Document structure and semantic tags", "Forms and input validation",
              "Accessibility basics (labels, alt text, headings)", "Tables, media and SEO meta tags"],
             "Build a semantic, accessible personal profile page."),
    "CSS": (["Selectors, box model and specificity", "Flexbox layouts", "CSS Grid layouts",
             "Media queries and responsive units"],
            "Recreate a landing page from a design using Flexbox and Grid."),
    "React": (["Components, JSX and props", "State and event handling with useState",
               "Effects and fetching data with useEffect", "Routing and forms in React"],
              "Build a movie search app that calls a public API, with routing between pages."),
    "Next.js": (["Pages, layouts and file-based routing", "Server and client components",
                 "Data fetching and caching", "Deploying a Next.js app"],
                "Build and deploy a blog with Next.js and Markdown posts."),
    "Vue.js": (["Templates, directives and components", "Reactivity with ref and computed",
                "Vue Router basics", "Pinia state management"],
               "Build a recipe browser with Vue Router and Pinia."),
    "Angular": (["Components, templates and data binding", "Services and dependency injection",
                 "Routing and reactive forms", "HttpClient and RxJS basics"],
                "Build an Angular dashboard that lists and filters data from a REST API."),
    "Redux": (["Store, actions and reducers", "Redux Toolkit slices", "Async thunks for API calls",
               "Selectors and debugging with DevTools"],
              "Add Redux Toolkit to a React app to manage a shopping cart."),
    "Vite": (["Creating a project and the dev server", "Environment variables and modes",
              "Build output and previewing", "Plugins and path aliases"],
             "Set up a React + Vite project with env variables and a production build."),
    "Tailwind CSS": (["Utility classes and spacing scale", "Responsive and state variants",
                      "Theming and custom colors", "Extracting reusable components"],
                     "Restyle an existing page with Tailwind, including a dark mode."),
    "Responsive Design": (["Mobile-first layouts", "Fluid units and breakpoints",
                           "Responsive images", "Testing on different screen sizes"],
                          "Make one of your projects work well from 320px phones to wide screens."),
    "Figma": (["Frames, shapes and auto layout", "Components and variants", "Prototyping interactions",
               "Handing off designs to developers"],
              "Design a 3-screen mobile app prototype in Figma."),
    "Web Performance": (["Measuring with Lighthouse and Core Web Vitals", "Optimising images and fonts",
                         "Code splitting and lazy loading", "Caching and reducing requests"],
                        "Raise one of your sites' Lighthouse performance score above 90."),
    "Node.js": (["Modules, npm and the event loop", "Building a REST API with Express",
                 "Middleware, validation and error handling", "Connecting to a database"],
                "Build a notes REST API with Express and MongoDB or SQL."),
    "FastAPI": (["Path operations and request bodies", "Pydantic models and validation",
                 "Dependencies and database sessions", "Auth with OAuth2/JWT and testing"],
                "Build a FastAPI service for a library with books, members and loans."),
    "RESTful APIs": (["HTTP methods, status codes and resources", "Designing clean URLs and JSON bodies",
                      "Pagination, filtering and errors", "Testing APIs with Postman"],
                     "Design and document a REST API for a simple e-commerce store."),
    "Microservices": (["Monolith vs microservices", "Service communication (REST, queues)",
                       "Service discovery and API gateways", "Observability across services"],
                      "Split a small app into two services that talk over HTTP, run with Docker Compose."),
    "SQL": (["SELECT, WHERE, ORDER BY and LIMIT", "JOINs across tables", "GROUP BY and aggregates",
             "Indexes, constraints and transactions"],
            "Design a college database and write 15 queries answering real questions."),
    "MySQL": (["Installing MySQL and using Workbench", "Creating tables and foreign keys",
               "Joins, views and stored procedures", "Indexes and EXPLAIN"],
              "Model a placement portal in MySQL with students, jobs and applications."),
    "PostgreSQL": (["psql and database setup", "Data types, constraints and JSONB",
                    "Joins, CTEs and window functions", "Indexes and query plans"],
                   "Build reporting queries with CTEs and window functions on a sales dataset."),
    "MongoDB": (["Documents, collections and CRUD", "Queries, projections and indexes",
                 "Aggregation pipelines", "Schema design and Mongoose"],
                "Build a blog backend storing posts and comments in MongoDB."),
    "Redis": (["Keys, strings, lists and hashes", "Expiry and caching patterns", "Pub/Sub basics",
               "Using Redis from Python or Node"],
              "Add a Redis cache in front of a slow API endpoint and measure the speed-up."),
    "Git": (["init, add, commit and log", "Branches and merging", "Remotes, push, pull and pull requests",
             "Resolving merge conflicts"],
            "Contribute a feature to a project using a branch and a pull request on GitHub."),
    "Object-Oriented Programming (OOP)": (["Classes and objects", "Encapsulation and inheritance",
                                           "Polymorphism and abstraction", "SOLID principles"],
                                          "Model a library management system with classes."),
    "Docker": (["Images, containers and Docker Hub", "Writing a Dockerfile", "Volumes, networks and ports",
                "Docker Compose for multi-container apps"],
               "Containerise one of your full-stack projects with Docker Compose."),
    "Kubernetes": (["Pods, deployments and services", "ConfigMaps and secrets", "Scaling and rolling updates",
                    "Running a local cluster with minikube"],
                   "Deploy a containerised app to minikube with 2 replicas."),
    "CI/CD": (["What CI/CD is and why it matters", "Running tests on every push",
               "Building and publishing artifacts", "Automated deployments"],
              "Add a pipeline that tests and deploys one of your projects automatically."),
    "GitHub Actions": (["Workflows, jobs and steps", "Triggers and matrices", "Secrets and environments",
                        "Caching dependencies"],
                       "Create a workflow that runs your tests and lints on every pull request."),
    "Linux": (["Filesystem and navigation commands", "Permissions and users", "Processes and services",
               "Package managers and SSH"],
              "Set up a Linux VM, create users and host a small website with Nginx."),
    "Bash": (["Variables, loops and conditions", "Pipes, grep, sed and awk", "Script arguments and exit codes",
              "Scheduling scripts with cron"],
             "Write a script that backs up a folder daily and deletes backups older than a week."),
    "AWS": (["IAM users, roles and the free tier", "EC2 virtual servers", "S3 storage and static hosting",
             "RDS databases and basic cost control"],
            "Deploy a web app on EC2 with its files in S3 and a database in RDS."),
    "Azure": (["Subscriptions, resource groups and the portal", "App Service web apps",
               "Blob storage", "Azure SQL and monitoring"],
              "Deploy a web app to Azure App Service connected to Azure SQL."),
    "GCP": (["Projects, IAM and the console", "Compute Engine and Cloud Run", "Cloud Storage",
             "Cloud SQL and logging"],
            "Deploy a containerised API to Cloud Run."),
    "Terraform": (["Providers, resources and state", "Variables and outputs", "Modules",
                   "Plan, apply and destroy safely"],
                  "Provision a VM and storage bucket with Terraform."),
    "Ansible": (["Inventory and ad-hoc commands", "Playbooks and tasks", "Variables and templates",
                 "Roles"],
                "Write a playbook that installs and configures Nginx on a server."),
    "Prometheus": (["Metrics and the data model", "Scraping targets", "PromQL queries",
                    "Alerts and Grafana dashboards"],
                   "Monitor a small app with Prometheus and build a Grafana dashboard."),
    "Networking Fundamentals": (["IP addresses, subnets and ports", "TCP, UDP and HTTP",
                                 "DNS and how the web works", "Firewalls, load balancers and HTTPS"],
                                "Diagram exactly what happens when you open a website, and test it with curl and dig."),
    "Machine Learning": (["Supervised vs unsupervised learning", "Train/test split and evaluation metrics",
                          "Linear and logistic regression", "Trees, ensembles and overfitting"],
                         "Predict house prices on a Kaggle dataset and explain your model's errors."),
    "Scikit-Learn": (["Estimators: fit and predict", "Preprocessing and pipelines",
                      "Cross-validation and grid search", "Model evaluation and saving models"],
                     "Build a scikit-learn pipeline for a classification dataset with cross-validation."),
    "Pandas": (["Series and DataFrames", "Selecting, filtering and sorting", "Grouping and aggregating",
                "Merging and cleaning messy data"],
               "Clean and analyse a real-world CSV dataset and summarise 5 findings."),
    "NumPy": (["Arrays and data types", "Indexing and slicing", "Vectorised operations and broadcasting",
               "Linear algebra basics"],
              "Implement simple image filters using only NumPy arrays."),
    "Data Science": (["The data science workflow", "Asking good questions of data",
                      "Exploratory analysis and feature thinking", "Communicating results"],
                     "Complete an end-to-end analysis on a public dataset and publish it as a notebook."),
    "Data Analysis": (["Loading and inspecting data", "Cleaning and handling missing values",
                       "Descriptive statistics and grouping", "Turning analysis into insights"],
                      "Analyse a sales dataset and present 5 business recommendations."),
    "Data Visualization": (["Choosing the right chart", "Bar, line and scatter plots",
                            "Colour, labels and readability", "Dashboards that tell a story"],
                           "Build a one-page visual report on a dataset you care about."),
    "Matplotlib": (["Figures, axes and basic plots", "Customising labels, colours and styles",
                    "Subplots and layouts", "Saving publication-quality figures"],
                   "Recreate 3 charts from a news article with Matplotlib."),
    "Seaborn": (["Distribution plots", "Categorical plots", "Relationship plots and heatmaps",
                 "Themes and styling"],
                "Explore a dataset with 6 Seaborn plots and write what each one shows."),
    "Statistics": (["Mean, median, variance and distributions", "Probability basics",
                    "Sampling and confidence intervals", "Correlation vs causation"],
                   "Analyse survey data and report results with confidence intervals."),
    "Hypothesis Testing": (["Null and alternative hypotheses", "p-values and significance",
                            "t-tests and chi-square tests", "A/B testing in practice"],
                           "Run an A/B test analysis on a sample website dataset."),
    "Exploratory Data Analysis (EDA)": (["Understanding the dataset", "Univariate analysis",
                                         "Bivariate analysis", "Documenting findings"],
                                        "Publish an EDA notebook on a Kaggle dataset."),
    "Tableau": (["Connecting data and the workspace", "Building core charts", "Calculated fields and filters",
                 "Dashboards and stories"],
                "Build an interactive Tableau Public dashboard."),
    "Power BI": (["Importing and transforming data (Power Query)", "Data modelling and relationships",
                  "DAX measures", "Reports and dashboards"],
                 "Build a Power BI sales dashboard with 3 DAX measures."),
    "PySpark": (["Spark architecture and DataFrames", "Transformations and actions", "Spark SQL",
                 "Working with large files"],
                "Process a multi-GB dataset with PySpark and compare to Pandas."),
    "Deep Learning": (["Neurons, layers and activation functions", "Training: loss, backprop and optimisers",
                       "Convolutional networks", "Regularisation and transfer learning"],
                      "Train an image classifier and improve it with transfer learning."),
    "TensorFlow": (["Tensors and Keras Sequential models", "Training loops and callbacks",
                    "Data pipelines with tf.data", "Saving and serving models"],
                   "Build and save a Keras model that classifies handwritten digits."),
    "PyTorch": (["Tensors and autograd", "nn.Module and training loops", "Datasets and DataLoaders",
                 "Saving models and using pretrained ones"],
                "Fine-tune a pretrained PyTorch model on a small custom dataset."),
    "Computer Vision": (["Images as data", "Classification vs detection vs segmentation",
                         "Data augmentation", "Evaluating vision models"],
                        "Build an object detector for a custom class using a pretrained model."),
    "OpenCV": (["Reading, writing and displaying images", "Colour spaces and thresholding",
                "Contours and edge detection", "Video capture and processing"],
               "Build a webcam app that detects and counts objects of one colour."),
    "NLP": (["Text preprocessing and tokenisation", "Bag-of-words and TF-IDF",
             "Word embeddings", "Transformers for text classification"],
            "Build a sentiment classifier for product reviews."),
    "Generative AI": (["How large language models work", "Prompt engineering", "Using an LLM API",
                       "Retrieval-augmented generation (RAG)"],
                      "Build a chatbot that answers questions about your own notes using RAG."),
    "MLOps": (["Experiment tracking", "Packaging models as APIs", "CI/CD for ML", "Monitoring models in production"],
              "Serve one of your models as a FastAPI endpoint inside Docker."),
}


def _slug(text):
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")[:60]


def curriculum_for(skill: str) -> dict:
    """Topics (with stable keys) and a mini project for a skill; generic plan if unknown."""
    topics, project = CURRICULUM.get(skill, (
        [f"Fundamentals of {skill}", f"Core features of {skill} with small exercises",
         f"Build something small with {skill}", f"Use {skill} in one of your existing projects"],
        f"Add {skill} to one of your projects and describe it on your resume.",
    ))
    return {
        "topics": [{"key": _slug(t), "title": t} for t in topics],
        "project": project,
    }


def scaled_days(skill: str, hours_per_week: int) -> int:
    weeks = learning_info(skill)["weeks"]
    return max(2, math.ceil(weeks * 7 * BASE_HOURS_PER_WEEK / max(1, hours_per_week)))


def build_roadmap(*, role_id: str, resume_skills: list, skill_rows: list, topic_done: dict,
                  hours_per_week: int, today: date = None) -> dict:
    """
    role_id       - target role
    resume_skills - skills found in the resume (never part of the plan)
    skill_rows    - student_skills rows: objects with skill_name, status, learned_at, added_at
    topic_done    - {skill_name_lower: {topic_key: completed_at}}
    """
    from skill_gap_service import same_skill

    today = today or date.today()
    role = next(r for r in INDUSTRY_ROLES if r["id"] == role_id)

    # Plan against the resume only, so skills learned later stay visible as completed steps.
    baseline = analyze_role_skill_gap(resume_skills, role)
    steps_needed = _steps_to_job_ready(len(baseline["matched_core"]), len(role["core_skills"]),
                                       len(baseline["matched_bonus"]), len(role["bonus_skills"]))

    ordered = [(s, "core") for s in baseline["missing_core"]]
    bonus = baseline["missing_bonus"]
    ordered += [(s, "bonus") for s in bonus[:steps_needed["bonus"]]]
    ordered += [(s, "optional") for s in bonus[steps_needed["bonus"]:]]

    # Prerequisites first (e.g. Docker before Kubernetes) while keeping priority groups.
    names = [s for s, _ in ordered]
    for i, (skill, prio) in enumerate(list(ordered)):
        for pre in SKILL_IMPLIES.get(_normalize(skill), []):
            pre_idx = next((j for j, n in enumerate(names) if _normalize(n) == pre), None)
            if pre_idx is not None and pre_idx > i:
                ordered.insert(i, ordered.pop(pre_idx))
                names.insert(i, names.pop(pre_idx))

    def row_for(skill):
        return next((r for r in skill_rows if same_skill(r.skill_name, skill)), None)

    learned_now = [r.skill_name for r in skill_rows if r.status == "learned"]
    current_skills = list(resume_skills) + learned_now
    current_match = analyze_role_skill_gap(current_skills, role)["match_percentage"]

    items, cursor, running = [], today, list(current_skills)
    job_ready_date = today if current_match >= JOB_READY_THRESHOLD else None
    job_ready_after = None
    for index, (skill, priority) in enumerate(ordered):
        cur = curriculum_for(skill)
        done_map = topic_done.get(skill.lower(), {})
        topics = [{**t, "done": t["key"] in done_map,
                   "completed_at": str(done_map[t["key"]]) if t["key"] in done_map else None}
                  for t in cur["topics"]]
        done_count = sum(t["done"] for t in topics)
        row = row_for(skill)
        if row and row.status == "learned":
            status = "completed"
        elif done_count or (row and row.status == "learning"):
            status = "in_progress"
        else:
            status = "not_started"

        days = scaled_days(skill, hours_per_week)
        item = {
            "step": index + 1,
            "skill": skill,
            "priority": priority,
            "status": status,
            "skill_id": row.skill_id if row else None,
            "topics": topics,
            "topics_done": done_count,
            "progress_pct": 100 if status == "completed" else round(100 * done_count / len(topics)),
            "project": cur["project"],
            "learn_url": learning_info(skill)["learn_url"],
            "planned_days": days,
            "learned_at": str(row.learned_at) if row and row.learned_at else None,
        }
        if status == "completed":
            item.update(start_date=None, end_date=None, match_after=None)
        else:
            remaining = max(1, math.ceil(days * (1 - done_count / len(topics))))
            start, end = cursor, cursor + timedelta(days=remaining)
            cursor = end
            running.append(skill)
            match_after = analyze_role_skill_gap(running, role)["match_percentage"]
            item.update(start_date=start.isoformat(), end_date=end.isoformat(),
                        remaining_days=remaining, match_after=match_after)
            if job_ready_date is None and match_after >= JOB_READY_THRESHOLD:
                job_ready_date, job_ready_after = end, skill
        items.append(item)

    plan_items = [i for i in items if i["priority"] != "optional"]
    completed = [i for i in plan_items if i["status"] == "completed"]
    topics_total = sum(len(i["topics"]) for i in plan_items)
    topics_done = sum(len(i["topics"]) if i["status"] == "completed" else i["topics_done"] for i in plan_items)
    current = next((i for i in items if i["status"] == "in_progress"), None) \
        or next((i for i in items if i["status"] == "not_started"), None)
    remaining_plan = [i for i in plan_items if i["status"] != "completed"]

    return {
        "role": {"role_id": role["id"], "title": role["title"], "category": role["category"]},
        "hours_per_week": hours_per_week,
        "pace_options": PACE_OPTIONS,
        "current_match": current_match,
        "baseline_match": baseline["match_percentage"],
        "job_ready_threshold": JOB_READY_THRESHOLD,
        "is_job_ready": current_match >= JOB_READY_THRESHOLD,
        "job_ready_date": job_ready_date.isoformat() if job_ready_date else None,
        "job_ready_after_skill": job_ready_after,
        "finish_date": remaining_plan[-1]["end_date"] if remaining_plan else None,
        "items": items,
        "current_skill": current["skill"] if current else None,
        "summary": {
            "skills_total": len(plan_items),
            "skills_completed": len(completed),
            "topics_total": topics_total,
            "topics_done": topics_done,
            "progress_pct": round(100 * topics_done / topics_total) if topics_total else 100,
            "optional_total": len(items) - len(plan_items),
        },
    }


def topic_keys_for(skill: str) -> set:
    return {t["key"] for t in curriculum_for(skill)["topics"]}


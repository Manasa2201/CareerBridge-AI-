# CareerBridge AI

**Smart Placement & Internship Portal with Skill-Gap Tracker** (PFS Project 1)

CareerBridge AI is a full-stack web portal that brings a college's whole placement and internship process into one place. Students upload their resume, see which skills they are missing for a target job role, follow a personal learning roadmap, and apply to jobs and track every application. The placement cell (admin) posts jobs, shortlists applicants, follows each student's readiness and finds real job openings with an AI job assistant.

---

## Table of contents

1. The problem
2. Our solution
3. Features
4. Technologies used
5. Architecture
6. Folder structure
7. Database
8. API overview
9. How to install and run
10. Environment variables
11. Security
12. Testing
13. Known limitations and future work
14. How we built it: the complete process, step by step

---

## 1. The problem

In many colleges, placements still run on WhatsApp groups, spreadsheets and guesswork:

- **Scattered opportunities.** Job and internship notices are spread over WhatsApp, email and notice boards, so students miss deadlines.
- **Unknown skill gaps.** Students don't know which skills a role needs, what they already have, or what to learn first.
- **Resumes get rejected.** Many resumes are not ATS-friendly, so they are filtered out before a recruiter reads them.
- **Manual work for the placement cell.** Officers check eligibility, collect applications and update statuses by hand.

No single system answers the student's real question: *"What should I learn next, and which job am I ready for?"*

## 2. Our solution

One portal with two sides:

| Student side | Admin (placement cell) side |
|---|---|
| Resume Analyzer with an ATS score | Dashboard with placement statistics |
| Skill-Gap Tracker for 6 industry roles | Job postings (create, edit, open/close) |
| Learning Roadmap, scheduled week by week | Applications: shortlist, interview, offer, reject |
| Job Opportunities with eligibility checks and live status tracking | Student list with readiness and progress |
| AI Career Assistant chat | AI Job Assistant that finds real job openings |
| Dashboard showing overall progress | Admin accounts and placement settings |

**Student journey:** Register → Upload resume → Pick a target role → Follow the roadmap → Apply to jobs → Track until the offer.

## 3. Features

### 3.1 Student portal

**Accounts and login**
- Registration with validation: password of 8+ characters with a letter and a number, and a valid Indian mobile number.
- After registration the student is sent to the login page with the email filled in.
- Lockout after 5 wrong passwords (15 minutes), and a Caps Lock warning.
- Forgot password: the admin resets it and gives a temporary password, and the student must change it at the next login.

**Dashboard**
- One overview of the resume score, skill match, roadmap progress and applications.

**Resume Analyzer**
- Upload a PDF resume. The text is read with `pypdf` and analysed by our own rule-based parser plus NLP.
- Detects sections (education, projects, experience, skills), even when headings are named creatively, such as "My Journey".
- Recognises about 200 skills, including aliases (e.g. "JS" = JavaScript).
- Gives an **ATS score out of 100** with clear suggestions to improve.
- NLP insights: weak bullet openers, passive voice, and missing numbers or results in bullet points.

**Skill-Gap Tracker**
- 6 industry roles: Full Stack Developer, Frontend Developer, Backend Developer, AI / Machine Learning Engineer, Data Scientist & Analyst, and Cloud & DevOps Engineer.
- Match % = 75% core skills + 25% bonus skills. A student is **"Job Ready" at 85%**.
- Shows the missing skills, the shortest path to Job Ready, and the skills to learn next (prerequisites first).
- Saves match history, so progress can be seen over time.

**Learning Roadmap**
- For each missing skill: 4 topics plus a mini project, with learning resources.
- Ordered as core skills first, then the bonus skills needed for Job Ready, then optional skills.
- Dates are scheduled from today based on the student's hours per week.
- Topics can be ticked as done, and learned skills update the skill gap automatically.

**Job Opportunities**
- Browse jobs with a match % and a "profile fit %" (meaning-based similarity between resume and job).
- Eligibility check: posting open, deadline, resume uploaded, minimum CGPA and eligible batch.
- Apply, save jobs, and withdraw.
- Application status: Applied → Shortlisted → Interview → Offered (or Rejected / Withdrawn), with a full timeline.
- The page refreshes every 30 seconds, so changes made by the admin show up live.
- "Apply on company site" for real jobs imported from company career pages.

**AI Career Assistant**
- Chat assistant running locally on **Ollama · Llama 3.2 (3B)**, with streamed answers and a Stop button.
- Personalised: it knows the student's target role, skill gaps, roadmap, ATS score and applications.
- Conversations are saved and can be reopened or deleted.
- **Rule:** the student assistant never gives job openings or links (only the placement cell provides jobs). These requests are blocked before the AI is called.

### 3.2 Admin portal (placement cell)

**Accounts and security**
- No public sign-up. The first admin is created through the one-time setup page `/admin-setup` (only works from the same computer while there are no admins) or with `python create_admin.py`.
- Roles: **Super Admin** and **Placement Officer**. Only a Super Admin can add admins, change roles, deactivate admins or reset passwords.
- Safety rules: you cannot deactivate or demote yourself, and at least one active Super Admin must remain.
- Lockout after 10 failed logins (5 min; change with `ADMIN_MAX_FAILED_LOGINS` / `ADMIN_LOCK_MINUTES`), sessions of 8 hours, automatic logout after 30 minutes of no activity, and all other sessions logged out when the password changes.
- Edit your own name and email (an email change needs the current password).

**Dashboard:** key numbers for students, jobs and applications, plus the time of the last login.

**Job Postings:** create, edit, open/close and delete jobs (a job with applicants cannot be deleted), with required and preferred skills, CGPA, batches and deadline. Sample jobs can be removed in one click.

**Applications:** filter by job, open the details (match score, resume PDF), change status one at a time or in bulk, and add notes that appear on the student's timeline.

**Students:** list of all students with readiness, roadmap progress and applications, plus a password reset button.

**AI Job Assistant (job search chat)**
- The admin types a request, e.g. *"Python internships in Bangalore for freshers"*. Google Gemini (with Ollama as a fallback) turns it into search filters.
- Real jobs come from official public APIs: **Greenhouse, Lever, Ashby and SmartRecruiters** (about 50 companies with openings in India, such as Razorpay, Paytm, Meesho and Groww), plus Remotive, Arbeitnow and RemoteOK. JSearch and Adzuna are supported if API keys are added.
- Follow-up messages such as "only internships" or "now in Pune" refine the last search.
- **Import a job in one click:** the system reads the original job page and fills in the job form automatically (description, responsibilities, skills, salary, CGPA and batches).
- Chats are saved in the database with a "Previous chats" sidebar.

**Settings:** default CGPA and batches for imported jobs, account settings and password change.

## 4. Technologies used

| Layer | Technology | What it does in this project |
|---|---|---|
| Frontend | **React 19** | All pages are built as reusable components |
| | **Vite** | Development server and production build |
| | **Tailwind CSS v4** | Styling: gradients, cards, responsive layout |
| | **React Router 7** | Page routing, with student and admin route guards |
| | **Recharts** | Charts on the dashboards |
| | **Lucide React** | Icons |
| Backend | **Python 3.13** | Backend language |
| | **FastAPI** | REST API with automatic docs at `/docs` |
| | **Uvicorn** | Web server that runs FastAPI |
| | **SQLAlchemy 2** | ORM: database tables as Python classes |
| | **Pydantic** | Validates incoming request data |
| | **pypdf** | Reads text from resume PDFs |
| Database | **MySQL 8** + **PyMySQL** | 17 relational tables |
| AI & NLP | **spaCy** (`en_core_web_sm`) | Grammar analysis, names and entities in resumes |
| | **fastembed** (BAAI `bge-small-en-v1.5`) | Text embeddings for headings, skill inference and job fit |
| | **Ollama · Llama 3.2 3B** | Local AI model for the student Career Assistant |
| | **Google Gemini API** | Understands admin job-search requests |
| Security | **JWT** (python-jose) | Login tokens checked on every request |
| | **bcrypt** (passlib) | Password hashing |
| Integrations | Greenhouse, Lever, Ashby, SmartRecruiters, Remotive, Arbeitnow, RemoteOK | Real job openings |

## 5. Architecture

CareerBridge AI uses a **three-tier client–server architecture**, with an AI layer and external job sources:

```
 ┌──────────────┐      ┌────────────────────┐      ┌──────────────────────────────┐      ┌──────────────────┐
 │    USERS     │      │ PRESENTATION LAYER │      │      APPLICATION LAYER       │      │ DATA & SERVICES  │
 │              │      │                    │ REST │                              │      │                  │
 │  Student     │◄────►│  React Frontend    │ +JWT │  FastAPI Backend             │◄────►│  MySQL 8         │
 │  (browser)   │      │  (Vite, Tailwind)  │◄────►│  Auth middleware (JWT)       │ ORM  │  (17 tables)     │
 │              │      │                    │      │                              │      │                  │
 │  Placement   │◄────►│  Student pages     │      │  Services:                   │◄────►│  AI & external   │
 │  Admin       │      │  Admin console     │      │  resume_parser, nlp_service  │      │  spaCy, fastembed│
 │  (browser)   │      │                    │      │  skill_gap, roadmap, jobs    │      │  Ollama, Gemini  │
 └──────────────┘      └────────────────────┘      │  assistant, job_search       │      │  Job-board APIs  │
                                                   └──────────────────────────────┘      └──────────────────┘
```

**How a request flows (example: resume upload)**
1. The React page sends the PDF to `POST /api/students/{id}/upload-resume` with the JWT token.
2. The FastAPI middleware checks the token (401 if missing or invalid, 403 if it belongs to another student).
3. `pypdf` reads the text, and `resume_parser.py` and `nlp_service.py` analyse it and calculate the ATS score.
4. SQLAlchemy saves the result in MySQL.
5. React shows the score, skills and suggestions.

**Design rules used throughout the code**
- Business logic lives in `*_service.py` files, and endpoints live in `main.py`.
- Tables are defined in `models.py` and created or upgraded automatically on startup by `db_setup.py`.
- The frontend uses one shared API helper (`src/lib/api.js`) that adds the token and handles expired sessions.

## 6. Folder structure

```
CareerBridgeAI/
├── backend/
│   ├── main.py                  # All API endpoints + JWT auth middleware
│   ├── database.py              # MySQL connection (SQLAlchemy engine/session)
│   ├── models.py                # Database tables as Python classes
│   ├── schemas.py               # Pydantic request/response models
│   ├── db_setup.py              # Creates/upgrades tables on startup, seeds sample jobs
│   ├── security.py              # bcrypt hashing + JWT tokens
│   ├── resume_parser.py         # Rule-based resume parser + ATS score
│   ├── nlp_service.py           # spaCy + embeddings (headings, skills, fit %)
│   ├── ai_service.py            # Optional AI polish for resume summaries
│   ├── skill_gap_service.py     # 6 industry roles, match %, next skills
│   ├── roadmap_service.py       # Curriculum + week-by-week schedule
│   ├── job_service.py           # Job match, eligibility, application statuses
│   ├── assistant_service.py     # Student AI Career Assistant (Ollama, streaming)
│   ├── llm_service.py           # Gemini first, Ollama as fallback
│   ├── job_search_service.py    # Admin AI Job Assistant (search + chat replies)
│   ├── india_jobs_service.py    # Greenhouse / Lever / Ashby / SmartRecruiters jobs
│   ├── job_extract_service.py   # Reads a job page and auto-fills the job form
│   ├── create_admin.py          # Command-line tool to create an admin
│   ├── sql/                     # Reference SQL for each module
│   ├── nlp_models/              # Downloaded embedding model (about 65 MB)
│   ├── uploads/                 # Uploaded resume PDFs
│   ├── test_*.py                # Test scripts
│   └── requirements.txt
└── frontend/
    ├── index.html
    ├── package.json
    ├── vite.config.js
    └── src/
        ├── App.jsx              # All routes
        ├── main.jsx
        ├── index.css
        ├── lib/api.js           # API helper (tokens, sessions, streaming)
        ├── components/          # StudentLayout, AdminLayout, NlpInsights, ChatMarkdown,
        │   └── admin/           #   PasswordStrength, JobForm, PlacementDefaultsCard, ...
        └── pages/
            ├── Home.jsx, StudentDashboard.jsx, ResumeUpload.jsx, SkillGap.jsx,
            ├── LearningRoadmap.jsx, JobOpportunities.jsx, AssistantChat.jsx,
            ├── StudentChangePassword.jsx
            ├── auth/            # StudentLogin.jsx (student + admin tabs), StudentRegister.jsx
            └── admin/           # AdminDashboard, AdminJobs, AdminApplications, AdminStudents,
                                 #   AdminJobSearch, AdminUsers, AdminSettings, AdminSetup
```

## 7. Database

MySQL database **`careerbridge_ai`** with **17 tables**:

| Area | Tables |
|---|---|
| Students & resumes | `students`, `resumes` |
| Skills & goals | `student_skills`, `student_career_goals`, `skill_gap_snapshots` |
| Jobs & applications | `job_postings`, `job_applications`, `application_events`, `saved_jobs` |
| Learning roadmap | `learning_roadmaps`, `roadmap_topic_progress` |
| Student AI assistant | `chat_conversations`, `chat_messages` |
| Admin | `admins`, `admin_chat_conversations`, `admin_chat_messages`, `placement_settings` |

**Key relationships**
- One student has one resume analysis, many skills, many applications and many saved jobs.
- One job posting has many applications, and one application has many status events (the timeline).
- One student has one career goal (target role), which the Skill Gap and Roadmap pages share.

Tables are created automatically when the backend starts. The `backend/sql/` folder has the same structure as plain SQL for reference.

## 8. API overview

The backend has about 66 endpoints. Full interactive docs are at `localhost:8000/docs` while the backend is running.

| Group | Examples |
|---|---|
| Student auth | `POST /api/students/register`, `POST /api/students/login`, `POST /api/students/{id}/change-password` |
| Dashboard | `GET /api/students/{id}/dashboard` |
| Resume | `POST /api/students/{id}/upload-resume`, `GET /api/students/{id}/latest-resume`, `POST /api/students/{id}/resumes/{resume_id}/analyze` |
| Skill gap | `GET /api/skill-gap/roles`, `GET /api/students/{id}/skill-gap`, `PUT /api/students/{id}/target-role`, `POST/PATCH/DELETE /api/students/{id}/skills` |
| Roadmap | `GET/PUT /api/students/{id}/roadmap`, `POST /api/students/{id}/roadmap/topics` |
| Jobs | `GET /api/students/{id}/jobs`, `POST .../jobs/{job_id}/apply`, `POST/DELETE .../jobs/{job_id}/save`, `GET /api/students/{id}/applications`, `POST .../applications/{application_id}/withdraw` |
| AI assistant | `GET /api/students/{id}/assistant`, `POST /api/students/{id}/conversations`, `GET/DELETE .../conversations/{conversation_id}`, `POST .../conversations/{conversation_id}/messages` (streamed) |
| Admin auth | `POST /api/admin/login`, `GET/PATCH /api/admin/me`, `POST /api/admin/change-password`, `GET /api/admin/setup-status`, `POST /api/admin/setup` |
| Admin modules | `/api/admin/dashboard`, `/jobs`, `/applications`, `/students`, `/admins`, `/placement-defaults` |
| AI job search | `POST /api/admin/job-search`, `POST /api/admin/job-search/extract`, `/api/admin/job-chats` |
| System | `GET /health`, `GET /api/nlp/status` |

## 9. How to install and run

### Requirements
- **Python 3.13**
- **Node.js** (version 20 or newer) and npm
- **MySQL 8**
- Optional: **Ollama** with the `llama3.2:3b` model (for the student AI Assistant)
- Optional: a **Google Gemini API key** (for the admin AI Job Assistant)

### Step 1: Create the database
```sql
CREATE DATABASE careerbridge_ai;
```

### Step 2: Backend
```bash
cd backend
python -m venv venv
venv\Scripts\activate          # Windows  (macOS/Linux: source venv/bin/activate)
pip install -r requirements.txt
```
Create a file `backend/.env` (see section 10, Environment variables), then start the server:
```bash
uvicorn main:app --reload
```
The backend runs at `localhost:8000`. The tables are created automatically, and the NLP model loads in the background.

### Step 3: Frontend
```bash
cd frontend
npm install
npm run dev
```
The frontend runs at `localhost:5173`.

### Step 4: Create the first admin
Open `localhost:5173/admin-setup` in the browser on the same computer and create the Super Admin account, or run:
```bash
cd backend
python create_admin.py
```

### Step 5 (optional): AI Assistant
```bash
ollama pull llama3.2:3b
```
Keep Ollama running. The student AI Assistant connects to it automatically.

## 10. Environment variables

Create `backend/.env` with these keys. **Never share or upload this file**, because it holds passwords and keys.

| Key | Required | Meaning |
|---|---|---|
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | Yes | MySQL connection (`DB_NAME=careerbridge_ai`) |
| `JWT_SECRET` | Yes | Long random secret used to sign login tokens |
| `JWT_EXPIRE_HOURS` | No | Student session length (default 24) |
| `ADMIN_SESSION_HOURS` | No | Admin session length (default 8) |
| `ADMIN_MAX_FAILED_LOGINS`, `ADMIN_LOCK_MINUTES` | No | Admin wrong-password limit before locking (default 10) and lock length in minutes (default 5) |
| `GEMINI_API_KEY` | No | Google Gemini key for the AI Job Assistant |
| `GEMINI_MODEL` | No | Use a specific Gemini model |
| `OLLAMA_URL`, `OLLAMA_MODEL` | No | Ollama address and model (default `llama3.2:3b`) |
| `ASSISTANT_MAX_TOKENS` | No | Maximum answer length of the assistant (default 500) |
| `RESUME_AI_ENABLED`, `RESUME_AI_TIMEOUT` | No | Optional AI polish of resume summaries (off by default) |
| `JSEARCH_API_KEY`, `ADZUNA_APP_ID`, `ADZUNA_APP_KEY` | No | Extra job sources for the admin job search |

## 11. Security

- **Passwords** are hashed with bcrypt and never stored as plain text.
- **JWT tokens** are checked on every protected request. A student can only access their own data (401 without a token, 403 for another student's data).
- **Brute-force protection:** students: 5 wrong passwords lock the account for 15 minutes; admins: 10 wrong passwords lock it for 5 minutes (adjustable in `.env`). Login also takes the same time whether or not the email exists, so attackers can't use the response time to find real accounts.
- **Admin sessions** expire after 8 hours, log out after 30 minutes of no activity, and are cancelled when the password changes.
- **Role-based access:** Super Admin-only actions are checked on the server, not only hidden in the UI.
- **Input validation** with Pydantic: email, password strength and phone format.
- **Safe page reading:** the job auto-fill only fetches public web addresses, with size and time limits.
- **Secrets** are kept in `.env`, outside the code.

## 12. Testing

Test scripts in `backend/`:

| Script | What it checks |
|---|---|
| `python test_resume_parser.py` | 6 resume layout tests, including creative headings with NLP |
| `python test_security.py` | Password hashing and verification |
| `python test_db.py` | MySQL connection |
| `python test_ai_service.py`, `python test_model.py` | AI service and model checks |

Each module was also tested end to end through the real API (registration, login and lockout, resume upload, skill gap, roadmap, applying to jobs, admin status changes, admin accounts, AI job search and the job-request guard), and all checks passed.

## 13. Known limitations and future work
14. How we built it: the complete process, step by step

- The local AI model runs on the CPU, so answers take about 30–60 seconds. A GPU or a cloud model would make it faster.
- Without JSearch and Adzuna keys, the job search relies on company career-page APIs and free job boards.
- Planned: email notifications, CSV export of applications, analytics charts for the placement cell, and the new design for the admin pages.


## 14. How we built it: the complete process, step by step

We built the project **one module at a time**. Each module went through the same cycle: design the tables → write the backend logic → add the API endpoints → build the page → test it end to end → fix the problems found.

### Step 1: Project setup
- Created two folders: `backend` (Python) and `frontend` (React).
- Backend: created a Python virtual environment (`venv`) and installed FastAPI, Uvicorn, SQLAlchemy and PyMySQL.
- Frontend: created a React project with Vite and added Tailwind CSS, React Router, Recharts and Lucide icons.
- Database: created the MySQL database `careerbridge_ai`.
- Wrote `database.py` (the connection) and `test_db.py` to check that Python could talk to MySQL.
- Kept the database password and secret keys in a `.env` file, outside the code.

### Step 2: Student registration and login
- Created the `students` table in `models.py`.
- `security.py`: passwords are hashed with bcrypt, and login gives a JWT token.
- Endpoints: register and login.
- Pages: Home, Student Login, Student Register.
- Added an auth middleware so every student request must carry a valid token, and a student can only open their own data.
- Tested with `test_security.py`.

### Step 3: Resume Analyzer
- Created the `resumes` table.
- Upload: the student uploads a PDF, it is saved in `uploads/`, and `pypdf` reads the text.
- Wrote `resume_parser.py`, our own rule-based parser:
  - splits the resume into sections (education, skills, projects, experience)
  - finds skills from a catalog of about 200 skills with aliases
  - reads education details, projects and bullet points
  - calculates an **ATS score out of 100** and writes suggestions
- Page: Resume Upload, showing the score, skills and tips.
- Tested with `test_resume_parser.py` on different resume layouts.

### Step 4: Skill-Gap Tracker
- Created the `student_skills`, `student_career_goals` and `skill_gap_snapshots` tables.
- `skill_gap_service.py`:
  - 6 industry roles, each with core and bonus skills
  - match % = 75% core + 25% bonus, and "Job Ready" at 85%
  - related skills count too (for example, knowing React implies JavaScript)
  - finds the shortest path to Job Ready and the next skills to learn
- The student picks a target role and can add or edit skills by hand.
- Each check is saved as a snapshot, so progress can be shown over time.
- Page: Skill Gap.

### Step 5: Job Opportunities and applications
- Created the `job_postings`, `job_applications`, `application_events` and `saved_jobs` tables.
- `job_service.py`:
  - job match % from required and preferred skills
  - eligibility checks: job open, before deadline, resume uploaded, minimum CGPA, batch
  - statuses Applied → Shortlisted → Interview → Offered, or Rejected / Withdrawn, with rules for which change is allowed
  - 10 sample jobs from fictional companies for testing
- Every status change is saved as an event, so the student sees a timeline.
- Page: Job Opportunities, with Browse, My Applications and Saved tabs, and an apply drawer.

### Step 6: Learning Roadmap
- Created the `learning_roadmaps` and `roadmap_topic_progress` tables.
- `roadmap_service.py`: for every missing skill, 4 topics plus a mini project with resources. Core skills come first, and dates are planned from the student's hours per week.
- Ticking a topic as done updates progress, and finishing a skill updates the skill gap.
- Page: Learning Roadmap.

### Step 7: Student Dashboard
- One endpoint collects the resume score, skill match, roadmap progress and applications.
- Page: Student Dashboard, with a shared sidebar layout for all student pages.

### Step 8: NLP layer (making the analysis smarter)
- Added **spaCy** and **fastembed** (the BGE-small embedding model, stored in `nlp_models/`).
- `nlp_service.py`:
  - recognises creative headings like "My Journey" as Experience
  - finds skills that are described but not named exactly
  - checks bullet points for weak openers and passive voice
  - finds the student's name and location
  - gives a "profile fit %" between a resume and a job, based on meaning
- Page: NLP Insights section on the Resume page, and a profile-fit badge on jobs.

### Step 9: AI Career Assistant (student chat)
- Installed **Ollama** with the **Llama 3.2 3B** model, running on the local computer.
- Created the `chat_conversations` and `chat_messages` tables.
- `assistant_service.py`:
  - the AI receives the student's target role, gaps, roadmap, ATS score and applications, so its answers are personal
  - answers are streamed word by word, with a Stop button
  - only one answer is generated at a time, so the computer does not overload
- Rule: the student assistant **never gives job openings or links**. Those requests are caught before the AI is called.
- Page: AI Assistant chat.

### Step 10: Admin portal
- Created the `admins` table with roles (Super Admin, Placement Officer).
- First admin: the one-time setup page, or `create_admin.py` on the command line.
- Admin login with lockout, the dashboard and account settings.
- Manage Admins page (Super Admin only): add admins, change roles, deactivate, reset passwords.
- Job Postings: create, edit, open/close and delete jobs.
- Applications: view details and the resume PDF, change status one at a time or in bulk, add notes.
- Students: readiness, roadmap and applications for every student, plus password reset.
- The student Jobs page refreshes every 30 seconds, so admin changes show up live.

### Step 11: AI Job Assistant for the admin
- `job_search_service.py`: the admin types what they want in plain English, and AI (**Google Gemini**, or Ollama as a fallback, through `llm_service.py`) turns it into search filters.
- `india_jobs_service.py`: real jobs from the official public career APIs of about 50 companies hiring in India (Greenhouse, Lever, Ashby and SmartRecruiters), plus free job boards.
- Results are cleaned, duplicates removed, sorted by relevance and cached for 10 minutes.
- Follow-up messages ("only internships", "now in Pune") refine the search.
- `job_extract_service.py`: one click reads the original job page and fills in the job form automatically.
- Created the `placement_settings` table for default CGPA and batches.
- Created the `admin_chat_conversations` and `admin_chat_messages` tables, so chats are saved.

### Step 12: Security hardening
- Student accounts lock for 15 minutes after 5 wrong passwords; admin accounts lock for 5 minutes after 10.
- Login takes the same time whether or not the email exists, so attackers cannot use timing to find real accounts.
- Stronger password rules, and Indian mobile number validation.
- Forgot password: the admin resets it with a temporary password, and the student must change it at the next login.
- Admin sessions: 8-hour tokens, auto logout after 30 minutes of no activity, and all other sessions logged out after a password change.

### Step 13: UI redesign
- Gave all 6 student pages one modern design: gradient header, rounded cards, coloured progress rings and icons.
- Restyled the AI Assistant chat: suggestion cards, typing dots and a floating message box.

### Step 14: Testing
- After every module we ran end-to-end test scripts through the real API: register, login, lockout, resume upload, skill gap, roadmap, applying, admin status changes, admin accounts, AI job search, job import and the job-request guard.
- All tests passed before we moved to the next module.

### Step 15: Documentation (Milestone 1)
- Prepared the Milestone 1 presentation: Introduction, Problem Statement, Proposed Solution, Technologies Involved and Proposed Project Architecture.
- Wrote this README.

---

*CareerBridge AI: PFS Project 1, Smart Placement & Internship Portal with Skill-Gap Tracker.*

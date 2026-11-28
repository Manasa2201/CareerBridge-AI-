"""Tests for resume_parser.py using synthetic resumes in different layouts.

Run:  python test_resume_parser.py      (or: python -m pytest test_resume_parser.py)
"""
from resume_parser import analyze_resume_text, canonical_skill
from skill_gap_service import _match_single_skill

# ---------------------------------------------------------------------------
# Layout 1: Title-case headings with colons, inline "GitHub:" links (old test file)
# ---------------------------------------------------------------------------
SIMPLE = """
Name: Ravi Kumar

Technical Skills:
Python, SQL, JavaScript, React, Flask, Machine Learning

Projects:
CareerBridge AI - Smart Placement and Internship Portal
Resume analyzer with AI skill-gap analysis.

Certifications:
Python Certification - CodeTantra

Education:
B.Tech Computer Science, QIS College of Engineering and Technology

GitHub: https://github.com/ravikumar
LinkedIn: https://linkedin.com/in/ravi-kumar
"""

# ---------------------------------------------------------------------------
# Layout 2: dash bullets, "Company — Role  dates" order, percentages
# ---------------------------------------------------------------------------
DASHES = """
PRIYA SHARMA
Hyderabad, Telangana | priya.sharma@example.com | +91 98765 43210 | linkedin.com/in/priyasharma

PROFESSIONAL SUMMARY
Data analyst with hands-on experience in Python, SQL and Power BI dashboards.

WORK EXPERIENCE
Infosys — Data Analyst Intern                                  Jun 2024 - Aug 2024
- Built 12 Power BI dashboards used by 40+ managers to track weekly sales.
- Automated Excel reporting with Python and Pandas, reducing manual work by 60%.
TechNova Solutions | Junior Data Analyst                       Sep 2024 - Present
- Wrote SQL queries on PostgreSQL to analyze customer churn.

EDUCATION
B.Sc Computer Science, Osmania University                       2021 - 2024
Percentage: 82%
Class XII, Sri Chaitanya Junior College                         2021
Marks: 91%

SKILLS
Python, SQL, PostgreSQL, Pandas, NumPy, Power BI, Tableau, Excel, Statistics

PROJECTS
Sales Forecasting Dashboard
- Forecasted monthly sales with ARIMA time series analysis on 3 years of data.
- Visualized trends in Tableau.

ACHIEVEMENTS
- Winner, Smart India Hackathon 2023
- Ranked in top 5% in Kaggle Titanic competition

LANGUAGES
English (Fluent), Hindi (Native), Telugu
"""

# ---------------------------------------------------------------------------
# Layout 3: "•" titles with "◦" details, one-line projects, C/C++ skills
# ---------------------------------------------------------------------------
NESTED = """
Arjun Reddy
arjun.r@example.com  |  9876543210  |  github.com/arjunr

EDUCATION
• Bachelor of Engineering in Electronics and Communication           CGPA: 7.8/10
  JNTU Kakinada                                                         2020 - 2024

TECHNICAL SKILLS
• Languages: C/C++, Java, Python
• Web: HTML5, CSS3, Node.js, Express, MongoDB
• Tools: Git, Docker, Postman, Linux

PROJECTS
• Chat Application | Node.js, Socket.IO, MongoDB
   ◦ Implemented real-time messaging for 200+ concurrent users.
   ◦ Deployed with Docker on AWS EC2.
• Smart Attendance System using OpenCV
   ◦ Recognized faces with OpenCV and stored attendance in MySQL.

CERTIFICATIONS
• AWS Certified Cloud Practitioner – Amazon Web Services (2023)
• NPTEL: Programming in Java
"""

# ---------------------------------------------------------------------------
# Layout 4: no headings at all (scan fallback must still find something)
# ---------------------------------------------------------------------------
NO_HEADINGS = """
Sneha Patel
sneha@example.com
I am a final year BCA student skilled in Java, MySQL and React.js.
Built an e-commerce website using React.js and Node.js.
"""


# ---------------------------------------------------------------------------
# Layout 5: creative headings the rule list has never seen (needs NLP)
# ---------------------------------------------------------------------------
CREATIVE = """
KIRAN VARMA
kiran.varma@example.com | +91 90000 11111 | github.com/kiranv

A Little About Me
Final-year computer science student who enjoys building web products end to end.

Where I've Worked
Software Intern | BlueOrbit Labs                                   May 2025 - Jul 2025
- Built backend services that the mobile app calls over HTTP to fetch user data as JSON.
- The onboarding module was redesigned by me to reduce drop-offs by 30%.
- Responsible for fixing bugs reported by customers.

Things I've Built
Campus Events Hub
- Created an analytics dashboard showing event sign-ups and attendance trends.
- Implemented secure login and registration with tokens.

My Toolbox
Python, JavaScript, React, MySQL, Git

Where I Studied
B.Tech Computer Science, Vasavi College of Engineering            2022 - 2026
CGPA: 8.4
"""


def test_creative_headings_with_nlp():
    import nlp_service
    if not nlp_service.has_embeddings():
        print("      (skipped: NLP models not installed)")
        return
    r = analyze_resume_text(CREATIVE)
    rd = r["resume_data"]
    mapped = {h["heading"]: h["section"] for h in r["nlp"]["headings_detected"]}
    assert mapped.get("Where I've Worked") == "experience", mapped
    assert mapped.get("Things I've Built") == "projects", mapped
    assert mapped.get("My Toolbox") == "skills", mapped
    assert mapped.get("Where I Studied") == "education", mapped
    assert rd["work_experience"][0]["company"] == "BlueOrbit Labs"
    assert rd["projects"][0]["name"] == "Campus Events Hub"
    assert {"Python", "React", "MySQL"} <= set(r["technical_skills"])
    assert rd["education"][0]["cgpa_percentage"] == "8.4 CGPA"
    inferred = {i["skill"] for i in r["nlp"]["inferred_skills"]}
    assert {"REST APIs", "Data Visualization", "JWT Authentication"} <= inferred, inferred
    w = r["nlp"]["writing"]
    assert w["passive_count"] >= 1 and w["weak_count"] >= 1, w


def _skills(report):
    return set(report["technical_skills"])


def test_simple_layout():
    r = analyze_resume_text(SIMPLE)
    rd = r["resume_data"]
    assert rd["personal_information"]["full_name"] == "Ravi Kumar"
    assert rd["personal_information"]["github"] == "https://github.com/ravikumar"
    assert rd["personal_information"]["linkedin"].endswith("linkedin.com/in/ravi-kumar")
    assert {"Python", "SQL", "JavaScript", "React", "Flask", "Machine Learning"} <= _skills(r)
    assert len(rd["projects"]) == 1
    assert rd["projects"][0]["name"].startswith("CareerBridge AI")
    assert rd["education"][0]["level"] == "Bachelor's"
    assert "QIS College" in rd["education"][0]["institution"]
    assert rd["certifications"][0]["issuer"] == "CodeTantra"


def test_dash_layout():
    r = analyze_resume_text(DASHES)
    rd = r["resume_data"]
    pi = rd["personal_information"]
    assert pi["full_name"] == "Priya Sharma"
    assert pi["location"] == "Hyderabad, Telangana"
    assert pi["phone"].replace(" ", "").endswith("9876543210")
    jobs = rd["work_experience"]
    assert len(jobs) == 2
    assert jobs[0]["company"] == "Infosys" and "Intern" in jobs[0]["role"]
    assert jobs[0]["type"] == "Internship"
    assert "2024" in jobs[0]["duration"]
    assert jobs[1]["company"] == "TechNova Solutions" and jobs[1]["role"] == "Junior Data Analyst"
    assert "Present" in jobs[1]["duration"]
    assert len(jobs[0]["responsibilities"]) == 2
    edu = rd["education"]
    assert edu[0]["cgpa_percentage"] == "82%" and edu[0]["graduation_year"] == "2024"
    assert edu[1]["level"].startswith("Intermediate") and edu[1]["cgpa_percentage"] == "91%"
    assert {"Power BI", "Tableau", "Excel", "Statistics", "PostgreSQL", "ARIMA"} <= _skills(r)
    assert rd["professional_summary"].startswith("Data analyst")
    assert len(rd["achievements"]) == 2
    assert [l["name"] for l in rd["languages"]] == ["English", "Hindi", "Telugu"]
    assert r["metrics"]["quantified_bullets"] >= 3
    assert r["profile_type"] == "Experienced Professional"


def test_nested_layout():
    r = analyze_resume_text(NESTED)
    rd = r["resume_data"]
    assert rd["personal_information"]["github"] == "https://github.com/arjunr"
    assert {"C", "C++", "Java", "Node.js", "Express.js", "Docker", "AWS", "OpenCV"} <= _skills(r)
    assert "JavaScript" not in _skills(r)          # "C" must not imply JavaScript
    names = [p["name"] for p in rd["projects"]]
    assert names == ["Chat Application", "Smart Attendance System using OpenCV"]
    assert {"Node.js", "Socket.IO", "MongoDB"} <= set(rd["projects"][0]["technologies"])
    edu = rd["education"][0]
    assert edu["level"] == "Bachelor's" and edu["cgpa_percentage"] == "7.8/10"
    assert edu["duration"] == "2020 – 2024"
    assert "Electronics" in edu["specialization"]
    certs = rd["certifications"]
    assert certs[0]["name"] == "AWS Certified Cloud Practitioner" and certs[0]["issue_date"] == "2023" or "2023" in certs[0]["name"] + certs[0]["issue_date"]
    assert len(certs) == 2


def test_no_headings():
    r = analyze_resume_text(NO_HEADINGS)
    assert r["resume_data"]["personal_information"]["full_name"] == "Sneha Patel"
    assert {"Java", "MySQL", "React", "Node.js"} <= _skills(r)
    assert 0 <= r["resume_score"] <= 100


def test_skill_matching_is_exact():
    assert canonical_skill("React.js") == "React"
    assert canonical_skill("RESTful APIs") == "REST APIs"
    assert canonical_skill("Object-Oriented Programming (OOP)") == "OOP"
    assert not _match_single_skill("JavaScript", ["C"])
    assert not _match_single_skill("Django", ["Go"])
    assert _match_single_skill("SQL", ["MySQL"])
    assert _match_single_skill("RESTful APIs", ["REST APIs"])


# ---------------------------------------------------------------------------
# Layout 6: education TABLE with a header row, "SKILLS SUMMARY" heading,
# "Tools/Technologies:" bullets inside projects (layout-mode PDF text)
# ---------------------------------------------------------------------------
TABLE = """
ANITHA REDDY
                                        B.Tech - Artificial Intelligence & Data Science
                                        anitha.reddy@example.com | +91-9876543210

CAREER OBJECTIVE
Quick learner who turns data into actionable insights.

EDUCATION

Degree           Specialization                           Institute                          Year                    Score

B.Tech           Artificial Intelligence & Data           Sample Technical University        2022-Present            7.5 CPI
                 Science

MPC              Physics, Chemistry, Mathematics          Sample Junior College              2020-2022               80%

SSC              -                                        Sample High School                 2020                    9.8 GPA

PROJECTS

Snap to Structure - AI-Driven 3D Reconstruction
• Develops a 3D representation of a real-world object from input images.
• Tools/Technologies: Python, OpenCV, and 3D reconstruction/visualization libraries such as Open3D.
Smart File Organizer
• Automatically organizes files by type and detects duplicates using file hashes.
• Tools/Technologies: Python, os/pathlib, shutil, hashlib, and optionally Tkinter for a simple user interface.

SKILLS SUMMARY

Programming: Python    Database: SQL
Libraries/Tools: NumPy, Pandas
Soft Skills: Teamwork, Problem Solving, Decision Making

CERTIFICATIONS
• Python for Data Science - IBM
"""


def test_table_education_and_skills_summary():
    a = analyze_resume_text(TABLE)
    rd = a["resume_data"]
    # Projects stop at "SKILLS SUMMARY": skill lines are not projects.
    names = [p["name"] for p in rd["projects"]]
    assert names == ["Snap to Structure - AI-Driven 3D Reconstruction", "Smart File Organizer"], names
    snap, organizer = rd["projects"]
    assert "Open3D" in snap["technologies"], snap["technologies"]
    assert "Tkinter" in organizer["technologies"], organizer["technologies"]
    assert not any(f.startswith("Tools/Technologies") for f in snap["features"])
    # Education table: every row, every column.
    edu = rd["education"]
    assert len(edu) == 3, edu
    btech, mpc, ssc = edu
    assert btech["institution"] == "Sample Technical University", btech
    assert btech["specialization"] == "Artificial Intelligence & Data Science", btech
    assert btech["cgpa_percentage"] == "7.5 CPI", btech
    assert btech["graduation_year"] == "" and btech["duration"] == "2022 – Present", btech
    assert mpc["level"] == "Intermediate / Class XII" and mpc["cgpa_percentage"] == "80%", mpc
    assert ssc["cgpa_percentage"] == "9.8 GPA" and ssc["specialization"] == "", ssc
    # Skills section was read (two labels on one line), soft skills kept separately.
    assert {"Python", "SQL", "NumPy", "Pandas"} <= set(a["technical_skills"]), a["technical_skills"]
    assert "Decision Making" in a["soft_skills"], a["soft_skills"]
    assert "student at Sample Technical University (2022 – Present)" in a["summary"], a["summary"]


if __name__ == "__main__":
    import traceback
    tests = [v for k, v in dict(globals()).items() if k.startswith("test_")]
    failed = 0
    for test in tests:
        try:
            test()
            print(f"PASS  {test.__name__}")
        except Exception:
            failed += 1
            print(f"FAIL  {test.__name__}")
            traceback.print_exc()
    print(f"\n{len(tests) - failed}/{len(tests)} passed")

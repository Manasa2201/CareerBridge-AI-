from sqlalchemy import Boolean, Column, Date, ForeignKey, Integer, Numeric, String, TIMESTAMP, Text, UniqueConstraint, text
from sqlalchemy.dialects.mysql import LONGTEXT
from database import Base


class Student(Base):
    __tablename__ = "students"

    student_id = Column(Integer, primary_key=True, autoincrement=True)
    full_name = Column(String(100), nullable=False)
    email = Column(String(150), unique=True, nullable=False)
    phone = Column(String(15), nullable=True)
    college = Column(String(150), nullable=True)
    degree = Column(String(100), nullable=True)
    graduation_year = Column(Integer, nullable=True)
    password = Column(String(255), nullable=False)
    created_at = Column(TIMESTAMP, server_default=text("CURRENT_TIMESTAMP"))
    failed_attempts = Column(Integer, nullable=False, server_default="0")          # wrong passwords in a row
    locked_until = Column(TIMESTAMP, nullable=True)                                # login blocked until this time
    must_change_password = Column(Boolean, nullable=False, server_default=text("0"))  # after a reset by the placement cell


class Resume(Base):
    __tablename__ = "resumes"

    resume_id = Column(Integer, primary_key=True, autoincrement=True)
    student_id = Column(Integer, nullable=False)
    file_name = Column(String(255), nullable=False)
    file_path = Column(String(500), nullable=False)
    uploaded_at = Column(TIMESTAMP, server_default=text("CURRENT_TIMESTAMP"))
    extracted_text = Column(Text, nullable=True)
    resume_score = Column(Integer, default=0)
    # Stores the complete AI report so it can be restored after logout/login.
    analysis_json = Column(Text, nullable=True)

# ---------------------------------------------------------------------
# Skill Gap Tracker tables (created by sql/skill_gap_tracker.sql)
# ---------------------------------------------------------------------

class StudentSkill(Base):
    """A skill the student added by hand on the Skill Gap page."""
    __tablename__ = "student_skills"
    __table_args__ = (UniqueConstraint("student_id", "skill_name", name="uq_student_skill"),)

    skill_id = Column(Integer, primary_key=True, autoincrement=True)
    student_id = Column(Integer, ForeignKey("students.student_id", ondelete="CASCADE"), nullable=False)
    skill_name = Column(String(60), nullable=False)
    source = Column(String(20), nullable=False, server_default="manual")
    # 'learning' = student is working on it (not counted yet), 'learned' = counts toward match %
    status = Column(String(10), nullable=False, server_default="learned")
    added_at = Column(TIMESTAMP, nullable=False, server_default=text("CURRENT_TIMESTAMP"))
    learned_at = Column(TIMESTAMP, nullable=True)


class StudentCareerGoal(Base):
    """The role a student is aiming for (one row per student)."""
    __tablename__ = "student_career_goals"

    student_id = Column(Integer, ForeignKey("students.student_id", ondelete="CASCADE"), primary_key=True)
    target_role_id = Column(String(60), nullable=False)
    updated_at = Column(TIMESTAMP, nullable=False, server_default=text("CURRENT_TIMESTAMP"))


class SkillGapSnapshot(Base):
    """Match % history per role, saved only when the % changes."""
    __tablename__ = "skill_gap_snapshots"

    snapshot_id = Column(Integer, primary_key=True, autoincrement=True)
    student_id = Column(Integer, ForeignKey("students.student_id", ondelete="CASCADE"), nullable=False)
    role_id = Column(String(60), nullable=False)
    match_percentage = Column(Integer, nullable=False)
    matched_core = Column(Integer, nullable=False)
    total_core = Column(Integer, nullable=False)
    matched_bonus = Column(Integer, nullable=False)
    total_bonus = Column(Integer, nullable=False)
    reason = Column(String(40), nullable=False, server_default="recalculated")
    recorded_at = Column(TIMESTAMP, nullable=False, server_default=text("CURRENT_TIMESTAMP"))


# ---------------------------------------------------------------------
# Job Opportunities & Applications
# ---------------------------------------------------------------------

class JobPosting(Base):
    """A job or internship opening (posted by the placement cell / admin)."""
    __tablename__ = "job_postings"

    job_id = Column(Integer, primary_key=True, autoincrement=True)
    title = Column(String(150), nullable=False)
    company = Column(String(150), nullable=False)
    job_type = Column(String(20), nullable=False)            # 'Internship' | 'Full-time'
    location = Column(String(100), nullable=False)
    work_mode = Column(String(20), nullable=False)           # 'On-site' | 'Remote' | 'Hybrid'
    compensation = Column(String(60), nullable=True)         # '₹20,000/month', '₹6–8 LPA'
    duration = Column(String(40), nullable=True)             # internships: '6 months'
    description = Column(Text, nullable=False)
    responsibilities = Column(Text, nullable=True)           # JSON list of strings
    required_skills = Column(Text, nullable=False)           # JSON list of skill names
    preferred_skills = Column(Text, nullable=True)           # JSON list of skill names
    min_cgpa = Column(Numeric(3, 1), nullable=True)          # on a 10-point scale
    eligible_batches = Column(String(60), nullable=True)     # '2025,2026'
    openings = Column(Integer, nullable=False, server_default="1")
    apply_deadline = Column(Date, nullable=False)
    status = Column(String(10), nullable=False, server_default="open")   # 'open' | 'closed'
    is_sample = Column(Boolean, nullable=False, server_default=text("0"))
    apply_url = Column(String(500), nullable=True)           # original listing (jobs imported by AI Job Search)
    source = Column(String(60), nullable=True)               # e.g. 'LinkedIn', 'Adzuna' (NULL = posted by the college)
    min_skill_match = Column(Integer, nullable=False, server_default="0")   # students below this skill match % can't apply (0 = no limit)
    created_at = Column(TIMESTAMP, nullable=False, server_default=text("CURRENT_TIMESTAMP"))


class JobApplication(Base):
    """A student's application to a job. One active application per job per student."""
    __tablename__ = "job_applications"
    __table_args__ = (UniqueConstraint("job_id", "student_id", name="uq_job_student"),)

    application_id = Column(Integer, primary_key=True, autoincrement=True)
    job_id = Column(Integer, ForeignKey("job_postings.job_id", ondelete="CASCADE"), nullable=False)
    student_id = Column(Integer, ForeignKey("students.student_id", ondelete="CASCADE"), nullable=False)
    resume_id = Column(Integer, ForeignKey("resumes.resume_id", ondelete="SET NULL"), nullable=True)
    status = Column(String(20), nullable=False, server_default="applied")
    cover_note = Column(Text, nullable=True)
    match_percentage = Column(Integer, nullable=True)        # skill match when the student applied
    assessment_score = Column(Integer, nullable=True)        # screening test % the student passed with (NULL = no test)
    applied_at = Column(TIMESTAMP, nullable=False, server_default=text("CURRENT_TIMESTAMP"))
    updated_at = Column(TIMESTAMP, nullable=False, server_default=text("CURRENT_TIMESTAMP"))


class ApplicationEvent(Base):
    """Timeline of an application: every status change with a date."""
    __tablename__ = "application_events"

    event_id = Column(Integer, primary_key=True, autoincrement=True)
    application_id = Column(Integer, ForeignKey("job_applications.application_id", ondelete="CASCADE"),
                            nullable=False)
    status = Column(String(20), nullable=False)
    note = Column(String(300), nullable=True)
    created_at = Column(TIMESTAMP, nullable=False, server_default=text("CURRENT_TIMESTAMP"))


class SavedJob(Base):
    """Jobs a student bookmarked."""
    __tablename__ = "saved_jobs"

    student_id = Column(Integer, ForeignKey("students.student_id", ondelete="CASCADE"), primary_key=True)
    job_id = Column(Integer, ForeignKey("job_postings.job_id", ondelete="CASCADE"), primary_key=True)
    saved_at = Column(TIMESTAMP, nullable=False, server_default=text("CURRENT_TIMESTAMP"))


# ---------------------------------------------------------------------
# Screening tests (a job's online exam that students must pass before applying)
# ---------------------------------------------------------------------

class JobAssessment(Base):
    """The screening test of one job posting and its rules (set by the placement cell)."""
    __tablename__ = "job_assessments"

    assessment_id = Column(Integer, primary_key=True, autoincrement=True)
    job_id = Column(Integer, ForeignKey("job_postings.job_id", ondelete="CASCADE"), nullable=False, unique=True)
    is_published = Column(Boolean, nullable=False, server_default=text("0"))   # only published tests are required
    pass_percentage = Column(Integer, nullable=False, server_default="60")     # target marks
    time_limit_minutes = Column(Integer, nullable=False, server_default="20")
    max_attempts = Column(Integer, nullable=False, server_default="2")
    retake_wait_hours = Column(Integer, nullable=False, server_default="24")   # wait between attempts
    questions_per_attempt = Column(Integer, nullable=True)                     # NULL = every question
    updated_by = Column(Integer, nullable=True)                                # admin_id
    created_at = Column(TIMESTAMP, nullable=False, server_default=text("CURRENT_TIMESTAMP"))
    updated_at = Column(TIMESTAMP, nullable=False, server_default=text("CURRENT_TIMESTAMP"))


class AssessmentQuestion(Base):
    """One multiple-choice question of a screening test."""
    __tablename__ = "assessment_questions"

    question_id = Column(Integer, primary_key=True, autoincrement=True)
    assessment_id = Column(Integer, ForeignKey("job_assessments.assessment_id", ondelete="CASCADE"), nullable=False)
    position = Column(Integer, nullable=False, server_default="0")
    question_text = Column(Text, nullable=False)
    options_json = Column(Text, nullable=False)              # JSON list of 2-6 answer options
    correct_index = Column(Integer, nullable=False)          # which option is right (0 = first)
    skill = Column(String(60), nullable=True)                # skill the question tests
    explanation = Column(Text, nullable=True)                # admin-only note (never sent to students)
    source = Column(String(10), nullable=False, server_default="manual")   # 'manual' or 'ai'


class AssessmentAttempt(Base):
    """One sitting of a screening test by one student.

    paper_json is a snapshot of the exact questions (shuffled) the student got, so the
    placement cell can edit the test later without changing anyone's result."""
    __tablename__ = "assessment_attempts"

    attempt_id = Column(Integer, primary_key=True, autoincrement=True)
    assessment_id = Column(Integer, ForeignKey("job_assessments.assessment_id", ondelete="CASCADE"), nullable=False)
    job_id = Column(Integer, ForeignKey("job_postings.job_id", ondelete="CASCADE"), nullable=False)
    student_id = Column(Integer, ForeignKey("students.student_id", ondelete="CASCADE"), nullable=False)
    attempt_no = Column(Integer, nullable=False)
    status = Column(String(12), nullable=False, server_default="in_progress")   # in_progress | passed | failed
    started_at = Column(TIMESTAMP, nullable=False)           # UTC
    expires_at = Column(TIMESTAMP, nullable=False)           # UTC: started_at + time limit
    submitted_at = Column(TIMESTAMP, nullable=True)          # UTC
    auto_submitted = Column(Boolean, nullable=False, server_default=text("0"))   # time ran out
    pass_percentage = Column(Integer, nullable=False)        # target marks when the attempt started
    total_questions = Column(Integer, nullable=False)
    correct_count = Column(Integer, nullable=True)
    score_percentage = Column(Integer, nullable=True)
    paper_json = Column(LONGTEXT, nullable=False)            # questions + shuffled options + answer key
    answers_json = Column(Text, nullable=True)               # {question key: chosen option}, saved while answering
    skill_breakdown_json = Column(Text, nullable=True)       # {skill: {correct, total}}
    violations = Column(Integer, nullable=False, server_default="0")   # left full screen / switched tab
    end_reason = Column(String(20), nullable=True)           # submitted | time_up | violations


# ---------------------------------------------------------------------
# Learning Roadmap
# ---------------------------------------------------------------------

class LearningRoadmap(Base):
    """A student's roadmap settings. The target role comes from student_career_goals."""
    __tablename__ = "learning_roadmaps"

    student_id = Column(Integer, ForeignKey("students.student_id", ondelete="CASCADE"), primary_key=True)
    hours_per_week = Column(Integer, nullable=False, server_default="8")
    started_at = Column(TIMESTAMP, nullable=False, server_default=text("CURRENT_TIMESTAMP"))
    updated_at = Column(TIMESTAMP, nullable=False, server_default=text("CURRENT_TIMESTAMP"))


class RoadmapTopicProgress(Base):
    """One row per roadmap topic a student has ticked off."""
    __tablename__ = "roadmap_topic_progress"

    student_id = Column(Integer, ForeignKey("students.student_id", ondelete="CASCADE"), primary_key=True)
    skill_name = Column(String(60), primary_key=True)
    topic_key = Column(String(80), primary_key=True)
    completed_at = Column(TIMESTAMP, nullable=False, server_default=text("CURRENT_TIMESTAMP"))


# ---------------------------------------------------------------------
# AI Career Assistant (chat history)
# ---------------------------------------------------------------------

class ChatConversation(Base):
    """One chat thread between a student and the AI assistant."""
    __tablename__ = "chat_conversations"

    conversation_id = Column(Integer, primary_key=True, autoincrement=True)
    student_id = Column(Integer, ForeignKey("students.student_id", ondelete="CASCADE"), nullable=False)
    title = Column(String(120), nullable=False, server_default="New chat")
    created_at = Column(TIMESTAMP, nullable=False, server_default=text("CURRENT_TIMESTAMP"))
    updated_at = Column(TIMESTAMP, nullable=False, server_default=text("CURRENT_TIMESTAMP"))


class ChatMessage(Base):
    """A single message in a conversation (role = 'user' or 'assistant')."""
    __tablename__ = "chat_messages"

    message_id = Column(Integer, primary_key=True, autoincrement=True)
    conversation_id = Column(Integer, ForeignKey("chat_conversations.conversation_id", ondelete="CASCADE"),
                             nullable=False)
    role = Column(String(10), nullable=False)
    content = Column(Text, nullable=False)
    created_at = Column(TIMESTAMP, nullable=False, server_default=text("CURRENT_TIMESTAMP"))


# ---------------------------------------------------------------------
# Admin / Placement officer accounts
# ---------------------------------------------------------------------

class AdminChatConversation(Base):
    """One chat of an admin with the AI Job Assistant (each admin sees only their own)."""
    __tablename__ = "admin_chat_conversations"

    conversation_id = Column(Integer, primary_key=True, autoincrement=True)
    admin_id = Column(Integer, nullable=False, index=True)
    title = Column(String(120), nullable=False, server_default="New chat")
    created_at = Column(TIMESTAMP, nullable=False, server_default=text("CURRENT_TIMESTAMP"))
    updated_at = Column(TIMESTAMP, nullable=False, server_default=text("CURRENT_TIMESTAMP"))


class AdminChatMessage(Base):
    """A message in an admin chat: the admin's request, or the AI reply with its job results."""
    __tablename__ = "admin_chat_messages"

    message_id = Column(Integer, primary_key=True, autoincrement=True)
    conversation_id = Column(Integer, nullable=False, index=True)
    role = Column(String(10), nullable=False)                           # 'admin' | 'ai'
    content = Column(Text, nullable=False)
    result_json = Column(Text().with_variant(LONGTEXT, "mysql"), nullable=True)   # jobs found (AI replies)
    created_at = Column(TIMESTAMP, nullable=False, server_default=text("CURRENT_TIMESTAMP"))


class PlacementSettings(Base):
    """College-wide defaults used when a job page doesn't state its own eligibility rules."""
    __tablename__ = "placement_settings"

    settings_id = Column(Integer, primary_key=True)                     # always 1 (one row)
    default_min_cgpa = Column(Numeric(3, 1), nullable=True)             # e.g. 6.0 (NULL = no minimum)
    default_batches = Column(String(60), nullable=True)                 # e.g. '2026,2027' (NULL = all batches)
    updated_by = Column(Integer, nullable=True)                         # admin_id
    updated_at = Column(TIMESTAMP, nullable=False, server_default=text("CURRENT_TIMESTAMP"))


class Admin(Base):
    """Placement cell staff. Created by the setup script or by another admin (never self sign-up)."""
    __tablename__ = "admins"

    admin_id = Column(Integer, primary_key=True, autoincrement=True)
    full_name = Column(String(100), nullable=False)
    email = Column(String(150), unique=True, nullable=False)
    password = Column(String(255), nullable=False)                     # bcrypt hash
    role = Column(String(30), nullable=False, server_default="placement_officer")   # 'super_admin' | 'placement_officer'
    is_active = Column(Boolean, nullable=False, server_default=text("1"))
    failed_attempts = Column(Integer, nullable=False, server_default="0")
    locked_until = Column(TIMESTAMP, nullable=True)
    last_login_at = Column(TIMESTAMP, nullable=True)
    # True for accounts created with a temporary password: must set their own at first login.
    must_change_password = Column(Boolean, nullable=False, server_default=text("0"))
    password_changed_at = Column(TIMESTAMP, nullable=True)   # logins (tokens) from before this time stop working
    created_by = Column(Integer, nullable=True)                         # admin_id who created this account
    created_at = Column(TIMESTAMP, nullable=False, server_default=text("CURRENT_TIMESTAMP"))

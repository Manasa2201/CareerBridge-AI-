import re
from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator
from typing import Literal, Optional


# Student Registration Schema
class StudentCreate(BaseModel):

    full_name: str = Field(min_length=2, max_length=100)
    email: EmailStr
    phone: Optional[str] = Field(default=None, max_length=15)
    college: Optional[str] = Field(default=None, max_length=150)
    degree: Optional[str] = Field(default=None, max_length=100)
    graduation_year: Optional[int] = Field(default=None, ge=1990, le=2100)
    password: str = Field(min_length=1, max_length=72)   # 8+ characters is checked below with a clear message

    @field_validator("full_name", "college", "degree")
    @classmethod
    def _strip(cls, value):
        return " ".join(value.split()) if isinstance(value, str) else value

    @field_validator("full_name")
    @classmethod
    def _name_letters(cls, value):
        if len(value) < 2 or not any(ch.isalpha() for ch in value):
            raise ValueError("Please enter your full name")
        return value

    @field_validator("phone")
    @classmethod
    def _phone_digits(cls, value):
        if value in (None, ""):
            return None
        digits = "".join(ch for ch in value if ch.isdigit())
        # Accept "+91 98765 43210", "098765 43210" or "9876543210" -> store the 10-digit number.
        if len(digits) == 12 and digits.startswith("91"):
            digits = digits[2:]
        elif len(digits) == 11 and digits.startswith("0"):
            digits = digits[1:]
        if len(digits) != 10 or digits[0] not in "6789":
            raise ValueError("Enter a valid 10-digit Indian mobile number (starts with 6, 7, 8 or 9)")
        return digits

    @field_validator("password")
    @classmethod
    def _password_bytes(cls, value):
        if len(value.encode("utf-8")) > 72:
            raise ValueError("Password is too long (max 72 bytes)")
        if len(value) < 8:
            raise ValueError("Password must be at least 8 characters")
        if not any(c.isalpha() for c in value) or not any(c.isdigit() for c in value):
            raise ValueError("Password must contain letters and at least one number")
        return value


# Student Response Schema
class StudentResponse(BaseModel):

    student_id: int
    full_name: str
    email: EmailStr
    phone: Optional[str] = None
    college: Optional[str] = None
    degree: Optional[str] = None
    graduation_year: Optional[int] = None

    model_config = ConfigDict(from_attributes=True)


class StudentLogin(BaseModel):
    email: EmailStr
    password: str

# Skill Gap Tracker
class SkillAdd(BaseModel):
    skill_name: str
    # 'learned' counts toward match %, 'learning' = in progress
    status: Literal["learned", "learning"] = "learned"


class SkillStatusUpdate(BaseModel):
    status: Literal["learned", "learning"]


class TargetRoleUpdate(BaseModel):
    role_id: str


# Job applications
class JobApply(BaseModel):
    cover_note: Optional[str] = Field(default=None, max_length=1000)


# Learning roadmap
class RoadmapSettings(BaseModel):
    hours_per_week: Optional[int] = Field(default=None, ge=1, le=40)
    role_id: Optional[str] = None


class RoadmapTopicUpdate(BaseModel):
    skill: str = Field(min_length=1, max_length=60)
    topic_key: str = Field(min_length=1, max_length=80)
    done: bool


# AI assistant
class ChatMessageIn(BaseModel):
    content: str = Field(min_length=1, max_length=2000)


# Admin
class AdminLogin(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=72)


class PasswordChange(BaseModel):
    current_password: str = Field(min_length=1, max_length=72)
    new_password: str = Field(min_length=1, max_length=72)

    @field_validator("new_password")
    @classmethod
    def _strong(cls, value):
        if len(value) < 8:
            raise ValueError("Password must be at least 8 characters")
        if not any(c.isdigit() for c in value) or not any(c.isalpha() for c in value):
            raise ValueError("Password must contain letters and at least one number")
        return value


class AdminSetup(BaseModel):
    """First admin account (only allowed while no admin exists)."""
    full_name: str = Field(min_length=2, max_length=100)
    email: EmailStr
    password: str = Field(min_length=8, max_length=72)

    @field_validator("password")
    @classmethod
    def _strong(cls, value):
        if not any(c.isdigit() for c in value) or not any(c.isalpha() for c in value):
            raise ValueError("Password must contain letters and at least one number")
        return value


class AdminCreate(BaseModel):
    full_name: str = Field(min_length=2, max_length=100)
    email: EmailStr
    role: Literal["super_admin", "placement_officer"] = "placement_officer"


class AdminProfileUpdate(BaseModel):
    """An admin edits their own name / email. Changing the email (the login ID) needs the current password."""
    full_name: str = Field(min_length=2, max_length=100)
    email: EmailStr
    current_password: Optional[str] = Field(default=None, max_length=72)

    @field_validator("full_name")
    @classmethod
    def _name(cls, value):
        value = " ".join(value.split())
        if len(value) < 2 or not any(ch.isalpha() for ch in value):
            raise ValueError("Please enter your full name")
        return value


class AdminUpdate(BaseModel):
    is_active: Optional[bool] = None
    role: Optional[Literal["super_admin", "placement_officer"]] = None


# Admin: job postings & applications
from datetime import date as _date
from typing import List


class JobPostingIn(BaseModel):
    title: str = Field(min_length=3, max_length=150)
    company: str = Field(min_length=2, max_length=150)
    job_type: Literal["Internship", "Full-time"]
    location: str = Field(min_length=2, max_length=100)
    work_mode: Literal["On-site", "Remote", "Hybrid"]
    compensation: Optional[str] = Field(default=None, max_length=60)
    duration: Optional[str] = Field(default=None, max_length=40)
    description: str = Field(min_length=20, max_length=5000)
    responsibilities: List[str] = Field(default_factory=list, max_length=15)
    required_skills: List[str] = Field(min_length=1, max_length=15)
    preferred_skills: List[str] = Field(default_factory=list, max_length=15)
    min_cgpa: Optional[float] = Field(default=None, ge=0, le=10)
    eligible_batches: List[int] = Field(default_factory=list, max_length=6)
    openings: int = Field(default=1, ge=1, le=500)
    apply_deadline: _date
    status: Literal["open", "closed"] = "open"
    apply_url: Optional[str] = Field(default=None, max_length=500)
    source: Optional[str] = Field(default=None, max_length=60)
    min_skill_match: int = Field(default=0, ge=0, le=100)   # students below this match % can't apply (0 = no limit)

    @field_validator("apply_url")
    @classmethod
    def _link(cls, v):
        v = (v or "").strip()
        if not v:
            return None
        if not re.match(r"^https?://[^\s\"'<>]+$", v):
            raise ValueError("The original listing link must start with http:// or https://")
        return v

    @field_validator("title", "company", "location", "description")
    @classmethod
    def _clean(cls, v):
        return " ".join(v.split()) if v else v

    @field_validator("responsibilities")
    @classmethod
    def _clean_list(cls, items):
        cleaned = [" ".join(i.split()) for i in items if i and i.strip()]
        if any(len(i) > 300 for i in cleaned):
            raise ValueError("Each responsibility must be under 300 characters")
        return cleaned

    @field_validator("eligible_batches")
    @classmethod
    def _years(cls, years):
        if any(y < 1990 or y > 2100 for y in years):
            raise ValueError("Batches must be graduation years like 2026")
        return sorted(set(years))


class PlacementDefaultsIn(BaseModel):
    """The placement cell's standard eligibility rules for imported jobs."""
    default_min_cgpa: Optional[float] = Field(default=None, ge=0, le=10)
    default_batches: List[int] = Field(default_factory=list, max_length=6)

    @field_validator("default_batches")
    @classmethod
    def _years(cls, years):
        if any(y < 1990 or y > 2100 for y in years):
            raise ValueError("Batches must be graduation years like 2026")
        return sorted(set(years))


class JobExtractIn(BaseModel):
    """'Post to students': read the job's original page to fill the posting form."""
    url: str = Field(min_length=10, max_length=600)
    company: Optional[str] = Field(default=None, max_length=150)
    title: Optional[str] = Field(default=None, max_length=200)
    source: Optional[str] = Field(default=None, max_length=60)


class JobSearchIn(BaseModel):
    query: str = Field(min_length=1, max_length=300)
    use_ai: bool = True
    previous: Optional[dict] = None        # filters of the last search in the chat (for follow-ups)
    conversation_id: Optional[int] = None  # saved chat to add this message to (None = start a new chat)


class JobStatusIn(BaseModel):
    status: Literal["open", "closed"]


class ApplicationStatusIn(BaseModel):
    status: Literal["shortlisted", "interview", "offered", "rejected"]
    note: Optional[str] = Field(default=None, max_length=300)


class BulkApplicationStatusIn(ApplicationStatusIn):
    application_ids: List[int] = Field(min_length=1, max_length=200)


# ---------------------------------------------------------------------
# Screening tests
# ---------------------------------------------------------------------

class AssessmentQuestionIn(BaseModel):
    question_id: Optional[int] = None                     # set when editing an existing question
    question_text: str = Field(min_length=5, max_length=1000)
    options: List[str] = Field(min_length=2, max_length=6)
    correct_index: int = Field(ge=0, le=5)
    skill: Optional[str] = Field(default=None, max_length=60)
    explanation: Optional[str] = Field(default=None, max_length=1000)
    source: Literal["manual", "ai"] = "manual"

    @field_validator("question_text", "explanation", "skill")
    @classmethod
    def _clean(cls, v):
        return " ".join(v.split()) if isinstance(v, str) else v

    @field_validator("options")
    @classmethod
    def _clean_options(cls, options):
        cleaned = [" ".join(str(o).split()) for o in options]
        if any(not o for o in cleaned):
            raise ValueError("Every answer option needs text")
        if any(len(o) > 300 for o in cleaned):
            raise ValueError("Each answer option must be under 300 characters")
        if len({o.lower() for o in cleaned}) != len(cleaned):
            raise ValueError("Two answer options of a question are the same")
        return cleaned


class AssessmentSaveIn(BaseModel):
    is_published: bool = False
    pass_percentage: int = Field(default=60, ge=1, le=100)
    time_limit_minutes: int = Field(default=20, ge=1, le=180)
    max_attempts: int = Field(default=2, ge=1, le=10)
    retake_wait_hours: int = Field(default=24, ge=0, le=720)
    questions_per_attempt: Optional[int] = Field(default=None, ge=1, le=100)
    questions: List[AssessmentQuestionIn] = Field(default_factory=list, max_length=100)


class AssessmentGenerateIn(BaseModel):
    count: int = Field(default=10, ge=3, le=20)
    difficulty: Literal["easy", "medium", "hard"] = "medium"


class AssessmentAnswersIn(BaseModel):
    answers: dict = Field(default_factory=dict)          # {question key: chosen option index}
    violations: Optional[int] = Field(default=None, ge=0, le=1000)   # times the student left full screen / the tab
    end_reason: Optional[Literal["submitted", "violations"]] = None

"""
Creates and upgrades the database tables automatically when the backend starts.

database.py  -> HOW to connect to MySQL (engine + sessions)
models.py    -> WHAT the tables look like (Python classes)
db_setup.py  -> makes the real database match models.py (this file)

- Tables that don't exist yet are created (existing tables and data are untouched).
- Columns added to a model later are added with ALTER TABLE.
"""
from sqlalchemy import inspect, text

from database import Base, engine
import models  # noqa: F401  (registers all tables on Base.metadata)

# Columns added after a table was first created: (table, column, MySQL definition)
COLUMN_UPGRADES = [
    ("student_skills", "status", "VARCHAR(10) NOT NULL DEFAULT 'learned'"),
    ("student_skills", "learned_at", "TIMESTAMP NULL DEFAULT NULL"),
    ("admins", "must_change_password", "BOOLEAN NOT NULL DEFAULT 0"),
    ("admins", "created_by", "INT NULL DEFAULT NULL"),
    ("admins", "password_changed_at", "TIMESTAMP NULL DEFAULT NULL"),
    ("job_postings", "apply_url", "VARCHAR(500) NULL DEFAULT NULL"),
    ("students", "failed_attempts", "INT NOT NULL DEFAULT 0"),
    ("students", "locked_until", "TIMESTAMP NULL DEFAULT NULL"),
    ("students", "must_change_password", "BOOLEAN NOT NULL DEFAULT 0"),
    ("job_postings", "source", "VARCHAR(60) NULL DEFAULT NULL"),
    ("job_postings", "min_skill_match", "INT NOT NULL DEFAULT 0"),
    ("job_applications", "assessment_score", "INT NULL DEFAULT NULL"),
    ("assessment_attempts", "violations", "INT NOT NULL DEFAULT 0"),
    ("assessment_attempts", "end_reason", "VARCHAR(20) NULL DEFAULT NULL"),
]


def ensure_schema(bind=engine):
    Base.metadata.create_all(bind=bind)          # CREATE TABLE IF NOT EXISTS ...

    inspector = inspect(bind)
    existing_tables = set(inspector.get_table_names())
    with bind.begin() as conn:
        for table, column, definition in COLUMN_UPGRADES:
            if table not in existing_tables:
                continue
            columns = {c["name"] for c in inspector.get_columns(table)}
            if column not in columns:
                conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {column} {definition}"))
                print(f"[CareerBridgeAI] Added column {table}.{column}")
        # Skills saved before the status column existed were already learned.
        if "student_skills" in existing_tables:
            conn.execute(text(
                "UPDATE student_skills SET learned_at = added_at "
                "WHERE status = 'learned' AND learned_at IS NULL"
            ))

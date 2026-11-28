"""
Create (or reset) a CareerBridge AI admin account.

There is deliberately NO public admin sign-up page: anyone could make
themselves an admin. The first admin is created here, on the server:

    cd backend
    venv\\Scripts\\python.exe create_admin.py

You will be asked for a name, email and password (the password is not shown
while you type). Run it again with the same email to reset that password.
"""
import getpass
import re
import sys
from datetime import datetime, timezone

from sqlalchemy import func

from database import SessionLocal
from db_setup import ensure_schema
from models import Admin
from security import hash_password


def create_or_reset_admin(db, full_name, email, password, role="super_admin"):
    email = email.strip().lower()
    admin = db.query(Admin).filter(func.lower(Admin.email) == email).first()
    if admin:
        admin.full_name = full_name or admin.full_name
        admin.password = hash_password(password)
        admin.is_active = True
        admin.failed_attempts = 0
        admin.locked_until = None
        admin.must_change_password = False
        # A new password logs out every old session of this admin (other browsers/devices).
        admin.password_changed_at = datetime.now(timezone.utc).replace(tzinfo=None, microsecond=0)
        action = "updated"
    else:
        admin = Admin(full_name=full_name, email=email, password=hash_password(password), role=role)
        db.add(admin)
        action = "created"
    db.commit()
    db.refresh(admin)
    return admin, action


def _valid_password(pw):
    return len(pw) >= 8 and any(c.isdigit() for c in pw) and any(c.isalpha() for c in pw)


def main():
    print("=== CareerBridge AI — create admin account ===")
    ensure_schema()
    full_name = input("Full name: ").strip()
    email = input("Email: ").strip()
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        sys.exit("That doesn't look like a valid email address.")
    password = getpass.getpass("Password (min 8 characters, letters + a number): ")
    if not _valid_password(password):
        sys.exit("Password must be at least 8 characters and contain letters and a number.")
    if getpass.getpass("Repeat password: ") != password:
        sys.exit("Passwords do not match.")
    with SessionLocal() as db:
        admin, action = create_or_reset_admin(db, full_name, email, password)
    print(f"Admin account {action}: {admin.full_name} <{admin.email}> (role: {admin.role})")
    print("Log in at http://localhost:5173/admin-login")


if __name__ == "__main__":
    main()

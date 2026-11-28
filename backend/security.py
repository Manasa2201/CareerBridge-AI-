import os
from datetime import datetime, timedelta, timezone

from dotenv import load_dotenv
from jose import JWTError, jwt
from passlib.context import CryptContext

load_dotenv()

# Password hashing configuration
pwd_context = CryptContext(
    schemes=["bcrypt"],
    deprecated="auto"
)

# Login tokens (JWT). The secret lives in .env and must never be shared.
JWT_SECRET = os.getenv("JWT_SECRET", "")
JWT_ALGORITHM = "HS256"
JWT_EXPIRE_HOURS = int(os.getenv("JWT_EXPIRE_HOURS", "24"))

if not JWT_SECRET:
    raise RuntimeError("JWT_SECRET is missing from backend/.env — add a long random value.")


# Hash a password
def hash_password(password: str) -> str:
    return pwd_context.hash(password)


# Verify a password
def verify_password(
    plain_password: str,
    hashed_password: str
) -> bool:
    try:
        return pwd_context.verify(plain_password, hashed_password)
    except ValueError:
        # Corrupt / non-bcrypt hash stored: treat as a wrong password.
        return False


def create_access_token(student_id: int, role: str = "student", hours: int = None, extra: dict = None) -> dict:
    """Signed token proving who is logged in. Returns the token and its expiry.
    "iat" (issued at) lets the server reject tokens created before a password change."""
    now = datetime.now(timezone.utc)
    expires_at = now + timedelta(hours=hours or JWT_EXPIRE_HOURS)
    token = jwt.encode(
        {"sub": str(student_id), "role": role, "iat": int(now.timestamp()), "exp": expires_at, **(extra or {})},
        JWT_SECRET,
        algorithm=JWT_ALGORITHM,
    )
    return {"access_token": token, "token_type": "bearer", "expires_at": expires_at.isoformat()}


def decode_access_token(token: str):
    """Return the token's claims, or None if it is invalid or expired."""
    try:
        claims = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
    except JWTError:
        return None
    if not str(claims.get("sub", "")).isdigit():
        return None
    return claims

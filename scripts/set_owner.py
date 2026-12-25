#!/usr/bin/env python3
"""
Create or promote a PAHMA platform owner account and set/rotate its password.

Usage:
  python3 scripts/set_owner.py --email shiwathr@gmail.com
  PAHMA_OWNER_PASSWORD="..." python3 scripts/set_owner.py --email shiwathr@gmail.com --non-interactive
"""
import argparse
import getpass
import os
import secrets
import sys
from pathlib import Path

API_DIR = Path(__file__).resolve().parents[1] / "services" / "api"
sys.path.insert(0, str(API_DIR))

from app.core.database import Base, SessionLocal, engine  # noqa: E402
from app.core.security import hash_password  # noqa: E402
from app.models.models import AuditLog, User  # noqa: E402


def main():
    parser = argparse.ArgumentParser(description="Create or promote a PAHMA owner account.")
    parser.add_argument("--email", default=os.getenv("PAHMA_OWNER_EMAIL", "shiwathr@gmail.com"))
    parser.add_argument("--name", default="PAHMA Owner")
    parser.add_argument("--non-interactive", action="store_true", help="Read password from PAHMA_OWNER_PASSWORD env var or lock account with a random password.")
    parser.add_argument("--lock-password", action="store_true", help="Assign an unusable random password until rotated.")
    args = parser.parse_args()

    email = args.email.strip().lower()
    if args.lock_password:
        pw = secrets.token_urlsafe(32)
    elif args.non_interactive:
        pw = os.getenv("PAHMA_OWNER_PASSWORD", "")
        if len(pw) < 8:
            print("Error: set PAHMA_OWNER_PASSWORD (min 8 chars) or pass --lock-password.", file=sys.stderr)
            sys.exit(1)
    else:
        pw = getpass.getpass(f"Set password for owner {email} (min 8 chars): ")
        confirm = getpass.getpass("Confirm password: ")
        if pw != confirm or len(pw) < 8:
            print("Error: passwords must match and be at least 8 characters.", file=sys.stderr)
            sys.exit(1)

    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        user = db.query(User).filter(User.email == email).first()
        if user:
            user.role = "owner"
            user.is_active = True
            if pw:
                user.password_hash = hash_password(pw)
            action = "system.promote_owner"
        else:
            user = User(
                email=email,
                display_name=args.name.strip() or "PAHMA Owner",
                password_hash=hash_password(pw),
                role="owner",
                preferred_language="en",
                is_active=True,
            )
            db.add(user)
            db.flush()
            action = "system.create_owner"

        db.add(AuditLog(
            actor_id=user.id,
            actor_email=user.email,
            action=action,
            entity_type="user",
            entity_id=str(user.id),
            details_json={"role": "owner", "password_locked": bool(args.lock_password)},
        ))
        db.commit()
        status_note = "password locked (run scripts/set_owner.py to set)" if args.lock_password else "password updated"
        print(f"OK: {user.email} is set as role='owner' (id={user.id}, {status_note}).")
    finally:
        db.close()


if __name__ == "__main__":
    main()

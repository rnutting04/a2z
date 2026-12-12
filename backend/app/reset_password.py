"""Set a new password for an account: python -m app.reset_password USERNAME"""
import getpass
import sys

from sqlalchemy import select

from .db import SessionLocal, User
from .security import hash_password


def reset(username: str, password: str) -> None:
    if len(password) < 8:
        sys.exit("Use at least 8 characters.")
    with SessionLocal() as s:
        user = s.scalar(select(User).where(User.username == username.strip().lower()))
        if user is None:
            sys.exit(f"No account named {username}.")
        user.password_hash = hash_password(password)
        s.commit()


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    reset(sys.argv[1], getpass.getpass("New password: "))
    print("Password changed.")

import base64
import hashlib
import hmac
import os


def _scrypt(password: str, salt: bytes) -> bytes:
    return hashlib.scrypt(password.encode(), salt=salt, n=2**14, r=8, p=5)


def hash_password(password: str) -> str:
    salt = os.urandom(16)
    return f"{base64.b64encode(salt).decode()}${base64.b64encode(_scrypt(password, salt)).decode()}"


_DUMMY = hash_password("unused")


def verify_password(password: str, stored: str | None) -> bool:
    # Hash even when the user doesn't exist, so timing doesn't reveal usernames.
    salt, digest = (base64.b64decode(part) for part in (stored or _DUMMY).split("$"))
    return hmac.compare_digest(_scrypt(password, salt), digest) and stored is not None


def fingerprint(password_hash: str) -> str:
    """Kept in the session cookie so a password change signs out old sessions."""
    return hashlib.sha256(password_hash.encode()).hexdigest()[:16]

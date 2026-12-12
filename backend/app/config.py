import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DEV = os.getenv("A2Z_DEV") == "1"


def _required(name: str, dev_default: str) -> str:
    value = os.getenv(name, "").strip()
    if value:
        return value
    if DEV:
        return dev_default
    raise RuntimeError(f"{name} is not set. Set it, or set A2Z_DEV=1 for local development.")


def _database_url() -> str:
    # Never fall back to SQLite in production: free hosts wipe the disk on restart.
    url = _required("DATABASE_URL", f"sqlite:///{ROOT / 'backend' / 'dev.db'}")
    for prefix in ("postgres://", "postgresql://"):
        if url.startswith(prefix):
            return "postgresql+psycopg://" + url[len(prefix):]
    return url


DATABASE_URL = _database_url()
# Anyone creating an account must know this code.
SIGNUP_CODE = _required("SIGNUP_CODE", "dev")
SESSION_SECRET = _required("SESSION_SECRET", "dev-only-secret")
STATIC_DIR = Path(os.getenv("STATIC_DIR", ROOT / "frontend" / "dist"))

if not DEV and len(SIGNUP_CODE) < 10:
    raise RuntimeError("SIGNUP_CODE must be at least 10 characters.")

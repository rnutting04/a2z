import hmac
import threading
import time
from contextlib import asynccontextmanager

from fastapi import APIRouter, Depends, FastAPI, HTTPException, Request
from fastapi.staticfiles import StaticFiles
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from starlette.middleware.sessions import SessionMiddleware

from . import config
from .db import Base, Entry, Expense, SessionLocal, Trade, User, engine
from .schemas import Data, EntryIn, ExpenseIn, Login, Signup, TradeIn
from .security import fingerprint, hash_password, verify_password


@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(engine)
    yield


app = FastAPI(title="A2Z", lifespan=lifespan, docs_url="/api/docs" if config.DEV else None,
              redoc_url=None, openapi_url="/api/openapi.json" if config.DEV else None)
app.add_middleware(
    SessionMiddleware,
    secret_key=config.SESSION_SECRET,
    session_cookie="a2z_session",
    max_age=30 * 24 * 3600,
    same_site="strict",
    https_only=not config.DEV,
)


def db():
    with SessionLocal() as session:
        yield session


def current_user(request: Request, s: Session = Depends(db)) -> User:
    user = s.get(User, request.session.get("uid") or 0)
    if user is None or request.session.get("v") != fingerprint(user.password_hash):
        raise HTTPException(401, "Sign in to continue.")
    return user


# ---------- accounts ----------
MAX_FAILURES, WINDOW = 10, 300
_failures: dict[str, list[float]] = {}


def check_throttle(key: str):
    cutoff = time.monotonic() - WINDOW
    for k in list(_failures):
        _failures[k] = [t for t in _failures[k] if t > cutoff]
        if not _failures[k]:
            del _failures[k]
    if len(_failures.get(key, [])) >= MAX_FAILURES:
        raise HTTPException(429, "Too many attempts. Try again in a few minutes.")


def record_failure(key: str):
    _failures.setdefault(key, []).append(time.monotonic())


def start_session(request: Request, user: User):
    request.session.clear()
    request.session.update(uid=user.id, v=fingerprint(user.password_hash))


@app.get("/api/health")
def health():
    return {"ok": True}


@app.post("/api/login", status_code=204)
def login(body: Login, request: Request, s: Session = Depends(db)):
    key = "login:" + body.username
    check_throttle(key)
    user = s.scalar(select(User).where(User.username == body.username))
    if not verify_password(body.password, user.password_hash if user else None):
        record_failure(key)
        raise HTTPException(401, "That username or password isn’t right.")
    start_session(request, user)


@app.post("/api/signup", status_code=204)
def signup(body: Signup, request: Request, s: Session = Depends(db)):
    check_throttle("signup")
    if not hmac.compare_digest(body.code.strip().encode(), config.SIGNUP_CODE.encode()):
        record_failure("signup")
        raise HTTPException(403, "That invite code isn’t right.")
    user = User(username=body.username, password_hash=hash_password(body.password))
    s.add(user)
    try:
        s.commit()
    except IntegrityError:
        raise HTTPException(409, "That username is taken.")
    start_session(request, user)


@app.post("/api/logout", status_code=204)
def logout(request: Request):
    request.session.clear()


# ---------- data ----------
api = APIRouter(prefix="/api")

# The app runs as one process. Holding this across check-and-save stops two
# simultaneous requests from both selling the last unit.
_write = threading.Lock()


def snapshot(s: Session, user: User) -> Data:
    return Data.model_validate({
        "username": user.username,
        "entries": s.scalars(select(Entry).where(Entry.user_id == user.id).order_by(Entry.id)).all(),
        "trades": s.scalars(select(Trade).where(Trade.user_id == user.id).order_by(Trade.id)).all(),
        "expenses": s.scalars(select(Expense).where(Expense.user_id == user.id).order_by(Expense.id)).all(),
    })


def oversold(s: Session, user: User) -> bool:
    """Replay the user's history in order; true if any item ever goes below zero."""
    events = [(e.date, e.seq, e) for e in s.scalars(select(Entry).where(Entry.user_id == user.id))]
    events += [(t.date, t.seq, t) for t in s.scalars(select(Trade).where(Trade.user_id == user.id))]
    held: dict[str, int] = {}
    for _, _, ev in sorted(events, key=lambda x: x[:2]):
        if isinstance(ev, Entry):
            moves = [(ev.item, ev.qty if ev.type == "buy" else -ev.qty)]
        else:
            moves = [(g["name"], -g["qty"]) for g in ev.give] + [(g["name"], g["qty"]) for g in ev.get]
        for name, change in moves:
            key = name.lower()
            held[key] = held.get(key, 0) + change
            if held[key] < 0:
                return True
    return False


def save(s: Session, user: User, row) -> Data:
    with _write:
        row.user_id = user.id
        if not isinstance(row, Expense):
            row.seq = time.time_ns() // 1000
        s.add(row)
        s.flush()
        if not isinstance(row, Expense) and oversold(s, user):
            s.rollback()
            raise HTTPException(409, "That’s more than you held on that date.")
        s.commit()
    return snapshot(s, user)


def remove(s: Session, user: User, model, row_id: int) -> Data:
    with _write:
        row = s.get(model, row_id)
        if row is not None and row.user_id == user.id:
            s.delete(row)
            s.flush()
            if model is not Expense and oversold(s, user):
                s.rollback()
                raise HTTPException(409, "Can’t delete this: a later sale or trade depends on it. Delete that one first.")
            s.commit()
    return snapshot(s, user)


@api.get("/data")
def get_data(user: User = Depends(current_user), s: Session = Depends(db)) -> Data:
    return snapshot(s, user)


@api.post("/entries")
def add_entry(body: EntryIn, user: User = Depends(current_user), s: Session = Depends(db)) -> Data:
    return save(s, user, Entry(**body.model_dump()))


@api.post("/trades")
def add_trade(body: TradeIn, user: User = Depends(current_user), s: Session = Depends(db)) -> Data:
    return save(s, user, Trade(**body.model_dump()))


@api.post("/expenses")
def add_expense(body: ExpenseIn, user: User = Depends(current_user), s: Session = Depends(db)) -> Data:
    return save(s, user, Expense(**body.model_dump()))


@api.delete("/entries/{row_id}")
def delete_entry(row_id: int, user: User = Depends(current_user), s: Session = Depends(db)) -> Data:
    return remove(s, user, Entry, row_id)


@api.delete("/trades/{row_id}")
def delete_trade(row_id: int, user: User = Depends(current_user), s: Session = Depends(db)) -> Data:
    return remove(s, user, Trade, row_id)


@api.delete("/expenses/{row_id}")
def delete_expense(row_id: int, user: User = Depends(current_user), s: Session = Depends(db)) -> Data:
    return remove(s, user, Expense, row_id)


app.include_router(api)

if config.STATIC_DIR.is_dir():
    app.mount("/", StaticFiles(directory=config.STATIC_DIR, html=True), name="web")

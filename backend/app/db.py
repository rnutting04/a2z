import datetime as dt
from decimal import Decimal

from sqlalchemy import JSON, BigInteger, Boolean, Date, ForeignKey, Numeric, String, create_engine
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, sessionmaker

from .config import DATABASE_URL

# Neon closes idle connections, so check each one before using it.
engine = create_engine(
    DATABASE_URL,
    pool_pre_ping=True,
    connect_args={"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {},
)
SessionLocal = sessionmaker(engine, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(primary_key=True)
    username: Mapped[str] = mapped_column(String(40), unique=True)  # lowercase
    password_hash: Mapped[str] = mapped_column(String(200))


class Entry(Base):
    __tablename__ = "entries"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    seq: Mapped[int] = mapped_column(BigInteger)  # save order, shared with trades
    date: Mapped[dt.date] = mapped_column(Date)
    item: Mapped[str] = mapped_column(String(120))
    type: Mapped[str] = mapped_column(String(4))
    qty: Mapped[int]
    price: Mapped[Decimal] = mapped_column(Numeric(12, 2))


class Trade(Base):
    __tablename__ = "trades"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    seq: Mapped[int] = mapped_column(BigInteger)
    date: Mapped[dt.date] = mapped_column(Date)
    partner: Mapped[str] = mapped_column(String(120))
    give: Mapped[list] = mapped_column(JSON)
    get: Mapped[list] = mapped_column(JSON)
    cash_give: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    cash_get: Mapped[Decimal] = mapped_column(Numeric(12, 2))


class Expense(Base):
    __tablename__ = "expenses"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    date: Mapped[dt.date] = mapped_column(Date)
    desc: Mapped[str] = mapped_column("description", String(120))
    category: Mapped[str] = mapped_column(String(40))
    amount: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    deductible: Mapped[bool] = mapped_column(Boolean)

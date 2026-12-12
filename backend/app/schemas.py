import datetime as dt
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field, PlainSerializer, model_validator
from pydantic.alias_generators import to_camel


def _clean(value):
    return " ".join(value.split()) if isinstance(value, str) else value


Name = Annotated[str, BeforeValidator(_clean), Field(min_length=1, max_length=120)]
Qty = Annotated[int, Field(ge=1, le=1_000_000)]
Money = Annotated[
    Decimal,
    Field(ge=0, max_digits=12, decimal_places=2),
    PlainSerializer(float, return_type=float),
]
Category = Literal["Shipping", "Supplies", "Fees", "Events and travel", "Other"]


class Model(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, from_attributes=True)


Username = Annotated[
    str,
    BeforeValidator(lambda v: v.strip().lower() if isinstance(v, str) else v),
    Field(min_length=1, max_length=40),
]


class Login(Model):
    username: Username
    password: str = Field(max_length=200)


class Signup(Model):
    username: Annotated[Username, Field(min_length=3, pattern=r"^[a-z0-9_.-]+$")]
    password: str = Field(min_length=8, max_length=200)
    code: str = Field(max_length=200)


class EntryIn(Model):
    date: dt.date
    item: Name
    type: Literal["buy", "sell"]
    qty: Qty
    price: Money


class EntryOut(EntryIn):
    id: int
    seq: int


class Line(Model):
    name: Name
    qty: Qty


class TradeIn(Model):
    date: dt.date
    partner: Name = "Unnamed partner"
    give: list[Line] = Field(max_length=100)
    get: list[Line] = Field(max_length=100)
    cash_give: Money = Decimal(0)
    cash_get: Money = Decimal(0)

    @model_validator(mode="after")
    def both_sides(self):
        if not self.give and not self.get:
            raise ValueError("A trade needs at least one item.")
        if not self.give and not self.cash_give:
            raise ValueError("Add at least one item or some cash to what you give.")
        if not self.get and not self.cash_get:
            raise ValueError("Add at least one item or some cash to what you get.")
        return self


class TradeOut(Model):
    id: int
    seq: int
    date: dt.date
    partner: str
    give: list[Line]
    get: list[Line]
    cash_give: Money
    cash_get: Money


class ExpenseIn(Model):
    date: dt.date
    desc: Name
    category: Category
    amount: Annotated[Money, Field(gt=0)]
    deductible: bool


class ExpenseOut(ExpenseIn):
    id: int


class Data(Model):
    username: str
    entries: list[EntryOut]
    trades: list[TradeOut]
    expenses: list[ExpenseOut]

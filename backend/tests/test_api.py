import os
import tempfile

os.environ["A2Z_DEV"] = "1"
os.environ["SIGNUP_CODE"] = "test-code-123"
os.environ["DATABASE_URL"] = f"sqlite:///{tempfile.mkdtemp()}/test.db"

import pytest
from fastapi.testclient import TestClient

from app import main
from app.db import Base, engine


@pytest.fixture
def anon():
    Base.metadata.drop_all(engine)
    main._failures.clear()
    with TestClient(main.app) as c:
        yield c


def signup(c, username="ash", password="pikachu-25", code="test-code-123"):
    return c.post("/api/signup", json={"username": username, "password": password, "code": code})


@pytest.fixture
def client(anon):
    assert signup(anon).status_code == 204
    return anon


def entry(**kw):
    return {"date": "2026-01-10", "item": "Fox", "type": "buy", "qty": 2, "price": 10.5, **kw}


def trade(**kw):
    return {"date": "2026-01-11", "partner": "Sam", "give": [{"name": "Fox", "qty": 1}],
            "get": [{"name": "Drake", "qty": 1}], "cashGive": 0, "cashGet": 0, **kw}


def test_everything_needs_sign_in(anon):
    assert anon.get("/api/data").status_code == 401
    for path in ("entries", "trades", "expenses"):
        assert anon.post(f"/api/{path}", json={}).status_code == 401
        assert anon.delete(f"/api/{path}/1").status_code == 401


def test_signup_rules(anon):
    assert signup(anon, code="wrong").status_code == 403
    assert signup(anon, password="short").status_code == 422
    assert signup(anon, username="Ash").status_code == 204
    assert signup(anon, username="ash").status_code == 409
    assert anon.get("/api/data").json()["username"] == "ash"


def test_login_rejects_and_throttles(client):
    good = {"username": " ASH ", "password": "pikachu-25"}
    client.post("/api/logout")
    assert client.post("/api/login", json={"username": "nobody", "password": "x"}).status_code == 401
    assert client.post("/api/login", json=good).status_code == 204
    assert client.get("/api/data").status_code == 200
    for _ in range(main.MAX_FAILURES):
        assert client.post("/api/login", json={**good, "password": "nope"}).status_code == 401
    assert client.post("/api/login", json=good).status_code == 429


def test_accounts_are_separate(client):
    row = client.post("/api/entries", json=entry()).json()["entries"][0]["id"]
    assert signup(client, username="misty").status_code == 204
    assert client.get("/api/data").json()["entries"] == []
    assert client.post("/api/entries", json=entry(type="sell", qty=1)).status_code == 409
    client.delete(f"/api/entries/{row}")
    client.post("/api/login", json={"username": "ash", "password": "pikachu-25"})
    assert len(client.get("/api/data").json()["entries"]) == 1


def test_password_reset_signs_out(client):
    from app.reset_password import reset
    reset("ash", "new-password")
    assert client.get("/api/data").status_code == 401
    assert client.post("/api/login", json={"username": "ash", "password": "new-password"}).status_code == 204


def test_logout(client):
    client.post("/api/logout")
    assert client.get("/api/data").status_code == 401


def test_entry_round_trip(client):
    data = client.post("/api/entries", json=entry(item="  Moonlit   Fox ")).json()
    assert data["entries"][0]["item"] == "Moonlit Fox"
    assert data["entries"][0]["price"] == 10.5
    assert client.get("/api/data").json() == data


def test_cannot_oversell_or_sell_before_buying(client):
    client.post("/api/entries", json=entry())
    assert client.post("/api/entries", json=entry(type="sell", qty=3)).status_code == 409
    assert client.post("/api/entries", json=entry(type="sell", date="2026-01-09")).status_code == 409
    assert client.post("/api/entries", json=entry(type="sell", item="FOX")).status_code == 200
    assert len(client.get("/api/data").json()["entries"]) == 2


def test_sell_on_same_day_as_trade(client):
    client.post("/api/entries", json=entry())
    assert client.post("/api/trades", json=trade()).status_code == 200
    r = client.post("/api/entries", json=entry(item="Drake", type="sell", qty=1, date="2026-01-11"))
    assert r.status_code == 200


def test_trade_rules(client):
    assert client.post("/api/trades", json=trade()).status_code == 409
    assert client.post("/api/trades", json=trade(give=[])).status_code == 422
    assert client.post("/api/trades", json=trade(give=[], cashGive=5)).status_code == 200


def test_delete_blocked_when_history_depends_on_it(client):
    buy = client.post("/api/entries", json=entry()).json()["entries"][0]["id"]
    t = client.post("/api/trades", json=trade()).json()["trades"][0]["id"]
    assert client.delete(f"/api/entries/{buy}").status_code == 409
    assert client.delete(f"/api/trades/{t}").json()["trades"] == []
    assert client.delete(f"/api/entries/{buy}").json()["entries"] == []


def test_expenses(client):
    x = {"date": "2026-01-10", "desc": "Mailers", "category": "Supplies", "amount": 32.4, "deductible": True}
    data = client.post("/api/expenses", json=x).json()
    assert data["expenses"][0] == {**x, "id": 1}
    assert client.post("/api/expenses", json={**x, "amount": 0}).status_code == 422
    assert client.delete("/api/expenses/1").json()["expenses"] == []

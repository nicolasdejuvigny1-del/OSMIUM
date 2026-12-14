from fastapi.testclient import TestClient

from osmium.api import app

client = TestClient(app)


def payload(*operations):
    return {"operations": list(operations)}


BUY = {
    "id": "1", "isin": "FR0000120271", "name": "TotalEnergies", "date": "2026-01-05",
    "side": "buy", "quantity": "10", "unit_price": "100",
    "fees": [{"kind": "brokerage", "mode": "amount", "value": "5"}],
}


def test_compute_returns_decimal_strings():
    response = client.post("/api/compute", json=payload(BUY))
    assert response.status_code == 200
    position = response.json()["positions"][0]
    assert position["name"] == "TotalEnergies"
    assert position["unit_cost"] == "100.5"
    assert position["ledger"][0]["fees_detail"] == {"brokerage": "5"}


def test_compute_reports_business_errors():
    sell = {**BUY, "id": "2", "side": "sell", "quantity": "20", "date": "2026-01-06", "fees": []}
    response = client.post("/api/compute", json=payload(BUY, sell))
    assert response.status_code == 422
    assert response.json()["operation_id"] == "2"


def test_isin_endpoint():
    assert client.get("/api/isin/US0378331005").json()["valid"] is True
    assert client.get("/api/isin/US0378331006").json()["valid"] is False


def test_index_is_served():
    response = client.get("/")
    assert response.status_code == 200
    assert "Osmium" in response.text

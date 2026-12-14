"""FastAPI application: JSON API + static front-end.

Nothing is stored server-side: the browser sends the full list of
operations and receives the computed portfolio.
"""

from __future__ import annotations

from datetime import date
from decimal import Decimal
from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from . import __version__
from .engine import (
    Fee,
    FeeKind,
    FeeMode,
    Operation,
    OsmiumError,
    Side,
    compute_portfolio,
)
from .isin import explain_isin_error, normalize_isin

STATIC_DIR = Path(__file__).parent / "static"

SUPPORTED_CURRENCIES = ["EUR", "USD", "GBP", "CHF", "JPY", "CAD", "SEK", "DKK", "NOK", "HKD"]


# ---------------------------------------------------------------- schemas
class FeeIn(BaseModel):
    kind: FeeKind
    mode: FeeMode = FeeMode.AMOUNT
    value: Decimal = Field(ge=0)


class OperationIn(BaseModel):
    id: str
    isin: str
    name: str = ""
    date: date
    side: Side
    quantity: Decimal
    unit_price: Decimal
    currency: str = "EUR"
    fx_rate: Decimal = Decimal("1")
    fees: list[FeeIn] = []


class ComputeRequest(BaseModel):
    operations: list[OperationIn]


def _num(value: Decimal) -> str:
    """Serialise Decimals as strings to keep full precision on the wire."""
    return format(value, "f")


# ---------------------------------------------------------------- app
app = FastAPI(title="Osmium", version=__version__, docs_url="/api/docs")


@app.get("/api/health")
def health() -> dict:
    return {"status": "ok", "version": __version__}


@app.get("/api/currencies")
def currencies() -> list[str]:
    return SUPPORTED_CURRENCIES


@app.get("/api/isin/{code}")
def check_isin(code: str) -> dict:
    error = explain_isin_error(code)
    return {"isin": normalize_isin(code), "valid": error is None, "error": error}


@app.post("/api/compute")
def compute(request: ComputeRequest):
    operations = []
    for item in request.operations:
        if item.currency not in SUPPORTED_CURRENCIES:
            return JSONResponse(
                status_code=422,
                content={"operation_id": item.id, "message": f"Devise non prise en charge : {item.currency}."},
            )
        operations.append(
            Operation(
                id=item.id,
                isin=item.isin,
                name=item.name,
                trade_date=item.date,
                side=item.side,
                quantity=item.quantity,
                unit_price=item.unit_price,
                currency=item.currency,
                fx_rate=item.fx_rate,
                fees=tuple(Fee(f.kind, f.mode, f.value) for f in item.fees),
            )
        )

    try:
        portfolio = compute_portfolio(operations)
    except OsmiumError as exc:
        return JSONResponse(
            status_code=422,
            content={"operation_id": exc.operation_id, "message": exc.message},
        )

    return {
        "totals": {
            "open_cost_basis": _num(portfolio.open_cost_basis),
            "realized_gain": _num(portfolio.realized_gain),
            "total_fees": _num(portfolio.total_fees),
            "open_positions": portfolio.open_positions,
        },
        "positions": [
            {
                "isin": p.isin,
                "name": p.name,
                "quantity": _num(p.quantity),
                "unit_cost": _num(p.unit_cost),
                "cost_basis": _num(p.cost_basis),
                "realized_gain": _num(p.realized_gain),
                "total_fees": _num(p.total_fees),
                "total_invested": _num(p.total_invested),
                "ledger": [
                    {
                        "id": line.operation.id,
                        "date": line.operation.trade_date.isoformat(),
                        "side": line.operation.side.value,
                        "quantity": _num(line.operation.quantity),
                        "unit_price": _num(line.operation.unit_price),
                        "currency": line.operation.currency,
                        "fx_rate": _num(line.operation.fx_rate),
                        "gross_eur": _num(line.gross_eur),
                        "fees_eur": _num(line.fees_eur),
                        "fees_detail": {k.value: _num(v) for k, v in line.fees_detail.items()},
                        "quantity_after": _num(line.quantity_after),
                        "unit_cost_after": _num(line.unit_cost_after),
                        "realized_gain": None if line.realized_gain is None else _num(line.realized_gain),
                    }
                    for line in p.ledger
                ],
            }
            for p in portfolio.positions
        ],
    }


@app.get("/", include_in_schema=False)
def index() -> FileResponse:
    return FileResponse(STATIC_DIR / "index.html")


app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")

"""Unit cost price (PRU) engine.

Implements the French weighted-average cost method ("prix moyen pondéré
d'acquisition", CGI art. 150-0 D, 3):

* Buy  -> the acquisition cost (gross amount in EUR + acquisition fees) is
          added to the pool, and the unit cost price is recomputed:
              PRU = total cost of shares held / quantity held
* Sell -> the unit cost price does NOT change. The realised gain is:
              (gross proceeds in EUR - disposal fees) - quantity sold x PRU
* When the position is fully sold, the pool resets: the next buy starts
  a new average.

Amounts quoted in a foreign currency are converted with the rate entered
for each operation, expressed as "1 EUR = x units of currency" (the ECB
convention, e.g. 1 EUR = 1.08 USD).

All arithmetic uses Decimal to avoid binary floating-point errors.
"""

from __future__ import annotations

from collections import OrderedDict
from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal
from enum import Enum

from .isin import explain_isin_error, normalize_isin

ZERO = Decimal("0")
HUNDRED = Decimal("100")


class Side(str, Enum):
    BUY = "buy"
    SELL = "sell"


class FeeKind(str, Enum):
    BROKERAGE = "brokerage"           # frais de courtage
    TRANSACTION_TAX = "transaction_tax"  # taxe sur les transactions financières (TTF)
    FX = "fx"                          # frais de change


class FeeMode(str, Enum):
    AMOUNT = "amount"    # fixed amount in EUR
    PERCENT = "percent"  # percentage of the gross amount in EUR


FEE_LABELS_FR = {
    FeeKind.BROKERAGE: "Courtage",
    FeeKind.TRANSACTION_TAX: "Taxe sur les transactions",
    FeeKind.FX: "Frais de change",
}


class OsmiumError(ValueError):
    """Business-rule violation, carrying the id of the faulty operation."""

    def __init__(self, message: str, operation_id: str | None = None) -> None:
        super().__init__(message)
        self.message = message
        self.operation_id = operation_id


@dataclass(frozen=True)
class Fee:
    kind: FeeKind
    mode: FeeMode
    value: Decimal

    def amount_eur(self, gross_eur: Decimal) -> Decimal:
        if self.mode is FeeMode.PERCENT:
            return gross_eur * self.value / HUNDRED
        return self.value


@dataclass(frozen=True)
class Operation:
    id: str
    isin: str
    name: str
    trade_date: date
    side: Side
    quantity: Decimal
    unit_price: Decimal           # in `currency`
    currency: str = "EUR"
    fx_rate: Decimal = Decimal("1")  # 1 EUR = fx_rate units of `currency`
    fees: tuple[Fee, ...] = ()

    @property
    def gross_eur(self) -> Decimal:
        return self.quantity * self.unit_price / self.fx_rate


@dataclass
class LedgerLine:
    """One processed operation, with the position state right after it."""

    operation: Operation
    gross_eur: Decimal
    fees_eur: Decimal
    fees_detail: dict[FeeKind, Decimal]
    quantity_after: Decimal
    unit_cost_after: Decimal
    realized_gain: Decimal | None  # only for sells


@dataclass
class Position:
    isin: str
    name: str
    quantity: Decimal = ZERO
    cost_basis: Decimal = ZERO          # total cost of the shares still held
    realized_gain: Decimal = ZERO
    total_fees: Decimal = ZERO
    total_invested: Decimal = ZERO      # sum of all acquisition costs, fees included
    ledger: list[LedgerLine] = field(default_factory=list)

    @property
    def unit_cost(self) -> Decimal:
        return self.cost_basis / self.quantity if self.quantity else ZERO


@dataclass
class Portfolio:
    positions: list[Position]

    @property
    def open_cost_basis(self) -> Decimal:
        return sum((p.cost_basis for p in self.positions), ZERO)

    @property
    def realized_gain(self) -> Decimal:
        return sum((p.realized_gain for p in self.positions), ZERO)

    @property
    def total_fees(self) -> Decimal:
        return sum((p.total_fees for p in self.positions), ZERO)

    @property
    def open_positions(self) -> int:
        return sum(1 for p in self.positions if p.quantity > 0)


def _validate(op: Operation) -> None:
    isin_error = explain_isin_error(op.isin)
    if isin_error:
        raise OsmiumError(isin_error, op.id)
    if op.quantity <= 0:
        raise OsmiumError("La quantité doit être strictement positive.", op.id)
    if op.unit_price <= 0:
        raise OsmiumError("Le prix unitaire doit être strictement positif.", op.id)
    if op.fx_rate <= 0:
        raise OsmiumError("Le taux de change doit être strictement positif.", op.id)
    if op.currency == "EUR" and op.fx_rate != 1:
        raise OsmiumError("Une opération en euros doit avoir un taux de change de 1.", op.id)
    for fee in op.fees:
        if fee.value < 0:
            raise OsmiumError(f"{FEE_LABELS_FR[fee.kind]} : montant négatif.", op.id)


def compute_portfolio(operations: list[Operation]) -> Portfolio:
    """Process operations chronologically (stable for same-day operations)."""
    positions: "OrderedDict[str, Position]" = OrderedDict()

    for op in sorted(operations, key=lambda o: o.trade_date):
        _validate(op)
        isin = normalize_isin(op.isin)
        position = positions.get(isin)
        if position is None:
            position = Position(isin=isin, name=op.name.strip() or isin)
            positions[isin] = position
        elif op.name.strip():
            position.name = op.name.strip()

        gross = op.gross_eur
        detail: dict[FeeKind, Decimal] = {}
        for fee in op.fees:
            detail[fee.kind] = detail.get(fee.kind, ZERO) + fee.amount_eur(gross)
        fees = sum(detail.values(), ZERO)
        position.total_fees += fees

        realized: Decimal | None = None
        if op.side is Side.BUY:
            cost = gross + fees
            position.cost_basis += cost
            position.total_invested += cost
            position.quantity += op.quantity
        else:
            if op.quantity > position.quantity:
                held = (
                    "aucun titre détenu"
                    if position.quantity == 0
                    else f"{position.quantity.normalize():f} titres détenus"
                )
                raise OsmiumError(f"Vente impossible : {held} au {op.trade_date:%d/%m/%Y}.", op.id)
            unit_cost = position.unit_cost
            released_cost = unit_cost * op.quantity
            realized = (gross - fees) - released_cost
            position.realized_gain += realized
            position.quantity -= op.quantity
            if position.quantity == 0:
                position.cost_basis = ZERO  # full exit: next buy starts a new average
            else:
                position.cost_basis -= released_cost

        position.ledger.append(
            LedgerLine(
                operation=op,
                gross_eur=gross,
                fees_eur=fees,
                fees_detail=detail,
                quantity_after=position.quantity,
                unit_cost_after=position.unit_cost,
                realized_gain=realized,
            )
        )

    return Portfolio(positions=list(positions.values()))

from datetime import date
from decimal import Decimal as D

import pytest

from osmium.engine import (
    Fee,
    FeeKind,
    FeeMode,
    Operation,
    OsmiumError,
    Side,
    compute_portfolio,
)

TOTAL = "FR0000120271"
APPLE = "US0378331005"


def op(id, side, qty, price, day, isin=TOTAL, fees=(), currency="EUR", fx="1"):
    return Operation(
        id=id,
        isin=isin,
        name="",
        trade_date=date(2026, 1, day),
        side=side,
        quantity=D(str(qty)),
        unit_price=D(str(price)),
        currency=currency,
        fx_rate=D(fx),
        fees=tuple(fees),
    )


def brokerage(value, mode=FeeMode.AMOUNT, kind=FeeKind.BROKERAGE):
    return Fee(kind, mode, D(str(value)))


def test_weighted_average_includes_acquisition_fees():
    p = compute_portfolio([
        op("a", Side.BUY, 10, 100, 1, fees=[brokerage(5)]),
        op("b", Side.BUY, 10, 120, 2, fees=[brokerage(5)]),
    ]).positions[0]
    assert p.quantity == 20
    assert p.unit_cost == D("110.5")
    assert p.cost_basis == D("2210")


def test_sale_keeps_unit_cost_and_books_net_gain():
    p = compute_portfolio([
        op("a", Side.BUY, 10, 100, 1, fees=[brokerage(5)]),
        op("b", Side.BUY, 10, 120, 2, fees=[brokerage(5)]),
        op("c", Side.SELL, 5, 130, 3, fees=[brokerage(3)]),
    ]).positions[0]
    assert p.quantity == 15
    assert p.unit_cost == D("110.5")
    # 5 x 130 - 3 - 5 x 110.50
    assert p.realized_gain == D("94.5")


def test_official_bofip_example():
    """BOI-RPPM-PVBMI-20-10-20-40: 100 @ 95, 200 @ 105, 100 @ 107, sell 150 @ 110."""
    p = compute_portfolio([
        op("a", Side.BUY, 100, 95, 1),
        op("b", Side.BUY, 200, 105, 2),
        op("c", Side.BUY, 100, 107, 3),
        op("d", Side.SELL, 150, 110, 4),
    ]).positions[0]
    assert p.unit_cost == D("103")
    assert p.realized_gain == D("1050")
    assert p.quantity == 250


def test_full_exit_resets_the_average():
    p = compute_portfolio([
        op("a", Side.BUY, 10, 100, 1),
        op("b", Side.SELL, 10, 90, 2),
        op("c", Side.BUY, 4, 50, 3),
    ]).positions[0]
    assert p.realized_gain == D("-100")
    assert p.unit_cost == D("50")


def test_percentage_fees_and_transaction_tax():
    p = compute_portfolio([
        op("a", Side.BUY, 100, 50, 1, fees=[
            brokerage("0.5", FeeMode.PERCENT),
            brokerage("0.4", FeeMode.PERCENT, FeeKind.TRANSACTION_TAX),
        ]),
    ]).positions[0]
    # 5,000 + 25 + 20
    assert p.cost_basis == D("5045")
    assert p.total_fees == D("45")
    assert p.unit_cost == D("50.45")


def test_foreign_currency_is_converted_at_operation_rate():
    p = compute_portfolio([
        op("a", Side.BUY, 10, 216, 1, isin=APPLE, currency="USD", fx="1.08",
           fees=[brokerage(2), brokerage("0.25", FeeMode.PERCENT, FeeKind.FX)]),
    ]).positions[0]
    # 2,160 USD / 1.08 = 2,000 EUR ; FX fee 0.25 % = 5 EUR ; brokerage 2 EUR
    assert p.cost_basis == D("2007")
    assert p.unit_cost == D("200.7")


def test_operations_are_sorted_by_date():
    p = compute_portfolio([
        op("sell", Side.SELL, 5, 130, 3),
        op("buy", Side.BUY, 10, 100, 1),
    ]).positions[0]
    assert p.quantity == 5
    assert [line.operation.id for line in p.ledger] == ["buy", "sell"]


def test_positions_are_separated_by_isin():
    portfolio = compute_portfolio([
        op("a", Side.BUY, 10, 100, 1),
        op("b", Side.BUY, 1, 200, 1, isin=APPLE),
    ])
    assert len(portfolio.positions) == 2
    assert portfolio.open_cost_basis == D("1200")


def test_overselling_is_rejected_with_operation_id():
    with pytest.raises(OsmiumError) as err:
        compute_portfolio([
            op("a", Side.BUY, 10, 100, 1),
            op("b", Side.SELL, 11, 100, 2),
        ])
    assert err.value.operation_id == "b"
    assert "10 titres détenus" in err.value.message


@pytest.mark.parametrize("field, value", [("quantity", "0"), ("unit_price", "-1"), ("fx_rate", "0")])
def test_non_positive_inputs_are_rejected(field, value):
    kwargs = dict(id="a", isin=TOTAL, name="", trade_date=date(2026, 1, 1), side=Side.BUY,
                  quantity=D("1"), unit_price=D("1"), currency="USD", fx_rate=D("1"))
    kwargs[field] = D(value)
    with pytest.raises(OsmiumError):
        compute_portfolio([Operation(**kwargs)])


def test_invalid_isin_is_rejected():
    with pytest.raises(OsmiumError, match="chiffre de contrôle"):
        compute_portfolio([op("a", Side.BUY, 1, 1, 1, isin="FR0000120272")])

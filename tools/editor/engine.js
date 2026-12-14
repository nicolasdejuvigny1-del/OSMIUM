// JavaScript port of osmium/engine.py, used only by the standalone editor so
// the page works without the Python server. Same rules, same output shape.
// The Python engine (Decimal arithmetic) remains the reference implementation.
(function () {
  const EPS = 1e-9;
  const str = (n) => String(Math.round(n * 1e10) / 1e10);
  const frDate = (iso) => iso.split("-").reverse().join("/");

  function osmiumEngine(operations) {
    const ops = operations
      .map((op, index) => ({ ...op, index }))
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.index - b.index));
    const positions = new Map();

    for (const op of ops) {
      const qty = Number(op.quantity);
      const price = Number(op.unit_price);
      const fx = Number(op.fx_rate) || 1;
      let p = positions.get(op.isin);
      if (!p) {
        p = { isin: op.isin, name: op.name || op.isin, quantity: 0, basis: 0, realized: 0, fees: 0, invested: 0, ledger: [] };
        positions.set(op.isin, p);
      } else if (op.name) {
        p.name = op.name;
      }

      const gross = (qty * price) / fx;
      const detail = {};
      for (const fee of op.fees || []) {
        const v = Number(fee.value);
        detail[fee.kind] = (detail[fee.kind] || 0) + (fee.mode === "percent" ? (gross * v) / 100 : v);
      }
      const fees = Object.values(detail).reduce((a, b) => a + b, 0);
      p.fees += fees;

      let realized = null;
      if (op.side === "buy") {
        p.basis += gross + fees;
        p.invested += gross + fees;
        p.quantity += qty;
      } else {
        if (qty > p.quantity + EPS) {
          const held = p.quantity < EPS ? "aucun titre détenu" : `${str(p.quantity)} titres détenus`;
          throw new Error(`Vente impossible : ${held} au ${frDate(op.date)}.`);
        }
        const unit = p.quantity ? p.basis / p.quantity : 0;
        realized = gross - fees - unit * qty;
        p.realized += realized;
        p.quantity -= qty;
        if (p.quantity < EPS) { p.quantity = 0; p.basis = 0; } else { p.basis -= unit * qty; }
      }

      p.ledger.push({
        id: op.id, date: op.date, side: op.side, quantity: str(qty), unit_price: str(price),
        currency: op.currency, fx_rate: str(fx), gross_eur: str(gross), fees_eur: str(fees),
        fees_detail: Object.fromEntries(Object.entries(detail).map(([k, v]) => [k, str(v)])),
        quantity_after: str(p.quantity), unit_cost_after: str(p.quantity ? p.basis / p.quantity : 0),
        realized_gain: realized === null ? null : str(realized),
      });
    }

    const list = [...positions.values()];
    return {
      totals: {
        open_cost_basis: str(list.reduce((s, p) => s + p.basis, 0)),
        realized_gain: str(list.reduce((s, p) => s + p.realized, 0)),
        total_fees: str(list.reduce((s, p) => s + p.fees, 0)),
        open_positions: list.filter((p) => p.quantity > 0).length,
      },
      positions: list.map((p) => ({
        isin: p.isin, name: p.name, quantity: str(p.quantity),
        unit_cost: str(p.quantity ? p.basis / p.quantity : 0), cost_basis: str(p.basis),
        realized_gain: str(p.realized), total_fees: str(p.fees), total_invested: str(p.invested), ledger: p.ledger,
      })),
    };
  }

  globalThis.OSMIUM_ENGINE = osmiumEngine;
  globalThis.OSMIUM_DEMO = [
    { id: "d1", isin: "FR0000120271", name: "TotalEnergies", date: "2026-01-06", side: "buy", quantity: "10", unit_price: "100", currency: "EUR", fx_rate: "1",
      fees: [{ kind: "brokerage", mode: "amount", value: "5" }, { kind: "transaction_tax", mode: "percent", value: "0.4" }] },
    { id: "d2", isin: "FR0000120271", name: "", date: "2026-03-12", side: "buy", quantity: "10", unit_price: "120", currency: "EUR", fx_rate: "1",
      fees: [{ kind: "brokerage", mode: "amount", value: "5" }, { kind: "transaction_tax", mode: "percent", value: "0.4" }] },
    { id: "d3", isin: "FR0000120271", name: "", date: "2026-06-20", side: "sell", quantity: "5", unit_price: "130", currency: "EUR", fx_rate: "1",
      fees: [{ kind: "brokerage", mode: "amount", value: "3" }] },
    { id: "d4", isin: "US0378331005", name: "Apple", date: "2026-02-15", side: "buy", quantity: "8", unit_price: "216.40", currency: "USD", fx_rate: "1.08",
      fees: [{ kind: "brokerage", mode: "amount", value: "2" }, { kind: "fx", mode: "percent", value: "0.25" }] },
  ];
})();

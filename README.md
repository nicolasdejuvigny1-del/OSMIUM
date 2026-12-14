# Osmium

**A unit cost price (PRU) calculator for equity portfolios, built around French tax rules.**

Osmium tracks buys and sells per ISIN and computes the *prix de revient unitaire* (PRU) using the
weighted-average cost method that French tax law requires for listed shares, with brokerage fees,
the French financial transaction tax and foreign-exchange costs handled properly.

The calculation engine is plain, fully tested Python. A minimalist black-and-grey web
interface with marble textures, in French, runs locally in your browser.

**Live demo:** https://nicolasdejuvigny1-del.github.io/OSMIUM/ (runs in the browser, nothing to install)

![Osmium screenshot](docs/screenshot.png)

---

## Features

- **Weighted-average cost (PMP)**: the method required by article 150-0 D, 3 of the French
  General Tax Code (CGI) for fungible securities.
- **Buys and partial sells**: realised gain on each sale; the PRU stays unchanged after a sale,
  and the average resets after a full exit.
- **Fees, entered in € or %** for each operation:
  - brokerage fees,
  - French financial transaction tax (*taxe sur les transactions financières*, buys only),
  - foreign-exchange fees (foreign-currency operations only).
- **Multi-currency**: the price is entered in the quote currency (USD, GBP, CHF, …) with the
  exchange rate of the day (`1 EUR = x`), and every amount is converted to euros at the rate of
  its own operation.
- **ISIN validation** (ISO 6166 format and Luhn check digit), live in the form and enforced by
  the API.
- **French formats** throughout the UI: `1 234,56 €`, decimal comma, `DD/MM/YYYY` dates.
- **Exact arithmetic**: `Decimal` everywhere, and numbers travel as strings in the JSON API.
- **Private by design**: nothing is stored on disk or sent anywhere. Data lives in the browser
  tab and disappears when you close it.

## How the PRU is computed

| Event | Effect |
|---|---|
| Buy | `cost basis += quantity × price / fx + fees` → `PRU = cost basis / quantity held` |
| Sell | `realised gain = (quantity × price / fx − fees) − quantity × PRU` — the PRU is **unchanged** |
| Full exit | The cost basis resets; the next buy starts a new average |

Acquisition fees are added to the acquisition cost, and disposal fees are deducted from the sale
proceeds. Operations are processed in date order, and operations on the same day keep their
entry order.

**Worked example**

| Date | Operation | Gross | Fees | PRU after | Realised gain |
|---|---|---|---|---|---|
| 06/01 | Buy 10 @ 100,00 € | 1 000,00 € | 5,00 € | 100,50 € | — |
| 12/03 | Buy 10 @ 120,00 € | 1 200,00 € | 5,00 € | 110,50 € | — |
| 20/06 | Sell 5 @ 130,00 € | 650,00 € | 3,00 € | 110,50 € | **+94,50 €** |

The test suite also reproduces the official worked example of the French tax administration
(BOFiP, `BOI-RPPM-PVBMI-20-10-20-40`): PRU of 103 € and a gain of 1 050 €.

## Getting started

Requires Python 3.10 or later.

```bash
git clone https://github.com/nicolasdejuvigny1-del/OSMIUM.git
cd OSMIUM
python3 -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
python -m osmium
```

Your browser opens at <http://127.0.0.1:8000>. Options: `--port 8080`, `--no-browser`.

Interactive API documentation is available at <http://127.0.0.1:8000/api/docs>.

## Customising the look

Open `editor/osmium-editor.html` in any browser. It needs no server: the file holds the interface,
a JavaScript port of the engine and demo data. A settings drawer adjusts the background, the
colours, the fonts and sizes, the layout and the button, live.

- **theme.css**: exports only the values you changed. Save the file as
  `osmium/static/theme.css` and the Python app picks it up.
- **Télécharger la page**: saves a standalone copy of the editor with your settings built in.

The current theme is stored in `tools/editor/theme.json`. After changing it, or the app's HTML,
CSS or JS, run `python tools/build_editor.py` to rebuild `editor/osmium-editor.html` and the
online demo `docs/index.html` (served by GitHub Pages).

## Running the tests

```bash
pip install -r requirements-dev.txt
pytest
```

## Project structure

```
osmium/
├── osmium/
│   ├── engine.py      # PMP engine: positions, fees, FX, realised gains (pure Python)
│   ├── isin.py        # ISO 6166 validation with Luhn check digit
│   ├── api.py         # FastAPI app: /api/compute, /api/isin/{code}, static files
│   ├── __main__.py    # `python -m osmium` launcher
│   └── static/        # index.html, styles.css, theme.css, app.js, background images
├── editor/            # osmium-editor.html: standalone theme editor (generated)
├── tools/             # build_editor.py, theme.json, editor sources (JS engine port, drawer)
├── tests/             # engine, ISIN and API tests (pytest)
└── docs/              # index.html (GitHub Pages demo) and screenshot
```

**Design choices.** The engine has no web dependency and can be reused as a library. The browser
holds the operations and sends the whole list to `/api/compute` on each change, so the Python
engine is the single source of truth for every figure. The form preview is only an estimate.

### Using the engine as a library

```python
from datetime import date
from decimal import Decimal as D
from osmium.engine import Operation, Fee, FeeKind, FeeMode, Side, compute_portfolio

ops = [
    Operation("1", "FR0000120271", "TotalEnergies", date(2026, 1, 6), Side.BUY, D("10"), D("100"),
              fees=(Fee(FeeKind.BROKERAGE, FeeMode.AMOUNT, D("5")),)),
    Operation("2", "FR0000120271", "", date(2026, 6, 20), Side.SELL, D("5"), D("130")),
]
position = compute_portfolio(ops).positions[0]
print(position.unit_cost, position.realized_gain)   # 100.5  147.5
```

## Scope and limitations

- Designed for securities held in a French ordinary securities account (*compte-titres
  ordinaire*). In a PEA, the PRU is informational only, because tax applies to the whole plan on
  withdrawal.
- Not handled yet: stock splits and reverse splits, free share allocations, dividends,
  subscription rights.
- The financial transaction tax rate is entered by the user. It was 0.4 % from 1 April 2025
  (French Finance Act 2025, art. 98) and only applies to certain French companies with a market
  capitalisation above €1bn. Always check the current rate and scope.
- Osmium is an informational tool and does not constitute tax advice.

## Roadmap

- [ ] Stock splits and reverse splits
- [ ] FIFO method as an option (for non-French tax contexts)
- [ ] CSV import and export
- [ ] Unrealised gains with live quotes

## License

[MIT](LICENSE)

// Osmium front-end. Operations live in memory only; every change is sent
// to the Python engine (/api/compute), which is the single source of truth.

const $ = (selector) => document.querySelector(selector);

// ------------------------------------------------------------ French formats
const LOCALE = "fr-FR";
const eur = new Intl.NumberFormat(LOCALE, { style: "currency", currency: "EUR" });
const eurSigned = new Intl.NumberFormat(LOCALE, { style: "currency", currency: "EUR", signDisplay: "exceptZero" });
const eurPrecise = new Intl.NumberFormat(LOCALE, {
  style: "currency", currency: "EUR", minimumFractionDigits: 2, maximumFractionDigits: 4,
});
const quantityFmt = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 6 });
const moneyIn = (currency) => new Intl.NumberFormat(LOCALE, {
  style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 4,
});

const SYMBOLS = { EUR: "€", USD: "$", GBP: "£", CHF: "CHF", JPY: "¥", CAD: "$ CA", SEK: "kr", DKK: "kr", NOK: "kr", HKD: "$ HK" };

/** Parse a French-formatted number ("1 234,56", "0,4") into a canonical string ("1234.56"). */
function parseFrNumber(raw) {
  let s = String(raw ?? "").trim().replace(/[\s\u00a0\u202f]/g, "");
  if (!s) return null;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  return /^\d+(\.\d+)?$/.test(s) ? s : NaN;
}

/** Parse "JJ/MM/AAAA" into an ISO date string, or null if invalid. */
function parseFrDate(raw) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(raw.trim());
  if (!m) return null;
  const [, dd, mm, yyyy] = m;
  const d = new Date(Date.UTC(+yyyy, +mm - 1, +dd));
  const valid = d.getUTCFullYear() === +yyyy && d.getUTCMonth() === +mm - 1 && d.getUTCDate() === +dd;
  return valid ? `${yyyy}-${mm}-${dd}` : null;
}

const isoToFr = (iso) => iso.split("-").reverse().join("/");

function todayFr() {
  const d = new Date();
  return [d.getDate(), d.getMonth() + 1].map((n) => String(n).padStart(2, "0")).join("/") + "/" + d.getFullYear();
}

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// ------------------------------------------------------------ ISIN (mirror of osmium/isin.py)
function isinError(raw) {
  const code = raw.replace(/\s+/g, "").toUpperCase();
  if (!code) return "ISIN manquant.";
  if (code.length !== 12) return "ISIN : 12 caractères attendus.";
  if (!/^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(code)) return "ISIN invalide.";
  const digits = [...code.slice(0, 11)].map((ch) => parseInt(ch, 36)).join("");
  let total = 0;
  [...digits].reverse().forEach((ch, i) => {
    let d = Number(ch);
    if (i % 2 === 0) { d *= 2; if (d > 9) d -= 9; }
    total += d;
  });
  if ((10 - (total % 10)) % 10 !== Number(code[11])) return "ISIN invalide.";
  return null;
}

// ------------------------------------------------------------ state
const state = {
  operations: [],
  portfolio: null,
  openRows: new Set(),
};

const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);

// ------------------------------------------------------------ elements
const form = $("#op-form");
const el = {
  isin: $("#isin"), isinState: $("#isin-state"), name: $("#name"), date: $("#date"),
  currency: $("#currency"), quantity: $("#quantity"), price: $("#price"), priceSuffix: $("#price-suffix"),
  fxField: $("#fx-field"), fx: $("#fx"), fxCurrency: $("#fx-currency"),
  taxRow: $("#fee-tax-row"), fxFeeRow: $("#fee-fx-row"),
  pvTotal: $("#pv-total"),
  error: $("#form-error"), submit: $("#submit"), reset: $("#reset"),
  empty: $("#empty"), table: $("#positions"), tbody: $("#positions-body"),
  stBasis: $("#st-basis"), stGain: $("#st-gain"), stFees: $("#st-fees"),
};

const side = () => form.querySelector("input[name=side]:checked").value;
const isForeign = () => el.currency.value !== "EUR";

// ------------------------------------------------------------ form behaviour
function syncFormToContext() {
  const selling = side() === "sell";
  el.taxRow.hidden = selling;

  const foreign = isForeign();
  el.fxField.hidden = !foreign;
  el.fxFeeRow.hidden = !foreign;
  el.fxCurrency.textContent = el.currency.value;
  el.priceSuffix.textContent = SYMBOLS[el.currency.value] ?? el.currency.value;
  updatePreview();
}

function readFees() {
  const fees = [];
  for (const row of form.querySelectorAll(".fee")) {
    if (row.hidden) continue;
    const input = row.querySelector("input");
    const value = parseFrNumber(input.value);
    if (value === null) continue;
    const mode = row.querySelector(".unit-toggle .on").dataset.mode;
    fees.push({ kind: row.dataset.kind, mode, value, input });
  }
  return fees;
}

/** Display-only estimate; the authoritative figures come from the Python engine. */
function updatePreview() {
  const qty = Number(parseFrNumber(el.quantity.value));
  const price = Number(parseFrNumber(el.price.value));
  const fx = isForeign() ? Number(parseFrNumber(el.fx.value)) : 1;
  if (!(qty > 0 && price > 0 && fx > 0)) {
    el.pvTotal.textContent = "—";
    return;
  }
  const gross = (qty * price) / fx;
  const fees = readFees().reduce((sum, f) => {
    const v = Number(f.value);
    return Number.isFinite(v) ? sum + (f.mode === "percent" ? (gross * v) / 100 : v) : sum;
  }, 0);
  el.pvTotal.textContent = eur.format(side() === "sell" ? gross - fees : gross + fees);
}

function checkIsinField() {
  const value = el.isin.value.trim();
  if (!value) { el.isinState.textContent = ""; el.isinState.className = "isin-state"; el.isin.classList.remove("invalid"); return; }
  const error = isinError(value);
  el.isinState.textContent = error ? "✕" : "✓";
  el.isinState.className = `isin-state ${error ? "ko" : "ok"}`;
  el.isinState.title = error ?? "";
  el.isin.classList.toggle("invalid", Boolean(error) && value.replace(/\s/g, "").length >= 12);

  // Reuse the name of a position already in the portfolio.
  if (!error && !el.name.value.trim() && state.portfolio) {
    const code = value.replace(/\s+/g, "").toUpperCase();
    const known = state.portfolio.positions.find((p) => p.isin === code);
    if (known && known.name !== known.isin) el.name.value = known.name;
  }
}

function maskDate(event) {
  const digits = event.target.value.replace(/\D/g, "").slice(0, 8);
  const parts = [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)].filter(Boolean);
  event.target.value = parts.join("/");
}

function showError(message) {
  el.error.textContent = message;
  el.error.hidden = !message;
}

function buildOperation() {
  const isin = el.isin.value.replace(/\s+/g, "").toUpperCase();
  const isinMsg = isinError(isin);
  if (isinMsg) return { error: isinMsg, focus: el.isin };

  const date = parseFrDate(el.date.value);
  if (!date) return { error: "Date invalide (JJ/MM/AAAA).", focus: el.date };

  const quantity = parseFrNumber(el.quantity.value);
  if (!quantity || Number.isNaN(quantity) || Number(quantity) <= 0) return { error: "Quantité invalide.", focus: el.quantity };

  const unitPrice = parseFrNumber(el.price.value);
  if (!unitPrice || Number.isNaN(unitPrice) || Number(unitPrice) <= 0) return { error: "Prix invalide.", focus: el.price };

  let fxRate = "1";
  if (isForeign()) {
    fxRate = parseFrNumber(el.fx.value);
    if (!fxRate || Number.isNaN(fxRate) || Number(fxRate) <= 0) {
      return { error: "Taux de change manquant.", focus: el.fx };
    }
  }

  const fees = [];
  for (const fee of readFees()) {
    if (Number.isNaN(fee.value)) return { error: "Frais invalides.", focus: fee.input };
    if (Number(fee.value) > 0) fees.push({ kind: fee.kind, mode: fee.mode, value: fee.value });
  }

  return {
    operation: {
      id: newId(), isin, name: el.name.value.trim(), date, side: side(),
      quantity, unit_price: unitPrice, currency: el.currency.value, fx_rate: fxRate, fees,
    },
  };
}

// ------------------------------------------------------------ API
async function compute(operations) {
  // Standalone mode (editor/osmium-editor.html): a JavaScript port of the engine is injected.
  if (globalThis.OSMIUM_ENGINE) return globalThis.OSMIUM_ENGINE(operations);
  const response = await fetch("/api/compute", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ operations }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = body.message
      ?? (Array.isArray(body.detail) ? "Saisie invalide." : "Erreur serveur.");
    throw new Error(message);
  }
  return body;
}

async function commit(operations) {
  const portfolio = await compute(operations);
  state.operations = operations;
  state.portfolio = portfolio;
  render();
}

// ------------------------------------------------------------ rendering
function signedClass(value) {
  const n = Number(value);
  return n < 0 ? "neg" : "";
}

function ledgerRows(position) {
  return position.ledger.map((line) => {
    const gain = line.realized_gain === null
      ? '<span class="muted">—</span>'
      : `<span class="${signedClass(line.realized_gain)}">${eurSigned.format(line.realized_gain)}</span>`;
    return `
      <tr>
        <td>${isoToFr(line.date)}</td>
        <td>${line.side === "buy" ? "Achat" : "Vente"}</td>
        <td class="num">${quantityFmt.format(line.quantity)}</td>
        <td class="num">${moneyIn(line.currency).format(line.unit_price)}</td>
        <td class="num">${eur.format(line.fees_eur)}</td>
        <td class="num">${Number(line.quantity_after) > 0 ? eurPrecise.format(line.unit_cost_after) : '<span class="muted">—</span>'}</td>
        <td class="num">${gain}</td>
        <td class="num"><button class="del" data-delete="${line.id}" aria-label="Supprimer">×</button></td>
      </tr>`;
  }).join("");
}

function render() {
  const { portfolio } = state;
  const positions = portfolio?.positions ?? [];
  const t = portfolio?.totals;

  el.stBasis.textContent = eur.format(t?.open_cost_basis ?? 0);
  el.stGain.textContent = eurSigned.format(t?.realized_gain ?? 0);
  el.stGain.className = signedClass(t?.realized_gain ?? 0);
  el.stFees.textContent = eur.format(t?.total_fees ?? 0);

  el.empty.hidden = positions.length > 0;
  el.table.hidden = positions.length === 0;
  el.reset.hidden = positions.length === 0;

  el.tbody.innerHTML = positions.map((p) => {
    const open = state.openRows.has(p.isin);
    const closed = Number(p.quantity) === 0;
    return `
      <tr class="position${closed ? " closed" : ""}" data-isin="${p.isin}" tabindex="0" aria-expanded="${open}">
        <td><span class="pos-name">${escapeHtml(p.name)}</span>${p.name !== p.isin ? `<span class="pos-isin">${p.isin}</span>` : ""}</td>
        <td class="num">${quantityFmt.format(p.quantity)}</td>
        <td class="num">${closed ? "—" : eurPrecise.format(p.unit_cost)}</td>
        <td class="num">${eur.format(p.cost_basis)}</td>
        <td class="num ${signedClass(p.realized_gain)}">${eurSigned.format(p.realized_gain)}</td>
      </tr>
      ${open ? `
      <tr class="ledger"><td colspan="5"><div class="ledger-scroll">
        <table class="ledger-table">
          <thead><tr>
            <th>Date</th><th>Sens</th><th class="num">Qté</th><th class="num">Prix</th>
            <th class="num">Frais</th><th class="num">PRU</th><th class="num">Plus-value</th><th></th>
          </tr></thead>
          <tbody>${ledgerRows(p)}</tbody>
        </table>
      </div></td></tr>` : ""}`;
  }).join("");
}

// ------------------------------------------------------------ events
async function onSubmit(event) {
  event.preventDefault();
  showError("");
  const { operation, error, focus } = buildOperation();
  if (error) { showError(error); focus?.focus(); return; }

  el.submit.disabled = true;
  try {
    await commit([...state.operations, operation]);
    state.openRows.add(operation.isin);
    render();
    // Keep ISIN, name, date and currency for quick successive entries.
    [el.quantity, el.price, ...form.querySelectorAll(".fee input")].forEach((input) => { input.value = ""; });
    updatePreview();
    el.quantity.focus();
  } catch (err) {
    showError(err.message);
  } finally {
    el.submit.disabled = false;
  }
}

async function onTableClick(event) {
  const del = event.target.closest("[data-delete]");
  if (del) {
    event.stopPropagation();
    const remaining = state.operations.filter((op) => op.id !== del.dataset.delete);
    try {
      await commit(remaining);
      showError("");
    } catch (err) {
      showError(err.message);
    }
    return;
  }
  const row = event.target.closest("tr.position");
  if (!row) return;
  const { isin } = row.dataset;
  state.openRows.has(isin) ? state.openRows.delete(isin) : state.openRows.add(isin);
  render();
}

let resetTimer;
function onReset() {
  if (!el.reset.classList.contains("armed")) {
    el.reset.classList.add("armed");
    el.reset.textContent = "Confirmer";
    resetTimer = setTimeout(() => { el.reset.classList.remove("armed"); el.reset.textContent = "Effacer"; }, 3000);
    return;
  }
  clearTimeout(resetTimer);
  el.reset.classList.remove("armed");
  el.reset.textContent = "Effacer";
  state.operations = [];
  state.portfolio = null;
  state.openRows.clear();
  showError("");
  render();
}

async function init() {
  const fallback = ["EUR", "USD", "GBP", "CHF", "JPY", "CAD", "SEK", "DKK", "NOK", "HKD"];
  const currencies = globalThis.OSMIUM_ENGINE
    ? fallback
    : await fetch("/api/currencies").then((r) => r.json()).catch(() => fallback);
  el.currency.innerHTML = currencies.map((c) => `<option value="${c}">${c}</option>`).join("");
  el.date.value = todayFr();

  form.addEventListener("submit", onSubmit);
  form.addEventListener("input", updatePreview);
  form.querySelectorAll("input[name=side]").forEach((r) => r.addEventListener("change", syncFormToContext));
  el.currency.addEventListener("change", syncFormToContext);
  el.isin.addEventListener("input", checkIsinField);
  el.date.addEventListener("input", maskDate);

  form.querySelectorAll(".unit-toggle").forEach((group) => {
    group.addEventListener("click", (event) => {
      const button = event.target.closest("button");
      if (!button) return;
      group.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b === button));
      updatePreview();
    });
  });

  el.tbody.addEventListener("click", onTableClick);
  el.tbody.addEventListener("keydown", (event) => {
    if ((event.key === "Enter" || event.key === " ") && event.target.matches("tr.position")) {
      event.preventDefault();
      event.target.click();
    }
  });
  el.reset.addEventListener("click", onReset);

  syncFormToContext();
  render();

  // Optional demo data (used by the editor so the table can be styled).
  if (Array.isArray(globalThis.OSMIUM_DEMO)) {
    await commit(globalThis.OSMIUM_DEMO);
    state.openRows.add(globalThis.OSMIUM_DEMO[0].isin);
    render();
  }
}

init();

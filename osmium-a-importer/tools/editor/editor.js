// Osmium theme editor: a settings drawer that drives the CSS variables of
// styles.css live, and exports them as theme.css or as a standalone page.
(function () {
  // Snapshot of the untouched page, used by "Télécharger la page".
  const PRISTINE = "<!DOCTYPE html>\n" + document.documentElement.outerHTML;

  const IMAGES = globalThis.OSMIUM_IMAGES || {};
  const REPO_IMAGES = { rock: 'url("/static/rock.jpg")', marble: 'url("/static/marble.jpg")' };

  const SYSTEM_STACK = '"Inter", "SF Pro Text", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", sans-serif';
  const FONTS = {
    "Système": { stack: SYSTEM_STACK },
    "Inter": { google: "Inter:wght@100..900", stack: '"Inter", sans-serif' },
    "Manrope": { google: "Manrope:wght@200..800", stack: '"Manrope", sans-serif' },
    "DM Sans": { google: "DM+Sans:wght@100..1000", stack: '"DM Sans", sans-serif' },
    "Space Grotesk": { google: "Space+Grotesk:wght@300..700", stack: '"Space Grotesk", sans-serif' },
    "IBM Plex Sans": { google: "IBM+Plex+Sans:wght@100;200;300;400;500;600;700", stack: '"IBM Plex Sans", sans-serif' },
    "Syne": { google: "Syne:wght@400..800", stack: '"Syne", sans-serif' },
    "Cormorant Garamond": { google: "Cormorant+Garamond:wght@300;400;500;600;700", stack: '"Cormorant Garamond", serif' },
    "Playfair Display": { google: "Playfair+Display:wght@400..900", stack: '"Playfair Display", serif' },
    "EB Garamond": { google: "EB+Garamond:wght@400..800", stack: '"EB Garamond", serif' },
    "JetBrains Mono": { google: "JetBrains+Mono:wght@100..800", stack: '"JetBrains Mono", monospace' },
    "Helvetica": { stack: '"Helvetica Neue", Helvetica, Arial, sans-serif' },
    "Georgia": { stack: "Georgia, serif" },
    "Times": { stack: '"Times New Roman", Times, serif' },
  };

  const DEFAULTS = {
    bgImage: "rock", bgFit: "cover", bgTile: 400, bgPosition: "center", bgBlur: 0,
    bgBrightness: 1, bgContrast: 1, bgGrayscale: 1, overlayTop: 0.35, overlayBottom: 0.85,
    black: "#050505", text: "#ececec", grey: "#9a9a9a", dim: "#5f5f5f", accent: "#d9d9d9", accentText: "#050505",
    panelColor: "#080808", panelAlpha: 0.78, panelBlur: 10, lineAlpha: 0.09,
    font: "Système", fontSize: 14, titleText: "Osmium", titleSize: 15, titleWeight: 400, titleSpacing: 0.6,
    titleCase: "uppercase", labelSize: 11, labelSpacing: 0.08, labelCase: "uppercase", statSize: 24, statWeight: 300,
    maxWidth: 1180, formWidth: 340, gap: 20, pageTop: 48, panelPadding: 22, inputHeight: 38, radius: 2, borderWidth: 1,
    buttonLabel: "Ajouter", buttonImage: "marble", buttonColor: "#d9d9d9", buttonText: "#111111",
    buttonHeight: 42, buttonTexture: 420, buttonSpacing: 0.2,
  };

  const CASES = { uppercase: "Majuscules", none: "Normal", capitalize: "Capitales initiales", lowercase: "Minuscules" };
  const IMAGE_CHOICES = { rock: "Roche", marble: "Marbre", none: "Aucune", custom: "Personnalisée" };

  const SCHEMA = [
    ["Fond", [
      ["bgImage", "Image", "image"],
      ["bgFit", "Ajustement", "select", { cover: "Couvrir", contain: "Contenir", tile: "Mosaïque" }],
      ["bgTile", "Taille mosaïque", "range", [100, 1400, 10, "px"]],
      ["bgPosition", "Position", "select", { center: "Centre", top: "Haut", bottom: "Bas", left: "Gauche", right: "Droite" }],
      ["bgBlur", "Flou", "range", [0, 24, 1, "px"]],
      ["bgBrightness", "Luminosité", "range", [0.2, 1.8, 0.05]],
      ["bgContrast", "Contraste", "range", [0.5, 2, 0.05]],
      ["bgGrayscale", "Noir et blanc", "range", [0, 1, 0.05]],
      ["overlayTop", "Voile haut", "range", [0, 1, 0.01]],
      ["overlayBottom", "Voile bas", "range", [0, 1, 0.01]],
    ]],
    ["Couleurs", [
      ["black", "Fond de page", "color"],
      ["text", "Texte", "color"],
      ["grey", "Texte secondaire", "color"],
      ["dim", "Texte discret", "color"],
      ["accent", "Sélection", "color"],
      ["accentText", "Texte sélection", "color"],
      ["panelColor", "Panneaux", "color"],
      ["panelAlpha", "Opacité panneaux", "range", [0, 1, 0.01]],
      ["panelBlur", "Flou panneaux", "range", [0, 30, 1, "px"]],
      ["lineAlpha", "Bordures", "range", [0, 0.5, 0.01]],
    ]],
    ["Typographie", [
      ["font", "Police", "select", Object.fromEntries(Object.keys(FONTS).map((k) => [k, k]))],
      ["fontSize", "Taille texte", "range", [11, 20, 0.5, "px"]],
      ["titleText", "Titre", "text"],
      ["titleSize", "Taille titre", "range", [10, 64, 1, "px"]],
      ["titleWeight", "Graisse titre", "range", [100, 900, 100]],
      ["titleSpacing", "Espacement titre", "range", [0, 1.2, 0.02, "em"]],
      ["titleCase", "Casse titre", "select", CASES],
      ["labelSize", "Taille libellés", "range", [8, 16, 0.5, "px"]],
      ["labelSpacing", "Espacement libellés", "range", [0, 0.4, 0.01, "em"]],
      ["labelCase", "Casse libellés", "select", CASES],
      ["statSize", "Taille chiffres", "range", [14, 56, 1, "px"]],
      ["statWeight", "Graisse chiffres", "range", [100, 900, 100]],
    ]],
    ["Mise en page", [
      ["maxWidth", "Largeur page", "range", [800, 1800, 10, "px"]],
      ["formWidth", "Largeur formulaire", "range", [260, 520, 5, "px"]],
      ["gap", "Espacement", "range", [4, 60, 1, "px"]],
      ["pageTop", "Marge haute", "range", [8, 160, 2, "px"]],
      ["panelPadding", "Marge panneaux", "range", [10, 48, 1, "px"]],
      ["inputHeight", "Hauteur champs", "range", [28, 56, 1, "px"]],
      ["radius", "Arrondis", "range", [0, 24, 1, "px"]],
      ["borderWidth", "Épaisseur bordures", "range", [0, 4, 0.5, "px"]],
    ]],
    ["Bouton", [
      ["buttonLabel", "Texte", "text"],
      ["buttonImage", "Texture", "image"],
      ["buttonColor", "Couleur", "color"],
      ["buttonText", "Couleur texte", "color"],
      ["buttonHeight", "Hauteur", "range", [30, 72, 1, "px"]],
      ["buttonTexture", "Échelle texture", "range", [100, 1400, 10, "px"]],
      ["buttonSpacing", "Espacement lettres", "range", [0, 0.5, 0.01, "em"]],
    ]],
  ];

  // ------------------------------------------------------------ config
  function loadConfig() {
    let embedded = {};
    try { embedded = JSON.parse(document.getElementById("oe-config").textContent || "{}"); } catch (e) { /* ignore */ }
    if (Object.keys(embedded).length) return { ...DEFAULTS, ...embedded };
    try {
      const saved = JSON.parse(localStorage.getItem("osmium-theme") || "{}");
      return { ...DEFAULTS, ...saved };
    } catch (e) {
      return { ...DEFAULTS };
    }
  }
  let config = loadConfig();

  function save() {
    try { localStorage.setItem("osmium-theme", JSON.stringify(config)); } catch (e) { /* storage unavailable or full */ }
  }

  // ------------------------------------------------------------ config -> CSS variables
  const hexToRgb = (hex) => {
    const n = parseInt(hex.slice(1), 16);
    return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
  };

  function imageValue(value, forRepo) {
    if (!value || value === "none") return "none";
    if (value in REPO_IMAGES) return forRepo ? REPO_IMAGES[value] : `url("${IMAGES[value]}")`;
    return `url("${value}")`;
  }

  function cssVars(c, forRepo = false) {
    const fit = { cover: ["cover", "no-repeat"], contain: ["contain", "no-repeat"], tile: [`${c.bgTile}px`, "repeat"] }[c.bgFit];
    return {
      "--bg-image": imageValue(c.bgImage, forRepo),
      "--bg-size": fit[0],
      "--bg-repeat": fit[1],
      "--bg-position": c.bgPosition,
      "--bg-blur": `${c.bgBlur}px`,
      "--bg-brightness": c.bgBrightness,
      "--bg-contrast": c.bgContrast,
      "--bg-grayscale": c.bgGrayscale,
      "--overlay-top": c.overlayTop,
      "--overlay-bottom": c.overlayBottom,
      "--black": c.black,
      "--text": c.text,
      "--grey": c.grey,
      "--dim": c.dim,
      "--accent": c.accent,
      "--accent-text": c.accentText,
      "--panel-rgb": hexToRgb(c.panelColor),
      "--panel-alpha": c.panelAlpha,
      "--panel-blur": `${c.panelBlur}px`,
      "--line-alpha": c.lineAlpha,
      "--font": FONTS[c.font]?.stack ?? SYSTEM_STACK,
      "--font-size": `${c.fontSize}px`,
      "--title-size": `${c.titleSize}px`,
      "--title-weight": c.titleWeight,
      "--title-spacing": `${c.titleSpacing}em`,
      "--title-case": c.titleCase,
      "--label-size": `${c.labelSize}px`,
      "--label-spacing": `${c.labelSpacing}em`,
      "--label-case": c.labelCase,
      "--stat-size": `${c.statSize}px`,
      "--stat-weight": c.statWeight,
      "--max-width": `${c.maxWidth}px`,
      "--form-width": `${c.formWidth}px`,
      "--gap": `${c.gap}px`,
      "--page-top": `${c.pageTop}px`,
      "--panel-padding": `${c.panelPadding}px`,
      "--input-height": `${c.inputHeight}px`,
      "--radius": `${c.radius}px`,
      "--border-width": `${c.borderWidth}px`,
      "--button-image": imageValue(c.buttonImage, forRepo),
      "--button-color": c.buttonColor,
      "--button-text": c.buttonText,
      "--button-height": `${c.buttonHeight}px`,
      "--button-texture": `${c.buttonTexture}px`,
      "--button-spacing": `${c.buttonSpacing}em`,
    };
  }

  function loadFont(name) {
    const spec = FONTS[name]?.google;
    let link = document.getElementById("oe-font");
    if (!spec) { link?.remove(); return; }
    if (!link) {
      link = document.createElement("link");
      link.id = "oe-font";
      link.rel = "stylesheet";
      document.head.appendChild(link);
    }
    link.href = `https://fonts.googleapis.com/css2?family=${spec}&display=swap`;
  }

  function apply() {
    const root = document.documentElement.style;
    for (const [k, v] of Object.entries(cssVars(config))) root.setProperty(k, String(v));
    loadFont(config.font);
    const h1 = document.querySelector(".masthead h1");
    if (h1) h1.textContent = config.titleText;
    const submit = document.getElementById("submit");
    if (submit) submit.textContent = config.buttonLabel;
    document.title = config.titleText || "Osmium";
  }

  // ------------------------------------------------------------ exports
  function themeCss() {
    const current = cssVars(config, true);
    const base = cssVars(DEFAULTS, true);
    const lines = Object.entries(current)
      .filter(([k, v]) => String(v) !== String(base[k]))
      .map(([k, v]) => `  ${k}: ${v};`);
    const parts = ["/* Osmium theme, generated by the editor. Place in osmium/static/theme.css. */"];
    const spec = FONTS[config.font]?.google;
    if (spec) parts.push(`@import url("https://fonts.googleapis.com/css2?family=${spec}&display=swap");`);
    if (config.titleText !== DEFAULTS.titleText || config.buttonLabel !== DEFAULTS.buttonLabel) {
      parts.push(`/* Text to change in index.html: title "${config.titleText}", button "${config.buttonLabel}". */`);
    }
    parts.push(lines.length ? `:root {\n${lines.join("\n")}\n}` : "/* No change from the defaults. */");
    return parts.join("\n") + "\n";
  }

  function download(name, content, type) {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const a = Object.assign(document.createElement("a"), { href: url, download: name });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (e) {
      const area = Object.assign(document.createElement("textarea"), { value: text });
      document.body.appendChild(area);
      area.select();
      let ok = false;
      try { ok = document.execCommand("copy"); } catch (err) { ok = false; }
      area.remove();
      return ok;
    }
  }

  function pageHtml() {
    const json = JSON.stringify(config).replace(/</g, "\\u003c");
    return PRISTINE.replace(
      /(<script id="oe-config" type="application\/json">)[\s\S]*?(<\/script>)/,
      (_, open, close) => open + json + close,
    );
  }

  // ------------------------------------------------------------ UI
  const h = (tag, attrs = {}, ...children) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else if (v !== undefined && v !== null) el.setAttribute(k, v);
    }
    el.append(...children);
    return el;
  };

  const controls = new Map(); // key -> function refreshing the control from config

  function set(key, value) {
    config[key] = value;
    apply();
    save();
  }

  function rangeControl(key, [min, max, step, unit = ""]) {
    const out = h("output");
    const input = h("input", { type: "range", min, max, step });
    const refresh = () => { input.value = config[key]; out.textContent = `${config[key]}${unit}`; };
    input.addEventListener("input", () => { set(key, Number(input.value)); out.textContent = `${input.value}${unit}`; });
    controls.set(key, refresh);
    return h("div", { class: "oe-value" }, input, out);
  }

  function colorControl(key) {
    const picker = h("input", { type: "color" });
    const text = h("input", { type: "text", maxlength: 7, spellcheck: "false" });
    const refresh = () => { picker.value = config[key]; text.value = config[key]; };
    picker.addEventListener("input", () => { set(key, picker.value); text.value = picker.value; });
    text.addEventListener("change", () => {
      if (/^#[0-9a-f]{6}$/i.test(text.value)) { set(key, text.value.toLowerCase()); picker.value = text.value; }
      else text.value = config[key];
    });
    controls.set(key, refresh);
    return h("div", { class: "oe-value" }, picker, text);
  }

  function selectControl(key, options) {
    const select = h("select", {}, ...Object.entries(options).map(([v, label]) => h("option", { value: v }, label)));
    controls.set(key, () => { select.value = config[key]; });
    select.addEventListener("change", () => set(key, select.value));
    return select;
  }

  function textControl(key) {
    const input = h("input", { type: "text" });
    controls.set(key, () => { input.value = config[key]; });
    input.addEventListener("input", () => set(key, input.value));
    return input;
  }

  function imageControl(key) {
    const select = h("select", {}, ...Object.entries(IMAGE_CHOICES).map(([v, label]) => h("option", { value: v }, label)));
    const file = h("input", { type: "file", accept: "image/*" });
    const pick = h("button", { type: "button", class: "oe-btn", onclick: () => file.click() }, "Importer");
    const url = h("input", { type: "text", placeholder: "ou URL d'image" });

    const isPreset = (v) => v in IMAGE_CHOICES && v !== "custom";
    const refresh = () => {
      const v = config[key];
      select.value = isPreset(v) ? v : "custom";
      url.value = !isPreset(v) && !String(v).startsWith("data:") ? v : "";
    };
    select.addEventListener("change", () => {
      if (select.value === "custom") { file.click(); refresh(); return; }
      set(key, select.value);
    });
    file.addEventListener("change", () => {
      const f = file.files[0];
      if (!f) return;
      const reader = new FileReader();
      reader.onload = () => { set(key, reader.result); refresh(); };
      reader.readAsDataURL(f);
      file.value = "";
    });
    url.addEventListener("change", () => { if (url.value.trim()) { set(key, url.value.trim()); refresh(); } });
    controls.set(key, refresh);
    return h("div", {},
      h("div", { class: "oe-value" }, select, pick, file),
      h("div", { style: "margin-top:6px" }, url));
  }

  function buildPanel() {
    const note = h("p", { class: "oe-note" });
    const flash = (msg) => { note.textContent = msg; clearTimeout(flash.t); flash.t = setTimeout(() => { note.textContent = ""; }, 2500); };

    const body = h("div", { class: "oe-body" });
    SCHEMA.forEach(([title, items], index) => {
      const section = h("div", { class: "oe-section" });
      for (const [key, label, type, opts] of items) {
        const control = {
          range: () => rangeControl(key, opts),
          color: () => colorControl(key),
          select: () => selectControl(key, opts),
          text: () => textControl(key),
          image: () => imageControl(key),
        }[type]();
        section.append(h("div", { class: "oe-ctl" }, h("span", {}, label), control));
      }
      body.append(h("details", index === 0 ? { open: "" } : {}, h("summary", {}, title), section));
    });

    const panel = h("aside", { class: "oe-panel", "aria-label": "Réglages" },
      h("div", { class: "oe-head" },
        h("strong", {}, "Réglages"),
        h("button", { type: "button", class: "oe-close", "aria-label": "Fermer", onclick: () => document.body.classList.remove("oe-open") }, "×")),
      body,
      h("div", { class: "oe-foot" },
        h("button", { type: "button", class: "oe-btn", onclick: async () => flash((await copy(themeCss())) ? "CSS copié" : "Copie impossible") }, "Copier le CSS"),
        h("button", { type: "button", class: "oe-btn", onclick: () => download("theme.css", themeCss(), "text/css") }, "theme.css"),
        h("button", { type: "button", class: "oe-btn primary-oe", onclick: () => download("osmium-editor.html", pageHtml(), "text/html") }, "Télécharger la page"),
        h("button", { type: "button", class: "oe-btn", onclick: () => { config = { ...DEFAULTS }; apply(); save(); refreshAll(); flash("Réglages réinitialisés"); } }, "Réinitialiser"),
        note));

    const toggle = h("button", { type: "button", class: "oe-toggle", onclick: () => document.body.classList.add("oe-open") }, "Réglages");
    document.body.append(panel, toggle);
  }

  function refreshAll() { controls.forEach((refresh) => refresh()); }

  globalThis.OSMIUM_THEME_CSS = themeCss;

  // OSMIUM_EDITOR_UI = false gives the plain app (used for the GitHub Pages demo).
  const withPanel = globalThis.OSMIUM_EDITOR_UI !== false;
  if (withPanel) {
    buildPanel();
    refreshAll();
  }
  apply();
  if (withPanel) document.body.classList.add("oe-open");
})();

// Matter Vault dashboard card: `type: custom:matter-vault-card` (loaded automatically).
import { api, copyText, DEFAULT_SETTINGS, esc, subscribeUpdates, toast } from "./api.js";
import { t } from "./i18n.js";

const MASK = "••••-•••-••••";

const CARD_STYLE = `
  :host { display: block; }
  .list { padding: 0 16px 8px; }
  .row { display: flex; align-items: center; gap: 12px; padding: 8px 0; border-top: 1px solid var(--divider-color); }
  .row:first-child { border-top: none; }
  .qr { width: 56px; height: 56px; flex-shrink: 0; image-rendering: pixelated; background: #fff;
    border-radius: 4px; cursor: pointer; transition: filter .2s; }
  .qr.masked { filter: blur(5px); }
  .qr-none { width: 56px; flex-shrink: 0; display: flex; justify-content: center; color: var(--secondary-text-color); }
  .info { flex: 1; min-width: 0; }
  .name { font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .code { font-family: var(--code-font-family, monospace); font-size: 15px; letter-spacing: .5px; }
  .code.masked { color: var(--secondary-text-color); }
  button { background: none; border: none; color: var(--secondary-text-color); cursor: pointer;
    border-radius: 50%; width: 36px; height: 36px; display: inline-flex; align-items: center; justify-content: center; }
  button:hover { background: var(--secondary-background-color); color: var(--primary-text-color); }
  .msg { padding: 0 16px 16px; color: var(--secondary-text-color); }
  .footer { border-top: 1px solid var(--divider-color); padding: 4px 8px; text-align: right; }
  .footer a { color: var(--primary-color); text-decoration: none; font-size: 14px; font-weight: 500;
    display: inline-block; padding: 8px; text-transform: uppercase; letter-spacing: .5px; }
`;

class MatterVaultCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this.codes = null;
    this.error = null;
    this.toggled = new Set();
    this.settings = { ...DEFAULT_SETTINGS };
    this.shadowRoot.addEventListener("click", (ev) => this._onClick(ev));
  }

  static getConfigElement() {
    return document.createElement("matter-vault-card-editor");
  }

  static getStubConfig() {
    return { show_qr: true };
  }

  setConfig(config) {
    if (!config || typeof config !== "object") throw new Error("Invalid configuration");
    this.config = { show_qr: true, ...config };
    this._render();
  }

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (first) this._load();
  }

  get hass() {
    return this._hass;
  }

  getCardSize() {
    return 1 + Math.min(this._visible().length, 6);
  }

  connectedCallback() {
    if (this._hass && !this._unsub && this._hass.user?.is_admin) this._subscribe();
  }

  disconnectedCallback() {
    this._unsub?.then((unsub) => unsub());
    this._unsub = null;
  }

  _subscribe() {
    this._unsub = subscribeUpdates(this._hass, () => {
      clearTimeout(this._timer);
      this._timer = setTimeout(() => this._load(), 300);
    });
  }

  async _load() {
    if (!this._hass.user?.is_admin) {
      this._render();
      return;
    }
    if (!this._unsub && this.isConnected) this._subscribe();
    try {
      const [codes, settings] = await Promise.all([
        api.list(this._hass),
        api.settings(this._hass).catch(() => DEFAULT_SETTINGS),
      ]);
      this.codes = codes;
      if (settings.mask_codes !== this.settings.mask_codes) this.toggled.clear();
      this.settings = { ...DEFAULT_SETTINGS, ...settings };
      this.error = null;
    } catch (err) {
      this.error = err?.message || String(err);
    }
    this._render();
  }

  _visible() {
    const area = this.config?.area;
    return (this.codes || []).filter((code) => !area || code.area_id === area);
  }

  _isShown(code) {
    return this.settings.mask_codes ? this.toggled.has(code.id) : !this.toggled.has(code.id);
  }

  async _onClick(ev) {
    const target = ev.target.closest("[data-act]");
    if (!target) return;
    const code = (this.codes || []).find((c) => c.id === target.closest("[data-id]")?.dataset.id);
    if (!code) return;
    if (target.dataset.act === "reveal") {
      if (this.toggled.has(code.id)) this.toggled.delete(code.id);
      else this.toggled.add(code.id);
      if (this._isShown(code)) api.reveal(this._hass, code.id, "show");
      this._render();
    } else if (target.dataset.act === "copy") {
      api.reveal(this._hass, code.id, "copy");
      try {
        await copyText(code.manual_code_formatted);
        toast(this, t(this._hass, "copied"));
      } catch {
        toast(this, t(this._hass, "copy_failed"));
      }
    }
  }

  _render() {
    if (!this.config) return;
    const hass = this._hass;
    const tr = (k) => esc(t(hass, k));
    const title = this.config.title ?? t(hass, "title");
    let body;
    if (hass && !hass.user?.is_admin) body = `<div class="msg">${tr("card_admin_only")}</div>`;
    else if (this.error) body = `<div class="msg">${esc(this.error)}</div>`;
    else if (this.codes === null) body = `<div class="msg">${tr("loading")}</div>`;
    else {
      const codes = this._visible();
      body = codes.length
        ? `<div class="list">${codes.map((code) => this._row(code)).join("")}</div>`
        : `<div class="msg">${tr("card_empty")}</div>`;
    }
    const footer = hass?.user?.is_admin
      ? `<div class="footer"><a href="/matter-vault">${tr("card_open")}</a></div>`
      : "";
    this.shadowRoot.innerHTML = `<style>${CARD_STYLE}</style>
      <ha-card header="${esc(title)}">${body}${footer}</ha-card>`;
  }

  _row(code) {
    const hass = this._hass;
    const tr = (k) => esc(t(hass, k));
    const shown = this._isShown(code);
    const qr = this.config.show_qr
      ? code.qr_image
        ? `<img class="qr ${shown ? "" : "masked"}" src="${esc(code.qr_image)}" alt="QR" data-act="reveal">`
        : `<div class="qr-none"><ha-icon icon="mdi:numeric"></ha-icon></div>`
      : "";
    return `<div class="row" data-id="${esc(code.id)}">${qr}
      <div class="info"><div class="name">${esc(code.name)}</div>
        <div class="code ${shown ? "" : "masked"}">${shown ? esc(code.manual_code_formatted) : MASK}</div></div>
      <button data-act="reveal" title="${tr(shown ? "hide" : "show")}"><ha-icon icon="${shown ? "mdi:eye-off" : "mdi:eye"}"></ha-icon></button>
      <button data-act="copy" title="${tr("copy")}"><ha-icon icon="mdi:content-copy"></ha-icon></button>
    </div>`;
  }
}

class MatterVaultCardEditor extends HTMLElement {
  setConfig(config) {
    this._config = config;
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    this._render();
  }

  _render() {
    if (!this._hass || !this._config) return;
    if (!this._form) {
      this._form = document.createElement("ha-form");
      this._form.computeLabel = (schema) => t(this._hass, `card_cfg_${schema.name}`);
      this._form.addEventListener("value-changed", (ev) => {
        const config = { ...ev.detail.value };
        for (const key of Object.keys(config)) if (config[key] === "" || config[key] == null) delete config[key];
        this.dispatchEvent(new CustomEvent("config-changed", { detail: { config }, bubbles: true, composed: true }));
      });
      this.appendChild(this._form);
    }
    this._form.hass = this._hass;
    this._form.data = { show_qr: true, ...this._config };
    this._form.schema = [
      { name: "title", selector: { text: {} } },
      { name: "area", selector: { area: {} } },
      { name: "show_qr", selector: { boolean: {} } },
    ];
  }
}

function registerCard() {
  if (customElements.get("matter-vault-card")) return;
  customElements.define("matter-vault-card", MatterVaultCard);
  customElements.define("matter-vault-card-editor", MatterVaultCardEditor);
  window.customCards = window.customCards || [];
  window.customCards.push({
    type: "matter-vault-card",
    name: "Matter Vault",
    description: "Stored Matter pairing codes / Gespeicherte Matter-Kopplungscodes",
    preview: false,
    documentationURL: "https://github.com/vmhomelab/ha-matter-vault",
  });
}

// This module is loaded as an "extra module" in parallel with the frontend. The frontend
// replaces window.customElements with a scoped-registry polyfill during start-up; a
// definition made before that lands in the old registry and the card never renders
// ("Custom element doesn't exist"). The app element is defined after the polyfill is in
// place, so wait for it. Lovelace re-renders the card as soon as it is defined.
customElements.whenDefined("home-assistant").then(registerCard);

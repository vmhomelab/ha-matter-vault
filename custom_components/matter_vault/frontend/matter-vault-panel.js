// Matter Vault sidebar panel (vanilla web component, no build step).
import { api, copyText, DEFAULT_SETTINGS, deviceName, esc, loadRegistries, subscribeUpdates, toast } from "./api.js";
import { BackupDialog, SettingsDialog } from "./backup-dialog.js";
import { CodeDialog } from "./code-dialog.js";
import { DetailDialog, LabelsDialog } from "./dialogs.js";
import { errorText, t } from "./i18n.js";
import { styles } from "./styles.js";

const MASK = "••••-•••-••••";

class MatterVaultPanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this.codes = [];
    this.registries = { areas: {}, devices: {} };
    // Codes whose visibility differs from the default (masked or not, see settings).
    this.toggled = new Set();
    this.settings = { ...DEFAULT_SETTINGS };
    this.filter = { text: "", mode: "all", area: "" };
    this.codeDialog = new CodeDialog(this);
    this.detailDialog = new DetailDialog(this);
    this.labelsDialog = new LabelsDialog(this);
    this.backupDialog = new BackupDialog(this);
    this.settingsDialog = new SettingsDialog(this);
  }

  connectedCallback() {
    if (this._hass && this._ready) this._subscribe();
  }

  disconnectedCallback() {
    this._unsub?.then((unsub) => unsub());
    this._unsub = null;
  }

  _subscribe() {
    if (this._unsub) return;
    // Changes from other tabs, users, services or imports show up without a manual refresh.
    this._unsub = subscribeUpdates(this.hass, () => {
      clearTimeout(this._reloadTimer);
      this._reloadTimer = setTimeout(() => this.reload(), 300);
    });
  }

  isShown(code) {
    return this.settings.mask_codes ? this.toggled.has(code.id) : !this.toggled.has(code.id);
  }

  applySettings(settings) {
    this.settings = { ...DEFAULT_SETTINGS, ...settings };
    this.toggled.clear();
    this._renderList();
  }

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (this._menu) this._menu.hass = hass;
    if (first) this._init();
  }

  get hass() {
    return this._hass;
  }

  set narrow(narrow) {
    this._narrow = narrow;
    if (this._menu) this._menu.narrow = narrow;
  }

  async _init() {
    const tr = (k) => esc(t(this.hass, k));
    this.shadowRoot.innerHTML = `<style>${styles}</style>
      <div class="toolbar-top">
        <ha-menu-button></ha-menu-button>
        <div class="title">${tr("title")}</div>
        <button class="icon-btn" data-act="labels" title="${tr("print_labels")}"><ha-icon icon="mdi:printer"></ha-icon></button>
        <button class="icon-btn" data-act="backup" title="${tr("backup_title")}"><ha-icon icon="mdi:database-export"></ha-icon></button>
        <button class="icon-btn" data-act="settings" title="${tr("settings_title")}"><ha-icon icon="mdi:cog"></ha-icon></button>
        <button class="icon-btn" data-act="add" title="${tr("add")}"><ha-icon icon="mdi:plus"></ha-icon></button>
      </div>
      <div class="content">
        <div class="stats" id="stats"></div>
        <div class="filters">
          <div class="search"><ha-icon icon="mdi:magnify"></ha-icon><input type="text" id="search" placeholder="${tr("search")}"></div>
          <button class="chip on" data-act="mode" data-mode="all">${tr("filter_all")}</button>
          <button class="chip" data-act="mode" data-mode="linked">${tr("filter_linked")}</button>
          <button class="chip" data-act="mode" data-mode="unlinked">${tr("filter_unlinked")}</button>
          <select id="area-filter"></select>
          <button class="btn" data-act="add"><ha-icon icon="mdi:plus"></ha-icon>${tr("add")}</button>
        </div>
        <div id="list"><p class="muted">${tr("loading")}</p></div>
      </div>`;
    this._menu = this.shadowRoot.querySelector("ha-menu-button");
    this._menu.hass = this.hass;
    this._menu.narrow = this._narrow;
    const $ = (sel) => this.shadowRoot.querySelector(sel);
    $("#search").addEventListener("input", (ev) => {
      this.filter.text = ev.target.value;
      this._renderList();
    });
    $("#area-filter").addEventListener("change", (ev) => {
      this.filter.area = ev.target.value;
      this._renderList();
    });
    this.shadowRoot.addEventListener("click", (ev) => this._onClick(ev));
    this._ready = true;
    if (this.isConnected) this._subscribe();
    await this.reload(true);
  }

  async reload(withRegistries = false) {
    try {
      if (withRegistries) this.registries = await loadRegistries(this.hass);
      const [codes, settings] = await Promise.all([
        api.list(this.hass),
        api.settings(this.hass).catch(() => this.settings),
      ]);
      this.codes = codes;
      // Settings changed elsewhere (options dialog, another tab): apply them.
      if (JSON.stringify(settings) !== JSON.stringify(this.settings)) {
        this.settings = { ...DEFAULT_SETTINGS, ...settings };
        this.toggled.clear();
      }
      this.error = null;
    } catch (err) {
      this.error = errorText(this.hass, err);
    }
    this._renderAreaFilter();
    this._renderStats();
    this._renderList();
  }

  _onClick(ev) {
    // Dialog clicks are handled by the dialogs themselves.
    if (ev.composedPath().some((el) => el.tagName === "DIALOG")) return;
    const target = ev.target.closest("[data-act]");
    if (!target) return;
    const code = this.codes.find((c) => c.id === target.closest("[data-id]")?.dataset.id);
    switch (target.dataset.act) {
      case "add":
        return this.codeDialog.open();
      case "labels":
        return this.labelsDialog.open();
      case "backup":
        return this.backupDialog.open();
      case "settings":
        return this.settingsDialog.open();
      case "mode":
        this.filter.mode = target.dataset.mode;
        this.shadowRoot.querySelectorAll(".chip").forEach((c) => c.classList.toggle("on", c === target));
        return this._renderList();
      case "reveal":
        if (this.toggled.has(code.id)) this.toggled.delete(code.id);
        else this.toggled.add(code.id);
        if (this.isShown(code)) api.reveal(this.hass, code.id, "show");
        return this._renderList();
      case "copy":
        return this.copyCode(code);
      case "print":
        return this.labelsDialog.open(code);
      case "details":
        return this.detailDialog.open(code);
      case "edit":
        return this.codeDialog.open(code);
    }
  }

  async copyCode(code) {
    api.reveal(this.hass, code.id, "copy");
    try {
      await copyText(code.manual_code_formatted);
      toast(this, t(this.hass, "copied"));
    } catch {
      toast(this, t(this.hass, "copy_failed"));
    }
  }

  _renderAreaFilter() {
    const select = this.shadowRoot.querySelector("#area-filter");
    const used = [...new Set(this.codes.map((c) => c.area_id).filter(Boolean))];
    const areas = used
      .map((id) => this.registries.areas[id] || { area_id: id, name: id })
      .sort((a, b) => a.name.localeCompare(b.name));
    if (!areas.some((a) => a.area_id === this.filter.area)) this.filter.area = "";
    select.innerHTML = `<option value="">${esc(t(this.hass, "all_areas"))}</option>${areas
      .map((a) => `<option value="${esc(a.area_id)}" ${a.area_id === this.filter.area ? "selected" : ""}>${esc(a.name)}</option>`)
      .join("")}`;
    select.hidden = areas.length === 0;
  }

  _renderStats() {
    const linked = this.codes.filter((c) => c.device_id).length;
    const labels = this.codes.filter((c) => c.qr_image && !c.label_printed_at).length;
    const stat = (n, key, cls = "") => `<div class="stat ${cls}"><div class="n">${n}</div><div class="l">${esc(t(this.hass, key))}</div></div>`;
    this.shadowRoot.querySelector("#stats").innerHTML =
      stat(this.codes.length, "stat_total") +
      stat(linked, "stat_linked", "ok") +
      stat(this.codes.length - linked, "stat_unlinked", "warn") +
      stat(labels, "stat_labels");
  }

  _matches(code) {
    const { text, mode, area } = this.filter;
    if (mode === "linked" && !code.device_id) return false;
    if (mode === "unlinked" && code.device_id) return false;
    if (area && code.area_id !== area) return false;
    const query = text.trim().toLowerCase();
    if (!query) return true;
    const digits = query.replace(/[\s-]/g, "");
    const haystack = [
      code.name,
      code.note,
      this.registries.areas[code.area_id]?.name,
      deviceName(this.registries.devices[code.device_id]),
    ].join(" ").toLowerCase();
    return haystack.includes(query) || (/^\d+$/.test(digits) && code.manual_code.includes(digits));
  }

  _renderList() {
    const list = this.shadowRoot.querySelector("#list");
    const tr = (k) => esc(t(this.hass, k));
    if (this.error) {
      list.innerHTML = `<div class="alert err">${esc(this.error)}</div>`;
      return;
    }
    if (!this.codes.length) {
      list.innerHTML = `<div class="empty"><ha-icon icon="mdi:qrcode-plus" style="--mdc-icon-size:64px"></ha-icon>
        <h2>${tr("empty_title")}</h2><p>${tr("empty_text")}</p>
        <button class="btn" data-act="add"><ha-icon icon="mdi:plus"></ha-icon>${tr("add")}</button></div>`;
      return;
    }
    const visible = this.codes.filter((c) => this._matches(c));
    list.innerHTML = visible.length
      ? `<div class="grid">${visible.map((c) => this._card(c)).join("")}</div>`
      : `<p class="empty">${tr("no_results")}</p>`;
  }

  _card(code) {
    const hass = this.hass;
    const tr = (k) => esc(t(hass, k));
    const shown = this.isShown(code);
    const device = this.registries.devices[code.device_id];
    const area = this.registries.areas[code.area_id];
    const subtitle = [deviceName(device), area?.name].filter(Boolean).join(" · ");
    const badges = [
      code.device_id ? `<span class="badge ok">✓ ${tr("linked")}</span>` : `<span class="badge warn">${tr("unlinked")}</span>`,
      ...(code.discovery || []).map((d) => `<span class="badge">${tr(`discovery_${d}`)}</span>`),
      code.label_printed_at ? `<span class="badge">🖨 ${tr("label_printed")}</span>` : "",
    ].join("");
    const qr = code.qr_image
      ? `<img class="qr ${shown ? "" : "masked"}" src="${esc(code.qr_image)}" alt="QR" data-act="details">`
      : `<div class="qr-none">${tr("no_qr")}</div>`;
    const btn = (act, icon, title) =>
      `<button class="icon-btn" data-act="${act}" title="${tr(title)}"><ha-icon icon="${icon}"></ha-icon></button>`;
    return `<div class="card" data-id="${esc(code.id)}">
      <div class="card-h"><div class="ic"><ha-icon icon="${code.qr_image ? "mdi:qrcode" : "mdi:numeric"}"></ha-icon></div>
        <div><div class="t">${esc(code.name)}</div><div class="s">${esc(subtitle)}</div></div></div>
      <div class="card-b">${qr}
        <div><div class="lbl">${tr("pairing_code")}</div>
          <div class="code ${shown ? "" : "masked"}">${shown ? esc(code.manual_code_formatted) : MASK}</div>
          <button class="btn outline" data-act="reveal"><ha-icon icon="${shown ? "mdi:eye-off" : "mdi:eye"}"></ha-icon>${tr(shown ? "hide" : "show")}</button></div>
      </div>
      <div class="badges">${badges}</div>
      <div class="card-a">${btn("copy", "mdi:content-copy", "copy")}${code.qr_image ? btn("print", "mdi:printer", "print_labels") : ""}${btn("details", "mdi:information-outline", "details")}${btn("edit", "mdi:pencil", "edit")}</div>
    </div>`;
  }
}

customElements.define("matter-vault-panel", MatterVaultPanel);

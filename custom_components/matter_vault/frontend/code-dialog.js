// Add / edit dialog: acquire a Matter code (camera, photo, manual) and edit its metadata.
import { api, deviceName, esc, hex, isMatterDevice } from "./api.js";
import { errorText, t } from "./i18n.js";
import { CameraScanner, cameraSupported, decodeImageFile } from "./scanner.js";

/** Create a native <dialog> inside root; closes on Escape and backdrop click. */
export function createDialog(root, onClose) {
  const dialog = document.createElement("dialog");
  dialog.addEventListener("click", (ev) => {
    if (ev.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    const inside = ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom;
    if (!inside) dialog.close();
  });
  dialog.addEventListener("close", () => {
    onClose?.();
    dialog.remove();
  });
  root.appendChild(dialog);
  return dialog;
}

export function areaOptions(hass, areas, selected) {
  const sorted = Object.values(areas).sort((a, b) => a.name.localeCompare(b.name));
  return [`<option value="">${esc(t(hass, "no_area"))}</option>`]
    .concat(sorted.map((a) => `<option value="${esc(a.area_id)}" ${a.area_id === selected ? "selected" : ""}>${esc(a.name)}</option>`))
    .join("");
}

export function deviceOptions(hass, devices, selected) {
  const all = Object.values(devices)
    .filter((d) => !d.disabled_by && d.entry_type !== "service")
    .sort((a, b) => deviceName(a).localeCompare(deviceName(b)));
  const opt = (d) => `<option value="${esc(d.id)}" ${d.id === selected ? "selected" : ""}>${esc(deviceName(d))}</option>`;
  const matter = all.filter(isMatterDevice);
  const other = all.filter((d) => !isMatterDevice(d));
  return `<option value="">${esc(t(hass, "no_device"))}</option>
    ${matter.length ? `<optgroup label="${esc(t(hass, "matter_devices"))}">${matter.map(opt).join("")}</optgroup>` : ""}
    <optgroup label="${esc(t(hass, "other_devices"))}">${other.map(opt).join("")}</optgroup>`;
}

export class CodeDialog {
  constructor(panel) {
    this.panel = panel;
  }

  get hass() {
    return this.panel.hass;
  }

  open(code = null) {
    this.code = code; // null = add mode
    this.method = cameraSupported() ? "camera" : "photo";
    this.decoded = null;
    this.lastScan = null;
    const tr = (k) => esc(t(this.hass, k));
    const { areas, devices } = this.panel.registries;
    this.dialog = createDialog(this.panel.shadowRoot, () => this.scanner?.stop());
    this.dialog.innerHTML = `
      <div class="dlg-h"><span class="grow">${tr(code ? "edit_title" : "add_title")}</span>
        <button class="icon-btn" data-act="close" title="${tr("close")}"><ha-icon icon="mdi:close"></ha-icon></button></div>
      <div class="dlg-b">
        ${code ? "" : '<div id="acquire"></div>'}
        <div class="field"><label>${tr("name")} *</label><input type="text" id="name" value="${esc(code?.name)}"></div>
        <div class="row">
          <div class="field"><label>${tr("area")}</label><select id="area">${areaOptions(this.hass, areas, code?.area_id)}</select></div>
          <div class="field"><label>${tr("device")}</label><select id="device">${deviceOptions(this.hass, devices, code?.device_id)}</select></div>
        </div>
        <div class="field"><label>${tr("note")}</label><textarea id="note" rows="2" placeholder="${tr("note_placeholder")}">${esc(code?.note)}</textarea></div>
        <div id="form-msg"></div>
      </div>
      <div class="dlg-a"><button class="btn flat" data-act="close">${tr("cancel")}</button>
        <button class="btn" data-act="save">${tr("save")}</button></div>`;
    this.$ = (sel) => this.dialog.querySelector(sel);
    this.dialog.addEventListener("click", (ev) => this._onClick(ev));
    this.$("#device").addEventListener("change", () => this._onDeviceChange());
    this.dialog.showModal();
    if (!code) this._renderAcquire();
    else this.$("#name").focus();
  }

  _onClick(ev) {
    const target = ev.target.closest("[data-act]");
    if (!target) return;
    const act = target.dataset.act;
    if (act === "close") this.dialog.close();
    else if (act === "save") this._save();
    else if (act === "method") {
      this.method = target.dataset.method;
      // Live camera needs a secure context (HTTPS). Over plain HTTP, open the native camera app instead.
      const viaPhoto = this.method === "camera" && !cameraSupported();
      if (viaPhoto) this.method = "photo";
      this._renderAcquire();
      if (viaPhoto) this.$("#photo")?.click();
    } else if (act === "rescan") {
      this.decoded = null;
      this.lastScan = null;
      this._renderAcquire();
    } else if (act === "check") this._tryPayloads([this.$("#manual").value]);
    else if (act === "photo") this.$("#photo").click();
  }

  _onDeviceChange() {
    const device = this.panel.registries.devices[this.$("#device").value];
    if (!device) return;
    if (!this.$("#name").value.trim()) this.$("#name").value = deviceName(device);
    if (!this.$("#area").value && device.area_id) this.$("#area").value = device.area_id;
  }

  _renderAcquire() {
    this.scanner?.stop();
    this.scanner = null;
    const box = this.$("#acquire");
    const tr = (k) => esc(t(this.hass, k));
    if (this.decoded) {
      const d = this.decoded;
      box.innerHTML = `<div class="alert ok">✓ ${tr("detected")}</div>
        <div class="preview">
          ${d.qr_image ? `<img src="${esc(d.qr_image)}" alt="QR">` : ""}
          <div><div class="lbl">${tr("pairing_code")}</div><div class="code">${esc(d.manual_code_formatted)}</div>
            ${d.vendor_id !== null ? `<div class="muted">${tr("vendor_product")}: ${hex(d.vendor_id)} / ${hex(d.product_id)}</div>` : ""}
            <button class="btn flat" data-act="rescan">${tr("scan_again")}</button></div>
        </div>`;
      return;
    }
    const method = (id, icon) =>
      `<button class="method ${this.method === id ? "on" : ""}" data-act="method" data-method="${id}">
        <ha-icon icon="${icon}"></ha-icon>${tr(`method_${id}`)}</button>`;
    let body = "";
    if (this.method === "camera") {
      body = cameraSupported()
        ? `<div class="camera"><video></video><div class="frame"></div><div class="hint">${tr("camera_hint")}</div></div><div class="muted" id="scan-status" style="font-size:11px;text-align:center"></div>`
        : `<div class="alert info">${tr("camera_insecure")}</div>`;
    } else if (this.method === "photo") {
      body = `<p class="muted">${tr("photo_hint")}</p>
        <input type="file" id="photo" accept="image/*" capture="environment" hidden>
        <button class="btn outline" data-act="photo"><ha-icon icon="mdi:camera"></ha-icon>${tr("photo_button")}</button>`;
    } else {
      body = `<div class="field"><label>${tr("manual_label")}</label>
        <div class="row"><input type="text" id="manual" autocomplete="off" spellcheck="false">
        <button class="btn outline" data-act="check" style="flex:0 0 auto">${tr("manual_check")}</button></div></div>`;
    }
    box.innerHTML = `<div class="methods">${method("camera", "mdi:qrcode-scan")}${method("photo", "mdi:camera")}${method("manual", "mdi:keyboard")}</div>
      ${body}<div id="acq-msg"></div>`;

    if (this.method === "camera" && cameraSupported()) this._startCamera();
    if (this.method === "photo") this.$("#photo").addEventListener("change", (ev) => this._onPhoto(ev));
    if (this.method === "manual") {
      const input = this.$("#manual");
      input.addEventListener("keydown", (ev) => ev.key === "Enter" && this._tryPayloads([input.value]));
      input.focus();
    }
  }

  _message(target, kind, text) {
    const el = this.$(target);
    if (el) el.innerHTML = text ? `<div class="alert ${kind}">${esc(text)}</div>` : "";
  }

  async _startCamera() {
    this.scanner = new CameraScanner(this.$(".camera video"), async (value) => {
      if (value === this.lastScan) return;
      this.lastScan = value;
      await this._tryPayloads([value]);
    }, (err) => this._message("#acq-msg", "err", t(this.hass, "scan_error", { error: err.message || err.name })), (text) => {
      const el = this.$("#scan-status");
      if (el) el.textContent = text;
    });
    try {
      await this.scanner.start();
    } catch (err) {
      this.scanner = null;
      this._message("#acq-msg", "err", t(this.hass, "camera_error", { error: err.message || err.name }));
    }
  }

  async _onPhoto(ev) {
    const file = ev.target.files?.[0];
    if (!file) return;
    this._message("#acq-msg", "info", t(this.hass, "loading"));
    try {
      const values = await decodeImageFile(file);
      if (!values.length) return this._message("#acq-msg", "err", t(this.hass, "photo_none"));
      await this._tryPayloads(values);
    } catch (err) {
      this._message("#acq-msg", "err", errorText(this.hass, err));
    }
  }

  /** Validate candidate payloads via the backend; take the first valid Matter code. */
  async _tryPayloads(values) {
    let lastError;
    for (const value of values.map((v) => (v || "").trim()).filter(Boolean)) {
      try {
        this.decoded = await api.decode(this.hass, value);
        this._renderAcquire();
        this.$("#name").focus();
        return true;
      } catch (err) {
        lastError = err;
      }
    }
    if (lastError) this._message("#acq-msg", "err", errorText(this.hass, lastError));
    return false;
  }

  async _save() {
    const name = this.$("#name").value.trim();
    if (!this.code && !this.decoded) return this._message("#form-msg", "err", t(this.hass, "code_required"));
    if (!name) return this._message("#form-msg", "err", t(this.hass, "name_required"));
    const data = {
      name,
      area_id: this.$("#area").value || null,
      device_id: this.$("#device").value || null,
      note: this.$("#note").value.trim() || null,
    };
    try {
      if (this.code) {
        await api.update(this.hass, this.code.id, data);
      } else {
        const code = this.decoded.qr_payload
          ? { qr_payload: this.decoded.qr_payload }
          : { manual_code: this.decoded.manual_code };
        await api.add(this.hass, { ...data, ...code });
      }
      this.dialog.close();
      await this.panel.reload();
    } catch (err) {
      this._message("#form-msg", "err", errorText(this.hass, err));
    }
  }
}

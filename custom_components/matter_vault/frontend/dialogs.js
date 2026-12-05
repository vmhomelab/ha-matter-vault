// Detail dialog and label printing dialog.
import { api, copyText, deviceName, esc, hex, toast } from "./api.js";
import { createDialog } from "./code-dialog.js";
import { errorText, formatDate, t } from "./i18n.js";
import { printLabels } from "./labels.js";

export class DetailDialog {
  constructor(panel) {
    this.panel = panel;
  }

  open(code) {
    const hass = this.panel.hass;
    const tr = (k) => esc(t(hass, k));
    const { areas, devices } = this.panel.registries;
    const device = devices[code.device_id];
    const area = areas[code.area_id];
    const discovery = (code.discovery || []).map((d) => t(hass, `discovery_${d}`)).join(", ");
    api.reveal(hass, code.id, "details");
    const row = (key, value) => (value ? `<div class="k">${tr(key)}</div><div>${value}</div>` : "");
    const dialog = createDialog(this.panel.shadowRoot);
    dialog.innerHTML = `
      <div class="dlg-h"><span class="grow">${esc(code.name)}</span>
        <button class="icon-btn" data-act="close" title="${tr("close")}"><ha-icon icon="mdi:close"></ha-icon></button></div>
      <div class="dlg-b">
        ${code.qr_image ? `<img class="big-qr" src="${esc(code.qr_image)}" alt="QR">` : ""}
        <p class="big-code">${esc(code.manual_code_formatted)}</p>
        <p class="center muted">${tr("scan_hint")}</p>
        <div class="kv">
          ${row("qr_content", code.qr_payload ? `<code>${esc(code.qr_payload)}</code>` : "")}
          ${row("vendor_product", code.vendor_id !== null ? `${hex(code.vendor_id)} / ${hex(code.product_id)}` : "")}
          ${row("discriminator", code.discriminator ?? "")}
          ${row("discovery", esc(discovery))}
          ${row("area", area ? esc(area.name) : "")}
          ${row("device", device ? `<a href="/config/devices/device/${esc(device.id)}">${esc(deviceName(device))}</a>` : "")}
          ${row("note", code.note ? esc(code.note).replace(/\n/g, "<br>") : "")}
          ${row("created", esc(formatDate(hass, code.created_at)))}
          ${row("printed_at", esc(formatDate(hass, code.label_printed_at)))}
        </div>
        <div class="alert info">${tr("multi_admin")}</div>
      </div>
      <div class="dlg-a">
        <button class="btn danger" data-act="delete">${tr("delete")}</button><span class="spacer"></span>
        <button class="btn outline" data-act="copy">${tr("copy")}</button>
        ${code.qr_image ? `<button class="btn outline" data-act="print">${tr("print_labels")}</button>` : ""}
        <button class="btn" data-act="edit">${tr("edit")}</button>
      </div>`;
    dialog.addEventListener("click", async (ev) => {
      const act = ev.target.closest("[data-act]")?.dataset.act;
      if (act === "close") dialog.close();
      else if (act === "copy") this.panel.copyCode(code);
      else if (act === "edit") {
        dialog.close();
        this.panel.codeDialog.open(code);
      } else if (act === "print") {
        dialog.close();
        this.panel.labelsDialog.open(code);
      } else if (act === "delete") {
        if (!confirm(t(hass, "delete_confirm", { name: code.name }))) return;
        try {
          await api.remove(hass, code.id);
          dialog.close();
          await this.panel.reload();
        } catch (err) {
          toast(this.panel, errorText(hass, err));
        }
      }
    });
    dialog.showModal();
  }
}

export class LabelsDialog {
  constructor(panel) {
    this.panel = panel;
  }

  open(single = null) {
    const hass = this.panel.hass;
    const tr = (k, vars) => esc(t(hass, k, vars));
    const printable = this.panel.codes.filter((c) => c.qr_image);
    const missing = printable.filter((c) => !c.label_printed_at);
    const selections = {
      missing: () => missing,
      all: () => printable,
      single: () => (single ? [single] : []),
    };
    const dialog = createDialog(this.panel.shadowRoot);
    dialog.innerHTML = `
      <div class="dlg-h"><span class="grow">${tr("labels_title")}</span>
        <button class="icon-btn" data-act="close" title="${tr("close")}"><ha-icon icon="mdi:close"></ha-icon></button></div>
      <div class="dlg-b">
        <div class="field"><label>${tr("template")}</label><select id="template">
          <option value="a4">${tr("tpl_a4")}</option><option value="roll">${tr("tpl_roll")}</option></select></div>
        <div class="field"><label>${tr("selection")}</label><select id="selection">
          ${single ? `<option value="single">${tr("sel_single", { name: single.name })}</option>` : ""}
          <option value="missing">${tr("sel_missing", { count: missing.length })}</option>
          <option value="all">${tr("sel_all", { count: printable.length })}</option></select></div>
        <label class="check"><input type="checkbox" id="showName" checked>${tr("show_name")}</label>
        <label class="check"><input type="checkbox" id="showCode" checked>${tr("show_code")}</label>
        <label class="check"><input type="checkbox" id="showArea">${tr("show_area")}</label>
        <div id="msg"></div>
      </div>
      <div class="dlg-a">
        <button class="btn flat" data-act="close">${tr("close")}</button>
        <button class="btn outline" data-act="mark" disabled>${tr("mark_printed")}</button>
        <button class="btn" data-act="print">${tr("print")}</button>
      </div>`;
    const $ = (sel) => dialog.querySelector(sel);
    const selected = () => selections[$("#selection").value]();
    const message = (kind, text) => ($("#msg").innerHTML = `<div class="alert ${kind}">${esc(text)}</div>`);
    let printed = [];

    dialog.addEventListener("click", async (ev) => {
      const act = ev.target.closest("[data-act]")?.dataset.act;
      if (act === "close") dialog.close();
      else if (act === "print") {
        const codes = selected();
        if (!codes.length) return message("info", t(hass, "nothing_to_print"));
        const areaNames = Object.fromEntries(
          Object.values(this.panel.registries.areas).map((a) => [a.area_id, a.name]),
        );
        printLabels(
          codes,
          {
            template: $("#template").value,
            showName: $("#showName").checked,
            showCode: $("#showCode").checked,
            showArea: $("#showArea").checked,
          },
          areaNames,
        );
        printed = codes.map((c) => c.id);
        printed.forEach((id) => api.reveal(hass, id, "print"));
        $('[data-act="mark"]').disabled = false;
      } else if (act === "mark" && printed.length) {
        try {
          await api.markPrinted(hass, printed);
          toast(this.panel, t(hass, "marked_printed"));
          dialog.close();
          await this.panel.reload();
        } catch (err) {
          message("err", errorText(hass, err));
        }
      }
    });
    dialog.showModal();
  }
}

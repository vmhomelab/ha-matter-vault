// Backup (export/import) and settings dialogs.
import { api, downloadText, esc, toast } from "./api.js";
import { parseImportText, toCsv } from "./backup-format.js";
import { createDialog } from "./code-dialog.js";
import { errorText, formatDate, t } from "./i18n.js";
import { buildOverviewDocument, printDocument } from "./labels.js";

const stamp = () => new Date().toISOString().slice(0, 10);

export class BackupDialog {
  constructor(panel) {
    this.panel = panel;
  }

  open() {
    const hass = this.panel.hass;
    const tr = (k, vars) => esc(t(hass, k, vars));
    const dialog = createDialog(this.panel.shadowRoot);
    dialog.innerHTML = `
      <div class="dlg-h"><span class="grow">${tr("backup_title")}</span>
        <button class="icon-btn" data-act="close" title="${tr("close")}"><ha-icon icon="mdi:close"></ha-icon></button></div>
      <div class="dlg-b">
        <h3>${tr("export_title")}</h3>
        <p class="muted">${tr("export_text")}</p>
        <div class="alert err">${tr("export_warning")}</div>
        <div class="row-btns">
          <button class="btn outline" data-act="json"><ha-icon icon="mdi:code-json"></ha-icon>JSON</button>
          <button class="btn outline" data-act="csv"><ha-icon icon="mdi:file-delimited"></ha-icon>CSV</button>
          <button class="btn outline" data-act="pdf"><ha-icon icon="mdi:file-pdf-box"></ha-icon>${tr("export_pdf")}</button>
        </div>
        <h3>${tr("import_title")}</h3>
        <p class="muted">${tr("import_text")}</p>
        <input type="file" id="file" accept=".json,.csv,application/json,text/csv" hidden>
        <button class="btn outline" data-act="choose"><ha-icon icon="mdi:file-upload"></ha-icon>${tr("import_choose")}</button>
        <div id="msg"></div>
      </div>
      <div class="dlg-a">
        <button class="btn flat" data-act="close">${tr("close")}</button>
        <button class="btn" data-act="import" disabled>${tr("import_button")}</button>
      </div>`;
    const $ = (sel) => dialog.querySelector(sel);
    const message = (kind, html) => ($("#msg").innerHTML = `<div class="alert ${kind}">${html}</div>`);
    let records = [];

    $("#file").addEventListener("change", async (ev) => {
      const file = ev.target.files[0];
      ev.target.value = "";
      if (!file) return;
      records = [];
      $('[data-act="import"]').disabled = true;
      try {
        records = parseImportText(await file.text());
      } catch (err) {
        return message("err", esc(t(hass, "import_invalid", { error: err.message })));
      }
      if (!records.length) return message("err", tr("import_empty"));
      message("info", tr("import_ready", { count: records.length, file: file.name }));
      $('[data-act="import"]').disabled = false;
    });

    dialog.addEventListener("click", async (ev) => {
      const act = ev.target.closest("[data-act]")?.dataset.act;
      if (act === "close") return dialog.close();
      if (act === "choose") return $("#file").click();
      if (["json", "csv", "pdf"].includes(act)) {
        try {
          await this._export(act);
        } catch (err) {
          message("err", esc(errorText(hass, err)));
        }
      } else if (act === "import" && records.length) {
        $('[data-act="import"]').disabled = true;
        try {
          const result = await api.importCodes(hass, records);
          records = [];
          message(result.failed.length ? "err" : "ok", this._summary(result));
          await this.panel.reload(true);
        } catch (err) {
          message("err", esc(errorText(hass, err)));
        }
      }
    });
    dialog.showModal();
  }

  async _export(kind) {
    const hass = this.panel.hass;
    const data = await api.exportAll(hass);
    if (!data.codes.length) return toast(this.panel, t(hass, "export_empty"));
    if (kind === "json") {
      downloadText(`matter-vault-${stamp()}.json`, JSON.stringify(data, null, 2), "application/json");
    } else if (kind === "csv") {
      downloadText(`matter-vault-${stamp()}.csv`, toCsv(data), "text/csv;charset=utf-8");
    } else {
      const images = Object.fromEntries(this.panel.codes.map((c) => [c.manual_code, c.qr_image]));
      const withImages = { ...data, codes: data.codes.map((c) => ({ ...c, qr_image: images[c.manual_code] })) };
      printDocument(
        buildOverviewDocument(withImages, {
          title: t(hass, "overview_title"),
          meta: t(hass, "overview_meta", { count: data.codes.length, date: formatDate(hass, data.exported_at) }),
          warning: t(hass, "export_warning"),
          name: t(hass, "name"),
          code: t(hass, "pairing_code"),
          area: t(hass, "area"),
          note: t(hass, "note"),
        }),
      );
    }
    toast(this.panel, t(hass, "export_done", { count: data.codes.length }));
  }

  _summary(result) {
    const hass = this.panel.hass;
    const tr = (k, vars) => esc(t(hass, k, vars));
    const lines = [tr("import_added", { count: result.added.length })];
    if (result.skipped.length) {
      lines.push(tr("import_skipped", { count: result.skipped.length }));
      lines.push(
        `<ul>${result.skipped.map((s) => `<li>${tr("import_skipped_item", { name: s.name, existing: s.existing })}</li>`).join("")}</ul>`,
      );
    }
    if (result.failed.length) {
      lines.push(tr("import_failed", { count: result.failed.length }));
      lines.push(
        `<ul>${result.failed
          .map((f) => {
            const reason = errorText(hass, { code: f.error, translation_placeholders: f.placeholders });
            return `<li>${tr("import_row", { row: f.index + 1, name: f.name || "–" })}: ${esc(reason)}</li>`;
          })
          .join("")}</ul>`,
      );
    }
    return lines.join("<br>");
  }
}

export class SettingsDialog {
  constructor(panel) {
    this.panel = panel;
  }

  open() {
    const hass = this.panel.hass;
    const tr = (k) => esc(t(hass, k));
    const settings = this.panel.settings;
    const toggle = (key) => `<label class="check toggle"><input type="checkbox" id="${key}" ${settings[key] ? "checked" : ""}>
      <span><b>${tr(`setting_${key}`)}</b><br><span class="muted">${tr(`setting_${key}_help`)}</span></span></label>`;
    const dialog = createDialog(this.panel.shadowRoot);
    dialog.innerHTML = `
      <div class="dlg-h"><span class="grow">${tr("settings_title")}</span>
        <button class="icon-btn" data-act="close" title="${tr("close")}"><ha-icon icon="mdi:close"></ha-icon></button></div>
      <div class="dlg-b">
        ${toggle("mask_codes")}
        ${toggle("log_reveals")}
        <h3>${tr("card_title")}</h3>
        <p class="muted">${tr("card_help")}</p>
        <pre class="yaml">type: custom:matter-vault-card
title: Matter-Codes
area: kuche        # optional
show_qr: true</pre>
        <div id="msg"></div>
      </div>
      <div class="dlg-a">
        <button class="btn flat" data-act="close">${tr("cancel")}</button>
        <button class="btn" data-act="save">${tr("save")}</button>
      </div>`;
    dialog.addEventListener("click", async (ev) => {
      const act = ev.target.closest("[data-act]")?.dataset.act;
      if (act === "close") return dialog.close();
      if (act !== "save") return;
      try {
        this.panel.applySettings(
          await api.updateSettings(hass, {
            mask_codes: dialog.querySelector("#mask_codes").checked,
            log_reveals: dialog.querySelector("#log_reveals").checked,
          }),
        );
        toast(this.panel, t(hass, "settings_saved"));
        dialog.close();
      } catch (err) {
        dialog.querySelector("#msg").innerHTML = `<div class="alert err">${esc(errorText(hass, err))}</div>`;
      }
    });
    dialog.showModal();
  }
}

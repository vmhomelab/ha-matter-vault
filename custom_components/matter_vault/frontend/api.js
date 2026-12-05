// Websocket API + small DOM helpers for the Matter Vault panel.

export const api = {
  list: (hass) => hass.callWS({ type: "matter_vault/codes/list" }).then((r) => r.codes),
  add: (hass, data) => hass.callWS({ type: "matter_vault/codes/add", ...data }).then((r) => r.code),
  update: (hass, codeId, data) =>
    hass.callWS({ type: "matter_vault/codes/update", code_id: codeId, ...data }).then((r) => r.code),
  remove: (hass, codeId) => hass.callWS({ type: "matter_vault/codes/remove", code_id: codeId }),
  decode: (hass, payload) => hass.callWS({ type: "matter_vault/decode", payload }),
  markPrinted: (hass, codeIds) =>
    hass.callWS({ type: "matter_vault/labels/printed", code_ids: codeIds }),
  exportAll: (hass) => hass.callWS({ type: "matter_vault/export" }),
  importCodes: (hass, codes) => hass.callWS({ type: "matter_vault/import", codes }),
  settings: (hass) => hass.callWS({ type: "matter_vault/settings" }),
  updateSettings: (hass, data) => hass.callWS({ type: "matter_vault/settings/update", ...data }),
  // Fire-and-forget: logging must never block showing a code (or break on older backends).
  reveal: (hass, codeId, action) =>
    hass.callWS({ type: "matter_vault/codes/reveal", code_id: codeId, action }).catch(() => null),
};

export const DEFAULT_SETTINGS = { mask_codes: true, log_reveals: false };
export const UPDATED_EVENT = "matter_vault_updated";

/** Subscribe to vault changes; returns an unsubscribe function (never throws). */
export async function subscribeUpdates(hass, callback) {
  try {
    return await hass.connection.subscribeEvents(callback, UPDATED_EVENT);
  } catch {
    return () => {};
  }
}

/** Trigger a file download of the given text. */
export function downloadText(filename, text, mime) {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Load areas and devices from the registries (admin panel, so the full lists are fine). */
export async function loadRegistries(hass) {
  const [areas, devices] = await Promise.all([
    hass.callWS({ type: "config/area_registry/list" }),
    hass.callWS({ type: "config/device_registry/list" }),
  ]);
  const areaMap = Object.fromEntries(areas.map((a) => [a.area_id, a]));
  const deviceMap = Object.fromEntries(devices.map((d) => [d.id, d]));
  return { areas: areaMap, devices: deviceMap };
}

export function deviceName(device) {
  return device ? device.name_by_user || device.name || device.id : "";
}

export function isMatterDevice(device) {
  return (device?.identifiers || []).some((ident) => ident[0] === "matter");
}

/** Escape text for safe use inside HTML templates. */
export function esc(value) {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch],
  );
}

export function hex(value) {
  return value === null || value === undefined
    ? "–"
    : `0x${Number(value).toString(16).toUpperCase().padStart(4, "0")}`;
}

/** Copy text; falls back to execCommand when the Clipboard API is unavailable (plain HTTP). */
export async function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.cssText = "position:fixed;opacity:0;left:-9999px";
  document.body.appendChild(area);
  area.select();
  const ok = document.execCommand("copy");
  area.remove();
  if (!ok) throw new Error("copy failed");
}

/** Show a toast using Home Assistant's notification system. */
export function toast(element, message) {
  element.dispatchEvent(
    new CustomEvent("hass-notification", {
      detail: { message },
      bubbles: true,
      composed: true,
    }),
  );
}

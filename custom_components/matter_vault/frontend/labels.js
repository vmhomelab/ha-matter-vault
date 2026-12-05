// Label printing via a hidden iframe (no popup blockers, works inside the companion app WebView).
import { esc } from "./api.js";

export const TEMPLATES = {
  // Avery L7160 / Zweckform 3652-compatible: 3 x 7 labels of 63.5 x 38.1 mm on A4.
  a4: {
    page: "@page { size: A4; margin: 0; }",
    sheet: `.sheet { display: grid; grid-template-columns: repeat(3, 63.5mm); grid-auto-rows: 38.1mm;
      column-gap: 2.5mm; padding: 15.15mm 7.25mm 0; }
      .sheet:not(:last-child) { break-after: page; }`,
    perPage: 21,
    qr: 30,
  },
  // Brother DK-11209-style 62 x 29 mm die-cut labels, one per page.
  roll: {
    page: "@page { size: 62mm 29mm; margin: 0; }",
    sheet: `.sheet { display: block; } .label { width: 62mm; height: 29mm; break-after: page; }`,
    perPage: 1,
    qr: 25,
  },
};

function labelHtml(code, options, areaName, qrSize) {
  const lines = [];
  if (options.showName) lines.push(`<div class="n">${esc(code.name)}</div>`);
  if (options.showArea && areaName) lines.push(`<div class="a">${esc(areaName)}</div>`);
  if (options.showCode) lines.push(`<div class="c">${esc(code.manual_code_formatted)}</div>`);
  return `<div class="label">
    <img src="${esc(code.qr_image)}" style="width:${qrSize}mm;height:${qrSize}mm" alt="">
    <div class="txt"><div class="m">MATTER</div>${lines.join("")}</div>
  </div>`;
}

export function buildLabelDocument(codes, options, areaNames) {
  const tpl = TEMPLATES[options.template] || TEMPLATES.a4;
  const pages = [];
  for (let i = 0; i < codes.length; i += tpl.perPage) {
    const chunk = codes.slice(i, i + tpl.perPage);
    pages.push(
      `<div class="sheet">${chunk
        .map((code) => labelHtml(code, options, areaNames[code.area_id], tpl.qr))
        .join("")}</div>`,
    );
  }
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Matter Vault</title><style>
    ${tpl.page}
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; font-family: Roboto, Arial, sans-serif; color: #000; }
    ${tpl.sheet}
    .label { display: flex; align-items: center; gap: 2mm; padding: 2mm 3mm; overflow: hidden; }
    .label img { flex-shrink: 0; image-rendering: pixelated; }
    .txt { min-width: 0; }
    .m { font-size: 6pt; font-weight: 700; letter-spacing: 1pt; color: #444; }
    .n { font-size: 8pt; font-weight: 600; line-height: 1.15; max-height: 2.3em; overflow: hidden; }
    .a { font-size: 6.5pt; color: #444; }
    .c { font-family: "DejaVu Sans Mono", Consolas, monospace; font-size: 8.5pt; margin-top: 1mm; white-space: nowrap; }
  </style></head><body>${pages.join("")}</body></html>`;
}

/** Printable overview of all codes (use "Save as PDF" in the print dialog). */
export function buildOverviewDocument(data, texts) {
  const rows = data.codes
    .map(
      (code) => `<tr>
        <td class="q">${code.qr_image ? `<img src="${esc(code.qr_image)}" alt="">` : ""}</td>
        <td><div class="n">${esc(code.name)}</div>
          ${code.qr_payload ? `<div class="p">${esc(code.qr_payload)}</div>` : ""}</td>
        <td class="c">${esc(code.manual_code_formatted)}</td>
        <td>${esc(code.area_name || "")}${code.device_name ? `<div class="s">${esc(code.device_name)}</div>` : ""}</td>
        <td class="s">${esc(code.note || "").replace(/\n/g, "<br>")}</td>
      </tr>`,
    )
    .join("");
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(texts.title)}</title><style>
    @page { size: A4; margin: 12mm; }
    body { font-family: Roboto, Arial, sans-serif; color: #000; font-size: 9pt; margin: 0; }
    h1 { font-size: 15pt; margin: 0 0 1mm; }
    .meta { color: #444; margin-bottom: 2mm; }
    .warn { border: 1px solid #c62828; color: #c62828; padding: 2mm 3mm; margin-bottom: 4mm; font-weight: 600; }
    table { width: 100%; border-collapse: collapse; }
    th { text-align: left; font-size: 8pt; color: #444; border-bottom: 1.5px solid #000; padding: 1.5mm; }
    td { border-bottom: 1px solid #bbb; padding: 1.5mm; vertical-align: middle; }
    tr { break-inside: avoid; }
    td.q { width: 24mm; } td.q img { width: 22mm; height: 22mm; image-rendering: pixelated; display: block; }
    .n { font-weight: 600; font-size: 10pt; }
    .p, .c { font-family: "DejaVu Sans Mono", Consolas, monospace; }
    .p { font-size: 7pt; color: #444; word-break: break-all; }
    .c { font-size: 11pt; white-space: nowrap; }
    .s { font-size: 8pt; color: #444; }
  </style></head><body>
    <h1>${esc(texts.title)}</h1>
    <div class="meta">${esc(texts.meta)}</div>
    <div class="warn">${esc(texts.warning)}</div>
    <table><thead><tr><th>QR</th><th>${esc(texts.name)}</th><th>${esc(texts.code)}</th>
      <th>${esc(texts.area)}</th><th>${esc(texts.note)}</th></tr></thead>
    <tbody>${rows}</tbody></table></body></html>`;
}

/** Render an HTML document in a hidden iframe and open the browser print dialog. */
export function printDocument(html) {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
  frame.srcdoc = html;
  frame.onload = async () => {
    const doc = frame.contentDocument;
    await Promise.all(
      [...doc.images].map((img) => (img.complete ? null : new Promise((r) => (img.onload = img.onerror = r)))),
    );
    frame.contentWindow.focus();
    frame.contentWindow.print();
    // Remove after the dialog closed; the timeout covers browsers without afterprint.
    const cleanup = () => frame.remove();
    frame.contentWindow.addEventListener("afterprint", () => setTimeout(cleanup, 500));
    setTimeout(cleanup, 120000);
  };
  document.body.appendChild(frame);
}

/** Render the labels and open the browser print dialog. */
export function printLabels(codes, options, areaNames) {
  printDocument(buildLabelDocument(codes, options, areaNames));
}

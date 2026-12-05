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

/** Render the labels and open the browser print dialog. */
export function printLabels(codes, options, areaNames) {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
  frame.srcdoc = buildLabelDocument(codes, options, areaNames);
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

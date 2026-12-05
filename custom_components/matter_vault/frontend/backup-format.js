// Export/import file formats for Matter Vault (pure functions, no DOM).

export const CSV_COLUMNS = [
  "name",
  "manual_code",
  "qr_payload",
  "area_name",
  "device_name",
  "note",
  "created_at",
  "label_printed_at",
];

// Fields accepted by `matter_vault/import`; everything else is dropped.
const IMPORT_FIELDS = [
  "name",
  "manual_code",
  "qr_payload",
  "area_id",
  "area_name",
  "device_id",
  "note",
  "created_at",
  "label_printed_at",
];

// Header aliases (lower-case) so hand-made spreadsheets work too.
const HEADER_ALIASES = {
  name: "name",
  gerät: "name",
  geraet: "name",
  device: "name",
  manual_code: "manual_code",
  manual_code_formatted: "manual_code",
  kopplungscode: "manual_code",
  "setup code": "manual_code",
  "pairing code": "manual_code",
  code: "manual_code",
  qr_payload: "qr_payload",
  "qr-code": "qr_payload",
  qr: "qr_payload",
  area_name: "area_name",
  area: "area_name",
  bereich: "area_name",
  raum: "area_name",
  note: "note",
  notiz: "note",
  created_at: "created_at",
  label_printed_at: "label_printed_at",
};

const escapeCell = (value) => {
  const raw = value == null ? "" : String(value);
  // Quoting alone does not stop spreadsheets from interpreting text as formulas.
  const text = /^(?:\s*[=+\-@＝＋－＠]|[\t\r\n])/.test(raw) ? `'${raw}` : raw;
  return /[";\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export function toCsv(data) {
  const rows = [CSV_COLUMNS.join(";")];
  for (const code of data.codes) {
    rows.push(
      CSV_COLUMNS.map((column) =>
        escapeCell(column === "manual_code" ? code.manual_code_formatted : code[column]),
      ).join(";"),
    );
  }
  // BOM so Excel opens UTF-8 (umlauts) correctly; CRLF per RFC 4180.
  return `\uFEFF${rows.join("\r\n")}\r\n`;
}

export function parseCsv(text, delimiter) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        cell += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === delimiter) {
      row.push(cell);
      cell = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

const clean = (record) => {
  const out = {};
  for (const field of IMPORT_FIELDS) {
    const value = record[field];
    if (value == null) continue;
    const text = String(value).trim();
    if (text) out[field] = field === "note" ? String(value) : text;
  }
  return out;
};

function parseCsvRecords(text) {
  const firstLine = text.split(/\r?\n/, 1)[0];
  const delimiter = (firstLine.match(/;/g) || []).length >= (firstLine.match(/,/g) || []).length ? ";" : ",";
  const [header = [], ...rows] = parseCsv(text, delimiter);
  const columns = header.map((name) => HEADER_ALIASES[name.trim().toLowerCase()] || null);
  if (!columns.includes("manual_code") && !columns.includes("qr_payload")) {
    throw new Error("CSV needs a manual_code or qr_payload column");
  }
  return rows
    .map((cells) => {
      const record = {};
      columns.forEach((column, index) => {
        if (column && cells[index] != null && record[column] == null) record[column] = cells[index];
      });
      return clean(record);
    })
    .filter((record) => Object.keys(record).length);
}

export function parseImportText(text) {
  const body = text.replace(/^\uFEFF/, "").trim();
  if (body.startsWith("{") || body.startsWith("[")) {
    const data = JSON.parse(body);
    const codes = Array.isArray(data) ? data : data?.format === "matter_vault" ? data.codes : null;
    if (!Array.isArray(codes)) throw new Error("Not a Matter Vault export");
    return codes.filter((item) => item && typeof item === "object" && !Array.isArray(item)).map(clean);
  }
  return parseCsvRecords(body);
}

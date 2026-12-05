// Unit tests for export/import formats: run with `node --test tests/frontend/*.test.mjs`.
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  CSV_COLUMNS,
  parseCsv,
  parseImportText,
  toCsv,
} from "../../custom_components/matter_vault/frontend/backup-format.js";

const EXPORT = {
  format: "matter_vault",
  version: 1,
  exported_at: "2026-12-05T18:00:00+00:00",
  codes: [
    {
      name: "Steckdose; Küche",
      qr_payload: "MT:Y.K9042C00KA0648G00",
      manual_code: "34970112332",
      manual_code_formatted: "3497-011-2332",
      area_id: "kuche",
      area_name: "Küche",
      device_id: "abc",
      device_name: "Eve Energy",
      note: 'Aufkleber "hinten"\nim Karton',
      created_at: "2026-12-01T10:00:00+00:00",
      updated_at: "2026-12-01T10:00:00+00:00",
      label_printed_at: null,
    },
    {
      name: "Sensor",
      qr_payload: null,
      manual_code: "13857937746",
      manual_code_formatted: "1385-793-7746",
      area_id: null,
      area_name: null,
      device_id: null,
      device_name: null,
      note: null,
      created_at: "2026-12-02T10:00:00+00:00",
      updated_at: "2026-12-02T10:00:00+00:00",
      label_printed_at: null,
    },
  ],
};

test("CSV starts with BOM and semicolon header (Excel-friendly)", () => {
  const csv = toCsv(EXPORT);
  assert.ok(csv.startsWith("\uFEFF"));
  assert.equal(csv.slice(1).split("\r\n")[0], CSV_COLUMNS.join(";"));
});

test("CSV quotes delimiters, quotes and newlines and round-trips", () => {
  const records = parseImportText(toCsv(EXPORT));
  assert.equal(records.length, 2);
  assert.deepEqual(records[0], {
    name: "Steckdose; Küche",
    manual_code: "3497-011-2332",
    qr_payload: "MT:Y.K9042C00KA0648G00",
    area_name: "Küche",
    note: 'Aufkleber "hinten"\nim Karton',
    created_at: "2026-12-01T10:00:00+00:00",
  });
  assert.deepEqual(records[1], {
    name: "Sensor",
    manual_code: "1385-793-7746",
    created_at: "2026-12-02T10:00:00+00:00",
  });
});

test("CSV exports formula-like names and notes as literal text", () => {
  const csv = toCsv({ codes: [{ ...EXPORT.codes[0], name: "=1+1", note: "  @SUM(1)" }] });
  assert.ok(csv.includes("'=1+1;3497-011-2332;"));
  assert.ok(csv.includes(";'  @SUM(1);"));
});

test("CSV with comma delimiter and German headers", () => {
  const text = "Name,Kopplungscode,Bereich,Notiz\nLicht,3497 011 2332,Wohnzimmer,\n,,,\n";
  assert.deepEqual(parseImportText(text), [
    { name: "Licht", manual_code: "3497 011 2332", area_name: "Wohnzimmer" },
  ]);
});

test("CSV without a code column is rejected", () => {
  assert.throws(() => parseImportText("name;foo\nA;B\n"), /manual_code|qr_payload/);
});

test("parseCsv handles CRLF, escaped quotes and trailing newline", () => {
  assert.deepEqual(parseCsv('a;"b ""x"""\r\n1;"2\r\n3"\r\n', ";"), [
    ["a", 'b "x"'],
    ["1", "2\r\n3"],
  ]);
});

test("JSON export keeps area/device ids and drops unknown fields", () => {
  const records = parseImportText(JSON.stringify(EXPORT));
  assert.equal(records.length, 2);
  assert.equal(records[0].area_id, "kuche");
  assert.equal(records[0].device_id, "abc");
  assert.equal(records[0].manual_code, "34970112332");
  assert.equal(records[0].device_name, undefined);
  assert.equal(records[0].manual_code_formatted, undefined);
});

test("plain JSON array is accepted, non-objects are ignored", () => {
  const records = parseImportText(JSON.stringify([{ name: "A", qr_payload: "MT:X" }, 5, null]));
  assert.deepEqual(records, [{ name: "A", qr_payload: "MT:X" }]);
});

test("unknown JSON structure is rejected", () => {
  assert.throws(() => parseImportText('{"foo": 1}'));
  assert.throws(() => parseImportText("{broken"));
});

// Frontend unit tests (no dependencies): run with `node --test tests/frontend/`.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { STRINGS, errorText, t } from "../../custom_components/matter_vault/frontend/i18n.js";

const de = { locale: { language: "de" } };
const en = { locale: { language: "en" } };

test("German and English have the same keys", () => {
  assert.deepEqual(Object.keys(STRINGS.de).sort(), Object.keys(STRINGS.en).sort());
});

test("every codec reason has a translation", () => {
  const source = readFileSync(
    new URL("../../custom_components/matter_vault/payload.py", import.meta.url),
    "utf8",
  );
  const reasons = new Set([...source.matchAll(/InvalidPayload\([\s\S]*?,\s*"(\w+)"\s*\)/g)].map((m) => m[1]));
  reasons.add("missing");
  assert.ok(reasons.size >= 10, `found only ${reasons.size} reasons`);
  for (const reason of reasons) {
    assert.ok(STRINGS.en[`reason_${reason}`], `en reason_${reason}`);
    assert.ok(STRINGS.de[`reason_${reason}`], `de reason_${reason}`);
  }
});

test("placeholders are filled", () => {
  assert.equal(t(de, "sel_missing", { count: 3 }), "Ohne gedrucktes Etikett (3)");
  assert.equal(t({ language: "fr" }, "add"), "Add code");
});

test("errors are localised from code + placeholders", () => {
  const dup = { code: "duplicate_code", message: "code already stored as A", translation_placeholders: { name: "A" } };
  assert.equal(errorText(de, dup), "Dieser Code ist bereits als „A“ gespeichert.");
  assert.equal(errorText(en, dup), "This code is already stored as “A”.");

  const bad = { code: "invalid_code", message: "check digit mismatch", translation_placeholders: { reason: "check_digit" } };
  assert.equal(errorText(de, bad), "Ungültiger Matter-Code: Prüfziffer falsch – vermutlich ein Tippfehler");

  const unknownReason = { code: "invalid_code", message: "raw", translation_placeholders: { reason: "new_reason" } };
  assert.equal(errorText(en, unknownReason), "Invalid Matter code: raw");

  assert.equal(errorText(de, new Error("boom")), "Fehler: boom");
});

test("missing placeholders fall back to the raw message", () => {
  const legacy = { code: "duplicate_code", message: "code already stored as A" };
  assert.equal(errorText(de, legacy), "Fehler: code already stored as A");
  const legacyInvalid = { code: "invalid_code", message: "check digit mismatch" };
  assert.equal(errorText(en, legacyInvalid), "Invalid Matter code: check digit mismatch");
});

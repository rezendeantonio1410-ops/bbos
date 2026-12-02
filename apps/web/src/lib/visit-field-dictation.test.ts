import assert from "node:assert/strict";
import test from "node:test";
import { appendVisitSpeech, VisitSpeechTarget } from "./visit-field-dictation";

test("dictation preserves typed content and appends only complete nonempty speech", () => {
  assert.equal(appendVisitSpeech("Já conversei.", "  Vai receber amostras.  "), "Já conversei. Vai receber amostras.");
  assert.equal(appendVisitSpeech("Primeira linha\n", "Segunda linha"), "Primeira linha\nSegunda linha");
  assert.equal(appendVisitSpeech("Nome do contato", "   "), "Nome do contato");
  assert.equal(appendVisitSpeech("", "José"), "José");
});

test("a running recording cannot be redirected into another visit field", () => {
  const target = new VisitSpeechTarget<"contactName" | "facts" | "nextAction">();
  const fields = { contactName: "Maria", facts: "Conversa inicial.", nextAction: "" };
  const receive = (field: keyof typeof fields, text: string) => { fields[field] = appendVisitSpeech(fields[field], text); };
  assert.equal(target.begin("facts", false), true);
  assert.equal(target.begin("contactName", true), false);
  target.receive("Pediu degustação.", receive);
  assert.deepEqual(fields, { contactName: "Maria", facts: "Conversa inicial. Pediu degustação.", nextAction: "" });
  assert.equal(target.begin("nextAction", false), true);
  target.receive("Levar amostras na sexta.", receive);
  assert.equal(fields.nextAction, "Levar amostras na sexta.");
  assert.equal(fields.facts, "Conversa inicial. Pediu degustação.");
});

test("empty or unsolicited results do not write to any field", () => {
  const target = new VisitSpeechTarget<"facts">();
  let writes = 0;
  target.receive("Texto sem destino", () => writes++);
  target.begin("facts", false);
  target.receive("  ", () => writes++);
  assert.equal(writes, 0);
});

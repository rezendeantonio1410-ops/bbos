import assert from "node:assert/strict";
import test from "node:test";
import { splitVisitSpeech, spokenDate } from "./visit-speech-split";

const WED = new Date(2026, 11, 2); // quarta, 02/12/2026

test("datas faladas viram dia do calendário", () => {
  assert.equal(spokenDate("volto amanhã", WED), "2026-12-03");
  assert.equal(spokenDate("passo na sexta", WED), "2026-12-04");
  assert.equal(spokenDate("na quarta-feira", WED), "2026-12-09");
  assert.equal(spokenDate("semana que vem", WED), "2026-12-07");
  assert.equal(spokenDate("em 3 dias", WED), "2026-12-05");
  assert.equal(spokenDate("dia 1", WED), "2027-01-01");
  assert.equal(spokenDate("sem data", WED), null);
});

test("um relato só preenche contato, fatos, próxima ação e data", () => {
  const r = splitVisitSpeech("Falei com Ana, gostou do Gourmet e pediu 6 kg para teste. Volto sexta com a proposta de 20 kg.", WED);
  assert.equal(r.contactName, "Ana");
  assert.equal(r.facts, "Falei com Ana, gostou do Gourmet e pediu 6 kg para teste.");
  assert.equal(r.nextAction, "Volto sexta com a proposta de 20 kg");
  assert.equal(r.when, "2026-12-04");
});

test("sem próxima ação, tudo fica no relato", () => {
  const r = splitVisitSpeech("cliente fechado hoje, deixei catálogo", WED);
  assert.equal(r.nextAction, null);
  assert.equal(r.facts, "cliente fechado hoje, deixei catálogo");
  assert.equal(r.contactName, null);
});

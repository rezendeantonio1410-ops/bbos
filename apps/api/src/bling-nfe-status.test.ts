import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { blingNoteLooksAuthorized } from "./bling-nfe-status";

const key = "4".repeat(44);

test("nota autorizada no Bling é reconhecida pelo código ou pela chave com protocolo", () => {
  assert.equal(blingNoteLooksAuthorized({ situacao: 6 }), true);
  assert.equal(blingNoteLooksAuthorized({ situacao: { id: 7 } }), true);
  assert.equal(blingNoteLooksAuthorized({ situacao: 11, chaveAcesso: key, protocolo: "135300000000001" }), true);
});

test("rascunho, cancelada, rejeitada ou sem chave não contam como autorizada", () => {
  assert.equal(blingNoteLooksAuthorized({ situacao: 1 }), false);
  assert.equal(blingNoteLooksAuthorized({ situacao: 3, chaveAcesso: key, protocolo: "1" }), false);
  assert.equal(blingNoteLooksAuthorized({ situacao: 5 }), false);
  assert.equal(blingNoteLooksAuthorized({ situacao: 11, chaveAcesso: "123", protocolo: "1" }), false);
  assert.equal(blingNoteLooksAuthorized({}), false);
});

test("emissão reaproveita a nota já autorizada sem editar nem reenviar", () => {
  const source = readFileSync(join(__dirname, "integrations/bling/bling-outbox.service.ts"), "utf8");
  // Vale tanto a nota lida agora quanto o último aviso do Bling, venha o id de onde vier.
  assert.match(source, /reusedNoteAuthorized =\s*blingNoteLooksAuthorized\(fiscalDraft\) \|\|\s*\(await this\.blingWebhookSaysAuthorized\(row\.companyId, blingNfeId\)\)/);
  assert.doesNotMatch(source, /recoveredFromSalesOrder\) &&\s*blingNoteLooksAuthorized/);
  assert.match(source, /"eventName" LIKE 'invoice\.%'[\s\S]*payload->'data'->>'id'=\$2[\s\S]*ORDER BY "receivedAt" DESC LIMIT 1/);
  assert.match(source, /!reusedNoteAuthorized &&\s*!isExport &&\s*\(repairInvoiceDraftConsumerFinal \|\| recipientNeedsRepair\)/);
  assert.match(source, /const sendResult = reusedNoteAuthorized\s*\?\s*\{ alreadyAuthorizedInBling: true \}/);
  assert.match(source, /!reusedNoteAuthorized &&\s*order\.shippingProvider === "MELHOR_ENVIO"/);
});

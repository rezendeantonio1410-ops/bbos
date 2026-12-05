import assert from "node:assert/strict";
import { test } from "node:test";
import { detectDocumentType, payableDocumentStatus } from "./payable-document";

test("reconhece PDF e imagens pelos primeiros bytes", () => {
  assert.equal(detectDocumentType(Buffer.from("%PDF-1.7\n%âãÏÓ\n1 0 obj")), "application/pdf");
  assert.equal(detectDocumentType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])), "image/png");
  assert.equal(detectDocumentType(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0])), "image/jpeg");
  assert.equal(detectDocumentType(Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBP")])), "image/webp");
});

test("recusa arquivo que não é documento", () => {
  assert.equal(detectDocumentType(Buffer.from("<html><script>alert(1)</script></html>")), null);
  assert.equal(detectDocumentType(Buffer.from("MZ executável qualquer")), null);
  assert.equal(detectDocumentType(Buffer.from("%PDF")), null);
});

test("situação do documento da despesa", () => {
  assert.equal(payableDocumentStatus({ attachmentCount: 1, inboundNfe: false }), "ATTACHED");
  assert.equal(payableDocumentStatus({ attachmentCount: 0, documentUrl: "https://exemplo.test/fatura.pdf", inboundNfe: false }), "ATTACHED");
  assert.equal(payableDocumentStatus({ attachmentCount: 0, inboundNfe: true }), "INBOUND_NFE");
  assert.equal(payableDocumentStatus({ attachmentCount: 0, documentUrl: " ", inboundNfe: false }), "MISSING");
});

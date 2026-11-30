import assert from "node:assert/strict";
import test from "node:test";
import { SIGNA_INVOICE_PUSH_SQL, signaInvoicePush, type SignaInvoicePushRow } from "./signa-invoice-push";
import { MobileNotificationService } from "./mobile-notification.service";

const row: SignaInvoicePushRow = { companyId: "bispo", userId: "signa", orderId: "order", orderCode: "P-2026-000003", fiscalId: "nf125", number: "000125", invoiceStatus: "AUTHORIZED", eventType: "INVOICE_AUTHORIZED" };
test("NF autorizada avisa somente o destinatário e abre seu pedido sem expor dados fiscais", () => {
  const notice = signaInvoicePush(row)!;
  assert.deepEqual(notice.userIds, ["signa"]);
  assert.equal(notice.title, "NF-e 000125 autorizada");
  assert.equal(notice.href, "/parceiro?pedido=order");
  assert.equal(signaInvoicePush({ ...row, orderCode: "renamed" })?.idempotencyKey, notice.idempotencyKey);
  for (const invoiceStatus of ["PENDING", "REJECTED", "CANCELLED"]) assert.equal(signaInvoicePush({ ...row, invoiceStatus }), null);
  assert.equal(signaInvoicePush({ ...row, eventType: "INVOICE_REQUESTED" }), null);
  assert.match(SIGNA_INVOICE_PUSH_SQL, /u\.role='PARTNER'/);
  assert.match(SIGNA_INVOICE_PUSH_SQL, /o\."companyId"=e\."companyId"/);
  assert.match(SIGNA_INVOICE_PUSH_SQL, /o\."createdByStorefrontPartnerId"=p\.id/);
  assert.match(SIGNA_INVOICE_PUSH_SQL, /o\.status<>'CANCELLED'/);
});
test("consulta da inscrição é restrita ao usuário e aparelho atuais", async () => {
  const service = Object.create(MobileNotificationService.prototype);
  let lookup: unknown;
  service.db = { pushSubscription: { findFirst: async (query: unknown) => { lookup = query; return null; } } };
  assert.deepEqual(await service.subscriptionStatus("signa", "https://push.example/device"), { enabled: false });
  assert.deepEqual(lookup, { where: { userId: "signa", endpoint: "https://push.example/device", enabled: true }, select: { id: true } });
});

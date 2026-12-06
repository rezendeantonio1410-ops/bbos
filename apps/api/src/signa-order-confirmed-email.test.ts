import assert from "node:assert/strict";
import test from "node:test";
import { renderSignaOrderConfirmedEmail } from "./customer-email-template";
import { SalesOrderCustomerLifecycleService } from "./sales-order-customer-lifecycle.service";

const assets = { logoUrl: "https://example.test/logo.png", sealUrl: "https://example.test/seal.png" };

test("e-mail de confirmação Signa mostra datas, itens e condições", () => {
  const html = renderSignaOrderConfirmedEmail({
    orderCode: "P-2099-000001",
    orderDate: "2099-03-02T13:00:00.000Z",
    confirmedAt: "2099-03-02T18:00:00.000Z",
    expectedDeliveryDate: "2099-03-06T00:00:00.000Z",
    freightResponsibility: "PICKUP",
    paymentTerms: "À vista na emissão da NF-e",
    customerReference: "REF <1>",
    subtotalCents: 50000,
    totalCents: 50000,
    portalUrl: "https://example.test/parceiro?pedido=x",
    items: [{ name: "Café Teste 500 g", sku: "TST-500", quantity: 10, unitPriceCents: 5000, totalCents: 50000 }],
  }, assets);
  assert.match(html, /Pedido confirmado\./);
  assert.match(html, /Pedido feito em/);
  assert.match(html, /02\/03\/2099/);
  assert.match(html, /Retirada prevista/);
  assert.match(html, /06\/03\/2099/);
  assert.match(html, /10 pacotes/);
  assert.match(html, /TST-500/);
  assert.match(html, /À vista na emissão da NF-e/);
  assert.match(html, /REF &lt;1&gt;/);
  assert.match(html, /Acompanhar no portal/);
});

function serviceWith(customerName: string, email: string | null) {
  const inserts: unknown[][] = [];
  const service = new SalesOrderCustomerLifecycleService();
  Object.defineProperty(service, "database", {
    value: {
      $queryRawUnsafe: async (query: string) => query.includes('FROM "SalesOrderItem"')
        ? [{ name: "Café Teste", sku: "TST", quantity: 2, unitPrice: 10, totalAmount: 20 }]
        : [{ id: "order-1", companyId: "company-1", code: "P-2099-000002", orderType: "COMMERCIAL", customerName, email, subtotal: 20, totalAmount: 20, orderDate: new Date("2099-01-01T12:00:00Z"), expectedDeliveryDate: new Date("2099-01-05T00:00:00Z"), freightResponsibility: "PICKUP" }],
      $executeRawUnsafe: async (...args: unknown[]) => { inserts.push(args); return 1; },
    },
  });
  return { service, inserts };
}

test("confirmação vai só quando o cliente é a própria Signa, uma vez por pedido", async () => {
  const signa = serviceWith("Signa Coffee", "compras@example.test");
  assert.equal(await signa.service.enqueueSignaConfirmation("order-1"), true);
  assert.match(String(signa.inserts[0]![0]), /SIGNA_ORDER_CONFIRMED/);
  assert.equal(signa.inserts[0]![6], "notify:email:sales-order:order-1:signa-confirmed");
  assert.equal(signa.inserts[0]![4], "compras@example.test");

  const finalCustomer = serviceWith("Cliente Final Teste", "cliente@example.test");
  assert.equal(await finalCustomer.service.enqueueSignaConfirmation("order-1"), false);
  assert.equal(finalCustomer.inserts.length, 0);

  const noEmail = serviceWith("Signa Coffee", null);
  assert.equal(await noEmail.service.enqueueSignaConfirmation("order-1"), false);
});

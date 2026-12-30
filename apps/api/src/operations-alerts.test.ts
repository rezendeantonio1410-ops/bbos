import assert from "node:assert/strict";
import test from "node:test";
import {
  listingStockAlerts,
  listingReadAlert,
  normalizeListings,
  fiscalAlert,
  interstateIcmsFromPr,
  normalizeMlShipment,
  readableBlingError,
  shippingAlerts,
  shippingPlan,
  sortAlerts,
  type MlShipment,
} from "./operations-alerts";

const order = { key: "o1", orderId: "o1", orderCode: "B-2026-000999", customer: "Cliente Fictício" };

test("ICMS interestadual saindo do PR: 12% para S/SE (menos ES), 7% para o resto", () => {
  assert.equal(interstateIcmsFromPr("SP"), 12);
  assert.equal(interstateIcmsFromPr("sc"), 12);
  assert.equal(interstateIcmsFromPr("MT"), 7);
  assert.equal(interstateIcmsFromPr("ES"), 7);
  assert.equal(interstateIcmsFromPr("DF"), 7);
  assert.equal(interstateIcmsFromPr("PR"), null);
  assert.equal(interstateIcmsFromPr(""), null);
});

test("erro do Bling vira texto legível", () => {
  const raw = 'Falha no faturamento: Bling API 400 (POST /pedidos/vendas/1/gerar-nfe): {"error":{"type":"VALIDATION_ERROR","message":"Não foi possível gerar NF-e da venda","description":"A NF-e da venda não pode ser gerada devido a erros de validação.","fields":[{"code":74,"msg":"Houve um erro ao gerar o próximo número de nota fiscal."}]}}';
  assert.equal(readableBlingError(raw), "Houve um erro ao gerar o próximo número de nota fiscal.");
  assert.equal(readableBlingError(null), "");
});

test("conflito de numeração sugere o próximo número livre", () => {
  const alert = fiscalAlert({ ...order, message: "Houve um erro ao gerar o próximo número de nota fiscal.", lastNumber: 281 });
  assert.equal(alert.tone, "critical");
  assert.match(alert.title, /número em conflito/);
  assert.match(alert.solution, /282/);
  assert.ok(alert.steps?.some((s) => s.includes("282")));
  assert.equal(alert.action?.label, "Faturar de novo");
});

test("rejeição 539 (duplicidade) também é conflito de numeração", () => {
  assert.match(fiscalAlert({ ...order, message: "Duplicidade de NF-e com diferença na chave", sefazCode: 539 }).title, /número em conflito/);
});

test("rejeição 693 indica a alíquota certa pelo estado", () => {
  const mt = fiscalAlert({ ...order, customerState: "MT", message: "Rejeição 693: Alíquota de ICMS superior à definida para a operação interestadual" });
  assert.match(mt.title, /MT/);
  assert.match(mt.solution, /7%/);
  const sp = fiscalAlert({ ...order, customerState: "SP", message: "x", sefazCode: "693" });
  assert.match(sp.solution, /12%/);
});

test("rejeição 228 pede data de emissão de hoje", () => {
  assert.match(fiscalAlert({ ...order, message: "Rejeição 228: Data de Emissão muito atrasada" }).solution, /hoje/);
});

test("erro desconhecido ainda traz uma solução", () => {
  const alert = fiscalAlert({ ...order, message: "Algo inesperado" });
  assert.match(alert.solution, /Tentar faturar novamente/);
  assert.equal(alert.action?.href, "/pedidos?pedido=o1");
});

test("envio do ML: só entra o que falta despachar", () => {
  const ord = { id: 2000001, order_items: [{ item: { title: "Café Em Grãos Especial Bispo Doce De Leite 500g", seller_sku: "CLA-DOC-500" }, quantity: 2 }] };
  const ship = { id: 4890001, status: "ready_to_ship", substatus: "ready_to_print", shipping_option: { estimated_handling_limit: { date: "2026-12-30T23:59:00-03:00" } }, receiver_address: { receiver_name: "Comprador Fictício", city: { name: "Curitiba" }, state: { id: "BR-PR" } } };
  const row = normalizeMlShipment(ship, ord)!;
  assert.equal(row.shipmentId, "4890001");
  assert.equal(row.state, "PR");
  assert.equal(row.items[0]?.sku, "CLA-DOC-500");
  assert.equal(normalizeMlShipment({ ...ship, status: "shipped" }, ord), null);
});

const ship = (id: string, limit: string | null, sku: string, qty = 1, substatus = "ready_to_print"): MlShipment => ({
  shipmentId: id, orderId: id, status: "ready_to_ship", substatus, handlingLimit: limit, buyer: null, city: null, state: null, logistic: null,
  items: [{ sku, title: sku === "DOC" ? "Café em grãos especial Bispo Doce de Leite 500 g" : "Café em grãos especial Bispo Raro Microlote 250 g", quantity: qty }],
});

test("plano do dia: vencidos, de hoje, depois e lista de separação", () => {
  const now = new Date("2026-12-30T15:00:00Z"); // 12:00 em SP
  const plan = shippingPlan([
    ship("1", "2026-12-30T23:59:00-03:00", "DOC", 2),
    ship("2", "2026-12-29T23:59:00-03:00", "RAR", 1, "printed"),
    ship("3", "2027-01-02T23:59:00-03:00", "DOC", 5),
    ship("4", "2026-12-30T10:00:00-03:00", "DOC", 1, "printed"),
  ], now);
  assert.deepEqual(plan.counts, { due: 3, overdue: 1, today: 2, later: 1, toPrint: 1 });
  assert.deepEqual(plan.picking.map((p) => [p.title, p.quantity]), [["Doce de Leite 500 g", 3], ["Raro Microlote 250 g", 1]]);
  const alerts = sortAlerts(shippingAlerts(plan));
  assert.equal(alerts.length, 2);
  assert.match(alerts[0]!.title, /passou do prazo/);
  assert.match(alerts[1]!.title, /2 pacotes vencem hoje/);
  assert.match(alerts[1]!.why, /3× Doce de Leite 500 g/);
});

test("sem envios pendentes, sem aviso", () => {
  assert.deepEqual(shippingAlerts(shippingPlan([])), []);
});

test("estoque dos anúncios do ML: avisa quase acabando e pausado", () => {
  const listings = normalizeListings([
    { code: 200, body: { id: "MLB1", title: "Café Em Grãos Especial Exemplo Caramelo 500g", available_quantity: 2, status: "active", seller_custom_field: "EX-CAR-500" } },
    { code: 200, body: { id: "MLB2", title: "Café Em Grãos Especial Exemplo Doce 500g", available_quantity: 0, status: "paused", sub_status: ["out_of_stock"], seller_custom_field: "EX-DOC-500" } },
    { code: 200, body: { id: "MLB3", title: "Café Exemplo Intenso", available_quantity: 40, status: "active" } },
    { code: 404, body: { message: "not found" } },
  ]);
  assert.equal(listings.length, 3);
  const alerts = listingStockAlerts(listings);
  assert.deepEqual(alerts.map((a) => a.id), ["ml-stock-out", "ml-stock-low"]);
  assert.equal(alerts[0]!.tone, "critical");
  assert.match(alerts[0]!.title, /EX-DOC-500/);
  assert.match(alerts[1]!.title, /restam 2/);
  assert.match(alerts[0]!.action!.href, /MLB2/);
  assert.deepEqual(listingStockAlerts(normalizeListings([{ code: 200, body: { id: "MLB9", title: "x", available_quantity: 30, status: "active" } }])), []);
});

test("estoque do ML: leitura que falhou vira aviso, nunca \"tudo em dia\"", () => {
  assert.deepEqual(listingReadAlert({ listings: [], expected: 5, failure: null, checkedAt: "2026-01-01T00:00:00Z" }), []);
  const [alert] = listingReadAlert({ listings: [], expected: 5, failure: "Mercado Livre API 401", checkedAt: "2026-01-01T00:00:00Z" });
  assert.equal(alert!.id, "ml-stock-unread");
  assert.match(alert!.why, /401/);
});

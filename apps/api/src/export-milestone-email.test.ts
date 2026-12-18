import { test } from "node:test";
import assert from "node:assert/strict";
import { countryNameEn, exportMilestoneCopy, renderExportMilestoneEmail } from "./export-milestone-email";

const base = {
  orderCode: "B-2026-000001", customerName: "Cliente Exemplo", destination: "orlando", destCountry: "US",
  carrier: "FEDEX", trackingCode: "1234 5678 9012", carrierUrl: "https://www.fedex.com/fedextrack/?trknbr=123456789012",
};

test("cada movimento tem assunto e texto em inglês britânico", () => {
  const picked = exportMilestoneCopy({ ...base, milestone: "PICKED_UP", place: { city: "Londrina", label: "Londrina, PR", country: "BR" } });
  assert.equal(picked.subject, "Your order has been collected · B-2026-000001");
  assert.match(picked.body, /FedEx has collected your order from us in Londrina/);
  const gateway = exportMilestoneCopy({ ...base, milestone: "GATEWAY", place: { city: "Campinas", label: "Campinas, SP", country: "BR" } });
  assert.equal(gateway.body, "Your order has arrived in Campinas, SP, where it will be prepared for its international flight.");
  assert.equal(exportMilestoneCopy({ ...base, milestone: "ARRIVED", place: null }).heading, "Arrived in the United States");
  assert.equal(countryNameEn("IT"), "Italy");
});

test("o e-mail sai em inglês, com o rastreio e sem dados de preço", () => {
  const html = renderExportMilestoneEmail({ ...base, milestone: "DELIVERED", place: null, at: "2026-01-09T14:00:00Z" }, { logoUrl: "https://x/logo.png", sealUrl: "https://x/seal.png" });
  assert.match(html, /lang="en-GB"/);
  assert.match(html, /Dear Cliente,/);
  assert.match(html, /Track shipment on FedEx/);
  assert.match(html, /9 January 2026/);
  assert.doesNotMatch(html, /R\$/);
});

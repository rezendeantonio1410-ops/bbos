import assert from "node:assert/strict";
import test from "node:test";
import { inflateRawSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  bankBalanceAt, blingNoteIcms, buildZip, closeChecklist, closeMonth, crc32,
  movementsByState, nfeXmlTaxes, normalizeUf, toCsv, ufFromAccessKey,
} from "./accounting-close";

test("mês do fechamento: informado ou o anterior ao de hoje (horário de Brasília)", () => {
  assert.deepEqual(closeMonth("2030-02"), { month: "2030-02", from: "2030-02-01", to: "2030-03-01", label: "fevereiro de 2030" });
  assert.equal(closeMonth("2030-12").to, "2031-01-01");
  assert.equal(closeMonth(undefined, new Date("2030-01-01T02:00:00Z")).month, "2029-11"); // ainda 31/12 em Brasília
  assert.equal(closeMonth(undefined, new Date("2030-01-10T12:00:00Z")).month, "2029-12");
  assert.throws(() => closeMonth("2030-13"));
});

test("estado pela chave de acesso e exterior", () => {
  assert.equal(ufFromAccessKey("35" + "0".repeat(42)), "SP");
  assert.equal(ufFromAccessKey("41" + "1".repeat(42)), "PR");
  assert.equal(ufFromAccessKey("123"), null);
  assert.equal(normalizeUf("pr"), "PR");
  assert.equal(normalizeUf("Província fictícia"), "EX");
  assert.equal(normalizeUf(""), null);
});

test("ICMS lido do XML da nota de entrada", () => {
  const xml = `<nfeProc><NFe><infNFe><emit><enderEmit><UF>SP</UF></enderEmit></emit>
    <det><prod><CFOP>6102</CFOP></prod><imposto><ICMS><ICMS00><pICMS>12.0000</pICMS></ICMS00></ICMS></imposto></det>
    <total><ICMSTot><vBC>1000.00</vBC><vICMS>120.00</vICMS><vNF>1000.00</vNF></ICMSTot></total></infNFe></NFe></nfeProc>`;
  assert.deepEqual(nfeXmlTaxes(xml), { icmsBase: 1000, icms: 120, cfops: ["6102"], rates: [12], issuerUf: "SP" });
  assert.equal(nfeXmlTaxes(null), null);
});

test("ICMS e CST dos itens da nota emitida pelo Bling", () => {
  const note = { itens: [
    { cfop: "5101", impostos: { icms: { st: 40, valor: 0 } } },
    { cfop: "5101", impostos: { icms: { st: 0, valor: 1.2 } } },
  ] };
  assert.deepEqual(blingNoteIcms(note), { icms: 1.2, cst: ["00", "40"], cfops: ["5101"] });
});

test("vendas e compras por estado marcam o que é interestadual", () => {
  const rows = movementsByState(
    [{ uf: "PR", amount: 100, icms: 0 }, { uf: "PR", amount: 50, icms: 0 }, { uf: "EX", amount: 20, icms: 0 }],
    [{ uf: "SP", amount: 1000, icms: 120 }, { uf: "PR", amount: 300, icms: 0 }],
  );
  assert.deepEqual(rows.map((r) => [r.movement, r.uf, r.count, r.amount, r.icms, r.interstate]), [
    ["SALE", "PR", 2, 150, 0, false],
    ["SALE", "EX", 1, 20, 0, true],
    ["PURCHASE", "SP", 1, 1000, 120, true],
    ["PURCHASE", "PR", 1, 300, 0, false],
  ]);
});

test("saldo do banco anda para trás e para frente a partir do saldo conhecido", () => {
  const tx = [
    { date: "2030-05-10", amount: 100, direction: "CREDIT" },
    { date: "2030-05-31", amount: 40, direction: "DEBIT" },
    { date: "2030-06-02", amount: 10, direction: "CREDIT" },
    { date: "2030-06-05", amount: 5, direction: "DEBIT" },
  ];
  const start = { date: "2030-06-03", balance: 1000 };
  assert.equal(bankBalanceAt("2030-05-31", start, tx), 990);
  assert.equal(bankBalanceAt("2030-04-30", start, tx), 930);
  assert.equal(bankBalanceAt("2030-06-30", start, tx), 995);
  assert.equal(bankBalanceAt("2030-06-30", { date: null, balance: null }, tx), null);
});

test("fechamento trava sem comprovante e pede custo do estoque", () => {
  const steps = closeChecklist({
    outbound: { count: 3, amount: 300, withoutKey: 0 },
    inbound: { count: 2, amount: 200, withoutXml: 1 },
    bank: { count: 5 },
    payables: { paid: 4, amount: 400, withoutDocument: 4 },
    stock: { itemsWithoutCost: 2 },
  });
  assert.deepEqual(steps.map((s) => s.state), ["OK", "PENDING", "OK", "BLOCKED", "PENDING"]);
  assert.equal(steps[3]!.detail, "4 pagas · 0 com comprovante");
});

test("CSV abre no Excel brasileiro", () => {
  assert.equal(toCsv(["Nome", "Valor"], [["Café; verde", 10.5], [null, 3]]), '﻿Nome;Valor\r\n"Café; verde";10,5\r\n;3\r\n');
});

test("zip gerado sem dependência é lido de volta", () => {
  const zip = buildZip([{ name: "a/ç.txt", content: "olá" }, { name: "b.csv", content: Buffer.from("1;2") }]);
  assert.equal(zip.readUInt32LE(0), 0x04034b50);
  const nameLength = zip.readUInt16LE(26);
  const size = zip.readUInt32LE(18);
  assert.equal(zip.subarray(30, 30 + nameLength).toString("utf8"), "a/ç.txt");
  assert.equal(inflateRawSync(zip.subarray(30 + nameLength, 30 + nameLength + size)).toString("utf8"), "olá");
  assert.equal(zip.readUInt32LE(14), crc32(Buffer.from("olá")));
  const end = zip.subarray(zip.length - 22);
  assert.equal(end.readUInt32LE(0), 0x06054b50);
  assert.equal(end.readUInt16LE(10), 2);
  assert.equal(crc32(Buffer.from("123456789")), 0xcbf43926);
});

test("espaço do contador é leitura para o perfil Contabilidade", () => {
  const guard = readFileSync(join(__dirname, "role-access.guard.ts"), "utf8");
  assert.match(guard, /AccountingController: ACCOUNTING_READ/);
  const controller = readFileSync(join(__dirname, "accounting.controller.ts"), "utf8");
  assert.doesNotMatch(controller, /@(Post|Patch|Put|Delete)\(/);
  assert.match(controller, /"Content-Type": "application\/zip"/);
});

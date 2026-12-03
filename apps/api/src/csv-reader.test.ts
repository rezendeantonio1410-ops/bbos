import assert from "node:assert/strict";
import { test } from "node:test";
import { isXlsx, readCsvRows } from "./csv-reader";

test("CSV do Excel em português: ponto e vírgula, BOM, aspas e acentos", () => {
  const rows = readCsvRows(Buffer.from('﻿Cidade;Posto / Estabelecimento;Observações\r\nLondrina;"Posto A; Centro";"IE: 123 ""ativa"""\r\n\r\nCambé;Posto B;\r\n', "utf8"));
  assert.deepEqual(rows, [["Cidade", "Posto / Estabelecimento", "Observações"], ["Londrina", "Posto A; Centro", 'IE: 123 "ativa"'], ["Cambé", "Posto B", ""]]);
});

test("CSV com vírgula e quebra de linha dentro das aspas", () => {
  assert.deepEqual(readCsvRows(Buffer.from('nome,cidade\n"Linha 1\nLinha 2",Ibiporã', "utf8")), [["nome", "cidade"], ["Linha 1\nLinha 2", "Ibiporã"]]);
});

test("reconhece xlsx pelo começo do arquivo", () => {
  assert.equal(isXlsx(Buffer.from("PK\u0003\u0004resto")), true);
  assert.equal(isXlsx(Buffer.from("Cidade;Nome")), false);
});

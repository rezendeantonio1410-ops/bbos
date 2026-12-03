import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

// O navegador bloqueia o envio do formulário, sem aviso visível, se um campo
// "required" estiver vazio, mesmo escondido (cadastro de cliente final fechado)
// ou numa linha de produto em branco. Essas partes não podem travar o pedido.
const page = readFileSync(join(__dirname, "../app/parceiro/PartnerOrderWorkspace.tsx"), "utf8");

test("cadastro de cliente final dentro do pedido não usa campos obrigatórios do navegador", () => {
  assert.doesNotMatch(page, /<StateSelect ariaLabel="UF do cliente final"[^>]*\brequired\b/);
  assert.doesNotMatch(page, /<CitySelect ariaLabel="Cidade do cliente final"[^>]*\brequired\b/);
});

test("linha de produto vazia não trava o envio", () => {
  const select = page.slice(page.lastIndexOf("<select", page.indexOf('<option value="">Selecione o produto</option>')), page.indexOf('<option value="">Selecione o produto</option>'));
  assert.doesNotMatch(select, /\brequired\b/);
});

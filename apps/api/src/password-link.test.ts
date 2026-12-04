import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createPasswordLinkToken, passwordLinkStillValid, readPasswordLinkToken } from "./password-link";
import { renderStaffPasswordEmail } from "./staff-access-email";

const secret = "segredo-de-teste";
const now = Date.UTC(2030, 0, 1, 12);

test("convite vale 48 horas e só com a mesma senha (uso único)", () => {
  const token = createPasswordLinkToken({ userId: "user-1", passwordHash: "hash-antigo", purpose: "INVITE" }, secret, now);
  const link = readPasswordLinkToken(token, secret, now + 47 * 3600_000)!;
  assert.equal(link.userId, "user-1");
  assert.equal(link.purpose, "INVITE");
  assert.equal(passwordLinkStillValid(link, "hash-antigo"), true);
  assert.equal(passwordLinkStillValid(link, "hash-novo"), false);
  assert.equal(readPasswordLinkToken(token, secret, now + 49 * 3600_000), null);
});

test("troca de senha vale 1 hora", () => {
  const token = createPasswordLinkToken({ userId: "user-1", passwordHash: "h", purpose: "RESET" }, secret, now);
  assert.ok(readPasswordLinkToken(token, secret, now + 59 * 60_000));
  assert.equal(readPasswordLinkToken(token, secret, now + 61 * 60_000), null);
});

test("link alterado ou de outro segredo é recusado", () => {
  const token = createPasswordLinkToken({ userId: "user-1", passwordHash: "h", purpose: "INVITE" }, secret, now);
  const [body, signature] = token.split(".");
  const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body!, "base64url").toString()), u: "admin" })).toString("base64url");
  assert.equal(readPasswordLinkToken(`${forged}.${signature}`, secret, now), null);
  assert.equal(readPasswordLinkToken(token, "outro", now), null);
  assert.equal(readPasswordLinkToken("lixo", secret, now), null);
  assert.equal(readPasswordLinkToken(token, "", now), null);
  assert.throws(() => createPasswordLinkToken({ userId: "u", passwordHash: "h", purpose: "INVITE" }, ""));
});

test("e-mail de convite leva a chancela Bispo, o link e o prazo", () => {
  const html = renderStaffPasswordEmail(
    { purpose: "INVITE", name: "Contador Exemplo", url: "https://exemplo.test/definir-senha?token=abc", roleLabel: "Contabilidade", companyName: "Empresa Exemplo", hours: 48 },
    { logoUrl: "https://exemplo.test/logo.png", sealUrl: "https://exemplo.test/selo.jpg" },
  );
  assert.match(html, /Selo Bispo True Coffee/);
  assert.match(html, /Criar minha senha/);
  assert.match(html, /2 dias/);
  assert.match(html, /Contabilidade/);
  assert.match(html, /definir-senha\?token=abc/);
  assert.doesNotMatch(renderStaffPasswordEmail({ purpose: "RESET", name: "<b>x</b>", url: "https://e.test/definir-senha?token=1", hours: 1 }, { logoUrl: "", sealUrl: "" }), /<b>x<\/b>/);
});

test("rotas de senha são públicas, sem revelar quem tem acesso, e encerram as sessões", () => {
  const controller = readFileSync(join(__dirname, "staff-password.controller.ts"), "utf8");
  assert.equal((controller.match(/@Public\(\)/g) ?? []).length, 3);
  const service = readFileSync(join(__dirname, "staff-access.service.ts"), "utf8");
  assert.match(service, /Sempre responde igual/);
  assert.match(service, /authSession\.updateMany/);
  assert.match(service, /where: \{ id: user\.id, passwordHash: user\.passwordHash \}/);
  const admin = readFileSync(join(__dirname, "admin-users.controller.ts"), "utf8");
  assert.match(admin, /unusablePasswordHash\(\)/);
});

import assert from "node:assert/strict";
import test from "node:test";
import { databaseRuleMessage } from "./database-rule-error";

test("regra do banco vira mensagem clara para a tela", () => {
  const prisma = `Invalid prisma.salesOrder.update() invocation:\nError occurred during query execution:\nConnectorError(ConnectorError { user_facing_error: None, kind: QueryError(PostgresError { code: "P0001", message: "Pedido não possui baixa física de estoque para expedição", severity: "ERROR", detail: None, column: None, hint: None }), transient: false })`;
  assert.equal(databaseRuleMessage(new Error(prisma)), "Pedido não possui baixa física de estoque para expedição");
});

test("outros erros do banco continuam como erro interno", () => {
  assert.equal(databaseRuleMessage(new Error(`PostgresError { code: "23505", message: "duplicate key value" }`)), null);
  assert.equal(databaseRuleMessage(new Error("timeout")), null);
  assert.equal(databaseRuleMessage(null), null);
});

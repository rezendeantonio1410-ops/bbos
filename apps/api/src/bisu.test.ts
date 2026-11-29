import assert from "node:assert/strict";
import test from "node:test";
import { BisuService, bisuHistory, bisuSystem } from "./bisu";

test("histórico: só papéis válidos, começa e termina no usuário", () => {
  const h = bisuHistory([{ role: "assistant", content: "oi" }, { role: "system", content: "x" }, { role: "user", content: " Como estão as vendas? " }]);
  assert.deepEqual(h, [{ role: "user", content: "Como estão as vendas?" }]);
  assert.throws(() => bisuHistory([{ role: "assistant", content: "oi" }]));
  assert.throws(() => bisuHistory(null));
});

test("sistema: Bispo tem o manual do BBOS; parceiro só o portal, sem dados internos", () => {
  assert.match(bisuSystem("bispo"), /Central de comando/);
  assert.match(bisuSystem("bispo"), /desafio/);
  assert.match(bisuSystem("bispo"), /Antecipe-se/);
  assert.match(bisuSystem("partner", "Signa"), /Quando tiver dúvida/);
  const partner = bisuSystem("partner", "Signa Coffee");
  assert.match(partner, /Signa Coffee/);
  assert.match(partner, /Nunca fale de outros clientes/);
  assert.doesNotMatch(partner, /Fluxo de caixa \(\/financeiro/);
});

test("conversa: chama a ferramenta, devolve o dado e responde com a fonte", async () => {
  const calls: any[] = [];
  const fake = {
    create: async (params: any) => {
      calls.push(JSON.parse(JSON.stringify(params)));
      if (calls.length === 1) return { stop_reason: "tool_use", content: [{ type: "tool_use", id: "t1", name: "vendas_por_grupo", input: {} }] };
      return { stop_reason: "end_turn", content: [{ type: "text", text: "Novembro: R$ 100. [Central](/home)" }] };
    },
  };
  const bisu = new BisuService();
  bisu.setClient(fake as any);
  let ran = 0;
  const out = await bisu.chat({
    history: [{ role: "user", content: "Quanto vendemos?" }],
    tools: [{ name: "vendas_por_grupo", description: "Vendas.", link: "/home", run: async () => { ran++; return { total: 100 }; } }],
    system: bisuSystem("bispo"),
    userKey: "u1",
    today: "domingo, 29/11/2026",
  });
  assert.equal(ran, 1);
  assert.equal(out.answer, "Novembro: R$ 100. [Central](/home)");
  assert.deepEqual(out.sources, ["vendas_por_grupo"]);
  const second = calls[1];
  assert.equal(second.messages.at(-1).content[0].type, "tool_result");
  assert.equal(second.messages.at(-1).content[0].content, '{"total":100}');
  assert.equal(second.tools[0].strict, true);
  assert.match(second.system[1].text, /29\/11\/2026/);
});

test("ferramenta com erro vira resultado com is_error; recusa vira resposta educada", async () => {
  let n = 0;
  const bisu = new BisuService();
  bisu.setClient({ create: async (p: any) => {
    n++;
    if (n === 1) return { stop_reason: "tool_use", content: [{ type: "tool_use", id: "t1", name: "x", input: {} }] };
    assert.equal(p.messages.at(-1).content[0].is_error, true);
    return { stop_reason: "refusal", content: [] };
  } } as any);
  const out = await bisu.chat({ history: [{ role: "user", content: "?" }], tools: [{ name: "x", description: "x", link: "/", run: async () => { throw new Error("falhou"); } }], system: "s", userKey: "u2", today: "hoje" });
  assert.match(out.answer, /Não posso responder/);
});

test("BISU do vendedor: só a carteira dele, sem o guia da diretoria", () => {
  const s = bisuSystem("seller", "Vendedor");
  assert.match(s, /Fale só da carteira dele/);
  assert.match(s, /Nunca fale de outros vendedores, do caixa da Bispo/);
  assert.match(s, /Campo \(\/campo\)/);
  assert.doesNotMatch(s, /Financeiro · visão geral/);
});

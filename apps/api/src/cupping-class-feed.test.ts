import assert from "node:assert/strict";
import { test } from "node:test";
import { ClassFeed, cleanMessage } from "./cupping-class-feed";

test("reações: 1 por segundo por pessoa, contagem e janela do telão", () => {
  const feed = new ClassFeed();
  assert.equal(feed.react("s", "p1", "☕", 1000).ok, true);
  assert.equal(feed.react("s", "p1", "😍", 1500).ok, false);
  assert.equal(feed.react("s", "p2", "😍", 1500).ok, true);
  assert.equal(feed.react("s", "p1", "☕", 2100).ok, true);
  assert.throws(() => feed.react("s", "p1", "💩", 5000));
  const snap = feed.snapshot("s", 2200);
  assert.equal(snap.reactions.length, 3);
  assert.deepEqual(snap.counts[0], { emoji: "☕", count: 2 });
  // Depois de alguns segundos as reações saem do telão, a contagem fica.
  assert.equal(feed.snapshot("s", 60_000).reactions.length, 0);
  assert.equal(feed.snapshot("s", 60_000).counts.length, 2);
  // Cada aula tem o seu mural.
  assert.equal(feed.snapshot("outra", 2200).reactions.length, 0);
});

test("chat: 140 caracteres, palavrão vira •••, intervalo, pergunta, ocultar e pausar", () => {
  assert.equal(cleanMessage("Que café   bom\n!"), "Que café bom !");
  assert.equal(cleanMessage("que p0rra de café"), "que ••• de café");
  assert.equal(cleanMessage("Cuidado com o café quente"), "Cuidado com o café quente");
  assert.equal(cleanMessage("x".repeat(200)).length, 140);

  const feed = new ClassFeed();
  const m = feed.chat("s", "p1", "Maria Exemplo", "Qual a diferença entre málica e cítrica?", true, 1000);
  assert.equal(m.name, "Maria");
  assert.equal(m.question, true);
  assert.throws(() => feed.chat("s", "p1", "Maria", "outra", false, 3000), /Aguarde/);
  assert.throws(() => feed.chat("s", "p2", "João", "porra", false, 3000), /Escreva/);
  feed.chat("s", "p2", "João", "Senti chocolate!", false, 3000);
  feed.moderate("s", { hide: m.id });
  assert.deepEqual(feed.snapshot("s").messages.map((x) => x.text), ["Senti chocolate!"]);
  feed.moderate("s", { paused: true });
  assert.throws(() => feed.chat("s", "p3", "Ana", "oi", false, 20_000), /pausado/);
  assert.equal(feed.paused("s"), true);
});

"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { GraduationCap, Plus } from "lucide-react";
import { CoffeeDot } from "@/components/cupping-class-ui";
import { SIGNA_CLASS_COFFEES, STAGES } from "@/lib/cupping-class";

type Row = { id: string; code: string; title: string; status: string; coffees: number; participants: number; stage: number; createdAt: string };

/** Um café da Signa leva junto as notas e o perfil do rótulo; os outros, só o nome. */
const coffeeFor = (raw: string | undefined) => {
  const name = raw?.trim();
  const signa = SIGNA_CLASS_COFFEES.find((c) => c.name.localeCompare(name ?? "", "pt-BR", { sensitivity: "base" }) === 0);
  return signa ? { ...signa } : { name: name || undefined };
};

const stageLabel = (stage: number) => (stage < 0 ? "Sala de espera" : stage >= STAGES.length ? "Encerramento" : STAGES[stage]!.short);

export default function AulasPage() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [title, setTitle] = useState("Aula de prova · 4 cafés");
  const [count, setCount] = useState(4);
  const [names, setNames] = useState<string[]>([...SIGNA_CLASS_COFFEES.map((c) => c.name), "", ""]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    void fetch("/api/cupping-class/sessions", { credentials: "include", cache: "no-store" }).then((r) => r.json()).then((d) => setRows(Array.isArray(d) ? d : [])).catch(() => setRows([]));
  }, []);

  const create = async () => {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/cupping-class/sessions", { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title, coffees: Array.from({ length: count }, (_, i) => coffeeFor(names[i])) }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message ?? "Não foi possível criar a aula.");
      window.location.href = `/laboratorio/aula/${body.id}`;
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível criar a aula."); setBusy(false); }
  };

  return (
    <main className="mx-auto max-w-5xl p-4 sm:p-6">
      <p className="text-[12px] font-bold uppercase tracking-[.12em] text-[#e76500]">Laboratório · Treinamento</p>
      <h1 className="mt-1 flex items-center gap-2 text-2xl font-bold text-[#1d2d3e]"><GraduationCap size={24} /> Aula de apreciação</h1>
      <p className="mt-1 max-w-2xl text-sm text-stone-600">Você conduz etapa por etapa: copinhos dos 5 gostos, juntando gostos, cheiro do pó, cheiro da xícara, sabor, acidez, doçura, corpo, o que fica, gostou?, como eu tomaria e qual levaria. A turma entra pelo celular com um link ou QR, sem cadastro, e cada pessoa recebe o relatório da aula no final.</p>

      <section className="mt-5 rounded-2xl border border-stone-200 bg-[#fff] p-4">
        <h2 className="font-bold">Nova aula</h2>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <label className="min-w-[260px] flex-1 text-sm font-semibold">Nome da aula<input value={title} onChange={(e) => setTitle(e.target.value)} className="mt-1 w-full rounded-xl border border-stone-200 p-2.5 font-normal" /></label>
          <label className="text-sm font-semibold">Cafés<select value={count} onChange={(e) => setCount(Number(e.target.value))} className="mt-1 block rounded-xl border border-stone-200 p-2.5 font-normal">{[2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n} cafés</option>)}</select></label>
          <button onClick={() => void create()} disabled={busy || !title.trim()} className="inline-flex items-center gap-2 rounded-xl bg-[#1d2d3e] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50"><Plus size={16} /> {busy ? "Criando..." : "Criar aula"}</button>
        </div>
        <p className="mt-4 text-sm font-semibold">Nome de cada café, igual ao do pacote</p>
        <div className="mt-1.5 grid gap-2 sm:grid-cols-2 md:grid-cols-3">
          {Array.from({ length: count }, (_, i) => (
            <label key={i} className="flex items-center gap-2"><CoffeeDot code={String.fromCharCode(65 + i)} /><input value={names[i] ?? ""} maxLength={80} onChange={(e) => setNames((list) => list.map((n, j) => (j === i ? e.target.value : n)))} placeholder={["Ex.: Clássico", "Ex.: Frutado", "Ex.: Encorpado", "Ex.: Especial", "Nome do café", "Nome do café"][i]} className="w-full rounded-xl border border-stone-200 p-2.5 text-sm" /></label>
          ))}
        </div>
        <p className="mt-2 text-xs text-stone-500">Já vêm os 4 cafés da Signa, com as notas e o perfil do rótulo. Depois de criar, em “Cafés”, você completa origem e processo se quiser.</p>
        {error && <p className="mt-2 rounded-xl bg-red-50 p-2 text-sm text-red-700">{error}</p>}
      </section>

      <section className="mt-5 overflow-hidden rounded-2xl border border-stone-200 bg-[#fff]">
        <table className="w-full text-sm">
          <thead className="bg-stone-50 text-left text-[12px] uppercase tracking-wide text-stone-500"><tr><th className="px-4 py-2">Aula</th><th className="px-4 py-2">Cafés</th><th className="px-4 py-2 text-right">Pessoas</th><th className="px-4 py-2">Etapa</th><th className="px-4 py-2" /></tr></thead>
          <tbody>
            {rows === null && <tr><td colSpan={5} className="px-4 py-6 text-center text-stone-500">Carregando...</td></tr>}
            {rows?.length === 0 && <tr><td colSpan={5} className="px-4 py-6 text-center text-stone-500">Nenhuma aula ainda.</td></tr>}
            {rows?.map((row) => (
              <tr key={row.id} className="border-t border-stone-100">
                <td className="px-4 py-2.5"><b>{row.title}</b><p className="text-xs text-stone-500">{row.code} · {new Date(row.createdAt).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}</p></td>
                <td className="px-4 py-2.5"><span className="flex gap-1">{Array.from({ length: row.coffees }, (_, i) => <CoffeeDot key={i} code={String.fromCharCode(65 + i)} size={18} />)}</span></td>
                <td className="px-4 py-2.5 text-right tabular-nums">{row.participants}</td>
                <td className="px-4 py-2.5">{row.status === "OPEN" ? stageLabel(row.stage) : "Encerrada"}</td>
                <td className="px-4 py-2.5 text-right"><Link href={`/laboratorio/aula/${row.id}`} className="font-bold text-[#0a6ed1] hover:underline">Conduzir ›</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </main>
  );
}

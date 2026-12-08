"use client";

import { Suspense, useEffect, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { getApiBaseUrl } from "@/lib/api-url";
import { FAMILY_LABEL, STAGES, noteOf } from "@/lib/cupping-class";
import { CoffeeDot, CoffeeRadar, ConfidenceNote, LearningCurve, NoteImage, coffeeColor, type ConfidenceSummary, type LearningPoint } from "@/components/cupping-class-ui";

type CoffeeAnswer = { intensity?: number; descriptors?: string[] };
type Coffee = { code: string; name?: string; origin?: string; process?: string; notes?: string; reference?: Record<string, CoffeeAnswer> };
type StageAgg = { coffees: Array<{ code: string; mean?: number | null; descriptors?: Array<{ key: string; pct: number }>; firstPct?: number }> };
type Report = {
  title: string; code?: string; date?: string;
  participant: { name: string; city?: string | null };
  participants: number;
  answers: Record<string, Record<string, CoffeeAnswer> | string[] | undefined> & { favorite?: string[] };
  learning: LearningPoint[];
  summary: { family: string | null; confidence?: ConfidenceSummary; calibration: { pct: number | null }; radarStages: string[]; profile: Array<{ code: string; mine: Array<number | null>; class: Array<number | null> }>; myFavorite: string | null; classFavorite: string | null };
  classByStage: Record<string, StageAgg>;
  coffees: Coffee[];
  revealed: boolean;
};

const TASTE = STAGES.filter((s) => s.key !== "favorite");

function Dots({ value, classMean, color }: { value?: number; classMean?: number | null; color: string }) {
  return (
    <span className="inline-flex items-center gap-1" title={classMean ? `turma: ${classMean}` : undefined}>
      {[1, 2, 3, 4, 5].map((n) => <i key={n} className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: value && n <= value ? color : "#e3e7eb" }} />)}
      {classMean ? <span className="ml-1 text-[10px] text-stone-400">turma {classMean.toLocaleString("pt-BR")}</span> : null}
    </span>
  );
}

export default function RelatorioPage() {
  return <Suspense fallback={<main className="mx-auto max-w-md p-8 text-center text-stone-500">Montando seu relatório...</main>}><Relatorio /></Suspense>;
}

function Relatorio() {
  const { token } = useParams<{ token: string }>();
  const participantId = useSearchParams().get("p") ?? "";
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    void fetch(`${getApiBaseUrl()}/cupping-class/public/${token}/report?participantId=${encodeURIComponent(participantId)}`, { credentials: "omit", cache: "no-store" })
      .then(async (r) => { const body = await r.json(); if (!r.ok) throw new Error(body.message ?? "Relatório indisponível."); setReport(body as Report); })
      .catch((e) => setError(e instanceof Error ? e.message : "Relatório indisponível."));
  }, [token, participantId]);

  if (error) return <main className="mx-auto max-w-md p-8 text-center text-stone-600">{error}</main>;
  if (!report) return <main className="mx-auto max-w-md p-8 text-center text-stone-500">Montando seu relatório...</main>;

  const s = report.summary;
  const axes = s.radarStages.map((k) => STAGES.find((x) => x.key === k)?.short ?? k);
  const date = report.date ? new Date(report.date).toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric", timeZone: "America/Sao_Paulo" }) : "";
  const share = async () => {
    const url = window.location.href;
    if (navigator.share) await navigator.share({ title: `Meu relatório · ${report.title}`, url }).catch(() => undefined);
    else await navigator.clipboard?.writeText(url);
  };

  return (
    <main className="mx-auto max-w-[820px] bg-white px-5 py-6 text-[#1d2d3e] print:px-0 print:py-0">
      <style>{"@media print { @page { size: A4; margin: 14mm } .no-print { display: none !important } section { break-inside: avoid } }"}</style>
      <div className="no-print mb-5 flex gap-2">
        <button onClick={() => window.print()} className="flex-1 rounded-xl bg-[#1d2d3e] p-3 text-sm font-bold text-white">Salvar em PDF</button>
        <button onClick={() => void share()} className="flex-1 rounded-xl border border-stone-200 p-3 text-sm font-bold">Compartilhar</button>
      </div>

      <header className="flex flex-wrap items-end justify-between gap-4 border-b-2 border-[#1d2d3e] pb-4">
        <div>
          <img src="/brand/logo/bispo-logo-official-transparent.png" alt="Bispo Coffees" className="w-44" />
          <p className="mt-3 text-[11px] font-bold uppercase tracking-[.14em] text-[#e76500]">Relatório de prova · {report.title}</p>
          <h1 className="mt-1 text-3xl font-bold">{report.participant.name}</h1>
          <p className="text-sm text-stone-500">{[report.participant.city, date, report.code].filter(Boolean).join(" · ")}</p>
        </div>
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-stone-50 px-3 py-2"><b className="block text-xl">{s.calibration.pct ?? "—"}{s.calibration.pct !== null ? "%" : ""}</b><span className="text-[10px] text-stone-500">calibração</span></div>
          <div className="rounded-xl bg-stone-50 px-3 py-2"><b className="block text-xl">{s.myFavorite ?? "—"}</b><span className="text-[10px] text-stone-500">seu favorito</span></div>
          <div className="rounded-xl bg-stone-50 px-3 py-2"><b className="block text-xl">{report.participants}</b><span className="text-[10px] text-stone-500">na turma</span></div>
        </div>
      </header>

      <section className="mt-5 grid items-center gap-4 sm:grid-cols-[1fr_300px]">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[.14em] text-stone-500">Seu perfil</p>
          <h2 className="mt-1 text-2xl font-bold">{s.family ? `Provador de ${FAMILY_LABEL[s.family] ?? s.family}` : "Seu mapa dos cafés"}</h2>
          <p className="mt-2 text-sm text-stone-600">Cada forma do gráfico é um café, com a intensidade que você deu em cada etapa (de 1 a 5). Formas maiores e mais “pontudas” mostram cafés com personalidade marcante.</p>
          {s.classFavorite && <p className="mt-2 text-sm text-stone-600">O preferido da turma foi o <b>café {s.classFavorite}</b>{s.myFavorite === s.classFavorite ? ", o mesmo que o seu." : "."}</p>}
          <div className="mt-3 flex flex-wrap gap-3 text-xs">{s.profile.map((p) => <span key={p.code} className="flex items-center gap-1"><CoffeeDot code={p.code} size={14} />Café {p.code}</span>)}</div>
        </div>
        <CoffeeRadar axes={axes} series={s.profile.map((p) => ({ code: p.code, values: p.mine }))} size={300} />
      </section>

      {(s.confidence?.verdict || report.learning.some((p) => p.pct !== null)) && (
        <section className="mt-6 grid gap-4 sm:grid-cols-2">
          {s.confidence?.verdict && <div><ConfidenceNote confidence={s.confidence} /></div>}
          {report.learning.some((p) => p.pct !== null) && (
            <div className="rounded-2xl border border-stone-200 p-3">
              <p className="text-sm font-bold">A turma aprendendo</p>
              <p className="text-[12px] text-stone-500">Concordância média da turma com a referência, etapa por etapa.</p>
              <LearningCurve points={report.learning} />
            </div>
          )}
        </section>
      )}

      {report.coffees.map((coffee) => {
        const color = coffeeColor(coffee.code);
        const rank = report.answers.favorite?.indexOf(coffee.code) ?? -1;
        return (
          <section key={coffee.code} className="mt-6 overflow-hidden rounded-2xl border border-stone-200">
            <div className="flex items-center gap-3 p-4" style={{ background: `${color}14`, borderBottom: `3px solid ${color}` }}>
              <CoffeeDot code={coffee.code} size={38} />
              <div>
                <h3 className="text-lg font-bold">{coffee.name ?? `Café ${coffee.code}`}</h3>
                <p className="text-xs text-stone-600">{report.revealed ? [coffee.origin, coffee.process].filter(Boolean).join(" · ") || "—" : "Origem revelada pelo instrutor no fim da aula"}</p>
              </div>
              {rank >= 0 && <span className="ml-auto rounded-full bg-white px-3 py-1 text-sm font-bold">{rank + 1}º lugar {rank === 0 ? "❤" : ""}</span>}
            </div>
            <div className="divide-y divide-stone-100">
              {TASTE.map((stage) => {
                const mine = (report.answers[stage.key] as Record<string, CoffeeAnswer> | undefined)?.[coffee.code];
                const cls = report.classByStage[stage.key]?.coffees.find((c) => c.code === coffee.code);
                const ref = coffee.reference?.[stage.key];
                if (!mine && !cls?.mean) return null;
                return (
                  <div key={stage.key} className="grid gap-2 p-3 sm:grid-cols-[130px_1fr]">
                    <div><p className="text-sm font-bold">{stage.short}</p><Dots value={mine?.intensity} classMean={cls?.mean} color={color} /></div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(mine?.descriptors ?? []).map((key) => {
                        const note = noteOf(key);
                        return <span key={key} className="inline-flex items-center gap-1.5 rounded-full border border-stone-200 py-0.5 pl-0.5 pr-2.5 text-[12.5px]"><NoteImage note={note} size={24} />{note.label}{ref?.descriptors?.includes(key) ? <b className="text-[#256f3a]">✓</b> : null}</span>;
                      })}
                      {!mine?.descriptors?.length && <span className="text-xs text-stone-400">sem notas marcadas</span>}
                      {stage.key === "acidity" && (mine?.descriptors ?? []).map(noteOf).filter((n) => n.hint).map((n) => <p key={`h-${n.key}`} className="w-full text-[11.5px] text-stone-500">{n.label}: {n.hint}</p>)}
                      {cls?.descriptors?.[0] && <p className="w-full text-[11px] text-stone-400">Turma: {cls.descriptors.slice(0, 3).map((d) => `${noteOf(d.key).label} ${d.pct}%`).join(" · ")}</p>}
                    </div>
                  </div>
                );
              })}
            </div>
            {report.revealed && coffee.notes && <p className="border-t border-stone-100 p-3 text-[13px] text-stone-600"><b>Notas do instrutor:</b> {coffee.notes}</p>}
          </section>
        );
      })}

      <section className="mt-6 rounded-2xl bg-stone-50 p-4 text-[13px] text-stone-600">
        <p className="font-bold text-[#1d2d3e]">Como ler este relatório</p>
        <p className="mt-1">As bolinhas mostram a intensidade que você deu (1 a 5); “turma” é a média de todos. O ✓ marca as notas que coincidiram com a referência do instrutor. Calibração é o quanto você chegou perto dessa referência: ela melhora com prática, não com “paladar especial”.</p>
      </section>
      <p className="mt-6 text-center text-xs text-stone-400">Bispo Coffees · Antes de escolher cafés, aprendemos a entender de onde eles vêm.</p>
    </main>
  );
}

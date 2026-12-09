"use client";

import { Suspense, useEffect, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { getApiBaseUrl } from "@/lib/api-url";
import { FAMILY_LABEL, STAGES, coffeeLabel, noteOf } from "@/lib/cupping-class";
import { CoffeeDot, CoffeeRadar, NoteImage, coffeeColor, type ConfidenceSummary, type LearningPoint } from "@/components/cupping-class-ui";
import { TasteIntro } from "@/components/cupping-class-intro";

/**
 * Relatório final de cada participante (vira PDF pelo "Salvar em PDF").
 * Visual de objeto SAP (cabeçalho, quadros de números, tabelas) com um lado
 * lúdico (medalha do perfil, selos) e um guia de apoio para quem é leigo.
 */

type CoffeeAnswer = { intensity?: number; descriptors?: string[]; text?: string };
type Coffee = { code: string; name?: string; origin?: string; process?: string; notes?: string; reference?: Record<string, CoffeeAnswer> };
type StageAgg = { coffees: Array<{ code: string; mean?: number | null; descriptors?: Array<{ key: string; pct: number }>; firstPct?: number }> };
type Badge = { key: string; coffee?: string; count?: number };
type Report = {
  title: string; code?: string; date?: string;
  participant: { name: string; city?: string | null };
  participants: number;
  answers: Record<string, Record<string, CoffeeAnswer> | string[] | undefined> & { favorite?: string[] };
  learning: LearningPoint[];
  summary: {
    family: string | null; confidence?: ConfidenceSummary; calibration: { pct: number | null }; radarStages: string[];
    profile: Array<{ code: string; mine: Array<number | null>; class: Array<number | null> }>; myFavorite: string | null; classFavorite: string | null;
    myLearning?: Array<{ stage: string; pct: number | null; classPct: number | null }>; hits?: { hit: number; total: number }; badges?: Badge[];
  };
  classByStage: Record<string, StageAgg>;
  coffees: Coffee[];
  revealed: boolean;
};

const C = { ink: "#1d2d3e", muted: "#556b82", line: "#d9dfe5", bg: "#f5f6f7", pos: "#256f3a", neg: "#aa0808", brand: "#0070f2", crit: "#e76500" };
const TASTE = STAGES.filter((s) => s.key !== "favorite");
const stageShort = (key: string) => STAGES.find((s) => s.key === key)?.short ?? key;
const FAMILY_EMOJI: Record<string, string> = { frutas: "🍓", flores: "🌸", chocolate: "🍫", doces: "🍯", especiarias: "🌿", fermentados: "🍷" };
const VERDICT: Record<string, string> = { calibrado: "calibrada", "humilde-demais": "confie mais em você", equilibrado: "equilibrada" };

function badgeView(b: Badge, label: (code: string) => string) {
  switch (b.key) {
    case "nariz-afiado": return { emoji: "👃", title: "Nariz afiado", text: `${b.count} cheiros iguais aos da referência`, color: "#e9a23b" };
    case "cacador-acidez": return { emoji: "🍋", title: "Caçador(a) de acidez", text: `acertou o tipo de acidez do ${label(b.coffee ?? "")}`, color: "#2a9d8f" };
    case "radar-calibrado": return { emoji: "🎯", title: "Radar calibrado", text: "quando teve certeza, acertou mais", color: "#8e5ea2" };
    case "mesmo-gosto": return { emoji: "❤️", title: "Gosto da turma", text: `seu favorito (${label(b.coffee ?? "")}) foi o mesmo da turma`, color: "#bb0000" };
    case "explorador": return { emoji: "🧭", title: "Explorador(a)", text: `marcou ${b.count} notas diferentes`, color: "#0a6ed1" };
    case "escritor": return { emoji: "✍️", title: "Poeta do café", text: `escreveu ${b.count} anotações com as próprias palavras`, color: "#6b4a3a" };
    case "maratona": return { emoji: "🏁", title: "Do começo ao fim", text: "respondeu todas as etapas", color: "#256f3a" };
    default: return null;
  }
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
  const label = (code: string) => coffeeLabel(report.coffees, code);
  const axes = s.radarStages.map(stageShort);
  const date = report.date ? new Date(report.date).toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric", timeZone: "America/Sao_Paulo" }) : "";
  const learningRows = (s.myLearning ?? []).filter((r) => r.pct !== null && r.classPct !== null);
  const classAvg = learningRows.length ? Math.round(learningRows.reduce((t, r) => t + (r.classPct ?? 0), 0) / learningRows.length) : null;
  const cal = s.calibration.pct;
  const badges = [{ emoji: "🌱", title: "Primeira aula", text: "deu o primeiro passo para provar com atenção", color: "#256f3a" }, ...(s.badges ?? []).map((b) => badgeView(b, label)).filter((b): b is NonNullable<ReturnType<typeof badgeView>> => Boolean(b))];
  const share = async () => {
    const url = window.location.href;
    if (navigator.share) await navigator.share({ title: `Meu relatório de experiência sensorial · ${report.title}`, url }).catch(() => undefined);
    else await navigator.clipboard?.writeText(url);
  };

  const Shell = ({ subtitle }: { subtitle: string }) => (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b px-5 py-3 sm:px-6" style={{ borderColor: C.line }}>
      <img src="/brand/logo/bispo-logo-official-transparent.png" alt="Bispo Coffees" className="h-7 w-auto" />
      <span className="border-l pl-4 text-[13px]" style={{ borderColor: C.line, color: C.muted }}>{subtitle}</span>
      <div className="ml-auto flex flex-wrap gap-2 text-[11px]">
        {report.code && <span className="rounded border px-2 py-0.5" style={{ borderColor: C.line, color: C.muted }}>{report.code}</span>}
        {date && <span className="rounded border px-2 py-0.5" style={{ borderColor: C.line, color: C.muted }}>{date}</span>}
      </div>
    </div>
  );

  return (
    <div className="relatorio min-h-screen py-4 text-[#1d2d3e] print:py-0" style={{ background: "#e8ebee" }}>
      <style>{"@media print { @page { size: A4; margin: 10mm } html, body, .relatorio { background: #fff !important; -webkit-print-color-adjust: exact; print-color-adjust: exact } .no-print { display: none !important } .page { box-shadow: none !important; margin: 0 !important; } .keep { break-inside: avoid } .newpage { break-before: page } .radar svg { max-width: 200px !important } .p1 header { padding-top: 12px } }"}</style>
      <div className="no-print mx-auto mb-3 flex max-w-[820px] gap-2 px-3">
        <button onClick={() => window.print()} className="flex-1 rounded-xl bg-[#1d2d3e] p-3 text-sm font-bold text-white">Salvar em PDF</button>
        <button onClick={() => void share()} className="flex-1 rounded-xl border border-stone-300 bg-white p-3 text-sm font-bold">Compartilhar</button>
      </div>

      {/* ---------- Página 1: visão geral ---------- */}
      <article className="page p1 mx-auto max-w-[820px] shadow" style={{ background: "#ffffff" }}>
        <Shell subtitle="Relatório de experiência sensorial" />
        <header className="px-5 pt-5 sm:px-6">
          <div className="flex flex-wrap items-center gap-4">
            <div className="grid h-16 w-16 shrink-0 place-items-center rounded-full bg-[#fde9d4] text-3xl" style={{ boxShadow: `0 0 0 2px ${C.crit}` }}>☕</div>
            <div className="min-w-0 flex-1">
              <h1 className="text-[26px] font-bold leading-tight">{report.participant.name}</h1>
              <p className="text-[13px]" style={{ color: C.muted }}>{[report.participant.city, report.title, `turma de ${report.participants} pessoas`].filter(Boolean).join(" · ")}</p>
            </div>
            <div className="text-center">
              <div className="relative mx-auto grid h-[88px] w-[88px] place-items-center rounded-full text-4xl" style={{ background: "radial-gradient(circle at 35% 30%,#ffe6a8,#e9a23b 60%,#c77d12)", boxShadow: "0 3px 0 #a86a10" }}>
                <span className="absolute inset-[7px] rounded-full border-2 border-dashed border-white/60" />{s.family ? FAMILY_EMOJI[s.family] ?? "☕" : "☕"}
              </div>
              <b className="mt-1.5 block text-[12px]">{s.family ? `Perfil: ${FAMILY_LABEL[s.family] ?? s.family}` : "Perfil em formação"}</b>
              <span className="text-[10.5px]" style={{ color: C.muted }}>o que você mais percebeu</span>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-2.5 md:grid-cols-4 print:grid-cols-4">
            <Tile label="Calibração" value={cal === null ? "—" : `${cal}`} unit={cal === null ? "" : "%"} foot={cal === null ? "sem referência do instrutor" : classAvg !== null ? <>turma: {classAvg}% <Delta v={cal - classAvg} /></> : "quanto chegou perto da referência"}>
              {cal !== null && <Bullet value={cal} marker={classAvg} />}
            </Tile>
            <Tile label="Notas iguais à referência" value={s.hits?.total ? `${s.hits.hit}` : "—"} unit={s.hits?.total ? ` de ${s.hits.total}` : ""} foot="cada ✓ no relatório é uma delas" />
            <Tile label="Seu favorito" value={s.myFavorite ? label(s.myFavorite) : "—"} small foot={s.classFavorite ? (s.myFavorite === s.classFavorite ? "igual ao da turma ❤️" : `da turma: ${label(s.classFavorite)}`) : ""} dot={s.myFavorite ?? undefined} />
            <Tile label="Confiança × acerto" value={s.confidence?.verdict ? VERDICT[s.confidence.verdict] ?? "—" : "—"} small foot={s.confidence?.levels ? `com certeza: ${s.confidence.levels[2]?.pct ?? "—"}% · chutando: ${s.confidence.levels[0]?.pct ?? "—"}%` : ""} emoji="🎯" />
          </div>
          <nav className="mt-5 flex gap-5 overflow-x-auto border-b text-[13px]" style={{ borderColor: C.line, color: C.muted }}>
            {["Visão geral", "Conquistas", "Café a café", "Guia para casa"].map((t, i) => <a key={t} href={`#s${i}`} className={`whitespace-nowrap py-2.5 ${i === 0 ? "border-b-[3px] font-bold" : ""}`} style={i === 0 ? { color: C.brand, borderColor: C.brand } : undefined}>{t}</a>)}
          </nav>
        </header>

        <section id="s0" className="grid gap-3.5 p-5 sm:px-6 md:grid-cols-2 print:grid-cols-2 print:py-3">
          <div className="keep rounded-xl border p-3" style={{ borderColor: C.line }}>
            <h2 className="text-[15px] font-bold">Seu mapa dos cafés</h2>
            <p className="text-[12px]" style={{ color: C.muted }}>A força que você deu (1 a 5) em cada etapa. Forma maior = café mais marcante.</p>
            <div className="radar mt-2 flex justify-center"><CoffeeRadar axes={axes} series={s.profile.map((p) => ({ code: p.code, values: p.mine }))} size={280} /></div>
            <div className="mt-1 flex flex-wrap justify-center gap-3 text-[11.5px]" style={{ color: C.muted }}>{s.profile.map((p) => <span key={p.code} className="flex items-center gap-1"><CoffeeDot code={p.code} size={12} />{label(p.code)}</span>)}</div>
          </div>
          <div className="keep rounded-xl border p-3" style={{ borderColor: C.line }}>
            <h2 className="text-[15px] font-bold">Você × turma</h2>
            <p className="text-[12px]" style={{ color: C.muted }}>Quanto suas respostas chegaram perto da referência do instrutor, etapa por etapa.</p>
            {learningRows.length ? (
              <table className="mt-2 w-full text-[12.5px]">
                <tbody>
                  {learningRows.map((r) => (
                    <tr key={r.stage} className="border-b" style={{ borderColor: "#eef1f4" }}>
                      <td className="whitespace-nowrap py-1.5 pr-2">{stageShort(r.stage)}</td>
                      <td className="w-[45%] py-1.5">
                        <div className="relative h-3.5">
                          <span className="absolute left-0 top-[2px] h-2.5 rounded-r-[3px]" style={{ width: `${r.pct}%`, background: C.ink }} />
                          <span className="absolute top-0 h-3.5 w-[2px]" style={{ left: `${r.classPct}%`, background: C.crit }} />
                        </div>
                      </td>
                      <td className="py-1.5 pl-2 text-right font-bold tabular-nums">{r.pct}%</td>
                      <td className="whitespace-nowrap py-1.5 pl-2 text-right"><Delta v={(r.pct ?? 0) - (r.classPct ?? 0)} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : <p className="mt-3 rounded-lg p-3 text-[12.5px]" style={{ background: C.bg, color: C.muted }}>Esta comparação aparece quando o instrutor cadastra a referência de cada etapa.</p>}
            <div className="mt-2 flex gap-4 text-[11px]" style={{ color: C.muted }}><span className="flex items-center gap-1"><i className="inline-block h-2 w-4" style={{ background: C.ink }} />você</span><span className="flex items-center gap-1"><i className="inline-block h-3 w-[2px]" style={{ background: C.crit }} />média da turma</span></div>
            {s.confidence?.verdict && <p className="mt-3 rounded-lg bg-[#f4f1fb] p-2.5 text-[12px] text-[#4b2d7a]">{s.confidence.verdict === "calibrado" ? "🎯 Quando você disse “tenho certeza”, acertou mais. Seu radar interno funciona." : s.confidence.verdict === "humilde-demais" ? "🤔 Você acertou mesmo achando que estava chutando. Confie mais no seu nariz!" : "⚖️ Seu acerto foi parecido com ou sem certeza. A segurança vem com a prática."}</p>}
          </div>
        </section>

        <section id="s1" className="px-5 pb-5 sm:px-6 print:pb-3">
          <h2 className="text-[15px] font-bold">Suas conquistas</h2>
          <p className="mb-2.5 text-[12px]" style={{ color: C.muted }}>Selos ganhos durante a aula.</p>
          <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4 print:grid-cols-4">
            {badges.map((b) => (
              <div key={b.title} className="keep rounded-2xl border-2 border-dashed p-3 text-center text-[11.5px] print:p-2 print:text-[10.5px]" style={{ borderColor: b.color, background: `${b.color}0f` }}>
                <span className="block text-[28px] leading-none print:text-[22px]">{b.emoji}</span>
                <b className="mt-1.5 block text-[13px]">{b.title}</b>
                <span style={{ color: C.muted }}>{b.text}</span>
              </div>
            ))}
          </div>
        </section>
        <Foot left="Visão geral" hidePrint />
      </article>

      {/* ---------- Página 2: café a café ---------- */}
      <article id="s2" className="page newpage mx-auto mt-4 max-w-[820px] shadow print:mt-0" style={{ background: "#ffffff" }}>
        <Shell subtitle={`Café a café · ${report.participant.name}`} />
        <div className="p-5 sm:px-6">
          <div className="mb-3 flex flex-wrap gap-4 text-[11px]" style={{ color: C.muted }}>
            <span className="flex items-center gap-1"><i className="inline-block h-2 w-4 rounded-sm bg-[#a9b4be]" />força que você deu (1 a 5)</span>
            <span className="flex items-center gap-1"><i className="inline-block h-3 w-[2px]" style={{ background: C.ink }} />média da turma</span>
            <span><b style={{ color: C.pos }}>✓</b> igual à referência do instrutor</span>
          </div>
          {report.coffees.map((coffee) => <CoffeeTable key={coffee.code} report={report} coffee={coffee} label={label} />)}
        </div>
        <Foot left="Café a café" />
      </article>

      {/* ---------- Página 3+: guia de apoio ---------- */}
      <article id="s3" className="page newpage mx-auto mt-4 max-w-[820px] shadow print:mt-0" style={{ background: "#ffffff" }}>
        <Shell subtitle="Guia para continuar provando em casa" />
        <div className="p-5 sm:px-6">
          <h2 className="text-[22px] font-bold">Como o sabor funciona</h2>
          <p className="mb-4 text-[13px]" style={{ color: C.muted }}>Um resumo do que vimos na aula, para reler com calma.</p>
          <TasteIntro compact />

          <h2 className="keep mt-8 text-[22px] font-bold">As etapas da prova, em palavras simples</h2>
          <p className="mb-3 text-[13px]" style={{ color: C.muted }}>E um exercício com coisas da cozinha para treinar cada uma.</p>
          <table className="w-full border-collapse text-[12.5px]">
            <thead><tr className="text-left text-[11px]" style={{ background: C.bg, color: C.muted }}><th className="px-3 py-2 font-semibold">Etapa</th><th className="px-3 py-2 font-semibold">O que é</th><th className="px-3 py-2 font-semibold">Treine em casa</th></tr></thead>
            <tbody>
              {STAGES.map((st, i) => (
                <tr key={st.key} className="keep border-t align-top" style={{ borderColor: "#eef1f4" }}>
                  <td className="px-3 py-2"><b className="block">{i + 1}. {st.short}</b></td>
                  <td className="px-3 py-2">{st.simple}</td>
                  <td className="px-3 py-2" style={{ color: C.muted }}>{st.practice}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="keep mt-8 rounded-2xl p-4 text-[13px]" style={{ background: "#faf7f2" }}>
            <h3 className="text-[16px] font-bold">Para seu café do dia a dia ficar melhor</h3>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              <li><b>Proporção:</b> 1 colher de sopa cheia de pó (≈ 10 g) para cada xícara de 150 ml.</li>
              <li><b>Água:</b> quente, mas sem ferver. Desligue quando começar a borbulhar e espere uns 30 segundos.</li>
              <li><b>Açúcar:</b> prove primeiro sem. Lembre: o açúcar esconde a acidez e o amargo, e com eles boa parte do sabor.</li>
              <li><b>Guarde bem:</b> pacote bem fechado, longe do calor e da luz. Na geladeira, não (o café pega cheiro).</li>
              <li><b>Prove morno:</b> quente demais esconde o doce e as frutas.</li>
            </ul>
          </div>

          <div className="keep newpage mt-8">
            <h2 className="text-[22px] font-bold">Meu caderno de prova</h2>
            <p className="mb-3 text-[13px]" style={{ color: C.muted }}>Imprima e use nas próximas vezes. Dê uma nota de 1 a 5 e escreva o que lembrou.</p>
            <table className="w-full border-collapse text-[12px]">
              <thead><tr style={{ background: C.bg, color: C.muted }}>{["Café", "Cheiro", "Acidez", "Doçura", "Corpo", "Final", "Lembrou o quê?"].map((h) => <th key={h} className="border px-2 py-2 text-left font-semibold" style={{ borderColor: C.line }}>{h}</th>)}</tr></thead>
              <tbody>{Array.from({ length: 6 }, (_, i) => <tr key={i}>{Array.from({ length: 7 }, (_, j) => <td key={j} className="h-12 border" style={{ borderColor: C.line, width: j === 6 ? "34%" : j === 0 ? "18%" : undefined }} />)}</tr>)}</tbody>
            </table>
          </div>

          <div className="keep mt-6 rounded-xl p-3 text-[12px]" style={{ background: C.bg, color: C.muted }}>
            <b style={{ color: C.ink }}>Como ler este relatório.</b> A barra mostra a força que você deu (1 a 5) e o traço escuro, a média da turma. ✓ marca as notas iguais à referência do instrutor. Calibração é o quanto você chegou perto dessa referência: ela melhora com prática, não com “paladar especial”. Ninguém nasce provador: o cérebro aprende a dar nome aos cheiros com repetição.
          </div>
        </div>
        <Foot left="Guia para casa" />
      </article>
    </div>
  );
}

function Tile({ label, value, unit, foot, children, small, dot, emoji }: { label: string; value: string; unit?: string; foot?: React.ReactNode; children?: React.ReactNode; small?: boolean; dot?: string; emoji?: string }) {
  return (
    <div className="keep rounded-xl border px-3 py-2.5" style={{ borderColor: C.line }}>
      <small className="text-[11px]" style={{ color: C.muted }}>{label}</small>
      <div className={`mt-1 flex items-center gap-2 leading-tight ${small ? "text-[17px] font-semibold" : "text-[28px] font-light"}`}>
        {dot && <CoffeeDot code={dot} size={22} />}{emoji && <span>{emoji}</span>}
        <span className="truncate">{value}<span className="text-[14px]" style={{ color: C.muted }}>{unit}</span></span>
      </div>
      {children}
      {foot && <div className="mt-1 text-[10.5px]" style={{ color: C.muted }}>{foot}</div>}
    </div>
  );
}

function Bullet({ value, marker }: { value: number; marker: number | null }) {
  return (
    <div className="relative mt-1.5 h-2 rounded-sm" style={{ background: "#eef1f4" }}>
      <i className="absolute left-0 top-[1px] h-1.5 rounded-sm" style={{ width: `${Math.min(100, value)}%`, background: C.pos }} />
      {marker !== null && <em className="absolute -top-[3px] h-3.5 w-[2px]" style={{ left: `${marker}%`, background: C.ink }} />}
    </div>
  );
}

function Delta({ v }: { v: number }) {
  if (Math.abs(v) < 2) return <b className="text-[11px]" style={{ color: C.muted }}>● {v > 0 ? "+" : ""}{v}</b>;
  return <b className="text-[11px]" style={{ color: v > 0 ? C.pos : C.neg }}>{v > 0 ? "▲ +" : "▼ "}{v}</b>;
}

function Foot({ left, hidePrint }: { left: string; hidePrint?: boolean }) {
  return <div className={`flex flex-wrap gap-3 px-5 py-3 text-[11px] sm:px-6 ${hidePrint ? "print:hidden" : ""}`} style={{ background: C.bg, color: C.muted }}><span>{left}</span><span className="ml-auto">Bispo Coffees · Antes de escolher cafés, aprendemos a entender de onde eles vêm.</span></div>;
}

function CoffeeTable({ report, coffee, label }: { report: Report; coffee: Coffee; label: (code: string) => string }) {
  const color = coffeeColor(coffee.code);
  const rank = report.answers.favorite?.indexOf(coffee.code) ?? -1;
  const medal = ["🥇", "🥈", "🥉"][rank] ?? "";
  return (
    <section className="keep mb-4 overflow-hidden rounded-xl border" style={{ borderColor: C.line }}>
      <div className="flex items-center gap-3 px-3 py-2.5" style={{ background: `${color}14`, borderBottom: `3px solid ${color}` }}>
        <CoffeeDot code={coffee.code} size={30} />
        <div className="min-w-0">
          <h3 className="text-[15px] font-bold">{label(coffee.code)}</h3>
          <p className="text-[11px]" style={{ color: C.muted }}>{report.revealed ? [coffee.origin, coffee.process].filter(Boolean).join(" · ") || " " : "Ficha revelada pelo instrutor no fim da aula"}</p>
        </div>
        {rank >= 0 && <span className="ml-auto whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[12px] font-bold" style={{ borderColor: C.line, background: "#fff" }}>{medal} {rank + 1}º lugar</span>}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] border-collapse text-[12px]">
          <thead><tr className="text-left text-[10.5px]" style={{ background: C.bg, color: C.muted }}><th className="w-[110px] px-3 py-1.5 font-semibold">Etapa</th><th className="w-[130px] px-3 py-1.5 font-semibold">Força (1–5)</th><th className="px-3 py-1.5 font-semibold">Suas notas</th><th className="w-[140px] px-3 py-1.5 font-semibold">A turma sentiu</th></tr></thead>
          <tbody>
            {TASTE.map((stage) => {
              const mine = (report.answers[stage.key] as Record<string, CoffeeAnswer> | undefined)?.[coffee.code];
              const cls = report.classByStage[stage.key]?.coffees.find((c) => c.code === coffee.code);
              const ref = coffee.reference?.[stage.key];
              if (!mine && !cls?.mean) return null;
              const top = cls?.descriptors?.[0];
              return (
                <tr key={stage.key} className="border-t align-middle" style={{ borderColor: "#eef1f4" }}>
                  <td className="whitespace-nowrap px-3 py-1 font-bold">{stage.short}</td>
                  <td className="px-3 py-1.5">
                    <div className="relative h-3.5 w-[110px]">
                      <span className="absolute inset-y-[2px] left-0 right-0 rounded-sm" style={{ background: "#f0f2f4" }} />
                      {mine?.intensity ? <span className="absolute left-0 top-[2px] h-2.5 rounded-r-[3px]" style={{ width: `${(mine.intensity / 5) * 100}%`, background: color }} /> : null}
                      {cls?.mean ? <span className="absolute top-0 h-3.5 w-[2px]" style={{ left: `${(cls.mean / 5) * 100}%`, background: C.ink }} /> : null}
                    </div>
                  </td>
                  <td className="px-3 py-1.5">
                    <div className="flex flex-wrap items-center gap-1">
                      {(mine?.descriptors ?? []).map((key) => {
                        const note = noteOf(key);
                        return <span key={key} className="inline-flex items-center gap-1 rounded-full border py-px pl-px pr-2" style={{ borderColor: C.line }}><NoteImage note={note} size={20} />{note.label}{ref?.descriptors?.includes(key) ? <b style={{ color: C.pos }}>✓</b> : null}</span>;
                      })}
                      {!mine?.descriptors?.length && !mine?.text && <span className="text-[11px] text-stone-400">sem notas</span>}
                    </div>
                    {mine?.text && <p className="mt-1 text-[11.5px] italic" style={{ color: C.ink }}>“{mine.text}”</p>}
                  </td>
                  <td className="px-3 py-1 text-[11px]" style={{ color: C.muted }}>{top ? `${noteOf(top.key).label} ${top.pct}%` : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {report.revealed && coffee.notes && <p className="border-t px-3 py-2 text-[11.5px]" style={{ borderColor: "#eef1f4", color: C.muted }}><b style={{ color: C.ink }}>Notas do instrutor:</b> {coffee.notes}</p>}
      <div className="border-t px-3 py-2" style={{ borderColor: "#eef1f4" }}>
        <p className="text-[11px] font-semibold" style={{ color: C.muted }}>✍️ Anote aqui o que mais gostou neste café</p>
        <div className="mt-3 border-b border-dashed" style={{ borderColor: C.line }} />
        <div className="mt-5 border-b border-dashed" style={{ borderColor: C.line }} />
      </div>
    </section>
  );
}

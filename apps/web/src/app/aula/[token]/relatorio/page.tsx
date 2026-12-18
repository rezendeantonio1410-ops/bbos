"use client";

import { Suspense, useEffect, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { getApiBaseUrl } from "@/lib/api-url";
import { CUPS, FAMILY_LABEL, MIX_EXPERIMENTS, NOTE_ACIDS, NOTE_GROUPS, STAGES, TASTE_EMOJI, TASTE_LABEL, coffeeLabel, noteOf } from "@/lib/cupping-class";
import { CoffeeDot, coffeeColor } from "@/components/cupping-class-ui";
import { CodeBadge, FlavorWheel } from "@/components/cupping-class-notes";
import { TasteIntro } from "@/components/cupping-class-intro";
import { MatchReport, type ProfileMatch, type ResultCoffee } from "@/components/cupping-class-result";

/**
 * Relatório final de cada participante (vira PDF pelo "Salvar em PDF").
 * Visual de objeto SAP (cabeçalho, quadros de números, tabelas) com um lado
 * lúdico (medalha do perfil, selos) e um guia de apoio para quem é leigo.
 */

type CoffeeAnswer = { intensity?: number; descriptors?: string[]; text?: string };
type Coffee = ResultCoffee;
type MixAgg = { n: number; options: Array<{ key: string; count: number; pct: number }> };
type Top = { key: string; pct: number };
type StageAgg = { coffees?: Array<{ code: string; flavor?: Top[]; acidity?: Top[]; aftertaste?: Top[] }> };
type Badge = { key: string; coffee?: string; count?: number };
type Report = {
  title: string; code?: string; date?: string;
  participant: { name: string; city?: string | null };
  participants: number;
  answers: { [stage: string]: unknown; favorite?: string[] };
  summary: {
    family: string | null; favoriteTaste?: string | null; tried?: string[];
    mixes?: { mine: { saltBitter?: string; saltSweet?: string; sugarAcid?: string }; saltBitter: MixAgg; saltSweet?: MixAgg; sugarAcid: MixAgg };
    badges?: Badge[];
    wheel?: { flavor: Record<string, string[]>; acidity: Record<string, string[]>; aftertaste: Record<string, string[]>; families: Array<{ family: string; count: number }>; total: number };
    recommendations?: Array<{ code: string; name: string | null; matched: string[] }>;
  };
  classByStage: Record<string, StageAgg>;
  coffees: Coffee[];
  revealed: boolean;
  match?: ProfileMatch | null;
};

const C = { ink: "#1d2d3e", muted: "#556b82", line: "#d9dfe5", bg: "#f5f6f7", pos: "#256f3a", neg: "#aa0808", brand: "#0070f2", crit: "#e76500" };
const FAMILY_EMOJI: Record<string, string> = { frutas: "🍓", flores: "🌸", chocolate: "🍫", doces: "🍯", especiarias: "🌿", fermentados: "🍷" };

function badgeView(b: Badge, label: (code: string) => string) {
  switch (b.key) {
    case "primeiros-gostos": return { emoji: "👅", title: "Os 4 copinhos", text: "provou doce, ácido, salgado e amargo", color: "#e9a23b" };
    case "cientista": return { emoji: "🧪", title: "Cientista do sabor", text: "fez os 3 experimentos de juntar gostos", color: "#2a9d8f" };
    case "mesmo-gosto": return { emoji: "❤️", title: "Gosto da turma", text: `seu favorito (${label(b.coffee ?? "")}) foi o mesmo da turma`, color: "#bb0000" };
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
  const wheel = s.wheel ?? { flavor: {}, acidity: {}, aftertaste: {}, families: [], total: 0 };
  const topFamilies = wheel.families.slice(0, 2).map((f) => FAMILY_LABEL[f.family] ?? f.family);
  const date = report.date ? new Date(report.date).toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric", timeZone: "America/Sao_Paulo" }) : "";
  const badges = [{ emoji: "🌱", title: "Primeira aula", text: "deu o primeiro passo para provar com atenção", color: "#256f3a" }, ...(s.badges ?? []).map((b) => badgeView(b, label)).filter((b): b is NonNullable<ReturnType<typeof badgeView>> => Boolean(b))];
  const share = async () => {
    const url = window.location.href;
    if (navigator.share) await navigator.share({ title: `Meu relatório da aula · ${report.title}`, url }).catch(() => undefined);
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
        <button onClick={() => void share()} className="flex-1 rounded-xl border border-stone-300 bg-[#fff] p-3 text-sm font-bold">Compartilhar</button>
      </div>

      {/* ---------- Página 1: visão geral ---------- */}
      <article className="page p1 mx-auto max-w-[820px] shadow" style={{ background: "#ffffff" }}>
        <Shell subtitle="Relatório da aula de apreciação" />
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

          <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-3 print:grid-cols-3">
            <Tile label="Sabores encontrados" value={String(wheel.total)} small emoji="🎨" foot={`nos ${report.coffees.length} cafés da aula`} />
            <Tile label="Seu gosto preferido" value={s.favoriteTaste ? TASTE_LABEL[s.favoriteTaste] ?? s.favoriteTaste : "—"} small emoji={s.favoriteTaste ? TASTE_EMOJI[s.favoriteTaste] : undefined} foot="o copinho que você mais curtiu" />
            <Tile label="Sua roda puxa para" value={topFamilies[0] ?? "—"} small emoji="☕" foot={topFamilies[1] ? `e também ${topFamilies[1]}` : "a família que você mais encontrou"} />
          </div>
          <nav className="mt-5 flex gap-5 overflow-x-auto border-b text-[13px]" style={{ borderColor: C.line, color: C.muted }}>
            {["Roda dos sabores", "Conquistas", "Café a café", "Guia para casa"].map((t, i) => <a key={t} href={`#s${i}`} className={`whitespace-nowrap py-2.5 ${i === 0 ? "border-b-[3px] font-bold" : ""}`} style={i === 0 ? { color: C.brand, borderColor: C.brand } : undefined}>{t}</a>)}
          </nav>
        </header>

        <section id="s0" className="grid gap-3.5 p-5 sm:px-6 md:grid-cols-2 print:grid-cols-2 print:py-3">
          <div className="keep rounded-xl border p-3 md:col-span-2 print:col-span-2" style={{ borderColor: C.line }}>
            <h2 className="text-[15px] font-bold">Sua roda dos sabores</h2>
            <p className="text-[12px]" style={{ color: C.muted }}>Os sabores que você encontrou. As letras mostram em qual café.</p>
            <div className="mt-2 grid items-center gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] print:grid-cols-2">
              <div className="flex justify-center"><FlavorWheel found={wheel.flavor} total={wheel.total} size={360} /></div>
              <div>
                <h3 className="text-[13px] font-bold">Acidez que você sentiu</h3>
                <div className="mt-1.5 flex flex-wrap gap-1.5">{NOTE_ACIDS.filter((a) => a.key !== "nao-senti").map((a) => { const found = wheel.acidity[a.key]; return <span key={a.key} className="rounded-full px-2.5 py-0.5 text-[12px] font-semibold" style={found ? { background: "#e9b949", color: C.ink } : { background: "#f1efeb", color: "#9a9fa4" }}>{a.label}{found && <b className="ml-1 tracking-[2px]">{found.join("")}</b>}</span>; })}</div>
                <h3 className="mt-3 text-[13px] font-bold">O que ficou no final</h3>
                <div className="mt-1.5 flex flex-wrap gap-1.5">{Object.entries(wheel.aftertaste).map(([k, codes]) => <span key={k} className="rounded-full px-2.5 py-0.5 text-[12px] font-semibold text-white" style={{ background: C.ink }}>{noteOf(k).label} <b className="ml-1 tracking-[2px] text-[#ffd27a]">{codes.join("")}</b></span>)}{!Object.keys(wheel.aftertaste).length && <span className="text-[12px]" style={{ color: C.muted }}>—</span>}</div>
                {s.recommendations && s.recommendations.length > 0 && <p className="mt-3 rounded-xl p-3 text-[13px] text-white" style={{ background: C.ink }}>Sua roda puxa para <b className="text-[#ffd27a]">{topFamilies.join(" e para ")}</b>. Cafés da Bispo com esse perfil: {s.recommendations.map((r, i) => <span key={r.code}>{i > 0 ? " e " : ""}<b className="text-[#ffd27a]">{label(r.code)}</b></span>)}.</p>}
              </div>
            </div>
          </div>
          <div className="keep rounded-xl border p-3" style={{ borderColor: C.line }}>
            <h2 className="text-[15px] font-bold">Seus primeiros gostos</h2>
            <p className="text-[12px]" style={{ color: C.muted }}>Os copinhos que você provou antes do café.</p>
            <div className="mt-2 grid grid-cols-4 gap-1.5">
              {CUPS.map((cup) => {
                const on = s.tried?.includes(cup.taste);
                return (
                  <div key={cup.n} className="rounded-lg p-1.5 text-center text-[11px]" style={{ background: on ? `${cup.color}1a` : C.bg, opacity: on ? 1 : 0.55 }}>
                    <span className="mx-auto grid h-6 w-6 place-items-center rounded-full text-[11px] font-extrabold text-white" style={{ background: cup.color }}>{cup.n}</span>
                    <b className="mt-0.5 block">{TASTE_LABEL[cup.taste]}</b>{on ? "✓ provou" : "não marcou"}
                  </div>
                );
              })}
            </div>
            <h3 className="mt-3 text-[13px] font-bold">Seus experimentos</h3>
            <table className="mt-1 w-full text-[12px]">
              <tbody>
                {MIX_EXPERIMENTS.map((exp) => {
                  const mine = s.mixes?.mine?.[exp.key];
                  const agg = s.mixes?.[exp.key];
                  const same = agg?.options.find((o) => o.key === mine)?.pct;
                  return (
                    <tr key={exp.key} className="border-b align-top" style={{ borderColor: "#eef1f4" }}>
                      <td className="whitespace-nowrap py-1.5 pr-2 text-[15px]">{exp.emojis}</td>
                      <td className="py-1.5">{exp.question} <b>{exp.options.find((o) => o.key === mine)?.label.toLowerCase() ?? "—"}</b>{same !== undefined ? <span style={{ color: C.muted }}> · {same}% da turma também</span> : null}<span className="block text-[11px]" style={{ color: C.muted }}>{exp.explain}</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <section id="s1" className="px-5 pb-5 sm:px-6 print:pb-3">
          <h2 className="text-[15px] font-bold">Suas conquistas</h2>
          <p className="mb-2.5 text-[12px]" style={{ color: C.muted }}>Selos ganhos durante a aula.</p>
          <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4 print:grid-cols-6 print:gap-1.5">
            {badges.map((b) => (
              <div key={b.title} className="keep rounded-2xl border-2 border-dashed p-3 text-center text-[11.5px] print:p-1.5 print:text-[9px] print:leading-tight" style={{ borderColor: b.color, background: `${b.color}0f` }}>
                <span className="block text-[28px] leading-none print:text-[18px]">{b.emoji}</span>
                <b className="mt-1.5 block text-[13px] print:mt-1 print:text-[10.5px]">{b.title}</b>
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
          {report.match && <div className="mb-5 rounded-3xl bg-[#faf7f2] p-4 print:break-inside-avoid"><MatchReport coffees={report.coffees} match={report.match} /></div>}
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
            <p className="mb-3 text-[13px]" style={{ color: C.muted }}>Imprima e use nas próximas vezes. Sem nota: escreva o sabor, a acidez e o que ficou no final.</p>
            <table className="w-full border-collapse text-[12px]">
              <thead><tr style={{ background: C.bg, color: C.muted }}>{["Café", "Sabor", "Acidez", "Final", "Lembrou o quê?"].map((h) => <th key={h} className="border px-2 py-2 text-left font-semibold" style={{ borderColor: C.line }}>{h}</th>)}</tr></thead>
              <tbody>{Array.from({ length: 6 }, (_, i) => <tr key={i}>{Array.from({ length: 5 }, (_, j) => <td key={j} className="h-12 border" style={{ borderColor: C.line, width: j === 4 ? "34%" : j === 0 ? "16%" : undefined }} />)}</tr>)}</tbody>
            </table>
          </div>

          <div className="keep mt-6 rounded-xl p-3 text-[12px]" style={{ background: C.bg, color: C.muted }}>
            <b style={{ color: C.ink }}>Como ler este relatório.</b> A roda acende os sabores que você marcou, com a letra de cada café. Aqui não tem certo nem errado: é o seu gosto. Ninguém nasce provador: o cérebro aprende a dar nome aos cheiros com repetição.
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

function Foot({ left, hidePrint }: { left: string; hidePrint?: boolean }) {
  return <div className={`flex flex-wrap gap-3 px-5 py-3 text-[11px] sm:px-6 ${hidePrint ? "print:hidden" : ""}`} style={{ background: C.bg, color: C.muted }}><span>{left}</span><span className="ml-auto">Bispo Coffees · Antes de escolher cafés, aprendemos a entender de onde eles vêm.</span></div>;
}

function CoffeeTable({ report, coffee, label }: { report: Report; coffee: Coffee; label: (code: string) => string }) {
  const color = coffeeColor(coffee.code);
  const round = ["notes", "notes1", "notes2"].find((k) => report.classByStage[k]?.coffees?.some((c) => c.code === coffee.code));
  const cls = round ? report.classByStage[round]?.coffees?.find((c) => c.code === coffee.code) : undefined;
  return (
    <section className="keep mb-4 overflow-hidden rounded-xl border" style={{ borderColor: C.line }}>
      <div className="flex items-center gap-3 px-3 py-2.5" style={{ background: `${color}14`, borderBottom: `3px solid ${color}` }}>
        <CodeBadge code={coffee.code} size={30} />
        <div className="min-w-0">
          <h3 className="text-[15px] font-bold">{label(coffee.code)}</h3>
          <p className="text-[11px]" style={{ color: C.muted }}>{report.revealed ? [coffee.origin, coffee.process].filter(Boolean).join(" · ") || " " : "Ficha revelada pelo instrutor no fim da aula"}</p>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[480px] border-collapse text-[12px]">
          <thead><tr className="text-left text-[10.5px]" style={{ background: C.bg, color: C.muted }}><th className="w-[90px] px-3 py-1.5 font-semibold">Anotação</th><th className="px-3 py-1.5 font-semibold">O que você marcou</th><th className="w-[170px] px-3 py-1.5 font-semibold">A turma mais marcou</th></tr></thead>
          <tbody>
            {NOTE_GROUPS.map((group) => {
              const mine = (report.answers[group.key] as Record<string, CoffeeAnswer> | undefined)?.[coffee.code];
              const top = cls?.[group.key]?.[0];
              return (
                <tr key={group.key} className="border-t align-middle" style={{ borderColor: "#eef1f4" }}>
                  <td className="whitespace-nowrap px-3 py-1.5 font-bold">{group.title}</td>
                  <td className="px-3 py-1.5">
                    <div className="flex flex-wrap items-center gap-1">
                      {(mine?.descriptors ?? []).map((key) => <span key={key} className="rounded-full px-2 py-px font-semibold" style={{ background: `${group.color}26` }}>{noteOf(key).label}</span>)}
                      {!mine?.descriptors?.length && <span className="text-[11px] text-stone-400">sem anotação</span>}
                    </div>
                  </td>
                  <td className="px-3 py-1.5 text-[11px]" style={{ color: C.muted }}>{top ? `${noteOf(top.key).label} ${top.pct}%` : "—"}</td>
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

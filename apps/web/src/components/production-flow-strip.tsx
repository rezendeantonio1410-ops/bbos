"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { getApiBaseUrl } from "@/lib/api-url";

type S = {
  wip?: {
    physicalKg?: number;
    reservedKg?: number;
    availableKg?: number;
    lots?: number;
  };
  finishedGoods?: { units?: number; lots?: number; missingExpiry?: number };
};

const kg = (value: number) => `${value.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} kg`;

/** Faixa de números das telas de Torra (a tela principal já mostra isso no cabeçalho). */
export function ProductionFlowStrip() {
  const pathname = usePathname();
  const [s, setS] = useState<S>({});
  const hidden = pathname === "/producao";
  useEffect(() => {
    if (hidden) return;
    void fetch(`${getApiBaseUrl()}/operations-flow/summary`, {
      credentials: "include",
      cache: "no-store",
    })
      .then((r) => (r.ok ? r.json() : {}))
      .then(setS)
      .catch(() => setS({}));
  }, [hidden]);
  if (hidden) return null;
  const missing = s.finishedGoods?.missingExpiry ?? 0;
  const items: Array<{ label: string; value: string; href: string; tone?: string }> = [
    { label: "Torrado físico", value: kg(Number(s.wip?.physicalKg ?? s.wip?.availableKg ?? 0)), href: "/estoque#cafe-torrado" },
    { label: "Em pedidos", value: kg(Number(s.wip?.reservedKg ?? 0)), href: "/estoque#cafe-torrado" },
    { label: "Torrado livre", value: kg(Number(s.wip?.availableKg ?? 0)), href: "/estoque#cafe-torrado" },
    { label: "Lotes de torra", value: String(s.wip?.lots ?? 0), href: "/producao/controle" },
    { label: "Produto acabado", value: `${Number(s.finishedGoods?.units ?? 0).toLocaleString("pt-BR")} un.`, href: "/estoque#produto-acabado" },
    { label: "Validade pendente", value: String(missing), href: "/producao/controle", tone: missing ? "text-[#e76500]" : "" },
  ];
  return (
    <dl className="mb-4 grid grid-cols-2 overflow-hidden rounded-xl border border-[#d9e1e8] bg-white text-[#1d2d3e] sm:grid-cols-3 lg:grid-cols-6">
      {items.map((item) => (
        <Link key={item.label} href={item.href} className="border-b border-r border-[#d9e1e8] px-4 py-2 transition hover:bg-[#f7f9fb] lg:border-b-0 lg:last:border-r-0">
          <dt className="text-[10.5px] font-bold uppercase tracking-[.06em] text-[#556b82]">{item.label}</dt>
          <dd className={`text-[16px] font-bold ${item.tone ?? ""}`}>{item.value}</dd>
        </Link>
      ))}
    </dl>
  );
}

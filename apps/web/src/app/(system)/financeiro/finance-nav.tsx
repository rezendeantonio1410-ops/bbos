"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

const links = [
  ["/financeiro/visao-geral", "Visão geral"],
  ["/financeiro", "Resumo"],
  ["/financeiro/receber", "Receber"],
  ["/financeiro/pagar", "Pagar"],
  ["/financeiro/agenda-vendas", "Agenda de vendas"],
  ["/financeiro/fluxo-caixa", "Fluxo de caixa"],
  ["/financeiro/bancos-contas", "Bancos e contas"],
  ["/financeiro/conciliacao", "Conciliação"],
  ["/financeiro/parametros", "Parâmetros"],
] as const;

/** Abas do Financeiro: marca a aba aberta e, no celular, rola até ela. */
export function FinanceNav() {
  const pathname = usePathname() ?? "";
  const active = links.find(([href]) => href !== "/financeiro" && pathname.startsWith(href))?.[0] ?? (pathname === "/financeiro" ? "/financeiro" : "");
  const current = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    current.current?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [active]);
  return (
    <nav
      aria-label="Navegação financeira"
      className="mb-4 flex max-w-full gap-1 overflow-x-auto rounded-2xl border bg-white p-1.5 shadow-sm [scrollbar-width:none]"
    >
      {links.map(([href, label]) => {
        const on = href === active;
        return (
          <Link
            key={href}
            ref={on ? current : undefined}
            href={href}
            aria-current={on ? "page" : undefined}
            className={`min-h-10 shrink-0 rounded-xl px-3 py-2 text-sm font-semibold transition ${on ? "bg-[#1d2d3e] text-white" : "text-stone-600 hover:bg-emerald-50 hover:text-forest-800"}`}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

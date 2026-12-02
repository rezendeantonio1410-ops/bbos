"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ClipboardList, LocateFixed, MapPinned, MessageCircle, Navigation } from "lucide-react";

const TABS = [
  { href: "/campo", label: "Meu dia", icon: Navigation, exact: true },
  { href: "/por-perto", label: "Por perto", icon: LocateFixed },
  { href: "/atendimento", label: "Visitas", icon: ClipboardList },
  { href: "/prospeccao", label: "Prospecção", icon: MapPinned },
  { href: "/campo/mensagens", label: "Mensagens", icon: MessageCircle },
] as const;

/** Abas do app de campo (padrão SAP: texto com sublinhado azul na aba ativa). */
export function VisitsTabs() {
  const pathname = usePathname();
  return (
    <nav aria-label="Campo" className="mb-3 grid grid-cols-5 overflow-hidden rounded-xl border border-[#d9e1e8] bg-white">
      {TABS.map((tab) => {
        const { href, label, icon: Icon } = tab;
        const active = "exact" in tab && tab.exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`flex min-h-12 min-w-0 flex-col items-center justify-center gap-0.5 px-1 text-[12px] font-bold sm:flex-row sm:gap-1.5 sm:text-[13px] ${active ? "text-[#0a6ed1] shadow-[inset_0_-3px_0_#0a6ed1]" : "text-[#556b82] hover:bg-[#f5f6f7]"}`}
          >
            <Icon size={17} aria-hidden className="shrink-0" />
            <span className="truncate">{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

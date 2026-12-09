"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { goBackOr, hasOwnNavigation, isStandaloneApp } from "@/lib/app-navigation";

/**
 * No app instalado (tablet/celular) não há barra do navegador. Páginas que
 * abrem fora do menu do BBOS (documento do pedido, acompanhamento, aceite…)
 * ganham um botão "Voltar" fixo para ninguém ficar preso.
 */
export function StandaloneBackButton() {
  const pathname = usePathname() ?? "/";
  const [show, setShow] = useState(false);

  useEffect(() => {
    const check = () =>
      setShow(
        isStandaloneApp() &&
          !hasOwnNavigation(pathname) &&
          !document.querySelector("[data-bbos-app-shell],[data-own-back-button]"),
      );
    check();
    // A página pode montar o menu depois; confere de novo.
    const timer = window.setTimeout(check, 800);
    return () => window.clearTimeout(timer);
  }, [pathname]);

  // No app instalado, links internos com target="_blank" abrem uma janela sem
  // barra e sem saída. Ali eles abrem na mesma janela, e o "voltar" funciona.
  useEffect(() => {
    if (!isStandaloneApp()) return;
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
      const link = (event.target as Element | null)?.closest?.("a[target=_blank]") as HTMLAnchorElement | null;
      if (!link || link.hasAttribute("download")) return;
      const url = new URL(link.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname.startsWith("/api/")) return;
      event.preventDefault();
      window.location.assign(url.href);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  if (!show) return null;
  return (
    <button
      type="button"
      onClick={() => goBackOr("/")}
      className="fixed left-3 top-3 z-[90] inline-flex min-h-11 items-center gap-1.5 rounded-full border border-stone-300 px-4 text-sm font-bold text-stone-800 shadow-lg print:hidden"
      style={{ background: "#fff", top: "max(12px, env(safe-area-inset-top))" }}
      aria-label="Voltar"
    >
      <ArrowLeft size={17} /> Voltar
    </button>
  );
}

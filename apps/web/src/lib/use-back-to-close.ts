"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

/** Link interno que o navegador abriria na mesma aba (sem Ctrl/Cmd, sem nova janela, sem download). */
export function internalLinkHref(event: Pick<MouseEvent, "button" | "metaKey" | "ctrlKey" | "shiftKey" | "altKey" | "target">, origin: string): string | null {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null;
  const anchor = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
  if (!anchor || anchor.hasAttribute("download")) return null;
  const target = anchor.getAttribute("target");
  if (target && target !== "_self") return null;
  const raw = anchor.getAttribute("href") ?? "";
  if (!raw || raw.startsWith("#") || /^(mailto|tel|javascript):/i.test(raw)) return null;
  let url: URL;
  try { url = new URL(raw, origin); } catch { return null; }
  if (url.origin !== origin) return null;
  return `${url.pathname}${url.search}${url.hash}`;
}

/**
 * Faz o "voltar" do Android (botão, gesto ou seta do navegador) fechar a
 * janela aberta por cima da tela (busca, menu, BISU) em vez de sair da página.
 * Ao abrir, empilha um passo no histórico; voltar fecha. Se a janela for
 * fechada pelo botão, o passo extra é removido para não "voltar duas vezes".
 *
 * Ao tocar num link dentro da janela, o passo extra é removido ANTES de abrir
 * a nova página. Antes, o "voltar" acontecia junto com a troca de página e a
 * cancelava (o menu fechava e a tela continuava a mesma).
 */
export function useBackToClose(open: boolean, onClose: () => void) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const router = useRouter();
  const routerRef = useRef(router);
  routerRef.current = router;
  useEffect(() => {
    if (!open || typeof window === "undefined") return;
    const marker = `bbos-overlay-${Date.now()}`;
    window.history.pushState({ ...(window.history.state ?? {}), bbosOverlay: marker }, "");
    let closedByBack = false;
    let navigating = false;
    const onPop = () => { closedByBack = true; closeRef.current(); };
    const onClick = (event: MouseEvent) => {
      if (navigating || event.defaultPrevented) return;
      const href = internalLinkHref(event, window.location.origin);
      if (!href || window.history.state?.bbosOverlay !== marker) return;
      // Segura a troca de página: primeiro tira o passo extra, depois abre o link.
      event.preventDefault();
      navigating = true;
      const go = () => {
        window.removeEventListener("popstate", go);
        window.clearTimeout(fallback);
        closeRef.current();
        window.setTimeout(() => routerRef.current.push(href), 0);
      };
      const fallback = window.setTimeout(go, 400);
      window.addEventListener("popstate", go);
      window.history.back();
    };
    window.addEventListener("popstate", onPop);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("popstate", onPop);
      document.removeEventListener("click", onClick, true);
      if (!closedByBack && !navigating && window.history.state?.bbosOverlay === marker) window.history.back();
    };
  }, [open]);
}

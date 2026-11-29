"use client";

import { useEffect, useRef } from "react";

/**
 * Faz o "voltar" do Android (botão, gesto ou seta do navegador) fechar a
 * janela aberta por cima da tela (busca, menu, BISU) em vez de sair da página.
 * Ao abrir, empilha um passo no histórico; voltar fecha. Se a janela for
 * fechada pelo botão, o passo extra é removido para não "voltar duas vezes".
 */
export function useBackToClose(open: boolean, onClose: () => void) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open || typeof window === "undefined") return;
    const marker = `bbos-overlay-${Date.now()}`;
    window.history.pushState({ ...(window.history.state ?? {}), bbosOverlay: marker }, "");
    let closedByBack = false;
    const onPop = () => { closedByBack = true; closeRef.current(); };
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      if (!closedByBack && window.history.state?.bbosOverlay === marker) window.history.back();
    };
  }, [open]);
}

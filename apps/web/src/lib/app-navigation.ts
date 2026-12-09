/** O BBOS está aberto como app instalado (sem barra do navegador)? */
export function isStandaloneApp(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia?.("(display-mode: standalone)").matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/**
 * Volta para a tela anterior. Se a página abriu sozinha (sem histórico),
 * tenta fechar a janela e, se não der, vai para `fallback`.
 */
export function goBackOr(fallback: string) {
  if (window.history.length > 1) {
    window.history.back();
    return;
  }
  window.close();
  // Se a janela não fechou (app instalado), segue para o destino seguro.
  window.setTimeout(() => window.location.assign(fallback), 150);
}

/** Páginas fora do menu do BBOS que já têm a própria navegação. */
export function hasOwnNavigation(pathname: string): boolean {
  return (
    pathname === "/" ||
    ["/loja", "/login", "/definir-senha", "/aula", "/aviso-privacidade", "/cupping"].some(
      (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
    )
  );
}

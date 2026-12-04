"use client";

import { useEffect, useState } from "react";
import { signaPageFromHash, type SignaPageId } from "@/lib/signa-portal-insights";

/** Página atual do portal Signa, lida do endereço (#pedidos-signa…). Cada troca volta ao topo. */
export function useSignaPage(): SignaPageId {
  const [page, setPage] = useState<SignaPageId>("inicio");
  useEffect(() => {
    const sync = (scroll: boolean) => {
      setPage(signaPageFromHash(window.location.hash));
      if (scroll) window.scrollTo({ top: 0 });
    };
    sync(false);
    const onHash = () => sync(true);
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  return page;
}

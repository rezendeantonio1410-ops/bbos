"use client";

import { useEffect, useState } from "react";
import { Bell } from "lucide-react";
import { currentPushSubscription, disablePushSubscription, enablePushSubscription, mobileInstallState, type MobileInstallState, type PushServerStatus } from "@/lib/push-client";

export function SignaMobileNotifications() {
  const [platform, setPlatform] = useState<MobileInstallState | null>(null);
  const [server, setServer] = useState<PushServerStatus | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    const install = mobileInstallState();
    setPlatform(install);
    void (async () => {
      const response = await fetch("/api/push/status", { credentials: "include", cache: "no-store" });
      if (!response.ok) throw new Error("Não foi possível consultar os avisos no aparelho.");
      const status = await response.json() as PushServerStatus;
      if (cancelled) return;
      setServer(status);
      if (!install.supportsPush) return;
      const subscription = await currentPushSubscription();
      if (!subscription || cancelled) return;
      const check = await fetch("/api/push/subscription/status", { method: "POST", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify({ endpoint: subscription.endpoint }) });
      if (!check.ok) return;
      const body = await check.json();
      if (!cancelled) setEnabled(body.enabled === true);
    })().catch(cause => { if (!cancelled) setError(cause instanceof Error ? cause.message : "Não foi possível consultar os avisos."); });
    return () => { cancelled = true; };
  }, []);

  const run = async (action: "enable" | "disable" | "test") => {
    setBusy(true); setError(""); setMessage("");
    try {
      if (action === "enable" && server?.publicKey) {
        await enablePushSubscription(server.publicKey);
        setEnabled(true); setMessage("Avisos de NF-e ativados neste aparelho.");
      } else if (action === "disable") {
        await disablePushSubscription(); setEnabled(false); setMessage("Avisos desativados neste aparelho.");
      } else if (action === "test") {
        const response = await fetch("/api/push/test", { method: "POST", credentials: "include" });
        const body = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(body.message || "Não foi possível enviar o teste.");
        setMessage("Teste enviado. Confira as notificações do aparelho.");
      }
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível concluir."); }
    finally { setBusy(false); }
  };
  const needsInstall = platform?.isIos && !platform.isStandalone;
  return (
    <details className="rounded-xl border border-[#e6e6e1] bg-white px-4 py-3 text-sm">
      <summary className="cursor-pointer font-medium text-[#3d3d39]"><Bell size={15} aria-hidden className="mr-2 inline-block" />Avisos no celular{enabled ? " · ativados neste aparelho" : ""}</summary>
      <div className="mt-3 space-y-3">
        <p className="text-xs text-[#6b6b66]">Receba um aviso quando a NF-e do seu pedido for autorizada. Ao tocar, você acessa o pedido no portal da Signa.</p>
        {needsInstall && <p className="text-xs text-[#6b6b66]">No iPhone ou iPad, adicione o portal à Tela de Início e abra pelo ícone para ativar os avisos.</p>}
        {platform && !platform.supportsPush && !needsInstall && <p className="text-xs text-[#6b6b66]">Este navegador ou aplicativo não oferece avisos fora da tela. Abra o portal em um navegador compatível no celular. As atualizações continuam disponíveis no sino do portal.</p>}
        {server && !server.enabled && <p className="text-xs text-[#6b6b66]">Os avisos no aparelho estão indisponíveis neste ambiente. As atualizações continuam no portal.</p>}
        {platform?.supportsPush && !needsInstall && server?.enabled && (
          <div className="flex flex-wrap gap-2">
            {!enabled ? <button type="button" disabled={busy} onClick={() => void run("enable")} className="min-h-11 rounded-lg bg-[#0A0A0A] px-4 text-xs font-semibold text-white disabled:opacity-50">Ativar avisos neste aparelho</button> : <>
              <button type="button" disabled={busy} onClick={() => void run("test")} className="min-h-11 rounded-lg border border-[#e6e6e1] px-4 text-xs font-semibold disabled:opacity-50">Enviar teste</button>
              <button type="button" disabled={busy} onClick={() => void run("disable")} className="min-h-11 rounded-lg border border-[#e6e6e1] px-4 text-xs disabled:opacity-50">Desativar neste aparelho</button>
            </>}
          </div>
        )}
        {message && <p role="status" className="text-xs text-[#25734c]">{message}</p>}
        {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
      </div>
    </details>
  );
}

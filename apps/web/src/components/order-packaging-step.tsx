"use client";

import Link from "next/link";
import { Fragment, useCallback, useEffect, useState } from "react";
import { ArrowLeftRight, CheckCircle2, Flame, PackageCheck, RefreshCw } from "lucide-react";
import { getApiBaseUrl } from "@/lib/api-url";

type PlanItem = {
  salesOrderItemId: string;
  productVariantId: string;
  productName: string;
  sku: string;
  coffeeProductId: string;
  coffeeName: string;
  lineName: string;
  originalLineName?: string | null;
  substitutedByName?: string | null;
  packages: number;
  packageWeightG: number;
  requiredKg: number;
  state: "PACKED" | "FROM_STOCK" | "READY" | "LINE_STOCK" | "ROASTING" | "NEEDS_ROAST";
  lineAvailableKg: number;
  readyOp: { id: string; code: string; kind: "ROASTED" | "WIP"; availableKg: number } | null;
  roastingOp: { id: string; code: string; status: string; plannedKg: number } | null;
  bestAvailableKg: number;
  suggestedGreenKg: number;
};

type LineOption = { id: string; name: string; code: string; freeKg: number };

const kg = (value: number) => `${value.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} kg`;
const brl = (value: string) => Number(value.replace(/\./g, "").replace(",", ".")) || 0;

async function errorOf(response: Response, fallback: string) {
  const body = (await response.json().catch(() => ({}))) as { message?: string | { message?: string } };
  return typeof body.message === "string" ? body.message : (body.message?.message ?? fallback);
}

/**
 * Etapa de embalagem dentro do pedido: diz o que falta (torrar ou embalar)
 * e confirma a embalagem usando o mesmo registro da Produção, que dá baixa
 * no café torrado, cria os pacotes e reserva para o pedido.
 */
export function OrderPackagingStep({ orderId, canOperate, onDone }: { orderId: string; canOperate: boolean; onDone: () => void | Promise<void> }) {
  const [items, setItems] = useState<PlanItem[] | null>(null);
  const [openItem, setOpenItem] = useState("");
  const [unitCost, setUnitCost] = useState("2,80");
  const [suppliedPackaging, setSuppliedPackaging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [lineOptions, setLineOptions] = useState<LineOption[]>([]);
  const [canSubstituteLine, setCanSubstituteLine] = useState(false);
  const [swapItem, setSwapItem] = useState("");
  const [swapLineId, setSwapLineId] = useState("");
  const api = getApiBaseUrl();

  const load = useCallback(async () => {
    const response = await fetch(`${api}/production/sales-orders/${orderId}/packaging-plan`, { credentials: "include", cache: "no-store" }).catch(() => null);
    if (!response?.ok) return setItems([]);
    const payload = (await response.json()) as { items: PlanItem[]; customerSuppliesPackaging?: boolean; lineOptions?: LineOption[]; canSubstituteLine?: boolean };
    setItems(payload.items);
    setLineOptions(payload.lineOptions ?? []);
    setCanSubstituteLine(payload.canSubstituteLine === true);
    setSuppliedPackaging(payload.customerSuppliesPackaging === true);
  }, [api, orderId]);

  useEffect(() => { void load(); }, [load]);

  const confirmPacked = async (item: PlanItem) => {
    if (!item.readyOp) return;
    setBusy(true);
    setMessage("");
    try {
      const op = item.readyOp;
      let response: Response;
      if (op.kind === "WIP") {
        response = await fetch(`${api}/production/orders/${op.id}/packaging/complete-wip`, {
          method: "POST",
          credentials: "include",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ productVariantId: item.productVariantId, salesOrderItemId: item.salesOrderItemId, producedPackages: item.packages, idempotencyKey: `order-pack:${item.salesOrderItemId}` }),
        });
      } else {
        const utility = await fetch(`${api}/production/orders/${op.id}/utility-costs`, { credentials: "include", cache: "no-store" })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null) as { configured?: boolean; energyCost?: number; gasCost?: number } | null;
        const cost = suppliedPackaging ? 0 : brl(unitCost);
        response = await fetch(`${api}/production/orders/${op.id}/complete`, {
          method: "POST",
          credentials: "include",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            productVariantId: item.productVariantId,
            salesOrderItemId: item.salesOrderItemId,
            finishedOutputKg: item.requiredKg,
            producedPackages: item.packages,
            packaging: [{ materialType: "PACKAGE", materialName: `Embalagem ${item.sku}`, sku: item.sku, quantity: item.packages, unit: "UN", unitCost: cost }],
            laborCost: 0,
            energyCost: utility?.configured ? Number(Number(utility.energyCost ?? 0).toFixed(2)) : 0,
            gasCost: utility?.configured ? Number(Number(utility.gasCost ?? 0).toFixed(2)) : 0,
            suppliesCost: 0,
            otherIndustrialCosts: 0,
            standardCostPerKg: 0,
          }),
        });
      }
      if (!response.ok) throw new Error(await errorOf(response, "Não foi possível confirmar a embalagem."));
      setOpenItem("");
      setMessage(`${item.packages.toLocaleString("pt-BR")} pacotes de ${item.productName} embalados e reservados para este pedido.`);
      await load();
      await onDone();
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "Não foi possível confirmar a embalagem.");
    } finally {
      setBusy(false);
    }
  };

  // Diretoria: usar café torrado de outra linha só neste item do pedido.
  const substituteLine = async (item: PlanItem, productLineId: string | null) => {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(`${api}/production/sales-orders/${orderId}/items/${item.salesOrderItemId}/roasted-line`, {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ productLineId }),
      });
      if (!response.ok) throw new Error(await errorOf(response, "Não foi possível trocar a linha do café."));
      const result = (await response.json()) as { lineName: string; reservedKg: number; substituted: boolean };
      setSwapItem("");
      setSwapLineId("");
      setMessage(result.substituted
        ? `${item.productName}: ${kg(result.reservedKg)} de café da linha ${result.lineName} reservados para este pedido.`
        : `${item.productName} voltou a usar café da linha ${result.lineName}.`);
      await load();
      await onDone();
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "Não foi possível trocar a linha do café.");
    } finally {
      setBusy(false);
    }
  };

  const substitution = (item: PlanItem) => {
    if (item.state === "PACKED" || item.state === "FROM_STOCK") return null;
    if (item.originalLineName)
      return (
        <div className="-mt-1 flex flex-wrap items-center gap-2 rounded-b-xl border border-t-0 border-violet-200 bg-violet-50 px-3 py-2 text-[11px] text-violet-950">
          <ArrowLeftRight size={13} aria-hidden />
          <span>Só neste pedido: café da linha <strong>{item.lineName}</strong> no lugar de {item.originalLineName}{item.substitutedByName ? ` · decidido por ${item.substitutedByName}` : ""}.</span>
          {canSubstituteLine && (
            <button type="button" disabled={busy} onClick={() => void substituteLine(item, null)} className="ml-auto font-bold underline underline-offset-2 disabled:opacity-50">Voltar para {item.originalLineName}</button>
          )}
        </div>
      );
    if (!canSubstituteLine || item.state === "LINE_STOCK" || item.state === "READY") return null;
    const options = lineOptions.filter((option) => option.name !== item.lineName && option.freeKg + 0.001 >= item.requiredKg);
    const open = swapItem === item.salesOrderItemId;
    const chosen = options.find((option) => option.id === swapLineId);
    if (!open)
      return (
        <button type="button" disabled={busy || !options.length} title={options.length ? undefined : "Nenhuma outra linha tem café torrado livre suficiente."} onClick={() => { setMessage(""); setSwapItem(item.salesOrderItemId); setSwapLineId(options[0]?.id ?? ""); }} className="inline-flex items-center gap-2 rounded-xl border border-violet-200 bg-white px-4 py-2.5 text-[11px] font-bold text-violet-900 disabled:opacity-40">
          <ArrowLeftRight size={14} /> Usar café de outra linha
        </button>
      );
    return (
      <div className="space-y-2 rounded-xl border border-violet-200 bg-violet-50/60 p-3">
        <p className="text-[11px] font-semibold text-stone-800">Usar café torrado de outra linha em {item.packages.toLocaleString("pt-BR")} pacotes de {item.productName} (só neste pedido)</p>
        <label className="block text-[10px] font-semibold text-stone-600">Linha do café
          <select value={swapLineId} onChange={(event) => setSwapLineId(event.target.value)} className="mt-1 block w-full max-w-xs rounded-lg border border-stone-200 bg-white px-2 py-2 text-xs">
            {options.map((option) => (
              <option key={option.id} value={option.id}>{option.name} · {kg(option.freeKg)} livres</option>
            ))}
          </select>
        </label>
        <p className="text-[10px] leading-4 text-stone-500">
          A reserva atual de {item.lineName} é solta e o BBOS reserva {kg(item.requiredKg)} de {chosen?.name ?? "outra linha"}, com rastreio dos lotes. O produto continua ligado à linha {item.lineName} nos próximos pedidos. O custo deste pedido passa a usar o café escolhido.
        </p>
        <div className="flex gap-2">
          <button type="button" onClick={() => setSwapItem("")} className="rounded-xl border bg-white px-4 py-2.5 text-[11px] font-bold text-stone-600">Cancelar</button>
          <button type="button" disabled={busy || !chosen} onClick={() => void substituteLine(item, swapLineId)} className="inline-flex items-center gap-2 rounded-xl bg-violet-800 px-4 py-2.5 text-[11px] font-bold text-white disabled:opacity-50">
            {busy ? <RefreshCw size={14} className="animate-spin" /> : <ArrowLeftRight size={14} />} Usar {chosen?.name ?? "esta linha"}
          </button>
        </div>
      </div>
    );
  };

  if (!items?.length) return null;

  return (
    <div className="mt-3 space-y-2">
      {suppliedPackaging && <p className="rounded-xl bg-emerald-50 px-3 py-2 text-xs text-emerald-900">Embalagens fornecidas pela Signa · custo de aquisição R$ 0,00 para a Bispo. Quantidades e origem continuam registradas.</p>}
      {items.map((item) => (
        <Fragment key={item.salesOrderItemId}>
          {card(item)}
          {substitution(item)}
        </Fragment>
      ))}
      {message && <p role="status" className="text-[11px] font-semibold text-stone-700">{message}</p>}
    </div>
  );

  function card(item: PlanItem) {
        const what = `${item.packages.toLocaleString("pt-BR")} pacotes de ${item.packageWeightG} g`;
        const coffee = `${item.coffeeName} (linha ${item.lineName})`;
        const missing = item.packageWeightG > 0 ? Math.round((item.requiredKg * 1000) / item.packageWeightG) : item.packages;
        if (item.state === "PACKED" || item.state === "FROM_STOCK")
          return (
            <div key={item.salesOrderItemId} className="flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2.5 text-xs text-emerald-900">
              <CheckCircle2 size={15} />
              <span><strong>{item.productName}</strong> · {item.state === "PACKED" ? "embalado e reservado." : "há pacotes prontos no estoque."}</span>
            </div>
          );
        if (item.state === "LINE_STOCK")
          return (
            <div key={item.salesOrderItemId} className="rounded-xl border border-emerald-200 bg-white p-3">
              <p className="flex items-center gap-1.5 text-xs font-bold text-emerald-900"><PackageCheck size={14} /> Café torrado disponível na linha {item.lineName}</p>
              <p className="mt-1 text-[11px] leading-4 text-stone-600">
                {missing < item.packages
                  ? `${(item.packages - missing).toLocaleString("pt-BR")} dos ${item.packages.toLocaleString("pt-BR")} pacotes já estão no estoque. Faltam ${missing.toLocaleString("pt-BR")} pacotes de ${item.packageWeightG} g (${kg(item.requiredKg)}).`
                  : `O pedido precisa de ${kg(item.requiredKg)} para ${what}.`}{" "}
                A linha tem {kg(item.lineAvailableKg)} torrados para isso, sem nova torra. O BBOS embala o que falta automaticamente, com rastreio dos lotes.
              </p>
              <Link href="/producao" className="mt-2 inline-flex rounded-xl border px-4 py-2.5 text-[11px] font-bold text-stone-700">Acompanhar embalagem</Link>
            </div>
          );
        if (item.state === "NEEDS_ROAST")
          return (
            <div key={item.salesOrderItemId} className="rounded-xl border border-amber-200 bg-white p-3">
              <p className="flex items-center gap-1.5 text-xs font-bold text-amber-900"><Flame size={14} /> Falta torrar {coffee}</p>
              <p className="mt-1 text-[11px] leading-4 text-stone-600">
                {what} de {item.productName} precisam de <strong>{kg(item.requiredKg)} torrados</strong>, cerca de {kg(item.suggestedGreenKg)} de café verde.
                {item.bestAvailableKg > 0 ? ` Hoje há só ${kg(item.bestAvailableKg)} torrados desse café.` : ""}
              </p>
              {canOperate && (
                <Link href={`/producao?nova=1&produto=${encodeURIComponent(item.coffeeProductId)}&kg=${item.suggestedGreenKg}`} className="mt-2 inline-flex items-center gap-2 rounded-xl bg-amber-600 px-4 py-2.5 text-[11px] font-bold text-white">
                  <Flame size={14} /> Pedir torra do {item.coffeeName}
                </Link>
              )}
            </div>
          );
        if (item.state === "ROASTING")
          return (
            <div key={item.salesOrderItemId} className="rounded-xl border border-blue-100 bg-white p-3">
              <p className="flex items-center gap-1.5 text-xs font-bold text-blue-900"><RefreshCw size={14} /> Torra do {item.coffeeName} em andamento</p>
              <p className="mt-1 text-[11px] leading-4 text-stone-600">
                {item.roastingOp?.code} precisa ser torrada por completo. Depois disso, o botão Confirmar café embalado aparece aqui.
              </p>
              {canOperate && item.roastingOp && (
                <Link href={`/producao?op=${encodeURIComponent(item.roastingOp.id)}`} className="mt-2 inline-flex rounded-xl border px-4 py-2.5 text-[11px] font-bold text-stone-700">Abrir torra {item.roastingOp.code}</Link>
              )}
            </div>
          );
        const op = item.readyOp!;
        const open = openItem === item.salesOrderItemId;
        return (
          <div key={item.salesOrderItemId} className="rounded-xl border border-emerald-200 bg-white p-3">
            <p className="flex items-center gap-1.5 text-xs font-bold text-emerald-900"><PackageCheck size={14} /> {item.coffeeName} torrado pronto para embalar</p>
            <p className="mt-1 text-[11px] leading-4 text-stone-600">
              {op.code} tem {kg(op.availableKg)} torrados. Este pedido usa {kg(item.requiredKg)} para {what} de {item.productName}.
            </p>
            {canOperate && !open && (
              <button type="button" disabled={busy} onClick={() => { setMessage(""); setOpenItem(item.salesOrderItemId); }} className="mt-2 inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-[11px] font-bold text-white disabled:opacity-50">
                <PackageCheck size={14} /> Confirmar café embalado
              </button>
            )}
            {canOperate && open && (
              <div className="mt-2 space-y-2 rounded-xl bg-emerald-50/60 p-3">
                <p className="text-[11px] font-semibold text-stone-800">Confirma que {what} foram embalados com o café de {op.code}?</p>
                {op.kind === "ROASTED" && !suppliedPackaging && (
                  <label className="block text-[10px] font-semibold text-stone-600">Custo da embalagem por pacote (R$)
                    <input inputMode="decimal" value={unitCost} onChange={(e) => setUnitCost(e.target.value)} className="mt-1 block w-28 rounded-lg border border-stone-200 bg-white px-2 py-2 text-xs" />
                  </label>
                )}
                <p className="text-[10px] text-stone-500">O BBOS dá baixa no café torrado, cria os pacotes no estoque e reserva para este pedido. Depois ele fica pronto para faturar.</p>
                <div className="flex gap-2">
                  <button type="button" onClick={() => setOpenItem("")} className="rounded-xl border bg-white px-4 py-2.5 text-[11px] font-bold text-stone-600">Cancelar</button>
                  <button type="button" disabled={busy} onClick={() => void confirmPacked(item)} className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-[11px] font-bold text-white disabled:opacity-50">
                    {busy ? <RefreshCw size={14} className="animate-spin" /> : <CheckCircle2 size={14} />} Sim, está embalado
                  </button>
                </div>
              </div>
            )}
          </div>
        );
  }
}

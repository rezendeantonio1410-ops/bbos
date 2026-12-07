"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, LockKeyhole, Save, UsersRound, Pencil } from "lucide-react";
import { CUSTOMER_PRICE_TABLES } from "@bbos/shared";
import { getApiBaseUrl } from "@/lib/api-url";

const API = getApiBaseUrl();

const PROFILES = CUSTOMER_PRICE_TABLES;

type Channel = {
  id: string;
  code: string;
  name: string;
  currency?: string | null;
};
type Variant = {
  productId?: string;
  active?: boolean;
  productVariantId: string;
  line: string;
  product: string;
  sku: string;
  presentationGrams: number;
};
type Price = {
  id: string;
  productVariantId: string;
  salesChannelId: string;
  channelCode: string;
  currency: string;
  price: string | number;
};
type User = { role: string; name: string };

type CellKey = `${string}:${string}`;

export default function PriceMatrixPage() {
  const [channels, setChannels] = React.useState<Channel[]>([]);
  const [variants, setVariants] = React.useState<Variant[]>([]);
  const [prices, setPrices] = React.useState<Price[]>([]);
  const [user, setUser] = React.useState<User | null>(null);
  const [drafts, setDrafts] = React.useState<Record<CellKey, string>>({});
  const [saving, setSaving] = React.useState<CellKey | "">("");
  const [editing, setEditing] = React.useState<string>("");
  const [nameDraft, setNameDraft] = React.useState("");
  const [productBusy, setProductBusy] = React.useState(false);
  const [showDiscontinued, setShowDiscontinued] = React.useState(false);
  const [statusTarget, setStatusTarget] = React.useState<Variant | null>(null);
  const [message, setMessage] = React.useState("");

  const load = React.useCallback(async () => {
    const [channelsResponse, pricesResponse, optionsResponse, meResponse] =
      await Promise.all([
        fetch(`${API}/commerce/channels`, {
          credentials: "include",
          cache: "no-store",
        }),
        fetch(`${API}/commerce/prices`, {
          credentials: "include",
          cache: "no-store",
        }),
        fetch(`${API}/sales-orders/options`, {
          credentials: "include",
          cache: "no-store",
        }),
        fetch(`${API}/auth/me`, { credentials: "include", cache: "no-store" }),
      ]);
    const nextChannels = channelsResponse.ok
      ? await channelsResponse.json()
      : [];
    const nextPrices = pricesResponse.ok ? await pricesResponse.json() : [];
    const options = optionsResponse.ok
      ? await optionsResponse.json()
      : { variants: [] };
    const me = meResponse.ok ? await meResponse.json() : null;
    setChannels(nextChannels);
    setPrices(nextPrices);
    const manager = me?.user && ["ADMIN", "EXECUTIVE"].includes(me.user.role);
    const catalogResponse = manager
      ? await fetch(`${API}/products/management/variants`, {
          credentials: "include",
          cache: "no-store",
        })
      : null;
    const catalog = catalogResponse?.ok
      ? await catalogResponse.json()
      : (options.variants ?? []);
    setVariants(catalog);
    setUser(me?.user ?? null);
    const nextDrafts: Record<CellKey, string> = {};
    for (const variant of catalog) {
      for (const [profileCode] of PROFILES) {
        const channel = nextChannels.find(
          (item: Channel) => item.code === profileCode,
        );
        const price = channel
          ? nextPrices.find(
              (item: Price) =>
                item.productVariantId === variant.productVariantId &&
                item.salesChannelId === channel.id,
            )
          : null;
        nextDrafts[`${variant.productVariantId}:${profileCode}`] = price
          ? String(price.price)
          : "";
      }
    }
    setDrafts(nextDrafts);
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  const canEdit = user ? ["ADMIN", "EXECUTIVE"].includes(user.role) : false;
  const channelByCode = React.useMemo(
    () =>
      Object.fromEntries(channels.map((channel) => [channel.code, channel])),
    [channels],
  );
  const priceByCell = React.useMemo(() => {
    const map: Record<CellKey, Price> = {};
    for (const price of prices)
      map[`${price.productVariantId}:${price.channelCode}`] = price;
    return map;
  }, [prices]);

  const updateProduct = async (
    variant: Variant,
    change: { name?: string; active?: boolean },
  ) => {
    if (!variant.productId || !canEdit || productBusy) return;
    if (
      change.name !== undefined &&
      (!change.name.trim() || change.name.trim().length > 200)
    ) {
      setMessage("Informe um nome de até 200 caracteres.");
      return;
    }
    setProductBusy(true);
    try {
      const response = await fetch(
        `${API}/products/${variant.productId}/catalog-status`,
        {
          method: "PATCH",
          credentials: "include",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(change),
        },
      );
      const result = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(
          result.message ?? "Não foi possível atualizar o produto.",
        );
      setVariants((current) =>
        current.map((v) =>
          v.productId === variant.productId
            ? { ...v, product: result.name, active: result.active }
            : v,
        ),
      );
      setEditing("");
      setStatusTarget(null);
      setMessage(
        change.name !== undefined
          ? "Nome atualizado em todas as apresentações deste produto."
          : result.active
            ? "Produto reativado."
            : "Produto descontinuado. Histórico e preços preservados.",
      );
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Falha ao atualizar o produto.",
      );
    } finally {
      setProductBusy(false);
    }
  };

  const saveCell = async (variant: Variant, profileCode: string) => {
    const key = `${variant.productVariantId}:${profileCode}` as CellKey;
    const raw = (drafts[key] ?? "").trim().replace(",", ".");
    const amount = Number(raw);
    if (!Number.isFinite(amount) || amount < 0) {
      setMessage("Informe um preço válido.");
      return;
    }
    const channel = channelByCode[profileCode];
    if (!channel) {
      setMessage(
        `O perfil ${profileCode} ainda não possui canal comercial ativo.`,
      );
      return;
    }
    const existing = priceByCell[key];
    setSaving(key);
    setMessage("");
    const response = existing
      ? await fetch(`${API}/commerce/prices/${existing.id}`, {
          method: "PATCH",
          credentials: "include",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ price: amount }),
        })
      : await fetch(`${API}/commerce/prices`, {
          method: "POST",
          credentials: "include",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            companyId: "managed-by-session",
            salesChannelId: channel.id,
            productVariantId: variant.productVariantId,
            currency:
              channel.currency ||
              (profileCode === "EXPORTACAO" ? "USD" : "BRL"),
            price: amount,
            validFrom: new Date().toISOString(),
          }),
        });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok)
      setMessage(payload.message ?? "Não foi possível salvar o preço.");
    else {
      setMessage(
        `${variant.product} · ${formatWeight(variant.presentationGrams)} · ${PROFILES.find((profile) => profile[0] === profileCode)?.[1] ?? channel.name} atualizado.`,
      );
      await load();
    }
    setSaving("");
  };

  return (
    <div className="mx-auto max-w-[1800px]">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link
            href="/commerce"
            className="inline-flex items-center gap-1 text-xs font-semibold text-stone-500"
          >
            <ArrowLeft size={14} /> Commerce
          </Link>
          <p className="mt-4 flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.16em] text-violet-700">
            <LockKeyhole size={13} /> Gestão
          </p>
          <h1 className="mt-1 text-3xl font-bold">Matriz de preços</h1>
          <p className="mt-2 text-sm text-stone-500">
            Um produto por linha. Distribuidor, Food Service, White Label,
            Exportação e Cliente Final em tabelas separadas.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/commerce/precos/clientes"
            className="inline-flex items-center gap-2 rounded-xl border bg-white px-4 py-3 text-xs font-bold text-stone-700"
          >
            <UsersRound size={14} /> Preços por cliente
          </Link>
          <div className="rounded-xl border bg-white px-4 py-3 text-xs text-stone-600">
            {canEdit
              ? `Edição liberada para ${user?.name ?? "Gestão"}`
              : "Somente leitura · edição restrita à Gestão"}
          </div>
        </div>
      </header>

      <p className="mt-4 rounded-xl border border-emerald-100 bg-emerald-50 p-3 text-sm text-emerald-900">
        Food Service: Cafeteria, Conveniência, Padaria, Escritório, Restaurante,
        Hotel, Empório e Varejo compartilham esta tabela. Os segmentos continuam
        separados no cadastro. Os valores atuais foram preservados para sua
        revisão.
      </p>
      {message && (
        <div className="mt-5 rounded-xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
          {message}
        </div>
      )}

      {canEdit && (
        <label className="mt-4 flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={showDiscontinued}
            onChange={(e) => setShowDiscontinued(e.target.checked)}
          />{" "}
          Mostrar produtos descontinuados
        </label>
      )}
      {statusTarget && (
        <div
          role="alertdialog"
          aria-label="Confirmar situação do produto"
          className="mt-4 rounded-xl border bg-white p-4"
        >
          <p>
            {statusTarget.active === false ? "Reativar" : "Descontinuar"}{" "}
            <strong>{statusTarget.product}</strong> em todas as apresentações?
          </p>
          <p className="mt-1 text-sm">
            O histórico e os preços serão preservados. Produtos descontinuados
            deixam de ser oferecidos em novas vendas.
          </p>
          <div className="mt-3 flex gap-3">
            <button
              disabled={productBusy}
              onClick={() =>
                void updateProduct(statusTarget, {
                  active: statusTarget.active === false,
                })
              }
              className="rounded-lg bg-stone-900 px-3 py-2 text-white"
            >
              {productBusy ? "Salvando…" : "Confirmar"}
            </button>
            <button
              disabled={productBusy}
              onClick={() => setStatusTarget(null)}
            >
              Cancelar
            </button>
          </div>
        </div>
      )}
      <section className="mt-6 overflow-x-auto rounded-2xl border bg-white shadow-sm">
        <div className="min-w-[1100px]">
          <div className="sticky top-0 z-10 grid grid-cols-[270px_repeat(5,minmax(150px,1fr))] gap-px border-b bg-stone-100 text-[10px] font-bold uppercase tracking-wide text-stone-500">
            <div className="bg-white px-4 py-4">Produto / apresentação</div>
            {PROFILES.map(([code, label]) => (
              <div key={code} className="bg-white px-3 py-4 text-center">
                {label}
              </div>
            ))}
          </div>

          <div className="divide-y">
            {variants
              .filter((v) => showDiscontinued || v.active !== false)
              .map((variant) => (
                <div
                  key={variant.productVariantId}
                  className="grid grid-cols-[270px_repeat(5,minmax(150px,1fr))] gap-px bg-stone-100"
                >
                  <div className="bg-white px-4 py-3">
                    {editing === variant.productId ? (
                      <div>
                        <label className="text-xs font-semibold">
                          Nome do produto
                          <input
                            aria-label={`Nome de ${variant.product}`}
                            maxLength={200}
                            value={nameDraft}
                            disabled={productBusy}
                            onChange={(e) => setNameDraft(e.target.value)}
                            className="mt-1 w-full rounded-lg border px-2 py-2 text-sm"
                          />
                        </label>
                        <p className="mt-1 text-xs text-stone-500">
                          Aplica-se a todas as apresentações deste produto.
                        </p>
                        <div className="mt-2 flex gap-3 text-xs">
                          <button
                            disabled={productBusy}
                            onClick={() =>
                              void updateProduct(variant, {
                                name: nameDraft.trim(),
                              })
                            }
                            className="rounded-lg bg-stone-900 px-3 py-2 text-white"
                          >
                            {productBusy ? "Salvando…" : "Salvar nome"}
                          </button>
                          <button
                            disabled={productBusy}
                            onClick={() => setEditing("")}
                          >
                            Cancelar
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <p className="text-sm font-bold text-stone-900">
                          {variant.product} ·{" "}
                          {formatWeight(variant.presentationGrams)}
                        </p>
                        {variant.active === false && (
                          <span className="text-xs font-semibold text-amber-800">
                            Descontinuado
                          </span>
                        )}
                        {canEdit && variant.productId && (
                          <div className="mt-2 flex flex-wrap gap-3 text-xs">
                            <button
                              disabled={productBusy}
                              onClick={() => {
                                setEditing(variant.productId!);
                                setNameDraft(variant.product);
                              }}
                              className="inline-flex items-center gap-1 font-semibold text-forest-700"
                            >
                              <Pencil size={12} /> Editar nome
                            </button>
                            <button
                              disabled={productBusy}
                              onClick={() => setStatusTarget(variant)}
                              className="text-stone-600"
                            >
                              {variant.active === false
                                ? "Reativar"
                                : "Descontinuar"}
                            </button>
                          </div>
                        )}
                      </>
                    )}
                    <p className="mt-1 text-[10px] text-stone-400">
                      {variant.line} · {variant.sku}
                    </p>
                  </div>
                  {PROFILES.map(([profileCode]) => {
                    const key =
                      `${variant.productVariantId}:${profileCode}` as CellKey;
                    const channel = channelByCode[profileCode];
                    const existing = priceByCell[key];
                    const currency =
                      existing?.currency ||
                      channel?.currency ||
                      (profileCode === "EXPORTACAO" ? "USD" : "BRL");
                    return (
                      <div key={profileCode} className="bg-white p-2">
                        {canEdit ? (
                          <div className="flex items-center gap-1 rounded-xl border bg-stone-50 px-2 py-2">
                            <span className="text-[10px] font-semibold text-stone-400">
                              {currency === "USD" ? "$" : "R$"}
                            </span>
                            <input
                              aria-label={`Preço de ${variant.product} · ${formatWeight(variant.presentationGrams)} · ${PROFILES.find((profile) => profile[0] === profileCode)?.[1] ?? profileCode}`}
                              value={drafts[key] ?? ""}
                              onChange={(event) =>
                                setDrafts((current) => ({
                                  ...current,
                                  [key]: event.target.value,
                                }))
                              }
                              placeholder="—"
                              inputMode="decimal"
                              className="min-w-0 flex-1 bg-transparent text-right text-xs font-bold outline-none"
                            />
                            <button
                              title="Salvar preço"
                              aria-label={`Salvar preço de ${variant.product} · ${formatWeight(variant.presentationGrams)} · ${PROFILES.find((profile) => profile[0] === profileCode)?.[1] ?? profileCode}`}
                              disabled={saving === key || !channel}
                              onClick={() =>
                                void saveCell(variant, profileCode)
                              }
                              className="inline-flex items-center gap-1 rounded-lg bg-stone-900 px-2 py-2 text-[10px] font-bold text-white disabled:opacity-30"
                            >
                              <Save size={12} />{" "}
                              {saving === key ? "Salvando…" : "Salvar"}
                            </button>
                          </div>
                        ) : (
                          <div className="rounded-xl bg-stone-50 px-3 py-3 text-center text-xs font-bold text-stone-800">
                            {drafts[key]
                              ? `${currency === "USD" ? "$" : "R$"} ${Number(drafts[key]).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`
                              : "—"}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ))}
            {!variants.length && (
              <div className="p-12 text-center text-sm text-stone-500">
                Nenhum produto ativo encontrado.
              </div>
            )}
          </div>
        </div>
      </section>

      <p className="mt-4 text-xs leading-5 text-stone-500">
        Os preços desta matriz são a fonte usada pelo Novo Pedido conforme o
        perfil do cliente. Células vazias bloqueiam a cotação até a Gestão
        definir um preço vigente.
      </p>
    </div>
  );
}

function formatWeight(grams: number) {
  return grams >= 1000 ? `${grams / 1000} kg` : `${grams} g`;
}

"use client";
import { useEffect, useRef, useState } from "react";
import {
  api,
  control,
  date,
  stages,
  interests,
  type Person,
  type Funnel,
  type Connection,
} from "./crm";
import { PersonCard } from "./person";

const states = {
  setup: "Aguardando configuração da Meta",
  authorization: "Aguardando autorização",
  expired: "Autorização vencida",
  awaiting_message: "Autorizado · aguardando o primeiro Direct",
  receiving: "Recebendo mensagens",
};
const outcomes: Record<string, string> = {
  authorized: "A Meta confirmou a inscrição da conta.",
  cancelled: "Autorização cancelada.",
  failed:
    "A autorização falhou. Confira a conta @bispo.coffees e as permissões no aplicativo Meta.",
};
type View = {
  key: string;
  funnel: Funnel;
  people: Person[];
  more: boolean;
  connection: Connection;
};

export default function BisuPage() {
  const [days, setDays] = useState("");
  const [channel, setChannel] = useState("");
  const [interest, setInterest] = useState("");
  const [stage, setStage] = useState("");
  const [kanban, setKanban] = useState(false);
  const [name, setName] = useState("");
  const [data, setData] = useState<View | null>(null);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const query = new URLSearchParams();
  if (days) query.set("days", days);
  if (channel) query.set("channel", channel);
  if (interest) query.set("interest", interest);
  const filters = query.toString();
  if (stage) query.set("stage", stage);
  const listQuery = query.toString();
  const key = listQuery + ":" + revision;
  const activeKey = useRef(key);
  activeKey.current = key;
  const current = data?.key.startsWith(listQuery + ":") ? data : null;
  const refresh = () => setRevision((v) => v + 1);
  const paged = (current?.people.length ?? 0) > 100;
  useEffect(() => {
    if (paged) return;
    const tick = () => {
      if (
        document.visibilityState === "visible" &&
        !document.activeElement?.closest("form,fieldset")
      )
        setRevision((v) => v + 1);
    };
    const timer = window.setInterval(tick, 30000);
    return () => window.clearInterval(timer);
  }, [paged]);
  useEffect(() => {
    const url = new URL(window.location.href);
    const result = url.searchParams.get("instagram");
    if (result && outcomes[result]) {
      setNotice(outcomes[result] || "");
      url.searchParams.delete("instagram");
      window.history.replaceState(null, "", url.toString());
    }
  }, []);
  useEffect(() => {
    const ac = new AbortController();
    setError("");
    Promise.all([
      api<Funnel>("people/funnel?" + filters, { signal: ac.signal }),
      api<Person[]>("people?" + listQuery, { signal: ac.signal }),
      api<Connection>("instagram/status", { signal: ac.signal }),
    ])
      .then(([funnel, people, connection]) => {
        if (!ac.signal.aborted)
          setData({
            key,
            funnel,
            people,
            more: people.length === 100,
            connection,
          });
      })
      .catch((e: Error) => {
        if (!ac.signal.aborted) setError(e.message);
      });
    return () => ac.abort();
  }, [key, filters, listQuery]);
  async function act(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha na operação.");
    } finally {
      setBusy(false);
    }
  }
  async function nextPage() {
    const last = current?.people.at(-1);
    if (!last || !current) return;
    const result = await api<Person[]>(
      "people?" + listQuery + "&cursor=" + encodeURIComponent(last.id),
    );
    if (activeKey.current === key)
      setData((prev) =>
        prev && prev.key === key
          ? {
              ...prev,
              more: result.length === 100,
              people: [
                ...prev.people,
                ...result.filter(
                  (p) => !prev.people.some((old) => old.id === p.id),
                ),
              ],
            }
          : prev,
      );
  }
  const f = current?.funnel;
  const conn = current?.connection;
  const card = (p: Person) => (
    <PersonCard
      key={p.id}
      person={p}
      refresh={refresh}
      admin={!!conn?.canErase}
      canAssign={!!conn?.canAssign}
    />
  );
  return (
    <div className="mx-auto max-w-7xl space-y-5 text-stone-900">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm text-stone-600">BISU Human 360</p>
          <h1 className="text-3xl font-semibold">Central de relacionamento</h1>
        </div>
        {conn && (
          <div className="rounded-xl border bg-white px-4 py-3 text-sm">
            <b>Instagram · @bispo.coffees</b>
            <p>{states[conn.state]}</p>
            {conn.lastInbound && (
              <p>Último Direct em {date(conn.lastInbound)}</p>
            )}
            {conn.canAuthorize && (
              <button
                type="button"
                disabled={busy}
                className="mt-1 underline"
                onClick={() =>
                  void act(async () => {
                    const response = await api<{ url: string }>(
                      "instagram/authorize",
                      { method: "POST" },
                    );
                    window.location.assign(response.url);
                  })
                }
              >
                {conn.state === "authorization"
                  ? "Autorizar Instagram"
                  : "Renovar autorização"}
              </button>
            )}
          </div>
        )}
      </header>
      {notice && <p role="status">{notice}</p>}
      {error && (
        <p role="alert" className="rounded-lg border bg-white p-3">
          {error}{" "}
          <button className="underline" onClick={refresh}>
            Tentar novamente
          </button>
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <label>
          Entrada no funil{" "}
          <select
            className={control}
            value={days}
            onChange={(e) => setDays(e.target.value)}
          >
            <option value="">Todo o período</option>
            {[7, 30, 90].map((d) => (
              <option key={d} value={d}>
                Últimos {d} dias
              </option>
            ))}
          </select>
        </label>
        <label>
          Canal{" "}
          <select
            className={control}
            value={channel}
            onChange={(e) => setChannel(e.target.value)}
          >
            <option value="">Todos</option>
            <option value="instagram">Instagram</option>
            <option value="manual">Manual</option>
          </select>
        </label>
        <label>
          Interesse{" "}
          <select
            className={control}
            value={interest}
            onChange={(e) => setInterest(e.target.value)}
          >
            <option value="">Todos</option>
            {Object.entries(interests).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      {!current && !error && <p role="status">Carregando relacionamentos…</p>}
      {current && f && (
        <>
          <section className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border bg-white p-4">
              <h2>Pessoas no funil</h2>
              <strong className="text-2xl">{f.total}</strong>
              {f.previousTotal !== null && (
                <p className="text-xs">
                  Entraram no período anterior: {f.previousTotal}
                </p>
              )}
            </div>
            <div className="rounded-xl border bg-white p-4">
              <h2>Conversão em pedido</h2>
              <strong className="text-2xl">
                {f.total
                  ? new Intl.NumberFormat("pt-BR", {
                      style: "percent",
                      maximumFractionDigits: 1,
                    }).format(f.converted / f.total)
                  : "—"}
              </strong>
              <p className="text-xs">
                {f.converted} de {f.total} pessoas têm pedido confirmado
                vinculado.
              </p>
            </div>
            <div className="rounded-xl border bg-white p-4">
              <h2>Faturamento atribuído</h2>
              {f.billedAmounts.length ? (
                f.billedAmounts.map((amount) => (
                  <strong key={amount.currency} className="block text-2xl">
                    {new Intl.NumberFormat("pt-BR", {
                      style: "currency",
                      currency: amount.currency,
                    }).format(Number(amount.value))}
                  </strong>
                ))
              ) : (
                <strong className="text-2xl">—</strong>
              )}
              <p className="text-xs">
                {f.billedOrders} pedidos faturados vinculados à seleção.
              </p>
            </div>
          </section>
          <section className="rounded-xl border bg-white p-5">
            <h2 className="text-xl font-semibold">Pessoas por etapa</h2>
            <p className="mb-2 text-xs text-stone-600">
              Posição em {date(f.updatedAt)}. Selecione uma etapa para abrir os
              contatos.{" "}
              <button type="button" className="underline" onClick={refresh}>
                Atualizar dados
              </button>
            </p>
            {f.stages.map((row) => (
              <button
                type="button"
                aria-pressed={stage === row.stage}
                key={row.stage}
                className={
                  "grid w-full grid-cols-[6.5rem_1fr_3rem] items-center gap-3 rounded-lg p-2 text-left " +
                  (stage === row.stage ? "bg-stone-100" : "hover:bg-stone-50")
                }
                onClick={() => setStage(stage === row.stage ? "" : row.stage)}
              >
                <span>{stages[row.stage]}</span>
                <span className="h-3 rounded bg-stone-100">
                  <span
                    className="block h-3 rounded bg-amber-800"
                    style={{
                      width: (f.total ? (100 * row.count) / f.total : 0) + "%",
                    }}
                  />
                </span>
                <b className="text-right">{row.count}</b>
              </button>
            ))}
          </section>
          <form
            className="flex flex-wrap gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void act(async () => {
                await api("people", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ displayName: name }),
                });
                setName("");
                refresh();
              });
            }}
          >
            <input
              required
              maxLength={160}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nome da pessoa"
              aria-label="Nome da pessoa"
              className={control}
            />
            <button disabled={busy || !name.trim()} className={control}>
              Adicionar pessoa
            </button>
          </form>
          <section>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xl font-semibold">
                {stage
                  ? stages[stage as keyof typeof stages]
                  : "Relacionamentos"}
              </h2>
              <button className={control} onClick={() => setKanban(!kanban)}>
                {kanban ? "Ver lista" : "Ver quadro por etapa"}
              </button>
            </div>
            {!current.people.length ? (
              <p>Nenhuma pessoa nesta seleção.</p>
            ) : kanban ? (
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {f.stages
                  .filter((s) => !stage || s.stage === stage)
                  .map((s) => (
                    <div
                      key={s.stage}
                      className="space-y-2 rounded-xl bg-stone-100 p-3"
                    >
                      <h3 className="font-semibold">
                        {stages[s.stage]} · {s.count}
                      </h3>
                      {current.people
                        .filter((p) => p.stage === s.stage)
                        .map(card)}
                    </div>
                  ))}
              </div>
            ) : (
              <div className="space-y-2">{current.people.map(card)}</div>
            )}
            {current.more && (
              <button
                disabled={busy}
                className={control}
                onClick={() => void act(nextPage)}
              >
                Carregar mais
              </button>
            )}
          </section>
        </>
      )}
    </div>
  );
}

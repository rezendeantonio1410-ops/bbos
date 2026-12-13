"use client";
import { useEffect, useState } from "react";
import {
  api,
  control,
  date,
  interests,
  stages,
  type History,
  type Person,
} from "./crm";

const events: Record<string, string> = {
  assigned: "Responsável atualizado",
  person_renamed: "Nome atualizado",
  instagram_message: "Direct recebido",
  note_added: "Nota da equipe",
  stage_changed: "Mudança de etapa",
  person_created: "Cadastro",
  interests_updated: "Interesses atualizados",
  opportunity_created: "Oportunidade aberta",
  order_linked: "Pedido vinculado",
};
export function PersonCard({
  person,
  refresh,
  admin,
  canAssign,
}: {
  person: Person;
  refresh: () => void;
  admin: boolean;
  canAssign: boolean;
}) {
  const [operators, setOperators] = useState<{ id: string; name: string }[]>(
    [],
  );
  const [opened, setOpened] = useState(false);
  const [catalog, setCatalog] = useState<
    {
      sku: string;
      grams: number;
      name: string;
      available: number | null;
      prices: { channel: string; currency: string; value: string }[];
    }[]
  >([]);
  const [history, setHistory] = useState<History[] | null>(null);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const path = "people/" + encodeURIComponent(person.id);
  useEffect(() => {
    if (!opened) return;
    const controller = new AbortController();
    Promise.all([
      api<History[]>(path + "/history", { signal: controller.signal }),
      api<typeof catalog>(path + "/catalog", { signal: controller.signal }),
    ])
      .then(([h, c]) => {
        setHistory(h);
        setCatalog(c);
      })
      .catch((e: Error) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [path, opened, revision, person.updatedAt]);
  useEffect(() => {
    if (!opened || !canAssign) return;
    const controller = new AbortController();
    api<{ id: string; name: string }[]>("people/operators", {
      signal: controller.signal,
    })
      .then(setOperators)
      .catch((e: Error) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [opened, canAssign]);
  async function save(suffix: string, method: string, data?: object) {
    setBusy(true);
    setError("");
    try {
      await api(path + suffix, {
        method,
        headers: { "Content-Type": "application/json" },
        body: data ? JSON.stringify(data) : undefined,
      });
      setRevision((r) => r + 1);
      refresh();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha na operação.");
      return false;
    } finally {
      setBusy(false);
    }
  }
  const selected = person.interests.map((i) => i.interest);
  return (
    <article className="rounded-xl border bg-white p-4 text-stone-900">
      <button
        type="button"
        onClick={() => setOpened(!opened)}
        aria-expanded={opened}
        className="block w-full text-left"
      >
        <strong className="block">
          {person.displayName ||
            "Contato do Instagram · " + person.id.slice(-6).toUpperCase()}
        </strong>
        <span className="text-xs text-stone-600">
          {person.identities.some((i) => i.channel === "instagram")
            ? "Instagram"
            : "Cadastro manual"}{" "}
          · {stages[person.stage]} desde{" "}
          {new Date(person.stageSince).toLocaleDateString("pt-BR")}
        </span>
        <span className="mt-1 block text-sm">
          {selected.map((id) => interests[id]).join(" · ") ||
            "Interesse a compreender"}
        </span>
        <span className="text-xs underline">
          {opened ? "Fechar ficha" : "Abrir ficha"}
        </span>
      </button>
      {opened && (
        <fieldset disabled={busy} className="mt-4 space-y-4 border-t pt-4">
          <p>Responsável: {person.owner?.name || "A distribuir"}</p>
          {canAssign && (
            <label className="block">
              Distribuir atendimento{" "}
              <select
                className={control}
                value={person.owner?.id ?? ""}
                onChange={(e) =>
                  void save("/owner", "PATCH", { ownerId: e.target.value })
                }
              >
                <option value="" disabled>
                  Selecionar responsável
                </option>
                {operators.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <form
            className="flex flex-wrap gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              const f = e.currentTarget;
              await save("/name", "PATCH", {
                displayName: new FormData(f).get("displayName"),
              });
            }}
          >
            <input
              className={control}
              name="displayName"
              aria-label="Nome no atendimento"
              defaultValue={person.displayName ?? ""}
              placeholder="Nome no atendimento"
              maxLength={160}
              required
            />
            <button className={control}>Salvar nome</button>
          </form>
          <label className="block">
            Etapa{" "}
            <select
              className={control}
              value={person.stage}
              onChange={(e) =>
                void save("/stage", "PATCH", { stage: e.target.value })
              }
            >
              {Object.entries(stages).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <details>
            <summary>Editar interesses</summary>
            <div className="grid gap-2 py-2 sm:grid-cols-2">
              {Object.entries(interests).map(([id, label]) => {
                const value = person.interests.find((v) => v.interest === id);
                return (
                  <div key={id}>
                    <label>
                      <input
                        type="checkbox"
                        checked={!!value}
                        onChange={(e) =>
                          void save("/interests", "PATCH", {
                            interests: e.target.checked
                              ? [...selected, id]
                              : selected.filter((v) => v !== id),
                          })
                        }
                      />{" "}
                      {label}
                    </label>
                    {value &&
                      (value.evidence === "DECLARED" ? (
                        <small> · Confirmado</small>
                      ) : (
                        <button
                          type="button"
                          className="ml-2 text-xs underline"
                          onClick={() =>
                            void save("/interests", "PATCH", {
                              interests: selected,
                              confirmed: id,
                            })
                          }
                        >
                          Confirmar declaração
                        </button>
                      ))}
                  </div>
                );
              })}
            </div>
          </details>
          <section>
            <h3 className="font-semibold">Histórico</h3>
            {history === null ? (
              <p>Carregando…</p>
            ) : !history.length ? (
              <p>Sem registros.</p>
            ) : (
              history.map((event) => (
                <div key={event.id} className="mt-2 border-l-2 pl-3 text-sm">
                  <p>
                    <b>{events[event.kind] || event.kind}</b> ·{" "}
                    {date(event.createdAt)}
                  </p>
                  <p className="whitespace-pre-wrap break-words">
                    {event.detail.text ??
                      event.detail.note ??
                      event.detail.nextAction ??
                      event.detail.code ??
                      (event.detail.stage
                        ? stages[event.detail.stage]
                        : event.detail.interests
                            ?.map((i) => interests[i])
                            .join(", ")) ??
                      (event.kind === "instagram_message"
                        ? "Anexo recebido"
                        : "")}
                  </p>
                  {event.detail.owner && (
                    <small>Responsável: {event.detail.owner}</small>
                  )}
                  {event.detail.suggestion && (
                    <p className="mt-1 rounded bg-stone-50 p-2">
                      Sugestão da BISU para revisão: {event.detail.suggestion}
                    </p>
                  )}
                </div>
              ))
            )}
          </section>
          {catalog.length > 0 && (
            <section>
              <h3 className="font-semibold">Opções de espresso no catálogo</h3>
              {catalog.map((v) => (
                <div key={v.sku} className="border-b py-2">
                  <b>
                    {v.name} · {v.grams} g
                  </b>
                  <p>
                    {v.available === null
                      ? "Estoque a confirmar"
                      : v.available + " unidades disponíveis"}
                  </p>
                  {v.prices.map((p) => (
                    <p key={p.channel + p.currency}>
                      {p.channel} ·{" "}
                      {new Intl.NumberFormat("pt-BR", {
                        style: "currency",
                        currency: p.currency,
                      }).format(Number(p.value))}
                    </p>
                  ))}
                </div>
              ))}
              <a
                className="underline"
                href="https://loja.bispocoffees.com.br/"
                target="_blank"
                rel="noreferrer"
              >
                Abrir loja Bispo Coffees
              </a>
            </section>
          )}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const f = e.currentTarget;
              if (
                await save("/notes", "POST", {
                  note: new FormData(f).get("note"),
                })
              )
                f.reset();
            }}
            className="flex flex-wrap gap-2"
          >
            <input
              name="note"
              aria-label="Nota de atendimento"
              placeholder="Nota de atendimento"
              maxLength={4000}
              required
              className={control}
            />
            <button className={control}>Salvar nota</button>
          </form>
          <section>
            <h3 className="font-semibold">Oportunidades</h3>
            {person.opportunities.map((o) => (
              <div key={o.id} className="mt-2 rounded-lg border p-3">
                <b>{interests[o.interest]}</b>
                <p>{o.nextAction}</p>
                {o.campaign && <small>Campanha: {o.campaign}</small>}
                {o.order ? (
                  <p>Pedido {o.order.code}</p>
                ) : (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const f = e.currentTarget;
                      if (
                        await save(
                          "/opportunities/" + o.id + "/order",
                          "PATCH",
                          { code: new FormData(f).get("code") },
                        )
                      )
                        f.reset();
                    }}
                    className="flex flex-wrap gap-2"
                  >
                    <input
                      aria-label="Código do pedido"
                      name="code"
                      required
                      placeholder="Código do pedido"
                      className={control}
                    />
                    <button className={control}>Vincular pedido</button>
                  </form>
                )}
              </div>
            ))}
            <details className="mt-2">
              <summary>Abrir oportunidade e assumir atendimento</summary>
              <form
                className="mt-2 grid gap-2"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const f = e.currentTarget;
                  if (
                    await save(
                      "/opportunities",
                      "POST",
                      Object.fromEntries(new FormData(f)),
                    )
                  )
                    f.reset();
                }}
              >
                <select
                  name="interest"
                  aria-label="Interesse da oportunidade"
                  defaultValue={selected[0] || "other"}
                  className={control}
                >
                  {Object.entries(interests).map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
                <input
                  name="nextAction"
                  required
                  maxLength={500}
                  placeholder="Próxima ação"
                  aria-label="Próxima ação"
                  className={control}
                />
                <input
                  name="campaign"
                  maxLength={160}
                  placeholder="Campanha, se conhecida"
                  aria-label="Campanha"
                  className={control}
                />
                <button className={control}>Salvar oportunidade</button>
              </form>
            </details>
          </section>
          {admin && (
            <button
              type="button"
              className="text-xs text-red-700"
              onClick={() => {
                if (
                  window.confirm(
                    "Excluir esta pessoa, seus vínculos, oportunidades e histórico?",
                  )
                )
                  void save("", "DELETE");
              }}
            >
              Excluir cadastro e histórico
            </button>
          )}
        </fieldset>
      )}
      {error && <p role="alert">{error}</p>}
    </article>
  );
}

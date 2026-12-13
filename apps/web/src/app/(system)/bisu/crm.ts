export const stages = {
  ATTRACT: "Atrair",
  CONNECT: "Conectar",
  UNDERSTAND: "Compreender",
  DELIGHT: "Encantar",
  WIN: "Conquistar",
  CONVERT: "Converter",
  RETAIN: "Fidelizar",
};
export const interests = {
  home: "Consumo pessoal",
  workplace: "Empresa",
  hospitality: "Cafeteria ou restaurante",
  white_label: "Marca própria (White Label)",
  resale: "Revenda",
  green_coffee: "Café verde",
  international: "Negócios internacionais",
  education: "Conhecimento",
  other: "Outros",
};
export type Person = {
  id: string;
  displayName: string | null;
  stage: keyof typeof stages;
  owner: { id: string; name: string } | null;
  stageSince: string;
  updatedAt: string;
  interests: { interest: keyof typeof interests; evidence: string }[];
  identities: { channel: string }[];
  opportunities: {
    id: string;
    interest: keyof typeof interests;
    nextAction: string;
    campaign: string | null;
    ownerId: string;
    order: { code: string; status: string } | null;
  }[];
};
export type Funnel = {
  total: number;
  stages: { stage: keyof typeof stages; count: number }[];
  updatedAt: string;
  converted: number;
  previousTotal: number | null;
  billedAmounts: { currency: string; value: string }[];
  billedOrders: number;
};
export type Connection = {
  state:
    "setup" | "authorization" | "expired" | "awaiting_message" | "receiving";
  canAuthorize: boolean;
  canAssign: boolean;
  canErase: boolean;
  username?: string;
  lastInbound?: string;
  expiresAt?: string;
};
export type History = {
  id: string;
  kind: string;
  createdAt: string;
  detail: {
    note?: string;
    text?: string;
    suggestion?: string;
    stage?: keyof typeof stages;
    interests?: (keyof typeof interests)[];
    code?: string;
    nextAction?: string;
    owner?: string;
  };
};
export async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const r = await fetch("/api/bisu/" + path, {
    ...options,
    credentials: "include",
    cache: "no-store",
  });
  if (!r.ok) {
    const body = await r.json().catch(() => ({}));
    throw new Error(
      r.status === 401
        ? "Entre novamente no BBOS."
        : r.status === 403
          ? "Acesso não autorizado."
          : r.status === 404
            ? "Recurso indisponível."
            : typeof body.message === "string"
              ? body.message
              : "Falha na comunicação com o BBOS.",
    );
  }
  return r.json();
}
export const date = (value: string) => new Date(value).toLocaleString("pt-BR");
export const control =
  "rounded-lg border bg-white px-3 py-2 text-sm text-stone-800";

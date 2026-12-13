import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const instagramScopes = [
  "instagram_business_basic",
  "instagram_business_manage_messages",
];
export const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");

export function signedByMeta(
  body: Buffer | undefined,
  header: unknown,
  secret: string,
) {
  if (
    !secret ||
    !body ||
    typeof header !== "string" ||
    !/^sha256=[0-9a-f]{64}$/.test(header)
  )
    return false;
  return timingSafeEqual(
    createHmac("sha256", secret).update(body).digest(),
    Buffer.from(header.slice(7), "hex"),
  );
}

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export type InboundMessage = {
  accountId: string;
  messageKey: string;
  senderId: string;
  text: string | null;
  occurredAt: Date;
  removed: boolean;
};

export function incomingMessages(
  payload: unknown,
  now = Date.now(),
): InboundMessage[] {
  const bodies = Array.isArray(payload) ? payload : [payload];
  return bodies.flatMap((item) => parseEnvelope(item, now));
}

function parseEnvelope(payload: unknown, now: number): InboundMessage[] {
  const body = object(payload);
  if (body.object !== "instagram" || !Array.isArray(body.entry)) return [];
  const messages: InboundMessage[] = [];
  for (const value of body.entry) {
    const entry = object(value);
    if (typeof entry.id !== "string" || !Array.isArray(entry.messaging))
      continue;
    for (const item of entry.messaging) {
      const event = object(item);
      const message = object(event.message);
      const senderId = object(event.sender).id;
      if (
        object(event.recipient).id !== entry.id ||
        typeof senderId !== "string" ||
        !senderId ||
        senderId === entry.id
      )
        continue;
      if (
        typeof message.mid !== "string" ||
        !message.mid ||
        message.is_echo ||
        message.is_unsupported
      )
        continue;
      if (
        typeof event.timestamp !== "number" ||
        !Number.isFinite(event.timestamp) ||
        event.timestamp <= 0 ||
        event.timestamp > now + 300000
      )
        continue;
      const text =
        typeof message.text === "string"
          ? message.text.trim().slice(0, 4000)
          : "";
      const removed = message.is_deleted === true;
      if (!removed && !text && !Array.isArray(message.attachments)) continue;
      messages.push({
        accountId: entry.id,
        senderId,
        messageKey: digest(message.mid),
        text: removed ? null : text || null,
        occurredAt: new Date(event.timestamp),
        removed,
      });
    }
  }
  return messages;
}

export function instagramConfig(env = process.env) {
  const appId = env.BISU_IG_APP_ID;
  const appSecret = env.BISU_IG_APP_SECRET;
  const signingSecret = env.BISU_META_APP_SECRET;
  const verifyToken = env.BISU_IG_VERIFY_TOKEN;
  const companyId = env.BISU_IG_COMPANY_ID;
  const redirectUri = env.BISU_IG_REDIRECT_URI;
  const version = env.BISU_IG_GRAPH_VERSION;
  if (
    !appId ||
    !appSecret ||
    !signingSecret ||
    !verifyToken ||
    !companyId ||
    !redirectUri ||
    !version ||
    !/^v\d+\.\d+$/.test(version)
  )
    return null;
  try {
    const uri = new URL(redirectUri);
    if (
      uri.protocol !== "https:" ||
      uri.pathname !== "/api/bisu/instagram/callback" ||
      uri.username ||
      uri.password ||
      uri.search ||
      uri.hash
    )
      return null;
  } catch {
    return null;
  }
  return {
    appId,
    appSecret,
    signingSecret,
    verifyToken,
    companyId,
    redirectUri,
    version,
  };
}

type Config = NonNullable<ReturnType<typeof instagramConfig>>;
export function authorizeUrl(config: Config, state: string) {
  const url = new URL("https://www.instagram.com/oauth/authorize");
  url.search = new URLSearchParams({
    client_id: config.appId,
    redirect_uri: config.redirectUri,
    response_type: "code",
    scope: instagramScopes.join(","),
    state,
    force_reauth: "true",
  }).toString();
  return url.toString();
}

// Tokens are used only on the server to subscribe this account to inbound messages.
export async function subscribeAccount(
  config: Config,
  code: string,
  request: typeof fetch = fetch,
) {
  async function call(url: URL | string, options: RequestInit = {}) {
    const response = await request(url, {
      ...options,
      redirect: "error",
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok)
      throw new Error("Meta indisponível ou permissão recusada.");
    return object(await response.json());
  }
  const form = new FormData();
  for (const [key, value] of Object.entries({
    client_id: config.appId,
    client_secret: config.appSecret,
    grant_type: "authorization_code",
    redirect_uri: config.redirectUri,
    code,
  }))
    form.set(key, value);
  const result = await call("https://api.instagram.com/oauth/access_token", {
    method: "POST",
    body: form,
  });
  const grant = Array.isArray(result.data) ? object(result.data[0]) : result;
  const scopes =
    typeof grant.permissions === "string"
      ? grant.permissions.split(/[,\s]+/)
      : grant.permissions;
  if (
    typeof grant.access_token !== "string" ||
    (scopes !== undefined &&
      (!Array.isArray(scopes) ||
        !instagramScopes.every((scope) => scopes.includes(scope))))
  )
    throw new Error("Autorização incompleta.");
  const exchange = new URL("https://graph.instagram.com/access_token");
  exchange.search = new URLSearchParams({
    grant_type: "ig_exchange_token",
    client_secret: config.appSecret,
    access_token: grant.access_token,
  }).toString();
  const token = await call(exchange);
  if (
    typeof token.access_token !== "string" ||
    typeof token.expires_in !== "number" ||
    !Number.isFinite(token.expires_in) ||
    token.expires_in <= 0
  )
    throw new Error("Credencial inválida.");
  const headers = { Authorization: "Bearer " + token.access_token };
  const base = "https://graph.instagram.com/" + config.version;
  const profile = await call(base + "/me?fields=user_id,username", { headers });
  const me = Array.isArray(profile.data) ? object(profile.data[0]) : profile;
  if (
    typeof me.user_id !== "string" ||
    !/^\d+$/.test(me.user_id) ||
    typeof me.username !== "string" ||
    me.username.toLowerCase() !== "bispo.coffees"
  )
    throw new Error("Selecione @bispo.coffees.");
  const subscription = await call(
    base + "/" + me.user_id + "/subscribed_apps",
    {
      method: "POST",
      headers,
      body: new URLSearchParams({ subscribed_fields: "messages" }),
    },
  );
  if (subscription.success !== true)
    throw new Error("Inscrição de mensagens pendente.");
  return {
    accountId: me.user_id,
    username: me.username,
    authorizedAt: new Date(),
    expiresAt: new Date(Date.now() + token.expires_in * 1000),
  };
}

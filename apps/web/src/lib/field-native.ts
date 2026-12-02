/**
 * Ponte com o app Android "Bispo Campo" (Capacitor).
 * Dentro do app, o GPS é registrado por um serviço do Android com notificação fixa,
 * mesmo com a tela bloqueada. Os pontos são enviados pelo HTTP nativo (o da WebView
 * é limitado pelo Android depois de alguns minutos em segundo plano).
 * Fora do app, nada aqui é usado.
 */

type Location = { latitude: number; longitude: number; accuracy?: number | null; speed?: number | null; time?: number | null };
type Call = (options?: unknown, callback?: (location?: Location, error?: { code?: string; message?: string }) => void) => Promise<unknown>;
type Plugin = { addWatcher: Call; removeWatcher: Call; openSettings?: Call; post: Call; schedule?: Call; cancel?: Call; requestPermissions?: Call; checkPermissions?: Call; getPending?: Call };
type CapacitorGlobal = { isNativePlatform?: () => boolean; registerPlugin?: (name: string) => Plugin; Plugins?: Record<string, Plugin> };
export type FieldPoint = { at: string; lat: number; lng: number; accuracy: number | null; speed: number | null };

const STORE = "bbos.campo.pending";
const SEND_EVERY_MS = 60_000;
const MAX_BUFFER = 2_000;

function capacitor(): CapacitorGlobal | null {
  if (typeof window === "undefined") return null;
  const cap = (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
  return cap?.isNativePlatform?.() ? cap : null;
}

function plugin(name: string): Plugin | null {
  const cap = capacitor();
  if (!cap) return null;
  return cap.Plugins?.[name] ?? cap.registerPlugin?.(name) ?? null;
}

function readPending(): FieldPoint[] {
  try { return JSON.parse(window.localStorage.getItem(STORE) ?? "[]") as FieldPoint[]; } catch { return []; }
}
function writePending(points: FieldPoint[]) {
  try { window.localStorage.setItem(STORE, JSON.stringify(points.slice(-MAX_BUFFER))); } catch { /* sem armazenamento: segue só em memória */ }
}

/** Converte a leitura do Android no formato aceito por POST /field/points. */
export function toFieldPoint(location: Location, now = Date.now()): FieldPoint | null {
  if (!Number.isFinite(location.latitude) || !Number.isFinite(location.longitude)) return null;
  const at = Number.isFinite(location.time) && location.time ? location.time : now;
  return {
    at: new Date(at).toISOString(),
    lat: location.latitude,
    lng: location.longitude,
    accuracy: Number.isFinite(location.accuracy) ? Number(location.accuracy) : null,
    speed: Number.isFinite(location.speed) ? Number(location.speed) : null,
  };
}

let watcherId: string | null = null;
/** Localização negada no Android: a tela mostra a faixa "Localização bloqueada". */
let blockedListener: ((blocked: boolean) => void) | null = null;
let buffer: FieldPoint[] = [];
let lastSent = 0;
let sending = false;

async function send(force = false) {
  if (sending || !buffer.length || (!force && Date.now() - lastSent < SEND_EVERY_MS)) return;
  sending = true;
  const points = buffer.splice(0, 500);
  const http = plugin("CapacitorHttp");
  try {
    const url = `${window.location.origin}/api/field/points`;
    const result = http
      ? ((await http.post({ url, headers: { "content-type": "application/json" }, data: { points } })) as { status?: number })
      : { status: (await fetch(url, { method: "POST", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify({ points }) })).status };
    if (!result.status || result.status >= 500) throw new Error("falha no envio");
    lastSent = Date.now();
  } catch {
    buffer = [...points, ...buffer]; // sem sinal: tenta de novo no próximo ponto
  } finally {
    writePending(buffer);
    sending = false;
  }
}

export const fieldNative = {
  available: () => Boolean(plugin("BackgroundGeolocation")),

  async start() {
    const geo = plugin("BackgroundGeolocation");
    if (!geo || watcherId) return;
    buffer = [...readPending(), ...buffer];
    watcherId = String(
      await geo.addWatcher(
        {
          backgroundTitle: "Bispo Campo · dia em andamento",
          backgroundMessage: "Registrando o trajeto até você encerrar o dia.",
          requestPermissions: true,
          stale: false,
          distanceFilter: 20,
        },
        (location, error) => {
          if (error?.code === "NOT_AUTHORIZED") {
            blockedListener?.(true);
            return;
          }
          blockedListener?.(false);
          const point = location ? toFieldPoint(location) : null;
          if (!point) return;
          buffer.push(point);
          writePending(buffer);
          void send();
        },
      ),
    );
  },

  async stop() {
    const geo = plugin("BackgroundGeolocation");
    await send(true);
    if (geo && watcherId) await geo.removeWatcher({ id: watcherId }).catch(() => undefined);
    watcherId = null;
  },

  flush: () => send(true),

  onBlocked(listener: ((blocked: boolean) => void) | null) {
    blockedListener = listener;
  },

  /** Abre a tela de permissões do app no Android (localização bloqueada). */
  async openSettings() {
    await plugin("BackgroundGeolocation")?.openSettings?.().catch(() => undefined);
  },
};

/**
 * Avisos do Android (app Bispo Campo): almoço depois de 4 h em rota e
 * lembretes das próximas ações combinadas. Fora do app, nada acontece.
 * IDs fixos: 1 = almoço; 100+ = lembretes do dia.
 */
export type FieldNotice = { id: number; title: string; body: string; at: Date };

export const fieldNotices = {
  available: () => Boolean(plugin("LocalNotifications")),

  async ensurePermission() {
    const ln = plugin("LocalNotifications");
    if (!ln) return false;
    const state = (await ln.checkPermissions?.().catch(() => null)) as { display?: string } | null;
    if (state?.display === "granted") return true;
    const asked = (await ln.requestPermissions?.().catch(() => null)) as { display?: string } | null;
    return asked?.display === "granted";
  },

  /** Troca os avisos agendados pelos de agora (cancela os antigos com os mesmos IDs). */
  async replace(notices: FieldNotice[], ids: number[]) {
    const ln = plugin("LocalNotifications");
    if (!ln) return;
    await ln.cancel?.({ notifications: ids.map((id) => ({ id })) }).catch(() => undefined);
    const future = notices.filter((n) => n.at.getTime() > Date.now() + 30_000);
    if (!future.length || !(await this.ensurePermission())) return;
    await ln.schedule?.({
      notifications: future.map((n) => ({ id: n.id, title: n.title, body: n.body, schedule: { at: n.at, allowWhileIdle: true } })),
    }).catch(() => undefined);
  },
};

/** Próxima ocorrência de 8h30 (Brasília) no dia do lembrete; hoje, daqui a 1 minuto se já passou. */
export function reminderTime(dateIso: string, now = new Date()) {
  const day = dateIso.slice(0, 10);
  const at = new Date(`${day}T11:30:00Z`); // 8h30 em Brasília
  if (at.getTime() <= now.getTime()) return null;
  return at;
}

import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, Header, Logger, Param, Post, Query, Req, UnauthorizedException } from "@nestjs/common";
import { prisma } from "@bbos/database";
import type { Request } from "express";
import { randomUUID } from "node:crypto";
import { AuthService } from "./auth.service";
import { salesPortfolioPartnerId } from "./sales-portfolio";
import { SellerPortfolioService } from "./seller-portfolio.service";
import { distanceKm } from "./nearby";
import { buildSellerBi, buildSellerHome, type BiDay, type HomeCustomer, type HomeItem, type HomeOrder, type HomeReceivable } from "./seller-home";
import { customerBrief, dayReview, lunchNudge, pickReminders, type ReminderRow } from "./field-coach";
import { buildFieldAnalytics, type AnalyticsCustomer, type AnalyticsProspect } from "./field-analytics";
import { FIELD_CONSENT_VERSION, daySummary, dayInsights, parseDayAction, parsePoints, placeHere, type GpsPoint, type Place } from "./field-day";

const DAY = 86_400_000;
type DayRow = { id: string; userId: string; userName: string | null; status: string; startedAt: Date; endedAt: Date | null; pausedAt: Date | null; pausedMinutes: number; km: number | null; consentVersion: number; lunchAt: Date | null; pauseKind: string | null };

function saoPauloDayStart(date: Date) {
  const local = new Date(date.getTime() - 3 * 3_600_000);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), 3, 0, 0));
}

/**
 * BBOS Campo: dia em campo do vendedor. O GPS do tablet só é gravado entre
 * "Iniciar dia" e "Encerrar dia", fora da pausa, e só com concordância na
 * versão atual do texto. O vendedor vê o próprio dia; a liderança, o relatório.
 */
@Controller("field")
export class FieldController {
  private readonly db = prisma;

  constructor(private readonly auth: AuthService, private readonly portfolios: SellerPortfolioService) {}

  private async actor(req: Request) {
    const actor = await this.auth.resolve(this.auth.readToken(req));
    if (!actor) throw new UnauthorizedException("Sessão inválida.");
    return actor;
  }

  private async consent(companyId: string, userId: string) {
    const rows = await this.db.$queryRawUnsafe<Array<{ acceptedAt: Date }>>(
      `SELECT "acceptedAt" FROM "FieldConsent" WHERE "companyId"=$1 AND "userId"=$2 AND version=$3 AND "revokedAt" IS NULL LIMIT 1`,
      companyId, userId, FIELD_CONSENT_VERSION,
    );
    return rows[0] ?? null;
  }

  private async openDay(companyId: string, userId: string) {
    const rows = await this.db.$queryRawUnsafe<DayRow[]>(
      `SELECT id,"userId","userName",status,"startedAt","endedAt","pausedAt","pausedMinutes"::float AS "pausedMinutes",km::float AS km,"consentVersion","lunchAt","pauseKind"
         FROM "FieldDay" WHERE "companyId"=$1 AND "userId"=$2 AND status<>'ENDED' LIMIT 1`,
      companyId, userId,
    );
    return rows[0] ?? null;
  }

  /** Clientes e prospects com mapa, para reconhecer paradas e "você está no cliente". */
  private async places(companyId: string): Promise<Place[]> {
    const rows = await this.db.$queryRawUnsafe<Array<{ id: string; name: string; lat: number; lng: number; kind: "CUSTOMER" | "PROSPECT" }>>(
      `SELECT id,COALESCE(NULLIF("tradeName",''),name) AS name,latitude::float AS lat,longitude::float AS lng,'CUSTOMER' AS kind
         FROM "Customer" WHERE "companyId"=$1 AND active AND latitude IS NOT NULL AND longitude IS NOT NULL
       UNION ALL
       SELECT id,name,latitude::float,longitude::float,'PROSPECT'
         FROM "Prospect" WHERE "companyId"=$1 AND "customerId" IS NULL AND latitude IS NOT NULL AND longitude IS NOT NULL
       LIMIT 5000`,
      companyId,
    ).catch(() => []);
    return rows;
  }

  private async points(dayId: string): Promise<GpsPoint[]> {
    const rows = await this.db.$queryRawUnsafe<Array<{ at: Date; lat: number; lng: number; accuracy: number | null; speed: number | null }>>(
      `SELECT "at",lat,lng,accuracy,speed FROM "FieldPoint" WHERE "dayId"=$1 ORDER BY "at"`,
      dayId,
    );
    return rows.map((r) => ({ at: new Date(r.at), lat: r.lat, lng: r.lng, accuracy: r.accuracy, speed: r.speed }));
  }

  /** Pedidos do dia dos clientes visitados (para vendas por km). */
  private async orders(companyId: string, from: Date, to: Date) {
    return this.db.$queryRawUnsafe<Array<{ customerId: string; amount: number }>>(
      `SELECT "customerId",SUM("totalAmount")::float AS amount FROM "SalesOrder"
        WHERE "companyId"=$1 AND "orderType"='COMMERCIAL' AND status::text<>'CANCELLED' AND "orderedAt">=$2 AND "orderedAt"<$3
        GROUP BY "customerId"`,
      companyId, from, to,
    );
  }

  private async summarize(companyId: string, day: DayRow, places: Place[], now = new Date()) {
    const end = day.endedAt ?? now;
    const pausedNow = day.status === "PAUSED" && day.pausedAt ? (now.getTime() - new Date(day.pausedAt).getTime()) / 60_000 : 0;
    const [points, orders] = await Promise.all([this.points(day.id), this.orders(companyId, new Date(day.startedAt), new Date(new Date(end).getTime() + 60_000))]);
    const summary = daySummary({ startedAt: new Date(day.startedAt), endedAt: day.endedAt ? new Date(day.endedAt) : null, pausedMinutes: day.pausedMinutes + pausedNow, points, places, orders, now });
    return { summary, insights: dayInsights(summary), last: points[points.length - 1] ?? null };
  }

  /**
   * Lembretes: a última próxima ação combinada de cada cliente (visita) e de
   * cada prospect, do próprio vendedor, que ainda não foi cumprida.
   */
  private async reminders(companyId: string, userId: string, partnerId: string | null, now: Date) {
    const until = new Date(now.getTime() + 5 * DAY);
    const customers = await this.db.$queryRawUnsafe<Array<{ id: string; name: string; nextAction: string; nextActionAt: Date; district: string | null }>>(
      `SELECT * FROM (
         SELECT DISTINCT ON (v."customerId") v."customerId" AS id, COALESCE(NULLIF(c."tradeName",''),c.name) AS name,
                v."nextAction", v."nextActionAt", c.district, v."visitAt"
           FROM "CustomerVisit" v JOIN "Customer" c ON c.id=v."customerId"
          WHERE v."companyId"=$1 AND c.active AND (v."recordedByUserId"=$2 OR ($3::text IS NOT NULL AND v."storefrontPartnerId"=$3))
            AND v."visitAt">=$4
          ORDER BY v."customerId", v."visitAt" DESC
       ) last WHERE "nextAction" IS NOT NULL AND "nextActionAt" IS NOT NULL AND "nextActionAt"<$5`,
      companyId, userId, partnerId, new Date(now.getTime() - 90 * DAY), until,
    ).catch(() => []);
    const prospects = await this.db.$queryRawUnsafe<Array<{ id: string; name: string; nextAction: string; nextActionAt: Date; district: string | null }>>(
      `SELECT id,name,"nextAction","nextActionAt",district FROM "Prospect"
        WHERE "companyId"=$1 AND "createdByUserId"=$2 AND "customerId" IS NULL
          AND "nextAction" IS NOT NULL AND "nextActionAt" IS NOT NULL AND "nextActionAt"<$3 AND "nextActionAt">=$4`,
      companyId, userId, until, new Date(now.getTime() - 60 * DAY),
    ).catch(() => []);
    const rows: ReminderRow[] = [
      ...customers.map((r) => ({ kind: "CUSTOMER" as const, id: r.id, name: r.name, nextAction: r.nextAction, nextActionAt: new Date(r.nextActionAt), district: r.district })),
      ...prospects.map((r) => ({ kind: "PROSPECT" as const, id: r.id, name: r.name, nextAction: r.nextAction, nextActionAt: new Date(r.nextActionAt), district: r.district })),
    ];
    return pickReminders(rows, now);
  }

  /** Leitura do fim do dia: compara com os últimos 30 dias e monta o plano de amanhã. */
  private async review(companyId: string, userId: string, partnerId: string | null, summary: ReturnType<typeof daySummary>, now: Date) {
    const ids = summary.stops.map((s) => s.place?.id).filter(Boolean) as string[];
    const districts = ids.length
      ? await this.db.$queryRawUnsafe<Array<{ id: string; district: string | null }>>(
          `SELECT id,district FROM "Customer" WHERE id=ANY($1::text[]) UNION ALL SELECT id,district FROM "Prospect" WHERE id=ANY($1::text[])`, ids,
        )
      : [];
    const history = await this.db.$queryRawUnsafe<Array<{ km: number | null }>>(
      `SELECT km::float AS km FROM "FieldDay" WHERE "companyId"=$1 AND "userId"=$2 AND status='ENDED' AND "startedAt">=$3 AND "startedAt"<$4`,
      companyId, userId, new Date(now.getTime() - 30 * DAY), new Date(now.getTime() - 20 * 3_600_000),
    );
    const visits30 = await this.db.$queryRawUnsafe<Array<{ visits: number; orders: number }>>(
      `SELECT COUNT(*)::int AS visits, COUNT(*) FILTER (WHERE outcome='PEDIDO' OR purpose='PEDIDO')::int AS orders
         FROM "CustomerVisit" WHERE "companyId"=$1 AND "recordedByUserId"=$2 AND "visitAt">=$3 AND "visitAt"<$4`,
      companyId, userId, new Date(now.getTime() - 30 * DAY), new Date(now.getTime() - 20 * 3_600_000),
    ).catch(() => [{ visits: 0, orders: 0 }]);
    const v = visits30[0] ?? { visits: 0, orders: 0 };
    const kmDays = history.filter((h) => (h.km ?? 0) > 0);
    const avgKm = kmDays.length && v.visits ? Math.round((kmDays.reduce((t, h) => t + (h.km ?? 0), 0) / v.visits) * 10) / 10 : null;
    let overdue: Array<{ id: string; name: string; district: string | null; daysSince: number | null; rhythm: number }> = [];
    if (partnerId) {
      const portfolio = await this.portfolios.portfolio(companyId, partnerId, "").catch(() => null);
      const late = (portfolio?.customers ?? []).filter((c) => c.daysSince !== null && c.rhythm > 0 && c.daysSince > c.rhythm && !ids.includes(c.id));
      const dist = late.length
        ? await this.db.$queryRawUnsafe<Array<{ id: string; district: string | null }>>(`SELECT id,district FROM "Customer" WHERE id=ANY($1::text[])`, late.map((c) => c.id))
        : [];
      const map = new Map(dist.map((d) => [d.id, d.district]));
      overdue = late.sort((a, b) => (b.daysSince ?? 0) / b.rhythm - (a.daysSince ?? 0) / a.rhythm).map((c) => ({ id: c.id, name: c.name, district: map.get(c.id) ?? null, daysSince: c.daysSince, rhythm: c.rhythm }));
    }
    return dayReview({
      summary,
      districtOf: Object.fromEntries(districts.map((d) => [d.id, d.district])),
      averageConversion: v.visits >= 5 ? v.orders / v.visits : null,
      averageKmPerVisit: avgKm,
      overdue,
    });
  }

  @Get("consent")
  @Header("Cache-Control", "private, no-store")
  async getConsent(@Req() req: Request) {
    const actor = await this.actor(req);
    const accepted = await this.consent(actor.companyId, actor.id);
    return { version: FIELD_CONSENT_VERSION, accepted: Boolean(accepted), acceptedAt: accepted?.acceptedAt ?? null };
  }

  /** "Li e concordo": guarda quem, quando e a versão do texto. */
  @Post("consent")
  async acceptConsent(@Req() req: Request, @Body() body: { version?: unknown }) {
    const actor = await this.actor(req);
    if (Number(body?.version) !== FIELD_CONSENT_VERSION) throw new BadRequestException("O texto de concordância mudou. Abra o app de novo para ler a versão atual.");
    await this.db.$executeRawUnsafe(
      `INSERT INTO "FieldConsent" (id,"companyId","userId","userName",version,"acceptedAt")
       VALUES ($1,$2,$3,$4,$5,NOW())
       ON CONFLICT ("companyId","userId",version) DO UPDATE SET "acceptedAt"=NOW(),"revokedAt"=NULL`,
      randomUUID(), actor.companyId, actor.id, actor.name ?? null, FIELD_CONSENT_VERSION,
    );
    return { ok: true, version: FIELD_CONSENT_VERSION };
  }

  /** Retirar a concordância: encerra o dia aberto e para de registrar na hora. */
  @Delete("consent")
  async revokeConsent(@Req() req: Request) {
    const actor = await this.actor(req);
    await this.db.$executeRawUnsafe(
      `UPDATE "FieldDay" SET status='ENDED',"endedAt"=NOW(),"updatedAt"=NOW() WHERE "companyId"=$1 AND "userId"=$2 AND status<>'ENDED'`,
      actor.companyId, actor.id,
    );
    await this.db.$executeRawUnsafe(
      `UPDATE "FieldConsent" SET "revokedAt"=NOW() WHERE "companyId"=$1 AND "userId"=$2 AND "revokedAt" IS NULL`,
      actor.companyId, actor.id,
    );
    return { ok: true };
  }

  /** Iniciar, pausar, retomar e encerrar o dia. */
  @Post("day")
  async day(@Req() req: Request, @Body() body: { action?: unknown }) {
    const actor = await this.actor(req);
    let action: ReturnType<typeof parseDayAction>;
    try { action = parseDayAction(body?.action); } catch (e) { throw new BadRequestException((e as Error).message); }
    const open = await this.openDay(actor.companyId, actor.id);
    if (action === "START") {
      if (!(await this.consent(actor.companyId, actor.id))) throw new ForbiddenException("Para registrar o dia, leia e concorde com o texto do BBOS Campo.");
      if (open) return { ok: true, dayId: open.id, status: open.status };
      const id = randomUUID();
      await this.db.$executeRawUnsafe(
        `INSERT INTO "FieldDay" (id,"companyId","userId","userName",status,"startedAt","consentVersion") VALUES ($1,$2,$3,$4,'ACTIVE',NOW(),$5)`,
        id, actor.companyId, actor.id, actor.name ?? null, FIELD_CONSENT_VERSION,
      );
      return { ok: true, dayId: id, status: "ACTIVE" };
    }
    if (!open) throw new BadRequestException("Nenhum dia iniciado.");
    if (action === "PAUSE" || action === "LUNCH") {
      // Almoço é uma pausa marcada: o aviso de 4 h não volta no mesmo dia.
      await this.db.$executeRawUnsafe(
        `UPDATE "FieldDay" SET status='PAUSED',"pausedAt"=NOW(),"pauseKind"=$2,
                "lunchAt"=CASE WHEN $2='LUNCH' THEN COALESCE("lunchAt",NOW()) ELSE "lunchAt" END,"updatedAt"=NOW()
          WHERE id=$1 AND status='ACTIVE'`,
        open.id, action,
      );
      return { ok: true, dayId: open.id, status: "PAUSED", pauseKind: action };
    }
    if (action === "RESUME") {
      await this.db.$executeRawUnsafe(
        `UPDATE "FieldDay" SET status='ACTIVE',"pausedMinutes"="pausedMinutes"+EXTRACT(EPOCH FROM (NOW()-"pausedAt"))/60,"pausedAt"=NULL,"pauseKind"=NULL,"updatedAt"=NOW()
          WHERE id=$1 AND status='PAUSED'`,
        open.id,
      );
      return { ok: true, dayId: open.id, status: "ACTIVE" };
    }
    const { summary } = await this.summarize(actor.companyId, open, await this.places(actor.companyId));
    await this.db.$executeRawUnsafe(
      `UPDATE "FieldDay" SET status='ENDED',"endedAt"=NOW(),km=$2,
              "pausedMinutes"="pausedMinutes"+CASE WHEN status='PAUSED' AND "pausedAt" IS NOT NULL THEN EXTRACT(EPOCH FROM (NOW()-"pausedAt"))/60 ELSE 0 END,
              "pausedAt"=NULL,"pauseKind"=NULL,"updatedAt"=NOW()
        WHERE id=$1`,
      open.id, summary.km,
    );
    return { ok: true, dayId: open.id, status: "ENDED", km: summary.km };
  }

  /** Pontos de GPS do app. Só entram com o dia ativo (fora da pausa) e dentro do horário do dia. */
  @Post("points")
  async addPoints(@Req() req: Request, @Body() body: unknown) {
    const actor = await this.actor(req);
    let points: GpsPoint[];
    try { points = parsePoints(body); } catch (e) { throw new BadRequestException((e as Error).message); }
    const open = await this.openDay(actor.companyId, actor.id);
    if (!open || open.status !== "ACTIVE" || !(await this.consent(actor.companyId, actor.id))) return { ok: true, saved: 0, recording: false };
    const valid = points.filter((p) => p.at.getTime() >= new Date(open.startedAt).getTime());
    if (!valid.length) return { ok: true, saved: 0, recording: true };
    const saved = await this.db.$executeRawUnsafe(
      `INSERT INTO "FieldPoint" ("dayId","at",lat,lng,accuracy,speed)
       SELECT $1,x.at,x.lat,x.lng,x.accuracy,x.speed
         FROM unnest($2::timestamp[],$3::float8[],$4::float8[],$5::float4[],$6::float4[]) AS x(at,lat,lng,accuracy,speed)
       ON CONFLICT ("dayId","at") DO NOTHING`,
      open.id,
      valid.map((p) => p.at),
      valid.map((p) => p.lat),
      valid.map((p) => p.lng),
      valid.map((p) => p.accuracy),
      valid.map((p) => p.speed),
    );
    return { ok: true, saved: Number(saved), recording: true };
  }

  /** "Meu dia": status, resumo ao vivo, onde estou e a rota sugerida da carteira. */
  @Get("today")
  @Header("Cache-Control", "private, no-store")
  async today(@Req() req: Request) {
    const actor = await this.actor(req);
    const [consent, open, places] = await Promise.all([this.consent(actor.companyId, actor.id), this.openDay(actor.companyId, actor.id), this.places(actor.companyId)]);
    const now = new Date();
    let day = open;
    if (!day) {
      const rows = await this.db.$queryRawUnsafe<DayRow[]>(
        `SELECT id,"userId","userName",status,"startedAt","endedAt","pausedAt","pausedMinutes"::float AS "pausedMinutes",km::float AS km,"consentVersion","lunchAt","pauseKind"
           FROM "FieldDay" WHERE "companyId"=$1 AND "userId"=$2 AND "startedAt">=$3 ORDER BY "startedAt" DESC LIMIT 1`,
        actor.companyId, actor.id, saoPauloDayStart(now),
      );
      day = rows[0] ?? null;
    }
    const live = day ? await this.summarize(actor.companyId, day, places, now) : null;
    const here = live?.last && day?.status === "ACTIVE" && now.getTime() - live.last.at.getTime() < 15 * 60_000 ? placeHere(live.last, places) : null;

    // Rota sugerida: clientes da carteira com motivo, na ordem do vizinho mais perto.
    const partnerId = salesPortfolioPartnerId(actor as never) ?? null;
    let route: Array<{ customerId: string; name: string; reason: string; value: number | null; distanceKm: number | null; visited: boolean }> = [];
    if (partnerId) {
      const portfolio = await this.portfolios.portfolio(actor.companyId, partnerId, "").catch(() => null);
      if (portfolio) {
        const reasons = new Map<string, { reason: string; value: number | null }>();
        for (const o of portfolio.path.opportunities) reasons.set(o.customerId, { reason: o.reason, value: o.value });
        for (const t of portfolio.tasks) if (!reasons.has(t.customerId)) reasons.set(t.customerId, { reason: t.title.split(" · ").slice(1).join(" · ") || t.detail, value: null });
        const visited = new Set((live?.summary.stops ?? []).map((s) => s.place?.id).filter(Boolean) as string[]);
        let from = live?.last ?? null;
        const pending = [...reasons.entries()].map(([id, r]) => ({ id, ...r, place: places.find((p) => p.id === id) ?? null }));
        const ordered: typeof pending = [];
        while (pending.length) {
          pending.sort((a, b) => (a.place && from ? distanceKm(from, a.place) : 999) - (b.place && from ? distanceKm(from, b.place) : 999));
          const next = pending.shift()!;
          ordered.push(next);
          if (next.place) from = { ...next.place, at: now, accuracy: null, speed: null };
        }
        const nameOf = new Map(portfolio.customers.map((c) => [c.id, c.name]));
        route = ordered.slice(0, 8).map((r) => ({
          customerId: r.id, name: nameOf.get(r.id) ?? r.place?.name ?? "Cliente", reason: r.reason, value: r.value,
          distanceKm: r.place && live?.last ? Math.round(distanceKm(live.last, r.place) * 10) / 10 : null, visited: visited.has(r.id),
        }));
      }
    }
    const reminders = await this.reminders(actor.companyId, actor.id, partnerId, now);
    const lunch = day && day.status !== "ENDED"
      ? lunchNudge({ status: day.status, startedAt: new Date(day.startedAt), pausedMinutes: day.pausedMinutes, lunchAt: day.lunchAt ? new Date(day.lunchAt) : null, now })
      : null;
    // Fim do dia: trajeto, bairros e a leitura da BISU (PDCA: o que deu certo, Kaizen e o plano de amanhã).
    let review: ReturnType<typeof dayReview> | null = null;
    let track: Array<[number, number]> | null = null;
    if (day?.status === "ENDED" && live?.summary) {
      review = await this.review(actor.companyId, actor.id, partnerId, live.summary, now).catch(() => null);
      const full = live.summary.track;
      const step = Math.max(1, Math.ceil(full.length / 400));
      track = full.filter((_, i) => i % step === 0 || i === full.length - 1);
    }
    return {
      consent: { version: FIELD_CONSENT_VERSION, accepted: Boolean(consent) },
      day: day ? { id: day.id, status: day.status, startedAt: day.startedAt, endedAt: day.endedAt, pauseKind: day.pauseKind ?? null, lunchAt: day.lunchAt ?? null } : null,
      lunch,
      reminders,
      review,
      track,
      summary: live?.summary ? { ...live.summary, track: undefined } : null,
      insights: live?.insights ?? [],
      here: here ? { id: here.id, name: here.name, kind: here.kind, since: live?.summary.stops.at(-1)?.start ?? null } : null,
      route,
    };
  }

  /** Relatório "Equipe em campo" (liderança): um dia ou a semana de um vendedor. */
  /**
   * Descarta um dia de campo registrado por teste (some do relatório e da BI;
   * os pontos de GPS do dia vão junto). Só José ou Suzi (liderança), com
   * registro no log. Visitas e pedidos não são apagados.
   */
  @Delete("day/:id")
  async discardDay(@Req() req: Request, @Param("id") id: string) {
    const actor = await this.actor(req);
    if (!["ADMIN", "EXECUTIVE"].includes(String(actor.role))) throw new ForbiddenException("Só a liderança descarta dias de campo.");
    const rows = await this.db.$queryRawUnsafe<Array<{ id: string; userName: string | null; startedAt: Date; status: string }>>(
      `SELECT id,"userName","startedAt",status FROM "FieldDay" WHERE id=$1 AND "companyId"=$2 LIMIT 1`, id, actor.companyId,
    );
    const day = rows[0];
    if (!day) throw new BadRequestException("Dia de campo não encontrado.");
    if (day.status !== "ENDED") throw new BadRequestException("Encerre o dia antes de descartar.");
    await this.db.$executeRawUnsafe(`DELETE FROM "FieldDay" WHERE id=$1 AND "companyId"=$2`, id, actor.companyId);
    new Logger("FieldController").log(`Dia de campo ${id} (${day.userName ?? "?"}, ${day.startedAt.toISOString()}) descartado por ${actor.name ?? actor.id}.`);
    return { ok: true };
  }

  @Get("report")
  @Header("Cache-Control", "private, no-store")
  async report(@Req() req: Request, @Query("userId") userIdParam?: string, @Query("date") dateParam?: string, @Query("days") daysParam?: string) {
    const actor = await this.actor(req);
    if (!["ADMIN", "EXECUTIVE"].includes(String(actor.role))) throw new ForbiddenException("Relatório disponível para a liderança.");
    const team = await this.db.$queryRawUnsafe<Array<{ userId: string; name: string | null; days: number; lastAt: Date }>>(
      `SELECT "userId",MAX("userName") AS name,COUNT(*)::int AS days,MAX("startedAt") AS "lastAt"
         FROM "FieldDay" WHERE "companyId"=$1 GROUP BY "userId" ORDER BY MAX("startedAt") DESC`,
      actor.companyId,
    );
    const userId = String(userIdParam ?? team[0]?.userId ?? "");
    if (!userId) return { team: [], days: [], selected: null };
    const span = [1, 7, 30, 90].includes(Number(daysParam)) ? Number(daysParam) : 1;
    const ref = /^\d{4}-\d{2}-\d{2}$/.test(String(dateParam ?? "")) ? new Date(`${dateParam}T12:00:00Z`) : new Date();
    const to = new Date(saoPauloDayStart(ref).getTime() + DAY);
    const from = new Date(to.getTime() - span * DAY);
    const rows = await this.db.$queryRawUnsafe<DayRow[]>(
      `SELECT id,"userId","userName",status,"startedAt","endedAt","pausedAt","pausedMinutes"::float AS "pausedMinutes",km::float AS km,"consentVersion","lunchAt","pauseKind"
         FROM "FieldDay" WHERE "companyId"=$1 AND "userId"=$2 AND "startedAt">=$3 AND "startedAt"<$4 ORDER BY "startedAt"`,
      actor.companyId, userId, from, to,
    );
    const places = await this.places(actor.companyId);
    const days = [];
    for (const day of rows) {
      const { summary, insights } = await this.summarize(actor.companyId, day, places);
      days.push({ id: day.id, status: day.status, startedAt: day.startedAt, endedAt: day.endedAt, summary, insights });
    }
    const totals = days.reduce((t, d) => ({ km: t.km + d.summary.km, visits: t.visits + d.summary.visits, revenue: t.revenue + d.summary.revenue, customerMinutes: t.customerMinutes + d.summary.customerMinutes, totalMinutes: t.totalMinutes + d.summary.totalMinutes }), { km: 0, visits: 0, revenue: 0, customerMinutes: 0, totalMinutes: 0 });
    return {
      team: team.map((t) => ({ userId: t.userId, name: t.name ?? "Vendedor", days: t.days, lastAt: t.lastAt })),
      selected: { userId, name: team.find((t) => t.userId === userId)?.name ?? "Vendedor", from: from.toISOString(), to: to.toISOString(), span },
      totals: { ...totals, km: Math.round(totals.km * 10) / 10, revenuePerKm: totals.km > 0 ? Math.round(totals.revenue / totals.km) : null, kmPerVisit: totals.visits ? Math.round((totals.km / totals.visits) * 10) / 10 : null },
      days,
    };
  }

  /**
   * Painel de análise da Equipe em campo (liderança): trajetos e paradas no
   * mapa, clientes e prospects, cada dia em números e a cobertura por cidade.
   */
  @Get("analytics")
  @Header("Cache-Control", "private, no-store")
  async analytics(@Req() req: Request, @Query("userId") userIdParam?: string, @Query("days") daysParam?: string) {
    const actor = await this.actor(req);
    if (!["ADMIN", "EXECUTIVE"].includes(String(actor.role))) throw new ForbiddenException("Painel disponível para a liderança.");
    const team = await this.db.$queryRawUnsafe<Array<{ userId: string; name: string | null }>>(
      `SELECT "userId",MAX("userName") AS name FROM "FieldDay" WHERE "companyId"=$1 GROUP BY "userId" ORDER BY MAX("startedAt") DESC`,
      actor.companyId,
    );
    const teamList = team.map((t) => ({ userId: t.userId, name: t.name ?? "Vendedor" }));
    const span = [1, 7, 30, 90].includes(Number(daysParam)) ? Number(daysParam) : 30;
    const userId = String(userIdParam ?? teamList[0]?.userId ?? "");
    const now = new Date();
    const to = new Date(saoPauloDayStart(now).getTime() + DAY);
    const from = new Date(to.getTime() - span * DAY);
    const [rows, customers, prospects] = await Promise.all([
      userId
        ? this.db.$queryRawUnsafe<DayRow[]>(
            `SELECT id,"userId","userName",status,"startedAt","endedAt","pausedAt","pausedMinutes"::float AS "pausedMinutes",km::float AS km,"consentVersion","lunchAt","pauseKind"
               FROM "FieldDay" WHERE "companyId"=$1 AND "userId"=$2 AND "startedAt">=$3 AND "startedAt"<$4 ORDER BY "startedAt"`,
            actor.companyId, userId, from, to,
          )
        : Promise.resolve([] as DayRow[]),
      this.db.$queryRawUnsafe<AnalyticsCustomer[]>(
        `SELECT c.id,COALESCE(NULLIF(c."tradeName",''),c.name) AS name,c.latitude::float AS lat,c.longitude::float AS lng,c.city,c.segment::text AS segment,
                (SELECT MAX(COALESCE(o."orderDate",o."orderedAt",o."createdAt")) FROM "SalesOrder" o
                  WHERE o."companyId"=c."companyId" AND o."customerId"=c.id AND o."orderType"='COMMERCIAL' AND o.status::text NOT IN ('DRAFT','CANCELLED')) AS "lastOrderAt"
           FROM "Customer" c WHERE c."companyId"=$1 AND c.active AND c.latitude IS NOT NULL AND c.longitude IS NOT NULL LIMIT 3000`,
        actor.companyId,
      ),
      this.db.$queryRawUnsafe<AnalyticsProspect[]>(
        `SELECT id,name,latitude::float AS lat,longitude::float AS lng,city,segment
           FROM "Prospect" WHERE "companyId"=$1 AND "customerId" IS NULL AND latitude IS NOT NULL AND longitude IS NOT NULL LIMIT 3000`,
        actor.companyId,
      ).catch(() => [] as AnalyticsProspect[]),
    ]);
    const places = rows.length ? await this.places(actor.companyId) : [];
    const days = [];
    for (const day of rows) {
      const { summary } = await this.summarize(actor.companyId, day, places, now);
      days.push({ startedAt: new Date(day.startedAt), summary });
    }
    const seller = teamList.find((t) => t.userId === userId) ?? null;
    return buildFieldAnalytics({
      span, seller, team: teamList, days,
      customers: customers.map((c) => ({ ...c, lastOrderAt: c.lastOrderAt ? new Date(c.lastOrderAt) : null })),
      prospects, now,
    });
  }

  /** Carteira do vendedor (SALES): clientes, pedidos, itens e contas a receber. */
  private async sellerData(companyId: string, partnerId: string, since: Date) {
    const customers = await this.db.$queryRawUnsafe<HomeCustomer[]>(
      `SELECT c.id, COALESCE(NULLIF(c."tradeName",''),c.name) AS name, c.city, c.phone
         FROM "StorefrontPartnerCustomer" link JOIN "Customer" c ON c.id=link."customerId"
        WHERE link."partnerId"=$1 AND c."companyId"=$2 AND c.active=true`,
      partnerId, companyId,
    );
    const ids = customers.map((c) => c.id);
    if (!ids.length) return { customers, orders: [] as HomeOrder[], items: [] as HomeItem[], receivables: [] as HomeReceivable[] };
    const [orders, receivables] = await Promise.all([
      this.db.$queryRawUnsafe<HomeOrder[]>(
        `SELECT o.id, o."orderNumber" AS number, o."customerId", COALESCE(NULLIF(c."tradeName",''),c.name) AS "customerName", o.status::text AS status,
                o."totalAmount"::float AS total, COALESCE(o."orderDate",o."orderedAt",o."createdAt") AS "orderDate", o."expectedDeliveryDate"
           FROM "SalesOrder" o JOIN "Customer" c ON c.id=o."customerId"
          WHERE o."companyId"=$1 AND o."customerId"=ANY($2::text[]) AND o."orderType"='COMMERCIAL'
            AND o.status::text NOT IN ('DRAFT','CANCELLED') AND COALESCE(o."orderDate",o."orderedAt",o."createdAt")>=$3`,
        companyId, ids, since,
      ),
      this.db.$queryRawUnsafe<HomeReceivable[]>(
        `SELECT r."salesOrderId" AS "orderId", r."customerId", COALESCE(r."openAmount",r.amount)::float AS amount, r."dueDate", r.status::text AS status
           FROM "AccountsReceivable" r
          WHERE r."companyId"=$1 AND r."customerId"=ANY($2::text[]) AND r.status::text IN ('OPEN','PARTIALLY_PAID','OVERDUE')`,
        companyId, ids,
      ),
    ]);
    const items = orders.length
      ? await this.db.$queryRawUnsafe<HomeItem[]>(
          `SELECT i."salesOrderId" AS "orderId", i."productName", i."totalAmount"::float AS amount,
                  (COALESCE(v."netWeightGrams",0)*i.quantity/1000.0)::float AS kg
             FROM "SalesOrderItem" i LEFT JOIN "ProductVariant" v ON v.id=i."productVariantId"
            WHERE i."salesOrderId"=ANY($1::text[])`,
          orders.map((o) => o.id),
        )
      : [];
    return {
      customers,
      orders: orders.map((o) => ({ ...o, orderDate: new Date(o.orderDate), expectedDeliveryDate: o.expectedDeliveryDate ? new Date(o.expectedDeliveryDate) : null })),
      items,
      receivables: receivables.map((r) => ({ ...r, dueDate: new Date(r.dueDate) })),
    };
  }

  private sellerPartner(actor: { role: unknown; storefrontPartnerId?: string | null }) {
    const partnerId = salesPortfolioPartnerId(actor as Parameters<typeof salesPortfolioPartnerId>[0]);
    if (!partnerId) throw new ForbiddenException("Disponível para o vendedor com carteira.");
    return partnerId;
  }

  /** Tela Hoje do vendedor: semana, mês, cafés, hábitos e o que pede uma mensagem ao cliente. */
  @Get("home")
  @Header("Cache-Control", "private, no-store")
  async home(@Req() req: Request) {
    const actor = await this.actor(req);
    const partnerId = this.sellerPartner(actor);
    const now = new Date();
    const data = await this.sellerData(actor.companyId, partnerId, new Date(now.getTime() - 120 * DAY));
    const monthStart = new Date(Date.UTC(new Date(now.getTime() - 3 * 3_600_000).getUTCFullYear(), new Date(now.getTime() - 3 * 3_600_000).getUTCMonth(), 1, 3));
    const visits = data.customers.length
      ? await this.db.$queryRawUnsafe<Array<{ n: number }>>(
          `SELECT COUNT(*)::int AS n FROM "CustomerVisit" WHERE "companyId"=$1 AND "customerId"=ANY($2::text[]) AND "visitAt">=$3`,
          actor.companyId, data.customers.map((c) => c.id), monthStart,
        )
      : [{ n: 0 }];
    return buildSellerHome({ ...data, visitsThisMonth: visits[0]?.n ?? 0, now });
  }

  /** Minha BI: venda, kg e tempo investido por cliente (só o próprio vendedor vê). */
  @Get("bi")
  @Header("Cache-Control", "private, no-store")
  async bi(@Req() req: Request, @Query("days") daysParam?: string) {
    const actor = await this.actor(req);
    const partnerId = this.sellerPartner(actor);
    const now = new Date();
    const span = [7, 30, 90].includes(Number(daysParam)) ? Number(daysParam) : 30;
    const from = new Date(saoPauloDayStart(now).getTime() - (span - 1) * DAY);
    const data = await this.sellerData(actor.companyId, partnerId, new Date(from.getTime() - 120 * DAY));
    const dayRows = await this.db.$queryRawUnsafe<DayRow[]>(
      `SELECT id,"userId","userName",status,"startedAt","endedAt","pausedAt","pausedMinutes"::float AS "pausedMinutes",km::float AS km,"consentVersion","lunchAt","pauseKind"
         FROM "FieldDay" WHERE "companyId"=$1 AND "userId"=$2 AND "startedAt">=$3 ORDER BY "startedAt"`,
      actor.companyId, actor.id, from,
    );
    const places = dayRows.length ? await this.places(actor.companyId) : [];
    const days: BiDay[] = [];
    for (const day of dayRows) {
      const { summary } = await this.summarize(actor.companyId, day, places, now);
      days.push({ stops: summary.stops, customerMinutes: summary.customerMinutes, drivingMinutes: summary.drivingMinutes, stoppedMinutes: summary.stoppedMinutes, pauseMinutes: summary.pauseMinutes, totalMinutes: summary.totalMinutes, km: summary.km });
    }
    return { span, ...buildSellerBi({ ...data, days, from, now }) };
  }

  /** Registra que o vendedor abriu o WhatsApp para o cliente (histórico e relatórios). */
  @Post("message")
  async message(@Req() req: Request, @Body() body: { customerId?: unknown; kind?: unknown; orderNumber?: unknown }) {
    const actor = await this.actor(req);
    const customerId = String(body?.customerId ?? "").trim();
    const kind = String(body?.kind ?? "FREE").trim().toUpperCase().slice(0, 30);
    if (!customerId) throw new BadRequestException("Cliente não informado.");
    const partnerId = salesPortfolioPartnerId(actor);
    const allowed = await this.db.$queryRawUnsafe<Array<{ id: string }>>(
      partnerId
        ? `SELECT c.id FROM "Customer" c JOIN "StorefrontPartnerCustomer" l ON l."customerId"=c.id WHERE c.id=$1 AND c."companyId"=$2 AND l."partnerId"=$3`
        : `SELECT c.id FROM "Customer" c WHERE c.id=$1 AND c."companyId"=$2`,
      ...(partnerId ? [customerId, actor.companyId, partnerId] : [customerId, actor.companyId]),
    );
    if (!allowed.length) throw new ForbiddenException("Cliente fora da sua carteira.");
    await this.db.$executeRawUnsafe(
      `INSERT INTO "CustomerMessageLog" (id,"companyId","customerId","userId","userName",channel,kind,"orderNumber","createdAt")
       VALUES ($1,$2,$3,$4,$5,'WHATSAPP',$6,$7,NOW())`,
      randomUUID(), actor.companyId, customerId, actor.id, actor.name ?? null, kind, body?.orderNumber ? String(body.orderNumber).slice(0, 40) : null,
    );
    return { ok: true };
  }

  /** Mensagens já enviadas hoje pelo vendedor (para marcar "enviada" na lista). */
  @Get("messages")
  @Header("Cache-Control", "private, no-store")
  async messages(@Req() req: Request) {
    const actor = await this.actor(req);
    const rows = await this.db.$queryRawUnsafe<Array<{ customerId: string; kind: string; createdAt: Date }>>(
      `SELECT "customerId",kind,"createdAt" FROM "CustomerMessageLog" WHERE "companyId"=$1 AND "userId"=$2 AND "createdAt">=$3 ORDER BY "createdAt"`,
      actor.companyId, actor.id, saoPauloDayStart(new Date()),
    ).catch(() => []);
    return { sent: rows.map((r) => ({ customerId: r.customerId, kind: r.kind, at: r.createdAt })) };
  }

  /** Ficha do cliente para a visita: SWOT, Kanban, 5W2H e SPIN (BISU, por regras). */
  @Get("customer/:id/brief")
  @Header("Cache-Control", "private, no-store")
  async brief(@Req() req: Request, @Param("id") id: string) {
    const actor = await this.actor(req);
    const partnerId = salesPortfolioPartnerId(actor);
    const found = await this.db.$queryRawUnsafe<Array<{ id: string; address: string | null }>>(
      partnerId
        ? `SELECT c.id,c.address FROM "Customer" c JOIN "StorefrontPartnerCustomer" l ON l."customerId"=c.id WHERE c.id=$1 AND c."companyId"=$2 AND l."partnerId"=$3`
        : `SELECT c.id,c.address FROM "Customer" c WHERE c.id=$1 AND c."companyId"=$2`,
      ...(partnerId ? [id, actor.companyId, partnerId] : [id, actor.companyId]),
    );
    if (!found.length) throw new ForbiddenException("Cliente fora da sua carteira.");
    const since = new Date(Date.now() - 365 * DAY);
    const [orders, items, receivables, visits] = await Promise.all([
      this.db.$queryRawUnsafe<Array<{ id: string; date: Date; total: number }>>(
        `SELECT id, COALESCE("orderDate","orderedAt","createdAt") AS date, "totalAmount"::float AS total FROM "SalesOrder"
          WHERE "companyId"=$1 AND "customerId"=$2 AND "orderType"='COMMERCIAL' AND status::text NOT IN ('DRAFT','CANCELLED')
            AND COALESCE("orderDate","orderedAt","createdAt")>=$3`,
        actor.companyId, id, since,
      ),
      this.db.$queryRawUnsafe<Array<{ orderId: string; name: string; amount: number; kg: number }>>(
        `SELECT i."salesOrderId" AS "orderId", i."productName" AS name, i."totalAmount"::float AS amount, (COALESCE(v."netWeightGrams",0)*i.quantity/1000.0)::float AS kg
           FROM "SalesOrderItem" i JOIN "SalesOrder" o ON o.id=i."salesOrderId" LEFT JOIN "ProductVariant" v ON v.id=i."productVariantId"
          WHERE o."companyId"=$1 AND o."customerId"=$2 AND COALESCE(o."orderDate",o."orderedAt",o."createdAt")>=$3`,
        actor.companyId, id, since,
      ),
      this.db.$queryRawUnsafe<Array<{ dueDate: Date; paymentDate: Date | null; status: string; openAmount: number }>>(
        `SELECT "dueDate","paymentDate",status::text AS status,"openAmount"::float AS "openAmount" FROM "AccountsReceivable"
          WHERE "companyId"=$1 AND "customerId"=$2 AND "dueDate">=$3 AND status::text<>'CANCELLED'`,
        actor.companyId, id, since,
      ),
      this.db.$queryRawUnsafe<Array<{ visitAt: Date; outcome: string; facts: string; nextAction: string | null; nextActionAt: Date | null; contactName: string | null }>>(
        `SELECT "visitAt",outcome,facts,"nextAction","nextActionAt","contactName" FROM "CustomerVisit"
          WHERE "companyId"=$1 AND "customerId"=$2 ORDER BY "visitAt" DESC LIMIT 10`,
        actor.companyId, id,
      ),
    ]);
    const byOrder = new Map<string, Array<{ name: string; amount: number; kg: number }>>();
    for (const it of items) byOrder.set(it.orderId, [...(byOrder.get(it.orderId) ?? []), { name: it.name, amount: it.amount, kg: it.kg }]);
    return customerBrief({
      sellerName: actor.name?.split(" ")[0] ?? "",
      hasAddress: Boolean(found[0]!.address),
      orders: orders.map((o) => ({ date: new Date(o.date), total: o.total, products: byOrder.get(o.id) ?? [] })),
      receivables: receivables.map((r) => ({ ...r, dueDate: new Date(r.dueDate), paymentDate: r.paymentDate ? new Date(r.paymentDate) : null })),
      visits: visits.map((v) => ({ ...v, visitAt: new Date(v.visitAt), nextActionAt: v.nextActionAt ? new Date(v.nextActionAt) : null })),
      now: new Date(),
    });
  }
}

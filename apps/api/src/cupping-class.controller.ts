import { classMap } from "./cupping-class-map";
import { BadRequestException, Body, Controller, Get, Param, Patch, Post, Query, Req } from "@nestjs/common";
import type { Request } from "express";
import { CuppingParticipantStatus, CuppingPublicKind, CuppingPublicStatus, Prisma, prisma } from "@bbos/database";
import { createHash, randomBytes } from "node:crypto";
import * as QRCode from "qrcode";
import { AuthService } from "./auth.service";
import { ClassFeed } from "./cupping-class-feed";
import { Public } from "./auth.guard";
import { requireSession } from "./auth-context";
import { CLASS_FORMAT, CLASS_STAGES, FINAL, LOBBY, NOTE_KEYS, aggregateAny, clampLive, classProfileResult, personalProfileResult, cityCounts, cleanAnswers, cleanCoffees, isClassProfile, personalSummary, stageKeyOf, type ClassAnswers, type ClassProfile } from "./cupping-class";

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
const fail = (error: unknown): never => {
  throw new BadRequestException(error instanceof Error ? error.message : "Não foi possível concluir.");
};

/**
 * Aula guiada de prova (até ~150 pessoas pelo celular). O instrutor muda a
 * etapa; os celulares consultam o estado a cada poucos segundos. Os números da
 * turma ficam em memória por 2 s para 100 celulares não recalcularem tudo.
 */
@Controller("cupping-class")
export class CuppingClassController {
  private readonly db = prisma;
  private readonly cache = new Map<string, { at: number; answers: ClassAnswers[]; participants: number; cities: Array<string | null> }>();
  /** Reações e chat ao vivo (só memória). */
  private readonly feed = new ClassFeed();
  /** Nome de quem já mandou algo, para não ir ao banco a cada reação. */
  private readonly names = new Map<string, { sessionId: string; name: string }>();
  constructor(private readonly auth: AuthService) {}

  private async nameOf(sessionId: string, participantId: string) {
    const hit = this.names.get(participantId);
    if (hit?.sessionId === sessionId) return hit.name;
    const participant = await this.participantOf(sessionId, participantId);
    if (this.names.size > 5000) this.names.clear();
    this.names.set(participantId, { sessionId, name: participant.name });
    return participant.name;
  }

  private async answersOf(sessionId: string, maxAgeMs = 2000) {
    const hit = this.cache.get(sessionId);
    if (hit && Date.now() - hit.at < maxAgeMs) return hit;
    const participants = await this.db.cuppingParticipant.findMany({ where: { sessionId }, select: { institution: true, evaluation: { select: { attributes: true } } } });
    const entry = { at: Date.now(), participants: participants.length, cities: participants.map((p) => p.institution), answers: participants.map((p) => (p.evaluation?.attributes ?? {}) as ClassAnswers) };
    this.cache.set(sessionId, entry);
    return entry;
  }

  private async hostSession(id: string, request: Request) {
    const actor = await requireSession(request, this.auth);
    const session = await this.db.cuppingPublicSession.findFirst({ where: { id, companyId: actor.companyId } });
    if (!session || !isClassProfile(session.referenceProfile)) throw new BadRequestException("Aula não encontrada.");
    const stored = session.referenceProfile as ClassProfile;
    return { session, profile: { ...stored, live: clampLive(stored.live) } };
  }

  private links(request: Request, token: string) {
    const baseUrl = (process.env.WEB_URL || `${request.protocol}://${request.get("host")}`).replace(/\/$/, "");
    return { publicUrl: `${baseUrl}/aula/${token}` };
  }

  @Get("sessions")
  async list(@Req() request: Request) {
    const actor = await requireSession(request, this.auth);
    const sessions = await this.db.cuppingPublicSession.findMany({ where: { companyId: actor.companyId, kind: CuppingPublicKind.TRAINING }, include: { _count: { select: { participants: true } } }, orderBy: { createdAt: "desc" }, take: 50 });
    return sessions.filter((s) => isClassProfile(s.referenceProfile)).map((s) => {
      const profile = s.referenceProfile as ClassProfile;
      return { id: s.id, code: s.code, title: profile.title, status: s.status, coffees: profile.coffees.length, participants: s._count.participants, stage: profile.live.stage, createdAt: s.createdAt };
    });
  }

  @Post("sessions")
  async create(@Body() body: { title?: string; coffees?: unknown }, @Req() request: Request) {
    const actor = await requireSession(request, this.auth);
    const title = body.title?.trim().slice(0, 120);
    if (!title) throw new BadRequestException("Dê um nome para a aula.");
    let coffees;
    try { coffees = cleanCoffees(body.coffees ?? [{}, {}, {}, {}]); } catch (error) { return fail(error); }
    const sequence = (await this.db.cuppingPublicSession.count({ where: { companyId: actor.companyId, kind: CuppingPublicKind.TRAINING } })) + 1;
    const code = `TR-${new Date().getFullYear()}-${String(sequence).padStart(6, "0")}`;
    const token = randomBytes(24).toString("base64url");
    // O link precisa ser mostrado de novo (QR no telão); fica só no perfil, lido pelo instrutor logado.
    const profile: ClassProfile = { format: CLASS_FORMAT, title, coffees, live: { stage: LOBBY, reveal: false, revealCoffees: false }, hostToken: token };
    const session = await this.db.cuppingPublicSession.create({ data: { companyId: actor.companyId, kind: CuppingPublicKind.TRAINING, code, status: CuppingPublicStatus.OPEN, tokenHash: hashToken(token), referenceProfile: profile as unknown as Prisma.InputJsonValue, createdById: actor.id, createdByName: actor.name, openedAt: new Date() } });
    return { id: session.id, code };
  }

  /** Tudo que o painel do instrutor precisa, numa chamada (atualiza a cada 2-3 s). */
  @Get("sessions/:id/live")
  async live(@Param("id") id: string, @Req() request: Request) {
    const { session, profile } = await this.hostSession(id, request);
    const { answers, participants, cities } = await this.answersOf(session.id);
    const codes = profile.coffees.map((c) => c.code);
    const key = stageKeyOf(profile.live.stage);
    const { publicUrl } = this.links(request, profile.hostToken ?? "");
    const qrCodeDataUrl = profile.hostToken ? await QRCode.toDataURL(publicUrl, { errorCorrectionLevel: "M", margin: 1, width: 360 }) : null;
    const answeredByStage = CLASS_STAGES.map((stage) => aggregateAny(answers, stage.key, codes).answered);
    return {
      id: session.id, code: session.code, status: session.status, title: profile.title, coffees: profile.coffees, live: profile.live,
      publicUrl, qrCodeDataUrl, participants, answeredByStage,
      cities: cityCounts(cities),
      // Mapa da turma (sala de espera): cada cidade digitada vira um ponto no mapa do Brasil.
      map: classMap(cities),
      result: key ? aggregateAny(answers, key, codes) : null,
      // Encerramento: quanto a turma encontrou do perfil oficial de cada café.
      profileResult: profile.live.stage >= FINAL ? classProfileResult(answers, profile.coffees) : null,
      feed: this.feed.snapshot(session.id),
    };
  }

  @Patch("sessions/:id/state")
  async setState(@Param("id") id: string, @Body() body: { stage?: number; reveal?: boolean; revealCoffees?: boolean }, @Req() request: Request) {
    const { session, profile } = await this.hostSession(id, request);
    if (session.status !== CuppingPublicStatus.OPEN) throw new BadRequestException("A aula já foi encerrada.");
    const live = { ...profile.live };
    if (body.stage !== undefined) {
      if (!Number.isInteger(body.stage) || body.stage < LOBBY || body.stage > FINAL) throw new BadRequestException("Etapa inválida.");
      if (body.stage !== live.stage) { live.stage = body.stage; live.reveal = false; live.stageStartedAt = new Date().toISOString(); }
    }
    if (body.reveal !== undefined) live.reveal = Boolean(body.reveal);
    if (body.revealCoffees !== undefined) live.revealCoffees = Boolean(body.revealCoffees);
    const next = { ...profile, live };
    await this.db.cuppingPublicSession.update({ where: { id: session.id }, data: { referenceProfile: next as unknown as Prisma.InputJsonValue } });
    return live;
  }

  @Patch("sessions/:id/coffees")
  async setCoffees(@Param("id") id: string, @Body() body: { title?: string; coffees?: unknown }, @Req() request: Request) {
    const { session, profile } = await this.hostSession(id, request);
    let coffees;
    try { coffees = cleanCoffees(body.coffees); } catch (error) { return fail(error); }
    if (coffees.length !== profile.coffees.length && profile.live.stage !== LOBBY) throw new BadRequestException("Depois de começar, não dá para mudar a quantidade de cafés.");
    const next = { ...profile, title: body.title?.trim().slice(0, 120) || profile.title, coffees };
    await this.db.cuppingPublicSession.update({ where: { id: session.id }, data: { referenceProfile: next as unknown as Prisma.InputJsonValue } });
    return { title: next.title, coffees };
  }

  /** Instrutor: esconder uma mensagem do telão ou pausar o chat. */
  @Patch("sessions/:id/chat")
  async moderate(@Param("id") id: string, @Body() body: { hide?: number; paused?: boolean }, @Req() request: Request) {
    const { session } = await this.hostSession(id, request);
    return this.feed.moderate(session.id, body ?? {});
  }

  @Post("sessions/:id/close")
  async close(@Param("id") id: string, @Req() request: Request) {
    const { session } = await this.hostSession(id, request);
    await this.db.cuppingPublicSession.update({ where: { id: session.id }, data: { status: CuppingPublicStatus.CLOSED, closedAt: new Date() } });
    return { ok: true };
  }

  // ---- Celular do participante (sem login; o link é a credencial) ----

  private async publicSession(token: string) {
    const session = await this.db.cuppingPublicSession.findUnique({ where: { tokenHash: hashToken(token) }, select: { id: true, status: true, referenceProfile: true } });
    if (!session || !isClassProfile(session.referenceProfile) || session.status === CuppingPublicStatus.CANCELLED) throw new BadRequestException("Esta aula não está disponível.");
    const stored = session.referenceProfile as ClassProfile;
    return { session, profile: { ...stored, live: clampLive(stored.live) } };
  }

  /**
   * Só o necessário para o celular seguir o instrutor. O nome do café vai
   * sempre (está no pacote que a pessoa recebeu); origem, processo e notas do
   * instrutor só depois que ele revela a ficha.
   */
  @Public()
  @Get("public/:token/state")
  async state(@Param("token") token: string) {
    const { session, profile } = await this.publicSession(token);
    const { participants } = await this.answersOf(session.id, 4000);
    return {
      title: profile.title,
      open: session.status === CuppingPublicStatus.OPEN,
      live: { stage: profile.live.stage, reveal: profile.live.reveal, revealCoffees: profile.live.revealCoffees, stageStartedAt: profile.live.stageStartedAt },
      coffees: profile.coffees.map((c) => (profile.live.revealCoffees ? { code: c.code, name: c.name, origin: c.origin, process: c.process, notes: c.notes, score: c.score, profile: c.profile } : { code: c.code, name: c.name })),
      participants,
      chatPaused: this.feed.paused(session.id),
    };
  }

  /** Reação do celular: sobe no telão. Acima de 1 por segundo é ignorada sem erro. */
  @Public()
  @Post("public/:token/react")
  async react(@Param("token") token: string, @Body() body: { participantId?: string; emoji?: string }) {
    const { session } = await this.publicSession(token);
    if (session.status !== CuppingPublicStatus.OPEN) throw new BadRequestException("Esta aula já foi encerrada.");
    await this.nameOf(session.id, body?.participantId ?? "");
    try { return this.feed.react(session.id, body.participantId!, body.emoji); } catch (error) { return fail(error); }
  }

  /** Mensagem curta para o telão (pode ser pergunta para o instrutor). */
  @Public()
  @Post("public/:token/chat")
  async chat(@Param("token") token: string, @Body() body: { participantId?: string; text?: string; question?: boolean }) {
    const { session } = await this.publicSession(token);
    if (session.status !== CuppingPublicStatus.OPEN) throw new BadRequestException("Esta aula já foi encerrada.");
    const name = await this.nameOf(session.id, body?.participantId ?? "");
    try { const message = this.feed.chat(session.id, body.participantId!, name, body.text, body.question); return { ok: true, text: message.text }; } catch (error) { return fail(error); }
  }

  @Public()
  @Post("public/:token/join")
  async join(@Param("token") token: string, @Body() body: { name?: string; city?: string }) {
    const { session } = await this.publicSession(token);
    if (session.status !== CuppingPublicStatus.OPEN) throw new BadRequestException("Esta aula já foi encerrada.");
    const name = body.name?.trim().slice(0, 80);
    if (!name) throw new BadRequestException("Informe seu nome.");
    // Sem telefone: a vaga da pessoa fica no aparelho (o celular guarda o código de participante).
    const anon = `anon:${randomBytes(9).toString("base64url")}`;
    const participant = await this.db.cuppingParticipant.create({ data: { sessionId: session.id, name, phone: "", normalizedPhone: anon, institution: body.city?.trim().slice(0, 80) || undefined, status: CuppingParticipantStatus.IN_PROGRESS } });
    this.cache.delete(session.id);
    return { participantId: participant.id };
  }

  private async participantOf(sessionId: string, participantId: string) {
    const participant = await this.db.cuppingParticipant.findFirst({ where: { id: participantId, sessionId }, include: { evaluation: true } });
    if (!participant) throw new BadRequestException("Participante não encontrado. Entre de novo pelo link.");
    return participant;
  }

  @Public()
  @Get("public/:token/me")
  async me(@Param("token") token: string, @Query("participantId") participantId: string) {
    const { session } = await this.publicSession(token);
    const participant = await this.participantOf(session.id, participantId);
    return { name: participant.name, city: participant.institution, answers: (participant.evaluation?.attributes ?? {}) as ClassAnswers };
  }

  /** O celular manda todas as respostas de uma vez (salvamento automático). */
  @Public()
  @Patch("public/:token/answers")
  async answers(@Param("token") token: string, @Body() body: { participantId?: string; answers?: unknown }) {
    const { session, profile } = await this.publicSession(token);
    if (session.status !== CuppingPublicStatus.OPEN) throw new BadRequestException("Esta aula já foi encerrada.");
    const participant = await this.participantOf(session.id, body.participantId ?? "");
    let answers;
    try { answers = cleanAnswers(body.answers, profile.coffees.map((c) => c.code)); } catch (error) { return fail(error); }
    // Concluiu: anotou algo (sabor, acidez ou final) em todos os cafés.
    const codes = profile.coffees.map((c) => c.code);
    const done = codes.every((code) => NOTE_KEYS.some((key) => answers[key]?.[code]?.descriptors?.length));
    await this.db.cuppingParticipantEvaluation.upsert({
      where: { participantId: participant.id },
      create: { participantId: participant.id, attributes: answers as Prisma.InputJsonValue, completedAt: done ? new Date() : undefined },
      update: { attributes: answers as Prisma.InputJsonValue, completedAt: done ? new Date() : null },
    });
    if (done !== (participant.status === CuppingParticipantStatus.COMPLETED)) await this.db.cuppingParticipant.update({ where: { id: participant.id }, data: { status: done ? CuppingParticipantStatus.COMPLETED : CuppingParticipantStatus.IN_PROGRESS, completedAt: done ? new Date() : null } });
    return { ok: true };
  }

  /** Relatório pessoal ilustrado: todas as anotações da pessoa, o resumo e a revelação dos cafés. */
  @Public()
  @Get("public/:token/report")
  async report(@Param("token") token: string, @Query("participantId") participantId: string) {
    const { session, profile } = await this.publicSession(token);
    const participant = await this.participantOf(session.id, participantId);
    const mine = (participant.evaluation?.attributes ?? {}) as ClassAnswers;
    const { answers, participants } = await this.answersOf(session.id);
    const codes = profile.coffees.map((c) => c.code);
    const revealed = profile.live.revealCoffees || session.status !== CuppingPublicStatus.OPEN;
    const meta = await this.db.cuppingPublicSession.findUnique({ where: { id: session.id }, select: { code: true, openedAt: true } });
    return {
      title: profile.title,
      code: meta?.code,
      date: meta?.openedAt,
      participant: { name: participant.name, city: participant.institution, joinedAt: participant.joinedAt },
      participants,
      answers: mine,
      summary: personalSummary(mine, answers, profile.coffees),
      // Média da turma por etapa, para o relatório mostrar "você × turma".
      classByStage: Object.fromEntries(CLASS_STAGES.map((stage) => [stage.key, aggregateAny(answers, stage.key, codes)])),
      coffees: profile.coffees.map((c) => (revealed ? { code: c.code, name: c.name, origin: c.origin, process: c.process, notes: c.notes, score: c.score, profile: c.profile } : { code: c.code, name: c.name })),
      revealed,
      // "Você acertou": só depois que a ficha dos cafés é revelada.
      match: revealed ? personalProfileResult(mine, answers, profile.coffees) : null,
    };
  }

  /** Resultado da etapa atual (só depois que o instrutor revela) ou o resumo final. */
  @Public()
  @Get("public/:token/result")
  async result(@Param("token") token: string, @Query("participantId") participantId: string) {
    const { session, profile } = await this.publicSession(token);
    const participant = await this.participantOf(session.id, participantId);
    const mine = (participant.evaluation?.attributes ?? {}) as ClassAnswers;
    const { answers } = await this.answersOf(session.id);
    const codes = profile.coffees.map((c) => c.code);
    if (profile.live.stage >= FINAL) {
      return { kind: "final", summary: personalSummary(mine, answers, profile.coffees), coffees: profile.live.revealCoffees ? profile.coffees.map((c) => ({ code: c.code, name: c.name, origin: c.origin, process: c.process, notes: c.notes, score: c.score, profile: c.profile })) : profile.coffees.map((c) => ({ code: c.code, name: c.name })), revealed: profile.live.revealCoffees, match: profile.live.revealCoffees ? personalProfileResult(mine, answers, profile.coffees) : null };
    }
    const key = stageKeyOf(profile.live.stage);
    if (!key || !profile.live.reveal) return { kind: "hidden" };
    return { kind: "stage", stage: key, result: aggregateAny(answers, key, codes), mine: key === "tastes" || key === "mixes" ? mine[key] ?? null : null };
  }
}

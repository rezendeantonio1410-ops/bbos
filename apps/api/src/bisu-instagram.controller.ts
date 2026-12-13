import {
  BadRequestException,
  Controller,
  ForbiddenException,
  Get,
  Header,
  HttpCode,
  NotFoundException,
  Post,
  Query,
  Req,
  Res,
  ServiceUnavailableException,
  type RawBodyRequest,
} from "@nestjs/common";
import { randomBytes } from "node:crypto";
import type { Request, Response } from "express";
import { prisma } from "@bbos/database";
import type { AuthenticatedActor } from "./auth-context";
import { Public } from "./auth.guard";
import {
  authorizeUrl,
  digest,
  incomingMessages,
  instagramConfig,
  signedByMeta,
  subscribeAccount,
} from "./bisu-instagram";
import { BisuInstagramInboxService } from "./bisu-instagram-inbox.service";

type MemberRequest = Request & { user: AuthenticatedActor };
function enabled() {
  if (process.env.BISU_CRM_ENABLED !== "true") throw new NotFoundException();
}
function admin(request: MemberRequest) {
  enabled();
  if (
    request.user?.role !== "ADMIN" ||
    !request.user.companyId ||
    request.user.companyId !== process.env.BISU_IG_COMPANY_ID
  )
    throw new ForbiddenException();
  const config = instagramConfig();
  if (!config)
    throw new ServiceUnavailableException("Configuração da Meta pendente.");
  return config;
}

@Controller("bisu/instagram")
export class BisuInstagramController {
  constructor(private readonly inbox: BisuInstagramInboxService) {}

  @Get("status")
  @Header("Cache-Control", "no-store")
  async status(@Req() { user }: MemberRequest) {
    enabled();
    if (
      !user?.companyId ||
      !["ADMIN", "EXECUTIVE", "SALES"].includes(user.role)
    )
      throw new ForbiddenException();
    const config = instagramConfig();
    if (!config || config.companyId !== user.companyId)
      return {
        state: "setup",
        canAuthorize: false,
        canErase: user.role === "ADMIN",
        canAssign: user.role !== "SALES",
      };
    const account = await prisma.bisuInstagramAccount.findUnique({
      where: { companyId: user.companyId },
    });
    const state = !account
      ? "authorization"
      : account.expiresAt <= new Date()
        ? "expired"
        : account.lastInbound
          ? "receiving"
          : "awaiting_message";
    return {
      state,
      canErase: user.role === "ADMIN",
      canAssign: user.role !== "SALES",
      canAuthorize: user.role === "ADMIN",
      username: account?.username,
      lastInbound: account?.lastInbound,
      expiresAt: account?.expiresAt,
    };
  }

  @Post("authorize")
  async authorize(@Req() req: MemberRequest) {
    const config = admin(req);
    const state = randomBytes(32).toString("base64url");
    await prisma.bisuInstagramGrant.create({
      data: {
        digest: digest(state),
        actorId: req.user.id,
        companyId: req.user.companyId,
        expiresAt: new Date(Date.now() + 600000),
      },
    });
    return { url: authorizeUrl(config, state) };
  }

  @Get("callback")
  @Header("Cache-Control", "no-store")
  async callback(
    @Req() req: MemberRequest,
    @Query() query: Record<string, string>,
    @Res() res: Response,
  ) {
    const config = admin(req);
    res.setHeader("Referrer-Policy", "no-referrer");
    if (typeof query.state !== "string" || query.state.length !== 43)
      throw new BadRequestException("Autorização inválida.");
    const used = await prisma.bisuInstagramGrant.deleteMany({
      where: {
        digest: digest(query.state),
        companyId: req.user.companyId,
        actorId: req.user.id,
        expiresAt: { gt: new Date() },
      },
    });
    if (used.count !== 1)
      throw new BadRequestException("Reinicie a autorização pelo BBOS.");
    let result = "cancelled";
    if (!query.error && typeof query.code === "string" && query.code) {
      try {
        const account = await subscribeAccount(config, query.code);
        await prisma.bisuInstagramAccount.upsert({
          where: { companyId: req.user.companyId },
          create: { ...account, companyId: req.user.companyId },
          update: account,
        });
        result = "authorized";
      } catch {
        result = "failed";
      }
    }
    return res.redirect(303, "/bisu?instagram=" + result);
  }

  @Public()
  @Get("webhook")
  verify(@Query() q: Record<string, string>, @Res() res: Response) {
    enabled();
    const token = process.env.BISU_IG_VERIFY_TOKEN;
    if (
      !token ||
      q["hub.mode"] !== "subscribe" ||
      q["hub.verify_token"] !== token ||
      typeof q["hub.challenge"] !== "string"
    )
      throw new ForbiddenException();
    return res.type("text/plain").send(q["hub.challenge"]);
  }

  @Public()
  @Post("webhook")
  @HttpCode(200)
  async webhook(@Req() req: RawBodyRequest<Request>) {
    enabled();
    const config = instagramConfig();
    if (!config) throw new ServiceUnavailableException();
    if (
      !signedByMeta(
        req.rawBody,
        req.headers["x-hub-signature-256"],
        config.signingSecret,
      )
    )
      throw new ForbiddenException();
    await this.inbox.enqueue(incomingMessages(req.body), config.companyId);
    this.inbox.wake();
    return { received: true };
  }
}

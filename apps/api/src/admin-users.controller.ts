import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Patch,
  Post,
  Req,
  UnauthorizedException,
  Param,
} from "@nestjs/common";
import { prisma, UserRole } from "@bbos/database";
import { AuthService, hashPassword } from "./auth.service";
import { passwordPolicyError } from "./auth-security";
import { randomUUID } from "node:crypto";
import { StaffAccessService } from "./staff-access.service";

@Controller("admin/users")
export class AdminUsersController {
  private readonly db = prisma;
  constructor(
    private readonly auth: AuthService,
    private readonly access: StaffAccessService,
  ) {}

  private async admin(request: any) {
    const actor = await this.auth.resolve(this.auth.readToken(request));
    if (!actor) throw new UnauthorizedException("Sessão inválida.");
    if (actor.role !== "ADMIN")
      throw new UnauthorizedException("Acesso restrito a administradores.");
    return actor;
  }

  @Get()
  async list(@Req() request: any) {
    const actor = await this.admin(request);
    return this.db.user.findMany({
      where: { companyId: actor.companyId, role: { not: UserRole.PARTNER } },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        active: true,
        avatarUrl: true,
        storefrontPartnerId: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  }

  @Post()
  async create(@Req() request: any, @Body() body: Record<string, any>) {
    const actor = await this.admin(request);
    const name = String(body.name ?? "").trim();
    const email = String(body.email ?? "")
      .trim()
      .toLowerCase();
    const password = String(body.password ?? "");
    // Convite por e-mail: a pessoa cria a própria senha pelo link (ninguém mais a conhece).
    const invite = body.invite === true;
    const role = String(body.role ?? "ADMIN").toUpperCase();
    if (!name) throw new BadRequestException("Nome é obrigatório.");
    if (!/^\S+@\S+\.\S+$/.test(email))
      throw new BadRequestException("E-mail inválido.");
    if (!invite) {
      const passwordError = passwordPolicyError(password);
      if (passwordError) throw new BadRequestException(passwordError);
    }
    if (!(role in UserRole))
      throw new BadRequestException("Perfil de acesso inválido.");
    if (role === UserRole.PARTNER)
      throw new BadRequestException(
        "Crie o acesso externo pelo cadastro do parceiro de venda.",
      );
    const existing = await this.db.user.findUnique({ where: { email } });
    if (existing)
      throw new BadRequestException("Já existe um usuário com este e-mail.");
    const created = await this.db.$transaction(async (transaction) => {
      let storefrontPartnerId: string | null = null;
      if (role === UserRole.SALES) {
        storefrontPartnerId = randomUUID();
        await transaction.storefrontPartner.create({
          data: {
            id: storefrontPartnerId,
            companyId: actor.companyId,
            name,
            contactName: name,
            email,
            active: true,
            isSalesPartner: true,
            isSalesBroker: true,
            isGreenCoffeeBroker: false,
            portalAccessLevel: "SELLER",
          },
        });
        await transaction.broker.create({
          data: {
            id: randomUUID(),
            companyId: actor.companyId,
            businessPartnerId: storefrontPartnerId,
            name,
            contactName: name,
            email,
            active: true,
          },
        });
      }
      return transaction.user.create({
        data: {
          companyId: actor.companyId,
          name,
          email,
          passwordHash: invite
            ? this.access.unusablePasswordHash()
            : hashPassword(password),
          role: role as UserRole,
          active: true,
          storefrontPartnerId,
        },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          active: true,
          avatarUrl: true,
          storefrontPartnerId: true,
          createdAt: true,
        },
      });
    });
    if (!invite) return created;
    try {
      const sent = await this.access.sendLink(created.id, "INVITE");
      return { ...created, invite: sent };
    } catch (error) {
      return {
        ...created,
        invite: {
          sent: false,
          error:
            error instanceof Error
              ? error.message
              : "Não foi possível enviar o convite.",
        },
      };
    }
  }

  /** Reenvia o convite (ou um link de troca de senha) para o e-mail do usuário. */
  @Post(":id/invite")
  async resendInvite(@Req() request: any, @Param("id") id: string) {
    const actor = await this.admin(request);
    const target = await this.db.user.findFirst({
      where: { id, companyId: actor.companyId, role: { not: UserRole.PARTNER } },
      select: { id: true },
    });
    if (!target) throw new BadRequestException("Usuário não encontrado.");
    return this.access.sendLink(target.id, "INVITE");
  }

  @Patch(":id/avatar")
  async avatar(
    @Req() request: any,
    @Param("id") id: string,
    @Body() body: { avatarUrl?: string | null },
  ) {
    const actor = await this.admin(request);
    const target = await this.db.user.findFirst({
      where: { id, companyId: actor.companyId },
      select: { id: true },
    });
    if (!target) throw new BadRequestException("Usuário não encontrado.");
    const avatarUrl = body.avatarUrl ?? null;
    if (
      avatarUrl !== null &&
      (!/^data:image\/(jpeg|png|webp);base64,/i.test(avatarUrl) ||
        avatarUrl.length > 3_000_000)
    ) {
      throw new BadRequestException(
        "Envie uma imagem JPG, PNG ou WebP de até 2 MB.",
      );
    }
    return this.db.user.update({
      where: { id },
      data: { avatarUrl },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        active: true,
        avatarUrl: true,
      },
    });
  }

  @Patch(":id/status")
  async status(
    @Req() request: any,
    @Param("id") id: string,
    @Body() body: { active?: boolean },
  ) {
    const actor = await this.admin(request);
    if (id === actor.id && body.active === false)
      throw new BadRequestException(
        "Você não pode desativar seu próprio acesso.",
      );
    const target = await this.db.user.findFirst({
      where: { id, companyId: actor.companyId },
    });
    if (!target) throw new BadRequestException("Usuário não encontrado.");
    if (target.role === UserRole.PARTNER)
      throw new BadRequestException(
        "Gerencie este acesso pelo cadastro do parceiro de venda.",
      );
    return this.db.user.update({
      where: { id },
      data: { active: body.active !== false },
      select: { id: true, name: true, email: true, role: true, active: true },
    });
  }

  @Patch(":id/password")
  async password(
    @Req() request: any,
    @Param("id") id: string,
    @Body() body: { password?: string },
  ) {
    const actor = await this.admin(request);
    const password = String(body.password ?? "");
    const passwordError = passwordPolicyError(password);
    if (passwordError) throw new BadRequestException(passwordError);
    const target = await this.db.user.findFirst({
      where: { id, companyId: actor.companyId },
      select: { id: true, name: true, email: true, role: true },
    });
    if (!target) throw new BadRequestException("Usuário não encontrado.");
    if (target.role === UserRole.PARTNER)
      throw new BadRequestException(
        "Gerencie este acesso pelo cadastro do parceiro de venda.",
      );
    await this.db.$transaction([
      this.db.user.update({
        where: { id },
        data: { passwordHash: hashPassword(password) },
      }),
      this.db.authSession.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);
    return {
      id: target.id,
      name: target.name,
      email: target.email,
      passwordReset: true,
    };
  }
}

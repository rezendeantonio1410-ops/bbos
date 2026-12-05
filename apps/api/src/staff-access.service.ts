import { BadRequestException, Injectable } from "@nestjs/common";
import { prisma, UserRole } from "@bbos/database";
import { randomBytes, createHash } from "node:crypto";
import { hashPassword } from "./auth.service";
import { LoginAttemptLimiter, passwordPolicyError } from "./auth-security";
import { CustomerNotificationService } from "./customer-notification.service";
import {
  PASSWORD_LINK_HOURS,
  createPasswordLinkToken,
  passwordLinkSecret,
  passwordLinkStillValid,
  readPasswordLinkToken,
  staffAppUrl,
  type PasswordLinkPurpose,
} from "./password-link";
import { STAFF_ROLE_LABEL } from "./staff-access-email";

const INVALID_LINK =
  "Este link não vale mais. Peça um novo convite ou use “Esqueci minha senha”.";

/** Convite por e-mail e troca de senha da equipe (o parceiro Signa usa o próprio fluxo). */
@Injectable()
export class StaffAccessService {
  private readonly db = prisma;
  private readonly forgotLimiter = new LoginAttemptLimiter(3, 60 * 60 * 1000, 60 * 60 * 1000);

  constructor(private readonly notifications: CustomerNotificationService) {}

  /** Senha impossível de adivinhar: ninguém entra até criar a própria pelo link. */
  unusablePasswordHash() {
    return hashPassword(randomBytes(32).toString("base64url"));
  }

  async sendLink(userId: string, purpose: PasswordLinkPurpose) {
    const user = await this.db.user.findUnique({
      where: { id: userId },
      include: { company: { select: { name: true, tradeName: true } } },
    });
    if (!user || !user.active) throw new BadRequestException("Usuário não encontrado ou inativo.");
    if (user.role === UserRole.PARTNER)
      throw new BadRequestException("O acesso do parceiro é enviado pelo cadastro do parceiro.");
    const secret = passwordLinkSecret();
    if (!secret) throw new BadRequestException("Envio de convite ainda não configurado no servidor.");
    const token = createPasswordLinkToken(
      { userId: user.id, passwordHash: user.passwordHash, purpose },
      secret,
    );
    const url = `${staffAppUrl()}/definir-senha?token=${encodeURIComponent(token)}`;
    await this.notifications.sendStaffPasswordLink(user.email, {
      purpose,
      name: user.name,
      url,
      roleLabel: STAFF_ROLE_LABEL[user.role] ?? null,
      companyName: user.company?.tradeName || user.company?.name || null,
      hours: PASSWORD_LINK_HOURS[purpose],
    });
    return { sent: true, email: user.email, expiresInHours: PASSWORD_LINK_HOURS[purpose] };
  }

  /** Sempre responde igual, exista ou não o e-mail (não revela quem tem acesso). */
  async forgot(rawEmail: string, clientKey: string) {
    const email = String(rawEmail ?? "").trim().toLowerCase();
    const answer = { ok: true };
    if (!/^\S+@\S+\.\S+$/.test(email)) return answer;
    const key = createHash("sha256").update(`forgot|${clientKey}|${email}`).digest("hex");
    if (this.forgotLimiter.retryAfterSeconds(key) > 0) return answer;
    this.forgotLimiter.recordFailure(key);
    const user = await this.db.user.findUnique({ where: { email }, select: { id: true, active: true, role: true } });
    if (!user || !user.active || user.role === UserRole.PARTNER) return answer;
    await this.sendLink(user.id, "RESET").catch(() => undefined);
    return answer;
  }

  async inspect(token: string) {
    const link = readPasswordLinkToken(token, passwordLinkSecret());
    if (!link) throw new BadRequestException(INVALID_LINK);
    const user = await this.db.user.findUnique({ where: { id: link.userId } });
    if (!user || !user.active || !passwordLinkStillValid(link, user.passwordHash))
      throw new BadRequestException(INVALID_LINK);
    return {
      purpose: link.purpose,
      name: user.name,
      email: user.email,
      roleLabel: STAFF_ROLE_LABEL[user.role] ?? null,
      expiresAt: link.expiresAt.toISOString(),
    };
  }

  async setPassword(token: string, password: string) {
    const link = readPasswordLinkToken(token, passwordLinkSecret());
    if (!link) throw new BadRequestException(INVALID_LINK);
    const policyError = passwordPolicyError(String(password ?? ""));
    if (policyError) throw new BadRequestException(policyError);
    const user = await this.db.user.findUnique({ where: { id: link.userId } });
    if (!user || !user.active || !passwordLinkStillValid(link, user.passwordHash))
      throw new BadRequestException(INVALID_LINK);
    await this.db.$transaction([
      // Só troca se a senha ainda for a mesma do link: dois cliques no mesmo link não passam.
      this.db.user.updateMany({
        where: { id: user.id, passwordHash: user.passwordHash },
        data: { passwordHash: hashPassword(String(password)) },
      }),
      this.db.authSession.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);
    return { ok: true, email: user.email };
  }
}

import {
  Injectable,
  Logger,
  ServiceUnavailableException,
  OnModuleDestroy,
  OnModuleInit,
} from "@nestjs/common";
import { prisma } from "@bbos/database";
import { assistInbound } from "./bisu-assist";
import { type InboundMessage } from "./bisu-instagram";

const day = 86_400_000;
const retentionDays = () => {
  const configured = Number(process.env.BISU_MESSAGE_RETENTION_DAYS ?? 90);
  return Number.isInteger(configured) && configured >= 1 && configured <= 365
    ? configured
    : 90;
};

@Injectable()
export class BisuInstagramInboxService
  implements OnModuleInit, OnModuleDestroy
{
  private timer?: ReturnType<typeof setInterval>;
  private active?: Promise<void>;
  private lastCleanup = 0;

  onModuleInit() {
    if (process.env.BISU_CRM_ENABLED !== "true") return;
    this.timer = setInterval(() => this.wake(), 5000);
    this.timer.unref();
  }

  async onModuleDestroy() {
    clearInterval(this.timer);
    await this.active;
  }

  wake() {
    if (!this.active) {
      this.active = this.drain()
        .catch(() =>
          Logger.warn(
            "Falha ao processar a fila do Instagram. Nova tentativa agendada.",
            "BISU",
          ),
        )
        .finally(() => {
          this.active = undefined;
        });
    }
  }

  async enqueue(messages: InboundMessage[], companyId: string) {
    if (!messages.length) return;
    const account = await prisma.bisuInstagramAccount.findUnique({
      where: { companyId },
    });
    if (!account)
      throw new ServiceUnavailableException("Aguardando vínculo da conta.");
    if (account.expiresAt.getTime() <= Date.now()) return;
    const cutoff = Date.now() - retentionDays() * day;
    const accepted = messages.filter(
      (row) =>
        row.accountId === account.accountId &&
        row.occurredAt.getTime() >= cutoff,
    );
    if (!accepted.length) return;
    await prisma.$transaction(async (tx) => {
      const creates = accepted
        .filter((row) => !row.removed)
        .map(({ accountId, senderId, messageKey, text, occurredAt }) => ({
          accountId,
          senderId,
          messageKey,
          text,
          occurredAt,
        }));
      if (creates.length)
        await tx.bisuInstagramInbox.createMany({
          data: creates,
          skipDuplicates: true,
        });
      for (const { accountId, messageKey, occurredAt } of accepted.filter(
        (row) => row.removed,
      )) {
        const scrub = { processedAt: new Date(), text: null, senderId: null };
        await tx.bisuInstagramInbox.upsert({
          where: { accountId_messageKey: { accountId, messageKey } },
          create: { accountId, messageKey, occurredAt, ...scrub },
          update: scrub,
        });
        await tx.bisuRelationshipEvent.deleteMany({
          where: {
            companyId,
            kind: "instagram_message",
            detail: { path: ["messageKey"], equals: messageKey },
          },
        });
      }
    });
  }

  async drain() {
    if (Date.now() - this.lastCleanup > 3600000) {
      const cutoff = new Date(Date.now() - retentionDays() * day);
      await prisma.$transaction([
        prisma.bisuInstagramGrant.deleteMany({
          where: { expiresAt: { lt: new Date() } },
        }),
        prisma.bisuInstagramInbox.deleteMany({
          where: { occurredAt: { lt: cutoff } },
        }),
        prisma.bisuRelationshipEvent.deleteMany({
          where: { kind: "instagram_message", createdAt: { lt: cutoff } },
        }),
      ]);
      this.lastCleanup = Date.now();
    }
    for (let index = 0; index < 50; index++) {
      const processed = await prisma.$transaction(async (tx) => {
        const [row] = await tx.$queryRaw<
          Array<{
            id: string;
            accountId: string;
            senderId: string;
            messageKey: string;
            text: string | null;
            occurredAt: Date;
          }>
        >`
          SELECT "id", "accountId", "senderId", "messageKey", "text", "occurredAt" FROM "BisuInstagramInbox"
          WHERE "processedAt" IS NULL ORDER BY "receivedAt", "id" LIMIT 1 FOR UPDATE SKIP LOCKED`;
        if (!row) return false;
        const account = await tx.bisuInstagramAccount.findUniqueOrThrow({
          where: { accountId: row.accountId },
        });
        const companyId = account.companyId;
        const identityKey = {
          companyId,
          channel: "instagram",
          accountScope: row.accountId,
          externalId: row.senderId,
        };
        // Serialize identity creation across workers even when several DMs arrive together.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${JSON.stringify(identityKey)}, 0))`;
        const existing = await tx.bisuChannelIdentity.findUnique({
          where: { companyId_channel_accountScope_externalId: identityKey },
        });
        const personId =
          existing?.personId ??
          (
            await tx.bisuPerson.create({
              data: {
                companyId,
                identities: {
                  create: {
                    channel: "instagram",
                    accountScope: row.accountId,
                    externalId: row.senderId,
                  },
                },
              },
            })
          ).id;
        const { interests, suggestion } = assistInbound(row.text);
        await tx.bisuPersonInterest.createMany({
          data: interests.map((interest) => ({
            companyId,
            personId,
            interest,
            evidence: "INFERRED",
          })),
          skipDuplicates: true,
        });
        await tx.bisuRelationshipEvent.create({
          data: {
            companyId,
            personId,
            kind: "instagram_message",
            actorId: "instagram",
            createdAt: row.occurredAt,
            detail: { messageKey: row.messageKey, text: row.text, suggestion },
          },
        });
        await tx.bisuPerson.update({
          where: { companyId_id: { companyId, id: personId } },
          data: { updatedAt: new Date() },
        });
        await tx.bisuInstagramAccount.updateMany({
          where: {
            companyId,
            OR: [
              { lastInbound: null },
              { lastInbound: { lt: row.occurredAt } },
            ],
          },
          data: { lastInbound: row.occurredAt },
        });
        await tx.bisuInstagramInbox.update({
          where: { id: row.id },
          data: { processedAt: new Date(), senderId: null, text: null },
        });
        return true;
      });
      if (!processed) break;
    }
  }
}

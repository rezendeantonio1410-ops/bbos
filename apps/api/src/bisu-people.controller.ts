import {
  ConflictException,
  Delete,
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Post,
  Patch,
  Param,
  Query,
  Req,
  OnModuleDestroy,
} from "@nestjs/common";
import { Prisma, PrismaClient } from "@bbos/database";
import type { Request } from "express";
import type { AuthenticatedActor } from "./auth-context";

import {
  salesPortfolioPartnerId,
  salesOrderPortfolioWhere,
} from "./sales-portfolio";
import { espressoCandidate } from "./bisu-assist";
import {
  cohort,
  stages,
  interests as allowedInterests,
  type Filters,
} from "./bisu-funnel";

type SignedRequest = Request & { user: AuthenticatedActor };

@Controller("bisu/people")
export class BisuPeopleController implements OnModuleDestroy {
  private readonly db = new PrismaClient();

  async onModuleDestroy() {
    await this.db.$disconnect();
  }

  private company(user: AuthenticatedActor): string {
    if (process.env.BISU_CRM_ENABLED !== "true") throw new NotFoundException();
    if (!user || !["ADMIN", "EXECUTIVE", "SALES"].includes(user.role))
      throw new ForbiddenException();
    if (!user.companyId) throw new ForbiddenException();
    if (user.role === "SALES") salesPortfolioPartnerId(user);
    return user.companyId;
  }

  private assigned(user: AuthenticatedActor) {
    return user.role === "SALES" ? { ownerId: user.id } : {};
  }

  @Get("operators")
  async operators(@Req() { user }: SignedRequest) {
    const companyId = this.company(user);
    if (user.role === "SALES") throw new ForbiddenException();
    return this.db.user.findMany({
      where: {
        companyId,
        active: true,
        OR: [
          { role: { in: ["ADMIN", "EXECUTIVE"] } },
          { role: "SALES", storefrontPartnerId: { not: null } },
        ],
      },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    });
  }

  @Patch(":id/owner")
  async assign(
    @Req() { user }: SignedRequest,
    @Param("id") id: string,
    @Body() body: Record<string, unknown>,
  ) {
    const companyId = this.company(user);
    if (user.role === "SALES") throw new ForbiddenException();
    const ownerId = body?.ownerId;
    if (typeof ownerId !== "string")
      throw new BadRequestException("Informe o responsável.");
    return this.db.$transaction(async (tx) => {
      const owner = await tx.user.findFirst({
        where: {
          id: ownerId,
          companyId,
          active: true,
          OR: [
            { role: { in: ["ADMIN", "EXECUTIVE"] } },
            { role: "SALES", storefrontPartnerId: { not: null } },
          ],
        },
        select: { id: true, name: true },
      });
      if (!owner) throw new BadRequestException("Responsável indisponível.");
      const changed = await tx.bisuPerson.updateMany({
        where: { id, companyId },
        data: { ownerId },
      });
      if (!changed.count) throw new NotFoundException();
      await tx.bisuRelationshipEvent.create({
        data: {
          companyId,
          personId: id,
          kind: "assigned",
          actorId: user.id,
          detail: { owner: owner.name },
        },
      });
      return owner;
    });
  }

  @Get()
  async list(
    @Req() { user }: SignedRequest,
    @Query("stage") requestedStage?: string,
    @Query("cursor") cursor?: string,
    @Query() filters: Filters = {},
  ) {
    const companyId = this.company(user);
    const stage = stages.find((value) => value === requestedStage);
    if (requestedStage && !stage)
      throw new BadRequestException("Etapa inválida.");
    const where = {
      ...cohort(companyId, filters).where,
      ...this.assigned(user),
      ...(stage ? { stage } : {}),
    };
    if (
      cursor &&
      !(await this.db.bisuPerson.findFirst({
        where: { ...where, id: cursor },
        select: { id: true },
      }))
    )
      throw new BadRequestException("Cursor inválido.");
    return this.db.bisuPerson.findMany({
      where,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      include: {
        interests: true,
        owner: { select: { id: true, name: true } },
        identities: { select: { channel: true } },
        opportunities: {
          where:
            user.role === "SALES"
              ? {
                  OR: [
                    { orderId: null },
                    {
                      order: {
                        is: salesOrderPortfolioWhere(
                          salesPortfolioPartnerId(user)!,
                        ),
                      },
                    },
                  ],
                }
              : undefined,
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            interest: true,
            nextAction: true,
            campaign: true,
            ownerId: true,
            order: { select: { code: true, status: true } },
          },
        },
      },
      orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
      take: 100,
    });
  }

  @Get("funnel")
  async funnel(@Req() { user }: SignedRequest, @Query() filters: Filters = {}) {
    const companyId = this.company(user);
    const ranges = cohort(companyId, filters);
    const where = { ...ranges.where, ...this.assigned(user) };
    const previous = ranges.previous
      ? { ...ranges.previous, ...this.assigned(user) }
      : null;
    const partner = salesPortfolioPartnerId(user);
    const salesScope = partner ? salesOrderPortfolioWhere(partner) : {};
    const billed = {
      companyId,
      orderType: "COMMERCIAL",
      OR: [{ invoicedAt: { not: null } }, { status: "INVOICED" as const }],
      NOT: { status: "CANCELLED" as const },
      AND: [salesScope],
    };
    const [groups, converted, billedOrders, previousTotal] = await Promise.all([
      this.db.bisuPerson.groupBy({
        by: ["stage"],
        where,
        _count: { _all: true },
      }),
      this.db.bisuPerson.count({
        where: {
          ...where,
          opportunities: {
            some: {
              order: {
                is: {
                  companyId,
                  ...salesScope,
                  orderType: "COMMERCIAL",
                  status: { notIn: ["DRAFT", "CANCELLED"] },
                },
              },
            },
          },
        },
      }),
      this.db.salesOrder.groupBy({
        by: ["currency"],
        orderBy: { currency: "asc" },
        where: {
          ...billed,
          bisuOpportunity: { is: { companyId, person: where } },
        },
        _sum: { totalAmount: true },
        _count: { _all: true },
      }),
      previous ? this.db.bisuPerson.count({ where: previous }) : null,
    ]);
    const counts = stages.map((stage) => ({
      stage,
      count: groups.find((row) => row.stage === stage)?._count._all ?? 0,
    }));
    return {
      kind: "current_stage_snapshot",
      total: counts.reduce((sum, row) => sum + row.count, 0),
      stages: counts,
      converted,
      previousTotal,
      billedAmounts: billedOrders.map((row) => ({
        currency: row.currency,
        value: row._sum.totalAmount!.toString(),
      })),
      billedOrders: billedOrders.reduce((sum, row) => sum + row._count._all, 0),
      updatedAt: new Date().toISOString(),
    };
  }

  @Post(":id/opportunities")
  async opportunity(
    @Req() { user }: SignedRequest,
    @Param("id") id: string,
    @Body() body: Record<string, unknown>,
  ) {
    const companyId = this.company(user);
    const interest = allowedInterests.find((value) => value === body?.interest);
    const nextAction =
      typeof body?.nextAction === "string" ? body.nextAction.trim() : "";
    const campaign =
      typeof body?.campaign === "string" ? body.campaign.trim() : "";
    if (
      !interest ||
      !nextAction ||
      nextAction.length > 500 ||
      campaign.length > 160
    )
      throw new BadRequestException("Informe o interesse e a próxima ação.");
    return this.db.$transaction(async (tx) => {
      if (
        !(await tx.bisuPerson.findFirst({
          where: { id, companyId, ...this.assigned(user) },
        }))
      )
        throw new NotFoundException();
      const result = await tx.bisuOpportunity.create({
        data: {
          companyId,
          personId: id,
          ownerId: user.id,
          interest,
          nextAction,
          campaign: campaign || null,
        },
      });
      await tx.bisuRelationshipEvent.create({
        data: {
          companyId,
          personId: id,
          actorId: user.id,
          kind: "opportunity_created",
          detail: { interest, nextAction, owner: user.name },
        },
      });
      return result;
    });
  }

  @Patch(":id/opportunities/:opportunityId/order")
  async linkOrder(
    @Req() { user }: SignedRequest,
    @Param("id") id: string,
    @Param("opportunityId") opportunityId: string,
    @Body() body: Record<string, unknown>,
  ) {
    const companyId = this.company(user);
    if (typeof body?.code !== "string" || !body.code.trim())
      throw new BadRequestException("Informe o código do pedido.");
    const code = body.code.trim();
    try {
      return await this.db.$transaction(async (tx) => {
        const partner = salesPortfolioPartnerId(user);
        const order = await tx.salesOrder.findFirst({
          where: {
            companyId,
            code,
            orderType: "COMMERCIAL",
            ...(partner ? salesOrderPortfolioWhere(partner) : {}),
          },
        });
        if (!order || ["DRAFT", "CANCELLED"].includes(order.status))
          throw new BadRequestException("Pedido confirmado não encontrado.");
        const existing = await tx.bisuOpportunity.findFirst({
          where: {
            id: opportunityId,
            companyId,
            person: this.assigned(user),
            personId: id,
          },
        });
        if (!existing) throw new NotFoundException();
        if (existing.orderId === order.id) return { code };
        const saved = await tx.bisuOpportunity.updateMany({
          where: {
            id: opportunityId,
            companyId,
            person: this.assigned(user),
            personId: id,
            orderId: null,
          },
          data: { orderId: order.id },
        });
        if (!saved.count)
          throw new ConflictException("Esta oportunidade já tem pedido.");
        await tx.bisuRelationshipEvent.create({
          data: {
            companyId,
            personId: id,
            actorId: user.id,
            kind: "order_linked",
            detail: { code, owner: user.name },
          },
        });
        return { code };
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      )
        throw new ConflictException("Pedido já atribuído.");
      throw error;
    }
  }

  @Delete(":id")
  async erase(@Req() { user }: SignedRequest, @Param("id") id: string) {
    const companyId = this.company(user);
    if (user.role !== "ADMIN") throw new ForbiddenException();
    return this.db.$transaction(
      async (tx) => {
        const identities = await tx.bisuChannelIdentity.findMany({
          where: { personId: id, companyId, channel: "instagram" },
        });
        for (const identity of identities) {
          await tx.bisuInstagramInbox.updateMany({
            where: {
              accountId: identity.accountScope,
              senderId: identity.externalId,
            },
            data: { text: null, senderId: null, processedAt: new Date() },
          });
        }
        const deleted = await tx.bisuPerson.deleteMany({
          where: { companyId, id, ...this.assigned(user) },
        });
        if (!deleted.count) throw new NotFoundException();
        return { deleted: true };
      },
      { isolationLevel: "Serializable" },
    );
  }

  @Patch(":id/name")
  async rename(
    @Req() { user }: SignedRequest,
    @Param("id") id: string,
    @Body() body: Record<string, unknown>,
  ) {
    const companyId = this.company(user);
    const name =
      typeof body?.displayName === "string" ? body.displayName.trim() : "";
    if (!name || name.length > 160)
      throw new BadRequestException("Nome inválido.");
    return this.db.$transaction(async (tx) => {
      const changed = await tx.bisuPerson.updateMany({
        where: { id, companyId, ...this.assigned(user) },
        data: { displayName: name },
      });
      if (!changed.count) throw new NotFoundException();
      await tx.bisuRelationshipEvent.create({
        data: {
          companyId,
          personId: id,
          actorId: user.id,
          kind: "person_renamed",
          detail: { owner: user.name },
        },
      });
      return { displayName: name };
    });
  }

  @Patch(":id/stage")
  async changeStage(
    @Req() { user }: SignedRequest,
    @Param("id") id: string,
    @Body() body: Record<string, unknown>,
  ) {
    const companyId = this.company(user);
    const stage = stages.find((value) => value === body?.stage);
    if (!stage) throw new BadRequestException("Etapa inválida.");
    return this.db.$transaction(async (tx) => {
      const result = await tx.bisuPerson.updateMany({
        where: { companyId, id, ...this.assigned(user), stage: { not: stage } },
        data: { stage, stageSince: new Date() },
      });
      if (!result.count) {
        if (
          await tx.bisuPerson.findFirst({
            where: { companyId, id, ...this.assigned(user) },
          })
        )
          return { id, stage };
        throw new NotFoundException("Relacionamento não encontrado.");
      }
      await tx.bisuRelationshipEvent.create({
        data: {
          companyId,
          personId: id,
          actorId: user.id,
          kind: "stage_changed",
          detail: { stage },
        },
      });
      return { id, stage };
    });
  }

  @Get(":id/catalog")
  async catalog(@Req() { user }: SignedRequest, @Param("id") id: string) {
    const companyId = this.company(user);
    if (
      !(await this.db.bisuPerson.findFirst({
        where: { companyId, id, ...this.assigned(user) },
        select: { id: true },
      }))
    )
      throw new NotFoundException();
    const message = await this.db.bisuRelationshipEvent.findFirst({
      where: {
        companyId,
        personId: id,
        person: this.assigned(user),
        kind: "instagram_message",
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
    const detail = message?.detail;
    const name = espressoCandidate(
      detail &&
        typeof detail === "object" &&
        !Array.isArray(detail) &&
        typeof detail.text === "string"
        ? detail.text
        : null,
    );
    if (!name) return [];
    const now = new Date();
    const variants = await this.db.productVariant.findMany({
      where: {
        active: true,
        product: {
          active: true,
          name: { equals: name, mode: "insensitive" },
          productLine: { companyId, active: true },
        },
      },
      select: {
        sku: true,
        netWeightGrams: true,
        product: { select: { name: true } },
        finishedProducts: {
          where: { companyId },
          select: { quantityOnHand: true, reservedQuantity: true },
        },
        channelPrices: {
          where: {
            companyId,
            active: true,
            salesChannel: { companyId, active: true, type: "ECOMMERCE" },
            AND: [
              { OR: [{ validFrom: null }, { validFrom: { lte: now } }] },
              { OR: [{ validUntil: null }, { validUntil: { gte: now } }] },
            ],
          },
          orderBy: [
            { validFrom: { sort: "desc", nulls: "last" } },
            { id: "asc" },
          ],
          select: {
            price: true,
            currency: true,
            salesChannel: { select: { name: true, id: true } },
          },
        },
      },
      orderBy: { netWeightGrams: "asc" },
    });
    return variants.map((v) => ({
      sku: v.sku,
      grams: v.netWeightGrams,
      name: v.product.name,
      available: v.finishedProducts.length
        ? Math.max(
            0,
            v.finishedProducts.reduce(
              (sum, r) => sum + r.quantityOnHand - r.reservedQuantity,
              0,
            ),
          )
        : null,
      prices: v.channelPrices
        .filter(
          (p, i, all) =>
            all.findIndex(
              (v) =>
                v.salesChannel.id === p.salesChannel.id &&
                v.currency === p.currency,
            ) === i,
        )
        .map((p) => ({
          currency: p.currency,
          value: p.price.toString(),
          channel: p.salesChannel.name,
        })),
    }));
  }

  @Get(":id/history")
  async history(@Req() { user }: SignedRequest, @Param("id") id: string) {
    const companyId = this.company(user);
    if (
      !(await this.db.bisuPerson.findFirst({
        where: { companyId, id, ...this.assigned(user) },
        select: { id: true },
      }))
    )
      throw new NotFoundException("Relacionamento não encontrado.");
    return this.db.bisuRelationshipEvent.findMany({
      where: {
        companyId,
        personId: id,
        person: this.assigned(user),
        ...(user.role === "SALES" ? { kind: { not: "order_linked" } } : {}),
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 100,
    });
  }

  @Post(":id/notes")
  async addNote(
    @Req() { user }: SignedRequest,
    @Param("id") id: string,
    @Body() body: Record<string, unknown>,
  ) {
    const companyId = this.company(user);
    const note = body?.note;
    if (typeof note !== "string" || !note.trim() || note.length > 4000)
      throw new BadRequestException("Nota inválida.");
    return this.db.$transaction(async (tx) => {
      const person = await tx.bisuPerson.updateMany({
        where: { companyId, id, ...this.assigned(user) },
        data: { updatedAt: new Date() },
      });
      if (!person.count)
        throw new NotFoundException("Relacionamento não encontrado.");
      return tx.bisuRelationshipEvent.create({
        data: {
          companyId,
          personId: id,
          actorId: user.id,
          kind: "note_added",
          detail: { note: note.trim() },
        },
      });
    });
  }

  @Patch(":id/interests")
  async setInterests(
    @Req() { user }: SignedRequest,
    @Param("id") id: string,
    @Body() body: Record<string, unknown>,
  ) {
    const companyId = this.company(user);
    const allowed: readonly string[] = allowedInterests;
    const values = body?.interests;
    if (
      !Array.isArray(values) ||
      values.length > allowed.length ||
      values.some((v) => typeof v !== "string" || !allowed.includes(v))
    )
      throw new BadRequestException("Interesses inválidos.");
    const interests = [...new Set<string>(values)];
    return this.db.$transaction(async (tx) => {
      const person = await tx.bisuPerson.updateMany({
        where: { companyId, id, ...this.assigned(user) },
        data: { updatedAt: new Date() },
      });
      if (!person.count)
        throw new NotFoundException("Relacionamento não encontrado.");
      await tx.bisuPersonInterest.deleteMany({
        where: { companyId, personId: id, interest: { notIn: interests } },
      });
      for (const interest of interests)
        await tx.bisuPersonInterest.upsert({
          where: {
            companyId_personId_interest: { companyId, personId: id, interest },
          },
          create: {
            companyId,
            personId: id,
            interest,
            evidence: body.confirmed === interest ? "DECLARED" : "INFERRED",
          },
          update: body.confirmed === interest ? { evidence: "DECLARED" } : {},
        });
      await tx.bisuRelationshipEvent.create({
        data: {
          companyId,
          personId: id,
          actorId: user.id,
          kind: "interests_updated",
          detail: { interests },
        },
      });
      return tx.bisuPersonInterest.findMany({
        where: { companyId, personId: id },
      });
    });
  }

  @Post()
  async create(
    @Req() { user }: SignedRequest,
    @Body() body: Record<string, unknown>,
  ) {
    const companyId = this.company(user);
    const name = body?.displayName;
    if (typeof name !== "string" || !name.trim() || name.trim().length > 160) {
      throw new BadRequestException("Informe o nome da pessoa.");
    }
    return this.db.$transaction(async (tx) => {
      const person = await tx.bisuPerson.create({
        data: { companyId, displayName: name.trim(), ownerId: user.id },
      });
      await tx.bisuRelationshipEvent.create({
        data: {
          companyId,
          personId: person.id,
          actorId: user.id,
          kind: "person_created",
          detail: { stage: person.stage },
        },
      });
      return person;
    });
  }
}

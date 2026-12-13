import { BadRequestException, Body, Controller, ForbiddenException, Get, NotFoundException, Post, Req, OnModuleDestroy } from "@nestjs/common";
import { PrismaClient } from "@bbos/database";
import type { Request } from "express";
import type { AuthenticatedActor } from "./auth-context";

type SignedRequest = Request & { user: AuthenticatedActor };

@Controller("bisu/people")
export class BisuController implements OnModuleDestroy {
  private readonly db = new PrismaClient();

  async onModuleDestroy() { await this.db.$disconnect(); }

  private company(user: AuthenticatedActor): string {
    if (process.env.BISU_CRM_ENABLED !== "true") throw new NotFoundException();
    if (!user || !["ADMIN", "EXECUTIVE", "SALES"].includes(user.role)) throw new ForbiddenException();
    if (!user.companyId) throw new ForbiddenException();
    return user.companyId;
  }

  @Get()
  async list(@Req() { user }: SignedRequest) {
    const companyId = this.company(user);
    return this.db.bisuPerson.findMany({
      where: { companyId },
      include: { interests: true },
      orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
      take: 100,
    });
  }

  @Post()
  async create(@Req() { user }: SignedRequest, @Body() body: Record<string, unknown>) {
    const companyId = this.company(user);
    const name = body?.displayName;
    if (typeof name !== "string" || !name.trim() || name.trim().length > 160) {
      throw new BadRequestException("Informe o nome da pessoa.");
    }
    return this.db.bisuPerson.create({ data: { companyId, displayName: name.trim() } });
  }
}

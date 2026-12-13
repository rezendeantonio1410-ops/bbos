import { BadRequestException, Body, Controller, ForbiddenException, Get, NotFoundException, Post, Patch, Param, Query, Req, OnModuleDestroy } from "@nestjs/common";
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
  async list(@Req() { user }: SignedRequest, @Query("stage") requestedStage?: string, @Query("cursor") cursor?: string) {
    const companyId = this.company(user);
    const stages = ["ATTRACT", "CONNECT", "UNDERSTAND", "DELIGHT", "WIN", "CONVERT", "RETAIN"] as const;
    const stage = stages.find(value => value === requestedStage);
    if (requestedStage && !stage) throw new BadRequestException("Etapa inválida.");
    if (cursor && !(await this.db.bisuPerson.findFirst({ where: { companyId, id: cursor, ...(stage ? { stage } : {}) }, select: { id: true } }))) throw new BadRequestException("Cursor inválido.");
    return this.db.bisuPerson.findMany({
      where: { companyId, ...(stage ? { stage } : {}) },
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      include: { interests: true },
      orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
      take: 100,
    });
  }

  @Get("funnel")
  async funnel(@Req() { user }: SignedRequest) {
    const companyId = this.company(user);
    const stages = ["ATTRACT", "CONNECT", "UNDERSTAND", "DELIGHT", "WIN", "CONVERT", "RETAIN"] as const;
    const groups = await this.db.bisuPerson.groupBy({ by: ["stage"], where: { companyId }, _count: { _all: true } });
    const counts = stages.map(stage => ({ stage, count: groups.find(group => group.stage === stage)?._count._all ?? 0 }));
    return { kind: "current_stage_snapshot", total: counts.reduce((sum, row) => sum + row.count, 0), stages: counts, updatedAt: new Date().toISOString() };
  }

  @Patch(":id/stage")
  async changeStage(@Req() { user }: SignedRequest, @Param("id") id: string, @Body() body: Record<string, unknown>) {
    const companyId = this.company(user);
    const stages = ["ATTRACT", "CONNECT", "UNDERSTAND", "DELIGHT", "WIN", "CONVERT", "RETAIN"] as const;
    const stage = stages.find(value => value === body?.stage);
    if (!stage) throw new BadRequestException("Etapa inválida.");
    return this.db.$transaction(async tx => {
      const result = await tx.bisuPerson.updateMany({ where: { companyId, id }, data: { stage } });
      if (!result.count) throw new NotFoundException("Relacionamento não encontrado.");
      await tx.bisuRelationshipEvent.create({data:{companyId,personId:id,actorId:user.id,kind:"stage_changed",detail:{stage}}});
      return { id, stage };
    });
  }

  @Get(":id/history")
  async history(@Req() { user }: SignedRequest, @Param("id") id: string) {
    const companyId = this.company(user);
    if (!(await this.db.bisuPerson.findFirst({where:{companyId,id},select:{id:true}}))) throw new NotFoundException("Relacionamento não encontrado.");
    return this.db.bisuRelationshipEvent.findMany({where:{companyId,personId:id},orderBy:[{createdAt:"desc"},{id:"desc"}],take:100});
  }

  @Post(":id/notes")
  async addNote(@Req() { user }: SignedRequest, @Param("id") id: string, @Body() body: Record<string, unknown>) {
    const companyId = this.company(user);
    const note = body?.note;
    if (typeof note !== "string" || !note.trim() || note.length > 4000) throw new BadRequestException("Nota inválida.");
    return this.db.$transaction(async tx => {
      const person = await tx.bisuPerson.updateMany({where:{companyId,id},data:{updatedAt:new Date()}});
      if (!person.count) throw new NotFoundException("Relacionamento não encontrado.");
      return tx.bisuRelationshipEvent.create({data:{companyId,personId:id,actorId:user.id,kind:"note_added",detail:{note:note.trim()}}});
    });
  }

  @Patch(":id/interests")
  async setInterests(@Req() { user }: SignedRequest, @Param("id") id: string, @Body() body: Record<string, unknown>) {
    const companyId = this.company(user);
    const allowed = ["home","workplace","hospitality","white_label","resale","green_coffee","international","education","other"];
    const values = body?.interests;
    if (!Array.isArray(values) || values.length > allowed.length || values.some(v => typeof v !== "string" || !allowed.includes(v))) throw new BadRequestException("Interesses inválidos.");
    const interests = [...new Set<string>(values)];
    return this.db.$transaction(async tx => {
      const person = await tx.bisuPerson.updateMany({where:{companyId,id},data:{updatedAt:new Date()}});
      if (!person.count) throw new NotFoundException("Relacionamento não encontrado.");
      await tx.bisuPersonInterest.deleteMany({where:{companyId,personId:id,interest:{notIn:interests}}});
      for (const interest of interests) await tx.bisuPersonInterest.upsert({
        where:{companyId_personId_interest:{companyId,personId:id,interest}},
        create:{companyId,personId:id,interest,evidence:"INFERRED"},
        update:{}
      });
      await tx.bisuRelationshipEvent.create({data:{companyId,personId:id,actorId:user.id,kind:"interests_updated",detail:{interests}}});
      return tx.bisuPersonInterest.findMany({where:{companyId,personId:id}});
    });
  }

  @Post()
  async create(@Req() { user }: SignedRequest, @Body() body: Record<string, unknown>) {
    const companyId = this.company(user);
    const name = body?.displayName;
    if (typeof name !== "string" || !name.trim() || name.trim().length > 160) {
      throw new BadRequestException("Informe o nome da pessoa.");
    }
    return this.db.$transaction(async tx => {
      const person = await tx.bisuPerson.create({ data: { companyId, displayName: name.trim() } });
      await tx.bisuRelationshipEvent.create({data:{companyId,personId:person.id,actorId:user.id,kind:"person_created",detail:{stage:person.stage}}});
      return person;
    });
  }
}

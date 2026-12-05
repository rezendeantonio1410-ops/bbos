import {
  BadRequestException,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Post,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { randomUUID } from "node:crypto";
import type { Request, Response } from "express";
import { prisma } from "@bbos/database";
import { AuthService } from "./auth.service";
import { requireSession } from "./auth-context";
import { detectDocumentType } from "./payable-document";

type Upload = { originalname: string; mimetype: string; size?: number; buffer: Buffer };

const MAX_BYTES = 10 * 1024 * 1024;

/**
 * Documento da despesa (fatura, recibo, boleto, NF em PDF ou foto) de uma conta a pagar.
 * O extrato prova que o dinheiro saiu; este arquivo prova o que foi pago.
 */
@Controller("finance/payables/:payableId/attachments")
export class PayableAttachmentController {
  private readonly db = prisma;
  constructor(private readonly auth: AuthService) {}

  @Get()
  async list(@Req() request: Request, @Param("payableId") payableId: string) {
    const actor = await requireSession(request, this.auth);
    await this.payable(actor.companyId, payableId);
    return this.db.payableAttachment.findMany({
      where: { companyId: actor.companyId, accountsPayableId: payableId },
      select: { id: true, fileName: true, mimeType: true, sizeBytes: true, uploadedByName: true, createdAt: true },
      orderBy: { createdAt: "asc" },
    });
  }

  @Post()
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: MAX_BYTES, files: 1 } }))
  async upload(@Req() request: Request, @Param("payableId") payableId: string, @UploadedFile() file: Upload | undefined) {
    const actor = await requireSession(request, this.auth);
    if (!file?.buffer?.length) throw new BadRequestException("Selecione o arquivo do documento.");
    if (file.buffer.length > MAX_BYTES) throw new BadRequestException("O arquivo passa de 10 MB.");
    const mimeType = detectDocumentType(file.buffer);
    if (!mimeType) throw new BadRequestException("Envie o documento em PDF, JPG, PNG ou WebP.");
    await this.payable(actor.companyId, payableId);
    const fileName = String(file.originalname || "documento").replace(/[\\/\r\n"]/g, "_").slice(0, 160);
    return this.db.payableAttachment.create({
      data: {
        id: `payable-doc-${randomUUID()}`,
        companyId: actor.companyId,
        accountsPayableId: payableId,
        fileName,
        mimeType,
        sizeBytes: file.buffer.length,
        data: new Uint8Array(file.buffer),
        uploadedById: actor.id ?? null,
        uploadedByName: actor.name,
      },
      select: { id: true, fileName: true, mimeType: true, sizeBytes: true, uploadedByName: true, createdAt: true },
    });
  }

  @Get(":attachmentId")
  async download(
    @Req() request: Request,
    @Res() response: Response,
    @Param("payableId") payableId: string,
    @Param("attachmentId") attachmentId: string,
  ) {
    const actor = await requireSession(request, this.auth);
    const file = await this.db.payableAttachment.findFirst({
      where: { id: attachmentId, accountsPayableId: payableId, companyId: actor.companyId },
      select: { fileName: true, mimeType: true, data: true },
    });
    if (!file) throw new NotFoundException("Documento não encontrado.");
    response.set({
      "Content-Type": file.mimeType,
      "Content-Disposition": `inline; filename="${encodeURIComponent(file.fileName)}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    });
    response.send(Buffer.from(file.data));
  }

  @Delete(":attachmentId")
  async remove(@Req() request: Request, @Param("payableId") payableId: string, @Param("attachmentId") attachmentId: string) {
    const actor = await requireSession(request, this.auth);
    const removed = await this.db.payableAttachment.deleteMany({
      where: { id: attachmentId, accountsPayableId: payableId, companyId: actor.companyId },
    });
    if (!removed.count) throw new NotFoundException("Documento não encontrado.");
    return { removed: true };
  }

  private async payable(companyId: string, id: string) {
    const payable = await this.db.accountsPayable.findFirst({ where: { id, companyId }, select: { id: true } });
    if (!payable) throw new NotFoundException("Conta a pagar não encontrada.");
    return payable;
  }
}

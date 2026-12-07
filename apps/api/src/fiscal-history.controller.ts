import {BadRequestException,Body,Controller,ForbiddenException,Get,Post,Query,Req} from "@nestjs/common";
import type {Request} from "express";
import {prisma} from "@bbos/database";
import {AuthService} from "./auth.service";
import {requireSession} from "./auth-context";
import {BlingService} from "./integrations/bling/bling.service";
import {normalizeFiscalHistory,fiscalHistorySummary} from "./fiscal-history";
import {canReconcileFiscalReference} from "./fiscal-reference-reconciliation";

/** Historical registry: no fiscal emission, payment, stock or operational commands. */
@Controller("accounting/history")
export class FiscalHistoryController {
  private readonly db=prisma;
  constructor(private readonly auth:AuthService,private readonly bling:BlingService){}
  private async historyActor(request: Request, write=false) {
    const actor=await requireSession(request,this.auth);
    if(write&&!['ADMIN','EXECUTIVE'].includes(actor.role)) throw new ForbiddenException('Importação histórica restrita à gestão.');
    return actor;
  }
  private historyYear(value?:string){const year=Number(value);if(!Number.isInteger(year)||year<2000||year>2100)throw new BadRequestException('Ano inválido.');return year;}
  @Get("discover")
  async discoverHistory(@Req() request:Request,@Query("year") value?:string,@Query("page") pageValue?:string,@Query("cancelled") cancelled?:string){
    const actor=await this.historyActor(request,true);const year=this.historyYear(value);const page=Number(pageValue??1);
    if(!Number.isInteger(page)||page<1||page>1000)throw new BadRequestException('Página inválida.');
    const params=new URLSearchParams({pagina:String(page),limite:'100',tipo:'1',dataEmissaoInicial:`${year}-01-01 00:00:00`,dataEmissaoFinal:`${year}-12-31 23:59:59`});
    if(cancelled==='true')params.set('situacao','2');
    const result=await this.bling.request(actor.companyId,`/nfe?${params}`);
    const rows=Array.isArray(result.data)?result.data:[];
    return {ids:rows.map((row:any)=>String(row.id)),hasMore:rows.length===100};
  }
  @Get()
  async fiscalHistory(@Req() request:Request,@Query("year") value?:string){
    const actor=await this.historyActor(request);const year=this.historyYear(value);
    const rows=await this.db.$queryRawUnsafe<any[]>(`SELECT h.id,h.number,h.series,h."issueDay",h."recipientName",h.amount,h.status,h.classification,h.cfops,h.items,h."matchedSalesOrderId",h."matchedFiscalDocumentId",h."updatedAt",f."totalAmount" AS "bbosFiscalAmount",so.code AS "orderCode" FROM "BlingFiscalHistory" h LEFT JOIN "FiscalDocument" f ON f.id=h."matchedFiscalDocumentId" AND f."companyId"=h."companyId" LEFT JOIN "SalesOrder" so ON so.id=h."matchedSalesOrderId" AND so."companyId"=h."companyId" WHERE h."companyId"=$1 AND h."issueDay">=$2::date AND h."issueDay"<$3::date ORDER BY h."issueDay" DESC,h.number::numeric DESC`,actor.companyId,`${year}-01-01`,`${year+1}-01-01`);
    return {year,rows,summary:fiscalHistorySummary(rows)};
  }
  @Post("import")
  async importHistory(@Req() request:Request,@Body() body:{ids?:unknown}){
    const actor=await this.historyActor(request,true);
    if(!Array.isArray(body.ids)||!body.ids.length||body.ids.length>3||!body.ids.every(id=>typeof id==='string'&&/^\d{1,20}$/.test(id)))throw new BadRequestException('Informe de 1 a 3 IDs fiscais válidos.');
    const company=await this.db.company.findUniqueOrThrow({where:{id:actor.companyId},select:{taxId:true}});const imported=[];
    for(const id of [...new Set(body.ids as string[])]){
      const result=await this.bling.request(actor.companyId,`/nfe/${id}`);let row;
      try{row=normalizeFiscalHistory(result.data,company.taxId);}catch(error){throw new BadRequestException(error instanceof Error?error.message:'Nota inválida.');}
      if(row.externalId!==id)throw new BadRequestException('Resposta fiscal não corresponde ao ID consultado.');
      const matches=await this.db.$queryRawUnsafe<any[]>(`SELECT f.id,f."salesOrderId",f."customerId",f.number,f.status,f.direction,f."externalProvider",f."externalId",f."totalAmount",COALESCE(NULLIF(f."recipientTaxId",''),recipient."taxId") AS "recipientTaxId",sale."orderType",EXISTS(SELECT 1 FROM "SalesOrderReexpedition" re WHERE re."companyId"=f."companyId" AND re."replacementFiscalDocumentId"=f.id) AS reexpedition FROM "FiscalDocument" f LEFT JOIN "Customer" recipient ON recipient.id=f."customerId" AND recipient."companyId"=f."companyId" LEFT JOIN "SalesOrder" sale ON sale.id=f."salesOrderId" AND sale."companyId"=f."companyId" WHERE f."companyId"=$1 AND ((f."externalProvider"='BLING' AND f."externalId"=$2) OR ($3::text IS NOT NULL AND f."accessKey"=$3)) ORDER BY f."createdAt" DESC LIMIT 1`,actor.companyId,id,row.accessKey);
      const match=matches[0];
      const customers=row.recipientTaxId?await this.db.$queryRawUnsafe<any[]>(`SELECT id FROM "Customer" WHERE "companyId"=$1 AND regexp_replace(COALESCE("taxId",''),'[^0-9]','','g')=$2 LIMIT 2`,actor.companyId,row.recipientTaxId):[];
      const customerId=customers.length===1?customers[0].id:(match?.customerId??null);
      const classification=match?.reexpedition?'REEXPEDITION':match?.orderType==='SAMPLE'?'OTHER':row.classification;
      await this.db.$executeRawUnsafe(`INSERT INTO "BlingFiscalHistory" (id,"companyId","externalId",number,series,"accessKey","issueDay","recipientName","recipientTaxId","customerId",amount,status,classification,cfops,items,"rawSnapshot","matchedFiscalDocumentId","matchedSalesOrderId","importedById") VALUES ($1,$2,$3,$4,$5,$6,$7::date,$8,$9,$10,$11,$12,$13,$14::jsonb,$15::jsonb,$16::jsonb,$17,$18,$19) ON CONFLICT ("companyId","externalId") DO UPDATE SET number=EXCLUDED.number,series=EXCLUDED.series,"accessKey"=EXCLUDED."accessKey","issueDay"=EXCLUDED."issueDay","recipientName"=EXCLUDED."recipientName","recipientTaxId"=EXCLUDED."recipientTaxId","customerId"=EXCLUDED."customerId",amount=EXCLUDED.amount,status=EXCLUDED.status,classification=EXCLUDED.classification,cfops=EXCLUDED.cfops,items=EXCLUDED.items,"rawSnapshot"=EXCLUDED."rawSnapshot","matchedFiscalDocumentId"=EXCLUDED."matchedFiscalDocumentId","matchedSalesOrderId"=EXCLUDED."matchedSalesOrderId","updatedAt"=NOW()`, `bling-history-${actor.companyId}-${id}`,actor.companyId,id,row.number,row.series,row.accessKey,row.issueDay,row.recipientName,row.recipientTaxId,customerId,row.amount,row.status,classification,JSON.stringify(row.cfops),JSON.stringify(row.items),JSON.stringify(result.data),match?.id??null,match?.salesOrderId??null,actor.id);
      let referenceReconciled=false;
      if(canReconcileFiscalReference(match,row)) {
        // No lifecycle handlers: this changes a cached reference, never the business transaction.
        const changed=await this.db.$executeRawUnsafe(`UPDATE "FiscalDocument"
          SET number=$4,series=$5,"accessKey"=$6,
              "payloadSnapshot"=COALESCE("payloadSnapshot",'{}'::jsonb) || jsonb_build_object(
                'blingNfe',$7::jsonb,
                'fiscalReferencePrevious',COALESCE("payloadSnapshot"->'fiscalReferencePrevious',jsonb_build_object('number',number,'accessKey',"accessKey")),
                'fiscalReferenceReconciledBy',$8::text,'fiscalReferenceReconciledAt',NOW()),
              "updatedAt"=NOW()
          WHERE id=$1 AND "companyId"=$2 AND "externalProvider"='BLING' AND "externalId"=$3
            AND number=$9 AND status='AUTHORIZED' AND direction='OUTBOUND' AND "totalAmount"=$10::numeric`,
          match.id,actor.companyId,id,row.number,row.series,row.accessKey,JSON.stringify(result.data),actor.id,match.number,match.totalAmount);
        referenceReconciled=Number(changed)===1;
      }
      imported.push({id,number:row.number,status:row.status,classification,referenceReconciled});
    }
    return {imported};
  }

}

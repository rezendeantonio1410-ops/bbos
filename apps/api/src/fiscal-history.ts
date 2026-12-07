/** Bling official OpenAPI: status 5=authorized, 6=DANFE, 7=registered (not authorization). */
export function normalizeFiscalHistory(note: any, issuerTaxId: string) {
  const digits=(value: unknown)=>String(value??"").replace(/\D/g,"");
  const externalId=String(note?.id??"");
  if(!/^\d+$/.test(externalId)||Number(note?.tipo)!==1) throw new Error("Documento inválido ou não é saída.");
  if(!/^\d+$/.test(String(note.numero??""))||!/^\d+$/.test(String(note.serie??""))) throw new Error("Número ou série fiscal inválidos.");
  const key=digits(note.chaveAcesso);
  if(key&&key.length!==44) throw new Error("Chave fiscal inválida.");
  if(key&&key.slice(6,20)!==digits(issuerTaxId)) throw new Error("Emissor da nota não corresponde à empresa.");
  const code=Number(note.situacao?.id??note.situacao);
  const status=code===2?"CANCELLED":[5,6].includes(code)&&key.length===44?"AUTHORIZED":"PENDING";
  const day=String(note.dataEmissao??"").slice(0,10);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||Number.isNaN(Date.parse(day))) throw new Error("Data de emissão ausente ou inválida.");
  const amount=Number(note.valorNota);
  if(!Number.isFinite(amount)||amount<0) throw new Error("Valor fiscal inválido.");
  const items=Array.isArray(note.itens)?note.itens:[];
  const cfops=[...new Set(items.map((item:any)=>digits(item.cfop)))];
  // Conservative coffee sale CFOPs; mixed/unknown operations stay out until reviewed.
  const sales=new Set(["5101","5102","5103","5104","5105","5106","5109","5110","5111","5112","5113","5114","5115","5116","5117","5118","5119","5120","5122","5123","5401","5402","5403","5405","6101","6102","6103","6104","6105","6106","6107","6108","6109","6110","6111","6112","6113","6114","6115","6116","6117","6118","6119","6120","6122","6123","6401","6402","6403","6404","7101","7102","7105","7106","7127"]);
  const recognized=cfops.length>0&&cfops.every(cfop=>/^\d{4}$/.test(String(cfop)));
  const classification=!recognized?"REVIEW":cfops.every(cfop=>sales.has(String(cfop)))&&Number(note.finalidade??1)===1?"SALE":cfops.some(cfop=>sales.has(String(cfop)))?"REVIEW":"OTHER";
  return {externalId,number:String(note.numero??""),series:String(note.serie??""),accessKey:key||null,issueDay:day,recipientName:String(note.contato?.nome??"Não informado"),recipientTaxId:digits(note.contato?.numeroDocumento),amount,status,classification,cfops,items};
}
export function fiscalHistorySummary(rows: Array<{amount: unknown;status: string;classification: string;issueDay: unknown}>) {
  let sales=0,cancelled=0,pending=0,other=0; const months=new Map<string,number>();
  for(const row of rows){const amount=Number(row.amount)||0;if(row.status==="CANCELLED"){cancelled+=amount;continue;}if(row.status!=="AUTHORIZED"){pending+=amount;continue;}if(row.classification!=="SALE"){other+=amount;continue;}sales+=amount;const month=(row.issueDay instanceof Date?row.issueDay.toISOString():String(row.issueDay)).slice(0,7);months.set(month,(months.get(month)??0)+amount);}
  return {sales:Math.round(sales*100)/100,cancelled,pending,other,months:[...months].sort(([a],[b])=>a.localeCompare(b)).map(([month,value])=>({month,value:Math.round(value*100)/100}))};
}

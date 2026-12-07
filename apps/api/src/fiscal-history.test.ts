import assert from 'node:assert/strict';
import test from 'node:test';
import {normalizeFiscalHistory,fiscalHistorySummary} from './fiscal-history';
const issuer='12345678000199';
const note=(extra:Record<string,unknown>={})=>({id:123,tipo:1,situacao:5,chaveAcesso:'41260812345678000199550010000000101243932305',numero:'10',serie:1,dataEmissao:'2026-08-28 16:32:50',valorNota:5380,finalidade:1,contato:{nome:'Rodrigo',numeroDocumento:'123'},itens:[{codigo:'ANTIGO',cfop:'5102',quantidade:40,valor:22,descricao:'Original'},{codigo:'ANTIGO',cfop:'5102',quantidade:40,valor:29.5,descricao:'Original'}],...extra});
test('preserva itens repetidos e valores originais sem remapear produtos',()=>{const input=note();const result=normalizeFiscalHistory(input,issuer);assert.deepEqual(result.items,input.itens);assert.equal(result.classification,'SALE');assert.equal(result.amount,5380);});
test('somente situações oficiais 5 e 6 com chave válida confirmam autorização',()=>{for(const situacao of [5,6])assert.equal(normalizeFiscalHistory(note({situacao}),issuer).status,'AUTHORIZED');for(const situacao of [1,3,4,7,8,9,10,11])assert.equal(normalizeFiscalHistory(note({situacao}),issuer).status,'PENDING');assert.equal(normalizeFiscalHistory(note({situacao:2}),issuer).status,'CANCELLED');assert.equal(normalizeFiscalHistory(note({chaveAcesso:''}),issuer).status,'PENDING');});
test('isola emissor e direção e rejeita valor inválido',()=>{assert.throws(()=>normalizeFiscalHistory(note(), '00000000000000'),/Emissor/);assert.throws(()=>normalizeFiscalHistory(note({tipo:0}),issuer),/saída/);assert.throws(()=>normalizeFiscalHistory(note({valorNota:'erro'}),issuer),/Valor/);});
test('remessas, devoluções, operações mistas e CFOP ausente não viram faturamento',()=>{assert.equal(normalizeFiscalHistory(note({itens:[{cfop:'5910'}]}),issuer).classification,'OTHER');assert.equal(normalizeFiscalHistory(note({finalidade:4}),issuer).classification,'REVIEW');assert.equal(normalizeFiscalHistory(note({itens:[{cfop:'5102'},{cfop:'5910'}]}),issuer).classification,'REVIEW');assert.equal(normalizeFiscalHistory(note({itens:[{}]}),issuer).classification,'REVIEW');});
test('total anual usa somente vendas autorizadas sem somar cancelamentos nem reexpedições',()=>{const summary=fiscalHistorySummary([{amount:5380,status:'AUTHORIZED',classification:'SALE',issueDay:'2026-08-28'},{amount:308,status:'AUTHORIZED',classification:'SALE',issueDay:'2026-09-21'},{amount:5380,status:'CANCELLED',classification:'SALE',issueDay:'2026-08-28'},{amount:100,status:'PENDING',classification:'SALE',issueDay:'2026-08-28'},{amount:164,status:'AUTHORIZED',classification:'REEXPEDITION',issueDay:'2026-11-09'}]);assert.equal(summary.sales,5688);assert.equal(summary.cancelled,5380);assert.equal(summary.pending,100);assert.equal(summary.other,164);assert.deepEqual(summary.months,[{month:'2026-08',value:5380},{month:'2026-09',value:308}]);});

test('parceiro não pode executar importação ou consultar documentos de outra empresa',async()=>{
 const {FiscalHistoryController}=await import('./fiscal-history.controller');
 let accessed=false;
 const auth={readToken:()=>'',resolve:async()=>({id:'partner',companyId:'company-a',role:'PARTNER'})};
 const controller=new FiscalHistoryController(auth as any,{request:async()=>{accessed=true;}} as any);
 await assert.rejects(()=>controller.importHistory({} as any,{ids:['123']}),/restrita/);
 assert.equal(accessed,false);
});
test('importação escreve somente o registro histórico, preservando o snapshot original',async()=>{
 const {FiscalHistoryController}=await import('./fiscal-history.controller');
 const auth={readToken:()=>'',resolve:async()=>({id:'admin',companyId:'company-a',role:'ADMIN'})};
 const calls:Array<{sql:string;values:unknown[]}>=[];
 const controller=new FiscalHistoryController(auth as any,{request:async()=>({data:note()})} as any);
 (controller as any).db={company:{findUniqueOrThrow:async()=>({taxId:issuer})},$queryRawUnsafe:async()=>[],$executeRawUnsafe:async(sql:string,...values:unknown[])=>{calls.push({sql,values});return 1;}};
 const result=await controller.importHistory({} as any,{ids:['123','123']});
 assert.equal(result.imported.length,1);assert.equal(calls.length,1);
 assert.match(calls[0]!.sql,/INSERT INTO "BlingFiscalHistory"/);
 assert.doesNotMatch(calls[0]!.sql,/(?:INSERT INTO|UPDATE) "(?:SalesOrder|AccountsReceivable|InventoryReservation|IntegrationOutbox)"/);
 assert.ok(calls[0]!.values.includes(JSON.stringify(note())));
});

test('amostra comercial identificada no BBOS não vira receita mesmo com CFOP antigo de venda',async()=>{
 const {FiscalHistoryController}=await import('./fiscal-history.controller');
 const auth={readToken:()=>'',resolve:async()=>({id:'admin',companyId:'company-a',role:'ADMIN'})};
 const controller=new FiscalHistoryController(auth as any,{request:async()=>({data:note()})} as any);
 const calls:unknown[][]=[];
 (controller as any).db={company:{findUniqueOrThrow:async()=>({taxId:issuer})},$queryRawUnsafe:async(sql:string)=>sql.includes('FROM "FiscalDocument"')?[{id:'fiscal',orderType:'SAMPLE'}]:[],$executeRawUnsafe:async(_sql:string,...values:unknown[])=>{calls.push(values);return 1;}};
 const result=await controller.importHistory({} as any,{ids:['123']});
 assert.equal(result.imported[0]?.classification,'OTHER');assert.ok(calls[0]?.includes('OTHER'));
});


test('renumeração atualiza só a referência verificada, preserva origem e não refaz a venda',async()=>{
 const {FiscalHistoryController}=await import('./fiscal-history.controller');
 const auth={readToken:()=>'',resolve:async()=>({id:'admin',companyId:'company-a',role:'ADMIN'})};
 const fresh=note({numero:'151',valorNota:360,contato:{nome:'Cliente',numeroDocumento:'12345678901'}});
 const match={id:'fiscal',number:'121',status:'AUTHORIZED',direction:'OUTBOUND',externalProvider:'BLING',externalId:'123',totalAmount:'360.00',recipientTaxId:'12345678901'};
 const writes:Array<{sql:string;values:unknown[]}>=[];
 const controller=new FiscalHistoryController(auth as any,{request:async()=>({data:fresh})} as any);
 (controller as any).db={company:{findUniqueOrThrow:async()=>({taxId:issuer})},$queryRawUnsafe:async(sql:string)=>sql.includes('FROM "FiscalDocument"')?[match]:[],$executeRawUnsafe:async(sql:string,...values:unknown[])=>{writes.push({sql,values});return 1;}};
 const result=await controller.importHistory({} as any,{ids:['123']});
 assert.equal(result.imported[0]?.referenceReconciled,true);
 assert.equal(writes.length,2);
 const repair=writes[1]!;
 assert.match(repair.sql,/UPDATE "FiscalDocument"/);
 assert.match(repair.sql,/"companyId"=\$2/);
 assert.match(repair.sql,/fiscalReferencePrevious/);
 assert.ok(repair.values.includes(JSON.stringify(fresh)));
 assert.doesNotMatch(writes.map(w=>w.sql).join(' '),/(?:INSERT INTO|UPDATE) "(?:SalesOrder|AccountsReceivable|IntegrationOutbox|FinishedGoodsMovement)"/);
});

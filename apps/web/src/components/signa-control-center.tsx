"use client";
import { useMemo, useState } from "react";
import type { SignaOrderSummary } from "./SignaEnterpriseDashboard";
import { controlPurchases, controlWeeks } from "@/lib/signa-control-data";
import { brDay, paymentSummary, shortDay, weekOf } from "@/lib/signa-portal-insights";
import { SapCard, SapTile, SapBig, SAP, kgLabel } from "./signa-sap";
import { SignaPixButton } from "./signa-pix-dialog";
const money = (value: number) => value.toLocaleString("pt-BR", {style:"currency",currency:"BRL"});
export function SignaControlCenter({orders,today,onOpenOrder,stageLabel}:{orders:SignaOrderSummary[];today:string;onOpenOrder:(id:string)=>void;stageLabel:(status:string)=>string}) {
  const [period,setPeriod]=useState("90");
  const [week,setWeek]=useState<string|null>(null);
  const purchases=useMemo(()=>today?controlPurchases(orders,today,period==="all"?null:Number(period)):[],[orders,today,period]);
  const weeks=useMemo(()=>today?controlWeeks(purchases,today):[],[purchases,today]);
  const pay=useMemo(()=>today?paymentSummary(orders,today):null,[orders,today]);
  const amount=purchases.reduce((sum,order)=>sum+Number(order.totalAmount||0),0);
  const kg=purchases.reduce((sum,order)=>sum+Number(order.volumeKg||0),0);
  const active=orders.filter(order=>!["DELIVERED","CANCELLED"].includes(order.status));
  const latest=[...purchases].filter(order=>!week||weekOf(brDay(order.orderedAt))===week).sort((a,b)=>b.orderedAt.localeCompare(a.orderedAt)).slice(0,6);
  const pending=orders.filter(order=>order.receivableStatus&&!["PAID","CANCELLED"].includes(order.receivableStatus)&&Number(order.openAmount??order.receivableAmount??0)>0).sort((a,b)=>(a.dueDate??"9999").localeCompare(b.dueDate??"9999")).slice(0,4);
  const max=Math.max(1,...weeks.map(item=>item.kg));
  const groups=Array.from(new Set(active.map(order=>order.status)));
  const known=purchases.filter(order=>order.endCustomerName).length;
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-[4px] border border-[#d9d9d9] bg-white px-3 py-2">
      <div><p className="font-bold">Visão comercial · Bispo + Signa</p><p className="text-xs text-[#6a6d70]">Compras por data do pedido. Operação e financeiro mostram a posição atual.</p></div>
      <label className="text-xs">Período das compras <select value={period} onChange={event=>{setPeriod(event.target.value);setWeek(null);}} className="ml-2 h-8 rounded border border-[#89919a] bg-white px-2"><option value="30">Últimos 30 dias</option><option value="90">Últimos 90 dias</option><option value="all">Todo o histórico</option></select></label>
    </div>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <SapTile title="Compras no período" sub={`${purchases.length} pedidos · exclui cancelados`} foot="Analisar compras" href="#relatorios-signa"><SapBig value={money(amount)}/></SapTile>
      <SapTile title="Volume comprado" sub="quilos nos pedidos do período" foot="Consultar produtos e mix" href="#relatorios-signa"><SapBig value={kg.toLocaleString("pt-BR",{maximumFractionDigits:1})} unit="kg"/></SapTile>
      <SapTile title="Pedidos em andamento" sub="posição atual · todo o histórico" foot="Acompanhar etapas" href="#pedidos-signa"><SapBig value={String(active.length)} unit="pedidos"/></SapTile>
      <SapTile title="Saldo em aberto" sub="contas a receber · todo o histórico" foot="Consultar títulos e Pix" href="#pagamentos-signa"><div><SapBig value={pay?money(pay.open):"—"}/><p className={`mt-1 text-xs ${pay?.overdue?"font-bold text-[#bb0000]":"text-[#6a6d70]"}`}>{pay?.overdue?`${money(pay.overdue)} vencidos`:pay?.total?"Sem valores vencidos":"Sem títulos vinculados"}</p></div></SapTile>
    </div>
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(280px,1fr)]">
      <SapCard title="Evolução do volume" sub="últimas 8 semanas dentro do período · semana atual parcial" actions={<a href="#relatorios-signa" className="text-xs font-bold text-[#0a6ed1]">Relatório completo →</a>}>
        <div className="px-4 pb-3 pt-4">
          <div role="group" aria-label="Volume semanal em quilos; selecione uma semana para ver seus pedidos" className="grid h-44 grid-cols-8 items-end gap-2 border-b border-[#d9d9d9]">
            {weeks.map(item=><button key={item.day} type="button" aria-pressed={week===item.day} onClick={()=>setWeek(week===item.day?null:item.day)} className="group flex h-full min-w-0 flex-col justify-end text-center text-[10px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#0a6ed1]" title={`Semana de ${shortDay(item.day)}: ${kgLabel(item.kg)}, ${item.orders} pedidos, ${money(item.value)}`}><span className="mb-1 font-semibold tabular-nums">{item.kg.toLocaleString("pt-BR",{maximumFractionDigits:1})}</span><span className="mx-auto block w-3/4 rounded-t-[3px] group-hover:opacity-75" style={{height:`${item.kg/max*108}px`,minHeight:item.kg?3:1,background:week===item.day?"#a87935":"#25734c"}}/><span className="py-2 text-[#6a6d70]">{shortDay(item.day)}</span></button>)}
          </div>
          <p className="mt-2 text-[11px] text-[#6a6d70]">Toque em uma coluna para consultar os pedidos abaixo. Histórico completo disponível em Relatórios.</p>
        </div>
      </SapCard>
      <SapCard title="Prioridades financeiras" sub="saldos positivos · vencimentos mais próximos" actions={<a href="#pagamentos-signa" className="text-xs font-bold text-[#0a6ed1]">Ver títulos →</a>}>
        {pending.length?<ul className="divide-y divide-[#eeeeee]">{pending.map(order=><li key={order.id} className="flex flex-wrap items-center gap-2 p-3"><button type="button" onClick={()=>onOpenOrder(order.id)} className="min-w-0 flex-1 text-left"><span className="block font-bold text-[#0a6ed1]">{order.code}</span><span className="block text-xs">{money(Number(order.openAmount??order.receivableAmount??0))}</span><span className={`block text-xs ${order.dueDate&&order.dueDate.slice(0,10)<today?"text-[#bb0000]":"text-[#6a6d70]"}`}>{order.dueDate?`${order.dueDate.slice(0,10)<today?"Vencido":"Vence"} em ${shortDay(order.dueDate)}`:"Vencimento não informado"}</span></button>{order.pixAvailable&&<SignaPixButton orderId={order.id} orderCode={order.code}/>}</li>)}</ul>:<p className="p-4 text-sm text-[#6a6d70]">Nenhum saldo positivo vinculado aos pedidos.</p>}
      </SapCard>
    </div>
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(280px,1fr)]">
      <SapCard title={week?`Pedidos · semana de ${shortDay(week)}`:"Pedidos recentes"} sub="até 6 pedidos do período selecionado" actions={week?<button type="button" onClick={()=>setWeek(null)} className="text-xs font-bold text-[#0a6ed1]">Limpar semana</button>:<a href="#pedidos-signa" className="text-xs font-bold text-[#0a6ed1]">Todos os pedidos →</a>}>
        {latest.length?<ul className="divide-y divide-[#eeeeee]">{latest.map(order=><li key={order.id}><button type="button" onClick={()=>onOpenOrder(order.id)} className="grid w-full grid-cols-[minmax(0,1fr)_auto] gap-1 px-3 py-2 text-left hover:bg-[#f5f5f5]"><span className="font-bold text-[#0a6ed1]">{order.code}</span><span className="tabular-nums">{money(Number(order.totalAmount))}</span><span className="truncate text-xs text-[#6a6d70]">{shortDay(brDay(order.orderedAt))} · {order.endCustomerName||order.billingRecipientName||order.customerName}</span><span className="text-xs">{stageLabel(order.status)}</span></button></li>)}</ul>:<p className="p-4 text-sm text-[#6a6d70]">Nenhum pedido nesta seleção.</p>}
      </SapCard>
      <div className="space-y-4">
        <SapCard title="Operação em andamento" sub="posição atual · não mede atraso de entrega">
          {groups.length?<div className="space-y-3 p-3">{groups.map(status=>{const count=active.filter(order=>order.status===status).length;return <a key={status} href="#pedidos-signa" className="block text-xs"><span className="flex justify-between"><span>{stageLabel(status)}</span><b>{count}</b></span><span className="mt-1 block h-1.5 bg-[#eeeeee]"><span className="block h-full" style={{width:`${count/active.length*100}%`,background:SAP.blue}}/></span></a>;})}</div>:<p className="p-3 text-xs text-[#6a6d70]">Nenhum pedido em andamento.</p>}
        </SapCard>
        <SapCard title="Qualidade da informação" sub="clientes finais nos pedidos do período">
          <div className="p-3 text-xs"><p className="font-bold">{known} de {purchases.length} pedidos com cliente atendido</p><p className="mt-1 text-[#6a6d70]">Sem cliente informado, o mapa usa a cidade de entrega. Isso não representa a cobertura da carteira.</p><a href="#clientes-signa" className="mt-2 inline-block font-bold text-[#0a6ed1]">Consultar carteira →</a></div>
        </SapCard>
      </div>
    </div>
    <p className="text-[11px] text-[#6a6d70]">Valores de pedidos não são faturamento fiscal. Saldos financeiros dependem dos títulos vinculados e da conciliação da Bispo.</p>
  </div>;
}

"use client";

import { CitySelect, StateSelect } from "@/components/city-select";
import { normalizeCnpj } from "@bbos/shared";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, BarChart3, CheckCircle2, ChevronRight, Clock3, CreditCard, Download, LayoutDashboard, MapPinned, Package, Plus, Search, ShoppingCart, Users } from "lucide-react";
import { brazilianCepDigits, formatBrazilianCep } from "@/lib/brazil-address";
import { SignaFiscalHistory } from "@/components/signa-fiscal-history";
import { SignaPurchasesMap } from "@/components/signa-purchases-map";
import { signaStatePurchases } from "@/lib/signa-region-map";
import { BispoSeal } from "@/components/bispo-seal";
import { SignaPixButton } from "@/components/signa-pix-dialog";
import { SignaShellBar } from "@/components/signa-shell-bar";
import { SAP, SapAlert, SapBig, SapButton, SapCard, SapInsight, SapLegend, SapLine, SapLineTotals, SapNext, SapPageHeader, SapRadial, SapShareBars, SapStackedColumns, SapTile, kgLabel, sapTd, sapTh } from "@/components/signa-sap";
import { brDay, daysBetween, deliverySpeed, monthName, monthlyTotals, nextOrderEstimate, nextSignaPage, paymentDelay, paymentSummary, purchasePace, reportInsights, reportLines, shortDay, totalsByLine, weeklyByLine, type DailyLineRow } from "@/lib/signa-portal-insights";
import { useSignaPage } from "@/lib/use-signa-page";
import { SignaOrderPanel, paymentLabel } from "@/components/signa-order-panel";
import { PortalToaster, showToast } from "@/components/portal-toast";
import { useCnpjRegistryAutofill } from "@/lib/use-cnpj-registry-autofill";
import { applyCnpjRecord } from "@/lib/cnpj-registry";
import { CnpjRegistryPanel, CnpjSearchButton } from "@/components/cnpj-registry-panel";
import { useBrazilianCepAutofill } from "@/lib/use-brazilian-cep-autofill";
import { getSignaOrderTimelineEvents } from "@/lib/signa-order-timeline";
import { signaDisplayStatus, SIGNA_STATUS_LABELS } from "@/lib/signa-operational-status";
import { newSignaInvoiceEvents, signaInvoiceTitle } from "@/lib/signa-invoice-notification";
import { SignaMobileNotifications } from "@/components/signa-mobile-notifications";
import { emptySignaEndCustomerForm, formatCnpj, validateSignaEndCustomerForm, type SignaEndCustomerForm } from "@/lib/signa-end-customer-form";

export type SignaOrderSummary = {
  signaOperationalStage?: string | null; expectedDeliveryDate?: string | null;
  id: string; code: string; status: string; totalAmount: number | string; orderedAt: string;
  customerName: string; billingRecipientName?: string | null; endCustomerName?: string | null; volumeKg?: number | string | null; paymentDate?: string | null; dueDate?: string | null; paymentType?: "CASH" | "TERM" | null; receivableAmount?: number | string | null; openAmount?: number | string | null; receivableStatus?: string | null; invoiceStatus?: string | null;
  invoicePdfAvailable?: boolean; invoiceNumber?: string | null; billingAvailable?: boolean; pixAvailable?: boolean;
};
type CommercialReport = {
  monthly: Array<{month:string;orders:number;kilograms:number;orderValue:number}>;
  products: Array<{sku:string;product:string;units:number;kilograms:number;orderValue:number}>;
  regions: Array<{state:string|null;city:string|null;orders:number;kilograms:number;orderValue:number;customers?:number;deliveryOnly?:boolean}>;
  daily?: DailyLineRow[];
  notice:string;
  availableYears:string[];
  selectedYear:number|null;
};
const brl0 = (value:number)=>value.toLocaleString("pt-BR",{style:"currency",currency:"BRL",maximumFractionDigits:0});
const numberPt = (value:number,digits=0)=>value.toLocaleString("pt-BR",{maximumFractionDigits:digits});
/** Relatórios e Mapa usam a mesma consulta; cada página mostra só a sua parte. */
function SignaReports({view}:{view:"relatorios-signa"|"mapa-signa"}) {
  const [data,setData] = useState<CommercialReport|null>(null);
  const [error,setError] = useState("");
  const [period,setPeriod] = useState("all");
  useEffect(()=>{
    const controller = new AbortController();
    setError("");
    setData(null);
    const path = period==="all"
      ? "/api/partner-portal/commercial-reports"
      : `/api/partner-portal/commercial-reports?year=${encodeURIComponent(period)}`;
    void fetch(path,{credentials:"include",cache:"no-store",signal:controller.signal})
      .then(async response=>{if(!response.ok)throw new Error("Não foi possível carregar os relatórios.");return response.json() as Promise<CommercialReport>;})
      .then(result=>{if(!controller.signal.aborted)setData(result);})
      .catch(cause=>{if(!controller.signal.aborted)setError(cause instanceof Error?cause.message:"Erro ao carregar relatórios.");});
    return ()=>controller.abort();
  },[period]);
  const months = data?.monthly??[];
  const years = data?.availableYears??[];
  const today = brDay(new Date());
  const chartEnd = period==="all"||period===today.slice(0,4) ? today : `${period}-12-31`;
  const daily = useMemo(()=>(data?.daily??[]).map(row=>({...row,kilograms:Number(row.kilograms),orderValue:Number(row.orderValue)})),[data]);
  const lines = useMemo(()=>reportLines(daily),[daily]);
  const weeks = useMemo(()=>weeklyByLine(daily,chartEnd).slice(-12),[daily,chartEnd]);
  const monthTotals = useMemo(()=>monthlyTotals(daily),[daily]);
  const insights = useMemo(()=>reportInsights(daily,chartEnd),[daily,chartEnd]);
  const byLine = useMemo(()=>totalsByLine(daily),[daily]);
  const downloadCsv=()=>{
    if(!data)return;
    const rows=[["Período","Pedidos","Quilos","Valor de pedidos (BRL)"],...months.map(m=>[m.month,m.orders,m.kilograms,m.orderValue])];
    const csv="﻿"+rows.map(line=>line.map(value=>`"${String(value).replace(/"/g,'""')}"`).join(";")).join("\r\n");
    const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
    const link=document.createElement("a");link.href=url;link.download=`signa-relatorio-mensal-${period}.csv`;link.click();URL.revokeObjectURL(url);
  };
  const status = <>
    {error&&<p role="alert" className="text-[13px] text-[#bb0000]">{error}</p>}
    {!data&&!error&&<p role="status" className="text-[13px] text-[#6a6d70]">Carregando dados comerciais...</p>}
  </>;
  if(view==="mapa-signa"){
    const totalOrders=(data?.regions??[]).reduce((sum,r)=>sum+Number(r.orders),0);
    const deliveryOnly=(data?.regions??[]).some(r=>r.deliveryOnly);
    return <section id="mapa-signa" className="space-y-4">
      <SapPageHeader title="Mapa" sub="Onde o seu café é entregue"/>
      {status}
      {data&&<>
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
          <SapCard title="Entregas por estado" sub="tamanho do círculo = quilos"><div className="p-2"><SignaPurchasesMap states={signaStatePurchases(data.regions)} deliveryOnly={deliveryOnly}/></div></SapCard>
          <SapCard title="Cidades" count={data.regions.length}>
            <div className="overflow-x-auto"><table className="w-full border-collapse text-[13px]">
              <thead className="bg-[#f7f7f7] text-left text-[#6a6d70]"><tr className="border-b border-[#d9d9d9]"><th className={sapTh}>Cidade</th><th className={`${sapTh} text-right`}>Pedidos</th><th className={`${sapTh} text-right`}>Kg</th><th className={`${sapTh} text-right`}>Parte</th></tr></thead>
              <tbody>{data.regions.map((r,i)=><tr key={i} className="border-b border-[#e5e5e5]"><td className={sapTd}>{r.city||"Não informada"}{r.state?`/${r.state}`:""}</td><td className={`${sapTd} text-right tabular-nums`}>{r.orders}</td><td className={`${sapTd} text-right tabular-nums`}>{numberPt(Number(r.kilograms),2)}</td><td className={`${sapTd} text-right tabular-nums`}>{totalOrders?Math.round(Number(r.orders)/totalOrders*100):0}%</td></tr>)}</tbody>
            </table></div>
            {!data.regions.length&&<p className="p-3 text-[13px] text-[#6a6d70]">Sem entregas no período.</p>}
          </SapCard>
        </div>
        {deliveryOnly&&<SapInsight><b>Parte do mapa mostra só o endereço de entrega.</b> Quando o pedido informa o cliente atendido, o mapa passa a mostrar a cidade onde o café é vendido de fato.</SapInsight>}
      </>}
      <SapNext href="#catalogo-signa" label="Catálogo" why="o que pedir a seguir"/>
    </section>;
  }
  return <section id="relatorios-signa" className="space-y-4">
    <SapPageHeader title="Relatórios" sub="O que você compra e como isso muda" actions={<SapButton tone="black" icon={Download} onClick={downloadCsv} disabled={!months.length}>Baixar planilha</SapButton>}>
      <div className="flex flex-wrap items-end gap-3 border-t border-[#d9d9d9] py-2.5">
        <label htmlFor="signa-report-period" className="text-[12px] text-[#6a6d70]">Ano:
          <select id="signa-report-period" value={period} onChange={e=>setPeriod(e.target.value)} className="mt-0.5 block h-[30px] w-[170px] rounded-[4px] border border-[#89919a] bg-white px-2 text-[13px] text-[#1d1d1b]"><option value="all">Todo o período</option>{years.map(year=><option key={year} value={year}>{year}</option>)}</select>
        </label>
        <span className="ml-auto text-[12px] text-[#6a6d70]">valores de pedidos, não de notas fiscais ou pagamentos</span>
      </div>
    </SapPageHeader>
    {status}
    {data&&!months.length&&<p role="status" className="rounded-[4px] border border-[#d9d9d9] bg-white p-3 text-[13px] text-[#6a6d70]">Nenhum pedido encontrado neste período.</p>}
    {data&&months.length>0&&<>
      {insights.length>0&&<SapCard title="Leituras do período" sub="calculadas dos seus pedidos">
        <ol className={`grid divide-y divide-[#eeeeee] text-[13px] lg:divide-x lg:divide-y-0 ${insights.length===3?"lg:grid-cols-3":insights.length===2?"lg:grid-cols-2":""}`}>
          {insights.map((item,i)=><li key={item.title} className="flex gap-2.5 px-3 py-2.5"><span className="grid size-5 shrink-0 place-items-center rounded-full bg-[#1d1d1b] text-[11px] font-bold text-white">{i+1}</span><div><p className="font-bold text-[#1d1d1b]">{item.title}</p><p className="text-[#6a6d70]">{item.detail}</p></div></li>)}
        </ol>
      </SapCard>}
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <SapCard title="Quilos por semana" sub={`empilhado por linha de café · ${weeks.length===12?"últimas 12 semanas":"semana começa na segunda"}`}>
          {weeks.length?<div className="space-y-1 px-3 pb-3 pt-2"><SapStackedColumns unit="kg" series={lines} columns={weeks.map(w=>({label:shortDay(w.week),values:w.values}))}/><SapLegend names={lines}/></div>:<p className="p-3 text-[13px] text-[#6a6d70]">Sem compras no período.</p>}
        </SapCard>
        <SapCard title="R$ por kg" sub="preço médio dos pedidos, por mês">
          <div className="px-3 pb-3 pt-2">
            {monthTotals.filter(m=>m.pricePerKg).length?<SapLine format={v=>`R$ ${Math.round(v)}`} points={monthTotals.filter(m=>m.pricePerKg).slice(-6).map(m=>({label:monthName(m.month).slice(0,3),value:m.pricePerKg!}))}/>:<p className="text-[13px] text-[#6a6d70]">Sem dados.</p>}
            <p className="text-[12px] text-[#6a6d70]">Muda com o preço e com o mix: mais cafés especiais deixam o quilo médio mais caro.</p>
          </div>
        </SapCard>
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <SapCard title="Mix de quilos" sub="participação de cada linha no mês">
          <div className="space-y-3 px-3 py-3"><SapShareBars series={lines} rows={monthTotals.slice(-3).map(m=>({label:monthName(m.month),values:m.lineKg}))}/><SapLegend names={lines}/></div>
        </SapCard>
        <SapCard title="Total por linha" sub="valor e quilos no período">
          <div className="px-3 py-3"><SapLineTotals rows={byLine}/></div>
        </SapCard>
      </div>
      <SapCard title="Produtos" count={data.products.length} sub="cada embalagem comprada no período">
        <div className="overflow-x-auto"><table className="w-full min-w-[560px] border-collapse text-[13px]">
          <thead className="bg-[#f7f7f7] text-left text-[#6a6d70]"><tr className="border-b border-[#d9d9d9]">{["Produto","SKU","Unidades","Kg","Valor"].map((h,i)=><th key={h} className={`${sapTh} ${i>1?"text-right":""}`}>{h}</th>)}</tr></thead>
          <tbody>{data.products.map(p=><tr key={p.sku} className="border-b border-[#e5e5e5] hover:bg-[#f5f5f5]"><td className={`${sapTd} font-bold`}>{p.product}</td><td className={`${sapTd} text-[#6a6d70]`}>{p.sku}</td><td className={`${sapTd} text-right tabular-nums`}>{p.units}</td><td className={`${sapTd} text-right tabular-nums`}>{numberPt(Number(p.kilograms),2)}</td><td className={`${sapTd} text-right tabular-nums`}>{currency.format(p.orderValue)}</td></tr>)}</tbody>
        </table></div>
      </SapCard>
      <p className="text-[12px] text-[#6a6d70]">{data.notice}</p>
    </>}
    <SapNext href="#mapa-signa" label="Mapa" why="onde o seu café é entregue"/>
  </section>;
}
function SignaCustomerHistory({today}:{today:string}) {
  type CustomerRow = {id:string;name:string;city:string|null;state:string|null;orderCount:number;totalOrders:number;lastOrderAt:string|null};
  const [rows,setRows] = useState<CustomerRow[]>([]);
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");
  const [search,setSearch] = useState("");
  const [expanded,setExpanded] = useState(false);
  const [saving,setSaving] = useState(false);
  const [form,setForm] = useState<SignaEndCustomerForm>(emptySignaEndCustomerForm);
  const [phone,setPhone] = useState("");
  const [email,setEmail] = useState("");
  const [notes,setNotes] = useState("");
  const setField = (field: keyof SignaEndCustomerForm, value: string) => setForm(previous => ({...previous,[field]:value}));
  const cepLookup = useBrazilianCepAutofill({
    postalCode: form.postalCode,
    enabled: expanded,
    onResolved: result => setForm(previous => ({...previous, street: result.address, district: result.district, city: result.city, state: result.state})),
  });
  // Complete CNPJ → Receita Federal lookup (free). Fills every empty field;
  // "Buscar na Receita" refills all. Everything stays editable.
  const cnpjLookup = useCnpjRegistryAutofill({
    cnpj: form.taxId,
    enabled: expanded,
    onResolved: (record, context) => {
      setForm(previous => applyCnpjRecord(previous as unknown as Record<string,string>, record, {
        name: "legalName", postalCode: "postalCode", street: "street", number: "number",
        district: "district", complement: "complement", city: "city", state: "state",
        stateRegistration: r => r.suggestedStateRegistration ?? null,
      }, context) as unknown as SignaEndCustomerForm);
      const take = (current: string, value: string | null, before: string | null | undefined) =>
        value && (context.overwrite || !current.trim() || current === before) ? value : current;
      setPhone(current => take(current, record.phone, context.previous?.phone));
      setEmail(current => take(current, record.email, context.previous?.email));
    },
  });
  const [refresh,setRefresh] = useState(0);
  useEffect(()=>{
    const controller = new AbortController();
    void fetch("/api/partner-portal/end-customer-history",{credentials:"include",cache:"no-store",signal:controller.signal})
      .then(async response=>{if(!response.ok)throw new Error("Histórico indisponível.");return response.json();})
      .then(result=>{if(!controller.signal.aborted)setRows(result.customers);})
      .catch(()=>{if(!controller.signal.aborted)setError("Não foi possível carregar o histórico.");});
    return ()=>controller.abort();
  },[refresh]);
  const visible=rows.filter(row=>(row.name+" "+(row.city??"")).toLocaleLowerCase("pt-BR").includes(search.toLocaleLowerCase("pt-BR")));
  const saveCustomer=async (event:React.FormEvent<HTMLFormElement>)=>{
    event.preventDefault();
    if(saving)return;
    const validation=validateSignaEndCustomerForm(form);
    if(!validation.ok){setError(validation.error);setNotice("");return;}
    setSaving(true);setError("");setNotice("");
    try{
      const response=await fetch("/api/partner-portal/end-customers",{
        method:"POST",credentials:"include",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({...validation.payload,phone:phone.trim(),email:email.trim(),notes:notes.trim()}),
      });
      const payload=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(Array.isArray(payload.message)?payload.message.join(" "):payload.message||"Não foi possível cadastrar o cliente.");
      setForm(emptySignaEndCustomerForm);setPhone("");setEmail("");setNotes("");
      setExpanded(false);setNotice("Cliente comercial cadastrado com sucesso.");showToast("Cliente cadastrado.");setRefresh(value=>value+1);
      window.dispatchEvent(new Event("bbos:signa-customers:updated"));
    }catch(cause){setError(cause instanceof Error?cause.message:"Erro ao cadastrar cliente.");}
    finally{setSaving(false);}
  };
  const now=today||brDay(new Date());
  const idle=(row:CustomerRow)=>row.lastOrderAt?daysBetween(brDay(row.lastOrderAt),now):null;
  const quiet=rows.filter(row=>row.orderCount>0&&(idle(row)??0)>30).sort((a,b)=>(idle(b)??0)-(idle(a)??0));
  const neverOrdered=rows.filter(row=>row.orderCount===0).length;
  return <section id="clientes-signa" className="space-y-4">
    <SapPageHeader title="Clientes" sub="Para quem o seu café vai" actions={<button type="button" onClick={()=>setExpanded(value=>!value)} aria-expanded={expanded} className="inline-flex h-8 items-center gap-1.5 rounded-[4px] bg-[#0a6ed1] px-3 text-[13px] font-bold text-white hover:bg-[#0854a0]"><Plus size={15} aria-hidden/>{expanded?"Fechar cadastro":"Cadastrar cliente"}</button>}/>
    {!error&&rows.length===0&&<SapInsight><b>Nenhum cliente cadastrado ainda.</b> Ao informar o cliente atendido no pedido, esta página mostra quem compra mais e quem está há muito tempo sem pedir. O cadastro é só comercial: não muda a nota fiscal nem os preços.</SapInsight>}
    {quiet.length>0&&<SapInsight><b>{quiet.length===1?"1 cliente está":`${quiet.length} clientes estão`} há mais de 30 dias sem pedir:</b> {quiet.slice(0,3).map(row=>`${row.name} (${idle(row)} dias)`).join(", ")}{quiet.length>3?" e outros":""}. Vale um contato.</SapInsight>}
    {quiet.length===0&&neverOrdered>0&&rows.length>0&&<SapInsight><b>{neverOrdered===1?"1 cliente cadastrado ainda não tem":`${neverOrdered} clientes cadastrados ainda não têm`} pedido.</b> Informe o cliente atendido ao fazer o pedido para acompanhar cada um aqui.</SapInsight>}
    {expanded&&<form onSubmit={saveCustomer} className="space-y-3 rounded-[4px] border border-[#d9d9d9] bg-white p-4">
      <p className="text-sm font-semibold text-[#0E191D]">Novo cliente atendido pela Signa</p>
      <p className="text-xs text-slate-600">Cadastro somente comercial. Não altera o cliente fiscal, a NF-e nem os preços dos pedidos.</p>
      <div className="grid gap-3 sm:grid-cols-6">
        <label className="text-xs font-semibold sm:col-span-6">CNPJ *<span className="mt-1 flex gap-2"><input required autoCapitalize="characters" autoComplete="off" spellCheck={false} placeholder="00.000.000/0000-00" value={formatCnpj(form.taxId)} onChange={e=>setField("taxId",normalizeCnpj(e.target.value).slice(0,14))} className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal"/><CnpjSearchButton onClick={cnpjLookup.search} busy={cnpjLookup.busy}/></span></label>
        <label className="text-xs font-semibold sm:col-span-6">Nome / Razão social *<input required minLength={2} maxLength={180} autoComplete="organization" value={form.name} onChange={e=>setField("name",e.target.value)} placeholder="Nome ou razão social" className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal"/></label>
        <label className="text-xs font-semibold sm:col-span-3">CEP *<input required inputMode="numeric" placeholder="00000-000" value={formatBrazilianCep(form.postalCode)} onChange={e=>setField("postalCode",brazilianCepDigits(e.target.value))} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal"/></label>
        {cnpjLookup.statusText&&<p role="status" className={`text-xs sm:col-span-6 ${cnpjLookup.warning?"font-semibold text-amber-800":"text-slate-600"}`}>{cnpjLookup.statusText}</p>}
        {cnpjLookup.record&&<div className="sm:col-span-6"><CnpjRegistryPanel record={cnpjLookup.record}/></div>}
        {cepLookup.statusText&&<p role="status" className="text-xs text-slate-600 sm:col-span-6">{cepLookup.statusText}</p>}
        <label className="text-xs font-semibold sm:col-span-4">Rua *<input required maxLength={180} value={form.street} onChange={e=>setField("street",e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal"/></label>
        <label className="text-xs font-semibold sm:col-span-2">Número *<input required maxLength={30} placeholder="S/N" value={form.number} onChange={e=>setField("number",e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal"/></label>
        <label className="text-xs font-semibold sm:col-span-3">Bairro *<input required maxLength={120} value={form.district} onChange={e=>setField("district",e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal"/></label>
        <label className="text-xs font-semibold sm:col-span-3">Complemento<input maxLength={120} value={form.complement} onChange={e=>setField("complement",e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal"/></label>
        <label className="text-xs font-semibold sm:col-span-2">UF *<StateSelect required placeholder="UF" value={form.state} onChange={uf=>{setField("state",uf);setField("city","");}} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal"/></label>
        <label className="text-xs font-semibold sm:col-span-4">Cidade *<CitySelect required state={form.state} value={form.city} onChange={c=>setField("city",c)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal"/></label>
        <label className="text-xs font-semibold sm:col-span-3">Inscrição estadual<input maxLength={20} placeholder="Números ou ISENTO (opcional)" value={form.stateRegistration??""} onChange={e=>setField("stateRegistration",e.target.value.toUpperCase())} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal"/><span className="mt-1 block font-normal text-slate-500">Sugerida pelo cadastro público quando houver; confira.</span></label>
        <label className="text-xs font-semibold sm:col-span-3">Telefone<input maxLength={40} value={phone} onChange={e=>setPhone(e.target.value)} placeholder="Telefone de contato" className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal"/></label>
        <label className="text-xs font-semibold sm:col-span-3">E-mail<input type="email" maxLength={254} value={email} onChange={e=>setEmail(e.target.value)} placeholder="E-mail do cliente" className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal"/></label>
        <label className="text-xs font-semibold sm:col-span-6">Observações<textarea maxLength={1000} rows={2} value={notes} onChange={e=>setNotes(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal"/></label>
      </div>
      <button type="submit" disabled={saving||!form.name.trim()} className="rounded-lg bg-[#0E191D] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{saving?"Salvando...":"Salvar cliente comercial"}</button>
    </form>}
    {error&&<p role="alert" className="text-[13px] text-[#bb0000]">{error}</p>}
    {notice&&<p role="status" className="text-[13px] font-bold text-[#107e3e]">{notice}</p>}
    <SapCard title="Carteira" count={rows.length} actions={<input type="search" aria-label="Pesquisar clientes" placeholder="Buscar cliente" value={search} onChange={e=>setSearch(e.target.value)} className="h-[30px] rounded-[4px] border border-[#89919a] px-2 text-[13px]"/>}>
      <div className="overflow-x-auto"><table className="w-full min-w-[640px] border-collapse text-left text-[13px]">
        <thead className="bg-[#f7f7f7] text-[#6a6d70]"><tr className="border-b border-[#d9d9d9]">{["Cliente","Cidade","Pedidos","Valor dos pedidos","Último pedido","Dias sem pedir"].map((h,i)=><th key={h} className={`${sapTh} ${i===2||i===3||i===5?"text-right":""}`}>{h}</th>)}</tr></thead>
        <tbody>{visible.map(row=>{const days=idle(row);return <tr key={row.id} className="border-b border-[#e5e5e5] hover:bg-[#f5f5f5]"><td className={`${sapTd} font-bold`}>{row.name}</td><td className={sapTd}>{[row.city,row.state].filter(Boolean).join(" / ")||"—"}</td><td className={`${sapTd} text-right tabular-nums`}>{row.orderCount}</td><td className={`${sapTd} text-right tabular-nums`}>{currency.format(Number(row.totalOrders))}</td><td className={`${sapTd} tabular-nums text-[#6a6d70]`}>{row.lastOrderAt?new Date(row.lastOrderAt).toLocaleDateString("pt-BR"):"—"}</td><td className={`${sapTd} text-right tabular-nums ${days!=null&&days>30?"font-bold text-[#e9730c]":""}`}>{days??"—"}</td></tr>;})}</tbody>
      </table>{!visible.length&&!error&&<p className="p-3 text-[13px] text-[#6a6d70]">{rows.length?"Nenhum cliente neste filtro.":"Sem clientes cadastrados."}</p>}</div>
    </SapCard>
    <p className="text-[12px] text-[#6a6d70]">Valores de pedidos, não de notas fiscais ou pagamentos recebidos.</p>
    <SapNext href="#relatorios-signa" label="Relatórios" why="o que você compra e como isso muda"/>
  </section>;
}
function greeting(){const hour=new Date().getHours();return hour<12?"Bom dia":hour<18?"Boa tarde":"Boa noite";}
const currency = new Intl.NumberFormat("pt-BR", {style:"currency",currency:"BRL"});
const stages: Record<string,string> = {...SIGNA_STATUS_LABELS,DRAFT:"Aguardando aceite da Bispo",CONFIRMED:"Pedido aceito",RESERVED:"Estoque reservado",IN_PRODUCTION:"Em produção",PICKING:"Em preparação",READY_TO_SHIP:"Pronto para faturamento",INVOICED:"Faturado",SHIPPED:"Enviado / retirado",DELIVERED:"Entregue / concluído",CANCELLED:"Cancelado"};
const menu = [
  {label:"Início",href:"#inicio",icon:LayoutDashboard},
  {label:"Pedidos",href:"#pedidos-signa",icon:ShoppingCart},
  {label:"Pagamentos",href:"#pagamentos-signa",icon:CreditCard},
  {label:"Clientes",href:"#clientes-signa",icon:Users},
  {label:"Relatórios",href:"#relatorios-signa",icon:BarChart3},
  {label:"Mapa",href:"#mapa-signa",icon:MapPinned},
  {label:"Catálogo",href:"#catalogo-signa",icon:Package},
];
type SortKey = "code"|"orderedAt"|"endCustomerName"|"totalAmount"|"status";
const PIPELINE = [
  {label:"Aguardando aceite",match:(s:string)=>["DRAFT","AWAITING_ACCEPTANCE"].includes(s)},
  {label:"Pedido aceito",match:(s:string)=>["CONFIRMED","RESERVED","SIGNA_ACCEPTED"].includes(s)},
  {label:"Em produção",match:(s:string)=>["IN_PRODUCTION","SIGNA_PRODUCING"].includes(s)},
  {label:"Embalado",match:(s:string)=>["PICKING","SIGNA_PACKED"].includes(s)},
  {label:"Pronto para faturamento",match:(s:string)=>["READY_TO_SHIP","SIGNA_READY_INVOICE"].includes(s)},
  {label:"Faturado",match:(s:string)=>s==="INVOICED"},
  {label:"Enviado / retirado",match:(s:string)=>s==="SHIPPED"},
  {label:"Concluído",match:(s:string)=>s==="DELIVERED"},
  {label:"Cancelado",match:(s:string)=>s==="CANCELLED"},
] as const;
type OrderTimelineEvent = {id:string;orderId:string;title:string;detail:string;occurredAt:string;eventType?:string;invoiceNumber?:string|null};
export function SignaEnterpriseDashboard({orders:receivedOrders,partnerName,events=[],onLogout}:{orders:SignaOrderSummary[];partnerName:string;events?:OrderTimelineEvent[];onLogout:()=>void}) {
  const orders = useMemo(() => receivedOrders.map(order => ({ ...order, status: signaDisplayStatus(order) })), [receivedOrders]);
  const seenEvents = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!seenEvents.current) {
      seenEvents.current = new Set(events.map(event => event.id));
      return;
    }
    const notices = newSignaInvoiceEvents(events, seenEvents.current, receivedOrders);
    for (const event of notices.slice(-3)) {
      const order = receivedOrders.find(o => o.id === event.orderId);
      showToast(`${signaInvoiceTitle(event)} · pedido ${order?.code ?? ""}. Consulte a nota nos detalhes do pedido.`);
    }
    for (const event of notices) seenEvents.current.add(event.id);
  }, [events, receivedOrders]);
  const [search,setSearch] = useState("");
  const [filter,setFilter] = useState("Todos");
  const [menuOpen,setMenuOpen] = useState(false);
  const [openOrderId,setOpenOrderId] = useState<string | null>(null);
  const openedFromNotification = useRef<string | null>(null);
  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get("pedido");
    if (requested && requested !== openedFromNotification.current && receivedOrders.some(order => order.id === requested)) {
      openedFromNotification.current = requested;
      setOpenOrderId(requested);
    }
  }, [receivedOrders]);
  const [showAllOrders,setShowAllOrders] = useState(false);
  const [sort,setSort] = useState<{key:SortKey;dir:"asc"|"desc"}>({key:"orderedAt",dir:"desc"});
  const page = useSignaPage();
  const [hello,setHello] = useState("Olá");
  const [today,setToday] = useState("");
  const isSigna = partnerName.trim().toLowerCase() === "signa coffee";
  useEffect(()=>{setHello(greeting());setToday(brDay(new Date()));},[]);
  const filtered = useMemo(()=>{
    const term=search.toLocaleLowerCase("pt-BR");
    const stage=PIPELINE.find(item=>item.label===filter);
    const list=orders.filter(o=>{
      const text=(o.code+" "+o.customerName+" "+(o.endCustomerName??"")).toLocaleLowerCase("pt-BR");
      return (!term||text.includes(term)) && (!stage||stage.match(o.status));
    });
    const value=(o:SignaOrderSummary)=>sort.key==="totalAmount"?Number(o.totalAmount||0):sort.key==="status"?(stages[o.status]||o.status):String(o[sort.key]??"");
    return [...list].sort((a,b)=>{const x=value(a),y=value(b);const r=typeof x==="number"&&typeof y==="number"?x-y:String(x).localeCompare(String(y),"pt-BR");return sort.dir==="asc"?r:-r;});
  },[orders,search,filter,sort]);
  const visibleOrders = showAllOrders||search ? filtered : filtered.slice(0,15);
  const receivableOrders = useMemo(()=>orders.filter(o=>Boolean(o.receivableStatus)),[orders]);
  const openOrder = orders.find(o=>o.id===openOrderId) ?? null;
  const orderEvents = useMemo(()=>getSignaOrderTimelineEvents(events,openOrderId),[events,openOrderId]);
  const sortBy=(key:SortKey)=>setSort(current=>current.key===key?{key,dir:current.dir==="asc"?"desc":"asc"}:{key,dir:key==="orderedAt"||key==="totalAmount"?"desc":"asc"});
  const ariaSort=(key:SortKey)=>sort.key===key?(sort.dir==="asc"?"ascending":"descending"):"none";
  // A column that is empty on every row only adds noise; it comes back as soon as one order has it.
  const hasEndCustomer = orders.some(o=>Boolean(o.endCustomerName));
  const columns:Array<[string,SortKey|null,boolean?]>=[["Pedido","code"],["Data","orderedAt"],...(hasEndCustomer?[["Cliente atendido","endCustomerName"] as [string,SortKey]]:[]),["Faturar para",null],["Quilos",null,true],["Valor","totalAmount",true],["Situação","status"]];
  // Títulos em ordem de urgência: vencidos e os que vencem primeiro no topo, pagos por último.
  const titles = useMemo(()=>[...receivableOrders].sort((a,b)=>Number(a.receivableStatus==="PAID")-Number(b.receivableStatus==="PAID")||(a.receivableStatus==="PAID"?String(b.dueDate??"").localeCompare(String(a.dueDate??"")):String(a.dueDate??"").localeCompare(String(b.dueDate??"")))),[receivableOrders]);
  const pay = useMemo(()=>today?paymentSummary(orders,today):null,[orders,today]);
  const volume = useMemo(()=>orders.filter(o=>o.status!=="CANCELLED").map(o=>({day:brDay(o.orderedAt),kg:Number(o.volumeKg||0)})),[orders]);
  const pace = useMemo(()=>today?purchasePace(volume,today):null,[volume,today]);
  const estimate = useMemo(()=>today?nextOrderEstimate(volume,today):null,[volume,today]);
  const delivery = useMemo(()=>deliverySpeed(orders),[orders]);
  const active = orders.filter(o=>!["DELIVERED","CANCELLED"].includes(o.status));
  const live = orders.filter(o=>o.status!=="CANCELLED");
  const overdueTitles = titles.filter(o=>o.receivableStatus!=="PAID"&&today&&o.dueDate&&o.dueDate.slice(0,10)<today);
  const todo = titles.filter(o=>o.receivableStatus!=="PAID").slice(0,5);
  const newOrder = ()=>window.dispatchEvent(new Event("bbos:partner-order:new"));
  const next = nextSignaPage(page);
  const nextCard = next ? <SapNext href={`#${next.id}`} label={next.label} why={next.question}/> : null;
  const dueLabel = (o:SignaOrderSummary)=>{
    const d=today?paymentDelay(o,today):null;
    if(!d)return <span className="text-[#6a6d70]">{paymentLabel(o.receivableStatus)}</span>;
    if(d.kind==="overdue")return <span className="inline-flex items-center gap-1 font-bold text-[#bb0000]"><AlertCircle size={14} aria-hidden/>Vencido há {d.days} dia{d.days>1?"s":""}</span>;
    if(d.kind==="due-today")return <span className="inline-flex items-center gap-1 text-[#e9730c]"><Clock3 size={14} aria-hidden/>Vence hoje</span>;
    if(d.kind==="open")return <span className="inline-flex items-center gap-1 text-[#1d1d1b]"><Clock3 size={14} aria-hidden/>Vence em {d.days} dia{d.days>1?"s":""}</span>;
    if(d.kind==="late-paid")return <span className="inline-flex items-center gap-1 text-[#107e3e]"><CheckCircle2 size={14} aria-hidden/>Pago · {d.days} dia{d.days>1?"s":""} depois</span>;
    return <span className="inline-flex items-center gap-1 text-[#107e3e]"><CheckCircle2 size={14} aria-hidden/>Pago em dia</span>;
  };
  const day = (value?:string|null)=>value?new Date(value).toLocaleDateString("pt-BR",{timeZone:"UTC"}):"—";
  return (
    <section id="inicio" className="relative space-y-4 text-[14px] text-[#1d1d1b] [&_h1]:font-display" aria-label="Painel comercial">
      <SignaShellBar partnerName={partnerName} orders={orders} events={events} stages={stages} onOpenOrder={setOpenOrderId} onLogout={onLogout} onToggleMenu={()=>setMenuOpen(v=>!v)} menuOpen={menuOpen}/>
      <PortalToaster/>
      <aside id="signa-portal-nav" className={`${menuOpen?"block":"hidden"} fixed inset-x-3 top-16 z-40 rounded-[4px] border border-[#d9d9d9] bg-white py-2 text-[#1d1d1b] shadow-xl lg:inset-x-auto lg:shadow-none lg:fixed lg:bottom-0 lg:left-0 lg:top-14 lg:z-30 lg:block lg:w-52 lg:rounded-none lg:border-y-0 lg:border-l-0`}>
        <nav aria-label="Páginas do portal">
          {menu.map(({label,href,icon:Icon},index)=>{
            const current=page===href.slice(1);
            return <a key={label} href={href} aria-current={current?"page":undefined} onClick={()=>setMenuOpen(false)} className={`flex h-10 items-center gap-3 border-l-[3px] px-4 text-[14px] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#0a6ed1] ${current?"border-[#0a6ed1] bg-[#ebf5fe] font-bold text-[#0a6ed1]":"border-transparent hover:bg-[#f5f5f5]"}`}><Icon size={16} aria-hidden/>{label}<span className="ml-auto text-[11px] tabular-nums text-[#6a6d70]">{index+1}</span></a>;
          })}
        </nav>
        <p className="mx-4 mt-3 border-t border-[#d9d9d9] pt-3 text-[11px] leading-snug text-[#6a6d70]">As páginas seguem uma ordem: do que fazer hoje até o que pedir a seguir.</p>
        <div className="mx-4 mt-4 border-t border-[#d9d9d9] pt-3">
          {isSigna
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src="/brand/partners/signa-coffee-logo.svg" alt="Signa Coffee" className="h-7 w-auto"/>
            : <p className="text-sm font-semibold">{partnerName}</p>}
          <p className="mt-1 text-[11px] text-[#6a6d70]">Parceiro Bispo Coffees</p>
        </div>
      </aside>

      {page==="inicio"&&<>
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[#d9d9d9] pb-3 pt-1">
          <div className="flex min-w-0 items-center gap-3">
            {isSigna
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src="/brand/partners/signa-coffee-mark.svg" alt="" aria-hidden="true" className="size-11 shrink-0"/>
              : <BispoSeal className="size-11 shrink-0 text-[#0A0A0A]"/>}
            <div className="min-w-0">
              <p className="text-xs text-[#6b6b66]">{hello}! Este é o seu painel de pedidos.</p>
              <h1 className="truncate text-2xl font-semibold tracking-tight text-[#0A0A0A]">{partnerName}</h1>
            </div>
          </div>
          <SapButton icon={Plus} onClick={newOrder}>Novo pedido</SapButton>
        </div>
        {isSigna && <SignaMobileNotifications />}
        {overdueTitles.length>0&&<SapAlert action={overdueTitles[0]!.pixAvailable?<SignaPixButton orderId={overdueTitles[0]!.id} orderCode={overdueTitles[0]!.code}/>:<a href="#pagamentos-signa" className="font-bold text-[#0a6ed1]">Ver pagamento</a>}>
          <AlertCircle size={15} aria-hidden className="text-[#bb0000]"/>
          <span><b>{overdueTitles[0]!.code}</b> venceu em {day(overdueTitles[0]!.dueDate)} · {overdueTitles[0]!.openAmount!=null?currency.format(Number(overdueTitles[0]!.openAmount)):"—"}{overdueTitles.length>1?` · e mais ${overdueTitles.length-1} vencido${overdueTitles.length>2?"s":""}`:""}</span>
        </SapAlert>}
        <p className="text-[12px] font-bold uppercase tracking-[.08em] text-[#6a6d70]">Sua semana em 4 respostas</p>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <SapTile href="#pedidos-signa" title="Algum pedido parado?" sub="pedidos em andamento" foot="ver etapas em Pedidos">
            {active.length===0
              ? <><SapRadial pct={live.length?100:0} color={SAP.green}/><div><SapBig value="Não"/><p className="mt-1 text-[12px] text-[#6a6d70]">{live.length?"todos foram entregues":"nenhum pedido ainda"}</p></div></>
              : <div><SapBig value={String(active.length)} unit={active.length===1?"pedido":"pedidos"}/><p className="mt-1 text-[12px] text-[#6a6d70]">em andamento agora</p></div>}
          </SapTile>
          <SapTile href="#pagamentos-signa" title="Quanto devo?" sub="títulos em aberto" foot="detalhe em Pagamentos">
            {pay?.paidPct!=null&&<SapRadial pct={pay.paidPct}/>}
            <div><SapBig value={pay?numberPt(pay.open):"—"} unit="R$"/><p className="mt-1 text-[12px] text-[#6a6d70]">{pay?.paidPct!=null?`${pay.paidPct}% do que comprou já está pago`:"sem títulos ainda"}</p></div>
          </SapTile>
          <SapTile href="#relatorios-signa" title="Estou comprando mais?" sub="kg por semana, últimas 3 semanas" foot="tendência em Relatórios">
            <div><SapBig value={pace?numberPt(pace.recentWeeklyKg):"—"} unit={pace?"kg / semana":undefined}/><p className="mt-1 text-[12px] text-[#6a6d70]">{pace?`antes: ${numberPt(pace.previousWeeklyKg)} kg / semana`:"precisa de 4 semanas de compras"}</p></div>
          </SapTile>
          <SapTile href="#catalogo-signa" title="Quando pedir de novo?" sub="estimativa pelo seu ritmo" foot="ver no Catálogo">
            <div><SapBig value={estimate?shortDay(estimate.day):"—"}/><p className="mt-1 text-[12px] text-[#6a6d70]">{!estimate?"precisa de 4 semanas de compras":estimate.daysFromToday>0?`daqui a ${estimate.daysFromToday} dia${estimate.daysFromToday>1?"s":""}`:estimate.daysFromToday===0?"hoje":`passou há ${-estimate.daysFromToday} dia${estimate.daysFromToday<-1?"s":""}`}</p></div>
          </SapTile>
        </div>
        <SapCard title="Para fazer" count={todo.length}>
          {todo.length===0?<p className="px-3 py-3 text-[13px] text-[#6a6d70]">Nada pendente. Nenhum título em aberto.</p>:
          <ul>{todo.map(o=>{const d=today?paymentDelay(o,today):null;const color=d?.kind==="overdue"?SAP.red:d?.kind==="due-today"?SAP.orange:SAP.gray;return <li key={o.id} className="border-b border-[#eeeeee] last:border-0">
            <a href="#pagamentos-signa" className="flex items-center gap-3 px-3 py-2 hover:bg-[#f5f5f5]">
              <span aria-hidden className="size-2 shrink-0 rounded-full" style={{background:color}}/>
              <span className="min-w-0 flex-1"><span className="block text-[13px] font-bold">Pagar {o.code}</span><span className="block text-[12px] text-[#6a6d70]">{d?.kind==="overdue"?`venceu em ${day(o.dueDate)}`:d?.kind==="due-today"?"vence hoje":`vence em ${day(o.dueDate)}`} · {o.openAmount!=null?currency.format(Number(o.openAmount)):"—"}</span></span>
              <ChevronRight size={15} aria-hidden className="text-[#89919a]"/>
            </a></li>;})}</ul>}
        </SapCard>
      </>}

      {page==="pedidos-signa"&&<div id="pedidos-signa" className="space-y-4">
        <SapPageHeader title="Pedidos" sub="Onde cada pedido está agora" actions={<SapButton icon={Plus} onClick={newOrder}>Novo pedido</SapButton>}/>
        <SapCard title="Etapas" sub="toque numa etapa para filtrar a tabela" actions={filter!=="Todos"&&<button type="button" onClick={()=>setFilter("Todos")} className="text-[13px] font-bold text-[#0a6ed1]">Ver todos ({orders.length})</button>}>
          <div className="overflow-x-auto px-3 py-4" id="pedidos-em-andamento">
            <div role="group" aria-label="Etapas dos pedidos" className="flex min-w-[760px] items-start">
              {PIPELINE.filter(stage=>stage.label!=="Cancelado").map((stage,i,list)=>{
                const n=orders.filter(o=>stage.match(o.status)).length;
                const selected=filter===stage.label;
                return <Fragment key={stage.label}>
                  <button type="button" aria-pressed={selected} onClick={()=>{setFilter(selected?"Todos":stage.label);setShowAllOrders(false);}} className="flex w-[84px] shrink-0 flex-col items-center rounded-[4px] py-1 text-center hover:bg-[#f5f5f5]">
                    <span className={`grid size-[38px] place-items-center rounded-full border-2 text-[14px] font-bold tabular-nums ${selected?"border-[#0a6ed1] bg-[#ebf5fe] text-[#0a6ed1]":n?"border-[#1d1d1b] bg-white text-[#1d1d1b]":"border-[#d9d9d9] bg-white text-[#89919a]"}`}>{n}</span>
                    <span className={`mt-1 text-[12px] leading-tight ${n||selected?"font-bold text-[#1d1d1b]":"text-[#6a6d70]"}`}>{stage.label}</span>
                  </button>
                  {i<list.length-1&&<span aria-hidden className="mt-[22px] h-px flex-1 bg-[#bfbfbf]"/>}
                </Fragment>;
              })}
            </div>
          </div>
        </SapCard>
        {delivery&&delivery.total>=3&&<SapInsight><b>Entrega:</b> {delivery.fast} de {delivery.total} pedidos com previsão saíram no mesmo dia ou no dia seguinte.{delivery.exceptions.length>0&&delivery.exceptions.length<=3?` Exceções: ${delivery.exceptions.map(e=>`${e.code} (${e.days} dias)`).join(", ")}.`:""}</SapInsight>}
        <SapCard title={filter==="Todos"?"Todos os pedidos":filter} count={filtered.length} actions={<label className="flex h-[30px] items-center gap-2 rounded-[4px] border border-[#89919a] bg-white px-2 text-[13px]"><Search size={14} aria-hidden className="text-[#6a6d70]"/><span className="sr-only">Filtrar pedidos</span><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Buscar pedido ou cliente" className="w-44 bg-transparent outline-none sm:w-56"/></label>}>
          <ul className="divide-y divide-[#eeeeee] lg:hidden">
            {visibleOrders.map(o=><li key={o.id}>
              <button type="button" onClick={()=>setOpenOrderId(o.id)} className="grid w-full grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 px-3 py-2.5 text-left">
                <span className="font-bold text-[#0a6ed1]">{o.code}</span><span className="tabular-nums font-bold">{currency.format(Number(o.totalAmount))}</span>
                <span className="truncate text-[12px] text-[#6a6d70]">{o.endCustomerName||o.billingRecipientName||o.customerName} · {new Date(o.orderedAt).toLocaleDateString("pt-BR")}</span><span className="text-[12px] text-[#1d1d1b]">{stages[o.status]||o.status}</span>
              </button>
            </li>)}
          </ul>
          <div className="hidden max-h-[36rem] overflow-auto lg:block">
            <table className="w-full min-w-[760px] border-collapse text-left text-[13px]">
              <thead className="sticky top-0 z-10 bg-[#f7f7f7] text-[#6a6d70]">
                <tr className="border-b border-[#d9d9d9]">{columns.map(([label,key,right])=><th key={label} scope="col" aria-sort={key?ariaSort(key):undefined} className={`${sapTh} ${right?"text-right":""}`}>
                  {key?<button type="button" onClick={()=>sortBy(key)} className="inline-flex items-center gap-1 hover:text-[#1d1d1b]">{label}<span aria-hidden className="text-[10px]">{sort.key===key?(sort.dir==="asc"?"▲":"▼"):"↕"}</span></button>:label}
                </th>)}<th className="w-8"/></tr>
              </thead>
              <tbody>
                {visibleOrders.map(o=><tr key={o.id} onClick={()=>setOpenOrderId(o.id)} className="cursor-pointer border-b border-[#e5e5e5] hover:bg-[#f5f5f5]">
                  <td className={sapTd}><button type="button" onClick={e=>{e.stopPropagation();setOpenOrderId(o.id);}} className="font-bold text-[#0a6ed1] hover:underline">{o.code}</button></td>
                  <td className={`${sapTd} tabular-nums text-[#6a6d70]`}>{new Date(o.orderedAt).toLocaleDateString("pt-BR")}</td>
                  {hasEndCustomer&&<td className={sapTd}>{o.endCustomerName||<span className="text-[#89919a]">Não informado</span>}</td>}
                  <td className={sapTd}>{o.billingRecipientName||o.customerName}</td>
                  <td className={`${sapTd} text-right tabular-nums`}>{o.volumeKg!=null?kgLabel(Number(o.volumeKg)):"—"}</td>
                  <td className={`${sapTd} text-right tabular-nums`}>{currency.format(Number(o.totalAmount))}</td>
                  <td className={sapTd}><StatusDot status={o.status}/>{stages[o.status]||o.status}{o.expectedDeliveryDate && o.status!=="DELIVERED" && <span className="mt-0.5 block text-[12px] text-[#6a6d70]">Previsão: {new Date(o.expectedDeliveryDate).toLocaleDateString("pt-BR", { timeZone: "UTC" })}</span>}</td>
                  <td className="w-8 pr-2 text-[#89919a]"><ChevronRight size={15} aria-hidden/></td>
                </tr>)}
              </tbody>
            </table>
          </div>
          {!filtered.length&&<p className="p-6 text-center text-[13px] text-[#6a6d70]">Nenhum pedido nesta etapa. <button type="button" className="font-bold text-[#0a6ed1]" onClick={()=>{setFilter("Todos");setSearch("");}}>Ver todos</button></p>}
          {filtered.length>visibleOrders.length&&<div className="border-t border-[#d9d9d9] p-2 text-center"><button type="button" onClick={()=>setShowAllOrders(true)} className="h-8 rounded-[4px] px-4 text-[13px] font-bold text-[#0a6ed1] hover:bg-[#ebf5fe]">Ver todos os {filtered.length} pedidos</button></div>}
        </SapCard>
      </div>}

      {page==="pedidos-signa"&&<SignaFiscalHistory/>}

      {page==="pagamentos-signa"&&<section id="pagamentos-signa" aria-labelledby="pagamentos-title" className="space-y-4">
        <SapPageHeader title="Pagamentos" sub="O que falta pagar e como você paga"/>
        <h2 id="pagamentos-title" className="sr-only">Pagamentos</h2>
        {receivableOrders.length===0 ? <p role="status" className="rounded-[4px] border border-[#d9d9d9] bg-white px-3 py-3 text-[13px] text-[#6a6d70]">Nenhum título vinculado aos seus pedidos ainda. Isso não significa que algum pagamento tenha sido realizado.</p> :
        <>
        {pay&&<div className="grid gap-3 lg:grid-cols-3">
          <SapCard title="Em aberto por prazo">
            <div className="space-y-2 px-3 py-3">
              {([["Vencido",pay.overdue,SAP.red],["Vence hoje",pay.dueToday,SAP.orange],["A vencer",pay.upcoming,SAP.gray]] as const).map(([label,value,color])=><div key={label} className="grid grid-cols-[84px_1fr_92px] items-center gap-2 text-[12px]">
                <span className="text-[#6a6d70]">{label}</span>
                <span className="h-[10px] bg-[#f2f2f2]"><span className="block h-full" style={{width:`${pay.open>0?value/pay.open*100:0}%`,background:color}}/></span>
                <span className={`text-right tabular-nums ${label==="Vencido"&&value>0?"font-bold text-[#bb0000]":""}`}>{brl0(value)}</span>
              </div>)}
            </div>
          </SapCard>
          <SapCard title="Já pago" sub="sobre tudo o que comprou">
            <div className="flex items-center gap-3 px-3 py-3">{pay.paidPct!=null&&<SapRadial pct={pay.paidPct}/>}<div><SapBig value={numberPt(pay.paid)} unit="R$"/><p className="text-[12px] text-[#6a6d70]">{pay.settled} título{pay.settled===1?"":"s"} quitado{pay.settled===1?"":"s"}</p></div></div>
          </SapCard>
          <SapCard title="Pontualidade" sub="títulos quitados">
            <div className="px-3 py-3">
              {pay.settled>0?<>
                <div className="flex h-[22px] gap-[2px] text-[11px] font-bold text-white">
                  {pay.onTime>0&&<div className="grid min-w-0 place-items-center overflow-hidden bg-[#107e3e]" style={{width:`${pay.onTime/pay.settled*100}%`}}>{pay.onTime} em dia</div>}
                  {pay.late>0&&<div className="grid min-w-0 place-items-center overflow-hidden bg-[#e9730c]" style={{width:`${pay.late/pay.settled*100}%`}}>{pay.late} com atraso</div>}
                </div>
                <p className="mt-2 text-[12px] text-[#6a6d70]">{pay.late?`atrasos de até ${pay.maxLateDays} dia${pay.maxLateDays>1?"s":""}`:"todos pagos até o vencimento"}</p>
              </>:<p className="text-[12px] text-[#6a6d70]">Nenhum título quitado ainda.</p>}
            </div>
          </SapCard>
        </div>}
        {pay?.lateAllOnWeekend&&<SapInsight><b>Dica:</b> todos os atrasos foram de pedidos feitos em sábado ou domingo. Pagar pelo Pix no dia do pedido mantém a conta em dia sem depender do expediente.</SapInsight>}
        <SapCard title="Títulos" count={titles.length}>
          <div className="overflow-x-auto">
            <table aria-label="Títulos" className="w-full min-w-[760px] border-collapse text-left text-[13px]">
              <thead className="bg-[#f7f7f7] text-[#6a6d70]"><tr className="border-b border-[#d9d9d9]">{["Pedido","Vencimento","Saldo","Pago em","Situação","Documentos"].map(h=><th key={h} className={`${sapTh} ${h==="Saldo"?"text-right":""}`}>{h}</th>)}</tr></thead>
              <tbody>{titles.map(o=><tr key={o.id} className={`border-b border-[#e5e5e5] hover:bg-[#f5f5f5] ${today&&o.receivableStatus!=="PAID"&&o.dueDate&&o.dueDate.slice(0,10)<today?"shadow-[inset_3px_0_0_#bb0000]":""}`}>
                <td className={sapTd}><button type="button" onClick={()=>setOpenOrderId(o.id)} className="font-bold text-[#0a6ed1] hover:underline">{o.code}</button></td>
                <td className={`${sapTd} tabular-nums text-[#6a6d70]`}>{day(o.dueDate)}</td>
                <td className={`${sapTd} text-right tabular-nums`}>{o.openAmount!=null?currency.format(Number(o.openAmount)):"—"}</td>
                <td className={`${sapTd} tabular-nums text-[#6a6d70]`}>{o.receivableStatus==="PAID"&&o.paymentDate?day(o.paymentDate):"—"}</td>
                <td className={sapTd}>{dueLabel(o)}</td>
                <td className={sapTd}><span className="flex items-center gap-3">
                  {o.billingAvailable&&<a href={`/api/partner-portal/orders/${o.id}/billing/pdf`} target="_blank" rel="noreferrer" className="text-[#0a6ed1] hover:underline">Cobrança</a>}
                  {o.pixAvailable&&o.receivableStatus!=="PAID"&&<SignaPixButton orderId={o.id} orderCode={o.code}/>}
                </span></td>
              </tr>)}</tbody>
            </table>
          </div>
        </SapCard>
        </>}
        <p className="text-[11px] text-[#6a6d70]">Consulta dos títulos do contas a receber da Bispo; não substitui extrato bancário ou conciliação do financeiro da Bispo.</p>
      </section>}

      {page==="clientes-signa"&&<SignaCustomerHistory today={today}/>}
      {(page==="relatorios-signa"||page==="mapa-signa")&&<SignaReports view={page}/>}
      {page==="catalogo-signa"&&<div id="catalogo-signa-topo" className="space-y-4">
        <SapPageHeader title="Catálogo" sub="O que pedir a seguir" actions={<SapButton icon={Plus} onClick={newOrder}>Novo pedido</SapButton>}/>
        <SapCard title="Próximo pedido" sub={estimate?`estimativa pelo seu ritmo recente (${numberPt(estimate.weeklyKg)} kg por semana)`:"estimativa pelo seu ritmo de compra"}>
          <div className="flex flex-wrap items-center gap-3 px-3 py-3">
            {estimate?<p className="text-[13px]">Pelo seu ritmo, o último pedido dura até <b>{shortDay(estimate.day)}</b>{estimate.daysFromToday>0?` (daqui a ${estimate.daysFromToday} dia${estimate.daysFromToday>1?"s":""})`:estimate.daysFromToday===0?" (hoje)":` (passou há ${-estimate.daysFromToday} dia${estimate.daysFromToday<-1?"s":""})`}. Para não faltar café, peça cerca de <b>{numberPt(estimate.weeklyKg)} kg por semana</b> de reposição.</p>
              :<p className="text-[13px] text-[#6a6d70]">Com 4 semanas de compras, aparece aqui a data estimada para o próximo pedido.</p>}
            <span className="ml-auto"><SapButton icon={Plus} onClick={newOrder}>Fazer pedido</SapButton></span>
          </div>
        </SapCard>
      </div>}

      {nextCard&&!["inicio","pedidos-signa","pagamentos-signa"].includes(page)?null:nextCard}
      {openOrder&&<SignaOrderPanel order={openOrder} stageLabel={stages[openOrder.status]||openOrder.status} events={orderEvents} onClose={()=>setOpenOrderId(null)}/>}
    </section>
  );
}
function StatusDot({status}:{status:string}){
  const tone=["DELIVERED","SIGNA_PACKED","SIGNA_READY_INVOICE"].includes(status)?"bg-[#25734c]":["INVOICED","SHIPPED","SIGNA_PRODUCING"].includes(status)?"bg-[#4f7fb0]":status==="CANCELLED"?"bg-[#b0473a]":["DRAFT","AWAITING_ACCEPTANCE"].includes(status)?"bg-[#c8792f]":"bg-[#8a8a84]";
  return <span aria-hidden className={`mr-2 inline-block size-2 rounded-full align-middle ${tone}`}/>;
}

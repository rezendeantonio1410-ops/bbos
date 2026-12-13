"use client";
import { useCallback, useEffect, useState } from "react";

const stages = [["ATTRACT","Atrair"],["CONNECT","Conectar"],["UNDERSTAND","Compreender"],["DELIGHT","Encantar"],["WIN","Conquistar"],["CONVERT","Converter"],["RETAIN","Fidelizar"]] as const;
const interests = [["home","Consumo pessoal"],["workplace","Empresa"],["hospitality","Cafeteria ou restaurante"],["white_label","White Label"],["resale","Revenda"],["green_coffee","Café verde"],["international","Negócios internacionais"],["education","Conhecimento"],["other","Outros"]] as const;
type Stage = typeof stages[number][0];
type Person = { id:string; displayName:string|null; stage:Stage; interests:{interest:string}[] };
type Funnel = {total:number; stages:{stage:Stage;count:number}[]; updatedAt:string};
async function api<T>(path:string, options?:RequestInit):Promise<T>{
  const response=await fetch("/api/bisu/people"+path,{...options,credentials:"include",cache:"no-store"});
  if(!response.ok) throw new Error(response.status===404?"BISU ainda não habilitada.":response.status===401||response.status===403?"Acesso não autorizado.":"Não foi possível concluir a operação.");
  return response.json() as Promise<T>;
}
export default function BisuPage(){
  const [funnel,setFunnel]=useState<Funnel|null>(null);
  const [people,setPeople]=useState<Person[]>([]);
  const [selected,setSelected]=useState<Stage|null>(null);
  const [name,setName]=useState("");
  const [more,setMore]=useState(false);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const load=useCallback(async()=>{
    const [f,p]=await Promise.all([api<Funnel>("/funnel"),api<Person[]>(selected?"?stage="+selected:"")]);
    setFunnel(f);setPeople(p);setMore(p.length===100);
  },[selected]);
  useEffect(()=>{load().catch((e:Error)=>setError(e.message));},[load]);
  async function nextPage(){
    const last=people[people.length-1]; if(!last||busy)return;
    setBusy(true);setError("");
    try{const p=await api<Person[]>("?"+(selected?"stage="+selected+"&":"")+"cursor="+encodeURIComponent(last.id));setPeople(old=>[...old,...p.filter(row=>!old.some(x=>x.id===row.id))]);setMore(p.length===100);}catch(e){setError(e instanceof Error?e.message:"Falha na consulta.");}finally{setBusy(false);}
  }
  async function mutate(path:string,method:string,body:object){
    setBusy(true);setError("");
    try{await api(path,{method,headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});setName("");await load();}
    catch(e){setError(e instanceof Error?e.message:"Falha na operação.");}
    finally{setBusy(false);}
  }
  return <main className="mx-auto max-w-6xl space-y-6 p-6">
    <header><p className="text-sm">BISU · Human 360</p><h1 className="text-3xl font-semibold">Central de relacionamento</h1><p>Pessoas no centro. Tecnologia nos bastidores.</p></header>
    {error&&<p role="alert">{error}</p>}
    {!funnel&&!error&&<p>Carregando relacionamentos…</p>}
    {funnel&&<>
      <section className="rounded-xl border p-5"><h2 className="text-xl font-semibold">Grande funil</h2><p>{funnel.total} pessoas cadastradas · posição atual, não taxa de conversão</p>
      {stages.map(([id,label])=>{const count=funnel.stages.find(s=>s.stage===id)?.count??0;return <button key={id} type="button" aria-pressed={selected===id} onClick={()=>setSelected(selected===id?null:id)} className="block w-full rounded-lg p-3 text-left hover:bg-neutral-100 hover:text-neutral-900"><span className="flex justify-between"><span>{label}</span><strong>{count}</strong></span><span className="mt-2 block h-3 rounded bg-neutral-200"><span className="block h-3 rounded bg-amber-800" style={{width:(funnel.total?100*count/funnel.total:0)+"%"}}/></span></button>;})}
      <p className="text-xs">Atualizado em {new Date(funnel.updatedAt).toLocaleString("pt-BR")}</p></section>
      <form className="flex flex-wrap gap-2" onSubmit={e=>{e.preventDefault();void mutate("","POST",{displayName:name});}}><input aria-label="Nome da pessoa" placeholder="Nome da pessoa" value={name} onChange={e=>setName(e.target.value)} maxLength={160} required className="rounded border p-2"/><button disabled={busy||!name.trim()} className="rounded bg-neutral-800 px-4 text-white">Adicionar pessoa</button></form>
      <section className="space-y-3"><h2 className="text-xl font-semibold">{selected?stages.find(s=>s[0]===selected)?.[1]:"Relacionamentos recentes"}</h2><p className="text-sm">Consulta por etapa, com paginação.</p>
      {people.filter(p=>!selected||p.stage===selected).map(p=><article key={p.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3"><div><strong>{p.displayName||"Pessoa sem nome"}</strong><p className="text-sm">{p.interests.map(i=>interests.find(x=>x[0]===i.interest)?.[1]??i.interest).join(", ")||"Interesse a compreender"}</p></div><select aria-label="Etapa do relacionamento" value={p.stage} disabled={busy} onChange={e=>void mutate("/"+encodeURIComponent(p.id)+"/stage","PATCH",{stage:e.target.value})} className="rounded border p-2">{stages.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select><details className="w-full"><summary>Gerenciar interesses</summary><div className="flex flex-wrap gap-2 p-2">{interests.map(([id,label])=><label key={id} className="rounded border p-2"><input type="checkbox" disabled={busy} checked={p.interests.some(i=>i.interest===id)} onChange={e=>void mutate("/"+encodeURIComponent(p.id)+"/interests","PATCH",{interests:e.target.checked?[...p.interests.map(i=>i.interest),id]:p.interests.filter(i=>i.interest!==id).map(i=>i.interest)})}/> {label}</label>)}</div></details></article>)}
      {!people.some(p=>!selected||p.stage===selected)&&<p>Nenhum relacionamento nesta lista.</p>}{more&&<button disabled={busy} onClick={()=>void nextPage()} className="rounded border p-2">Carregar mais</button>}</section>
    </>}
  </main>;
}

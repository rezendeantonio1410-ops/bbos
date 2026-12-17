import { BR_STATES, brMunicipalities, brStateUf, cityKey, findBrMunicipality, type BrMunicipality } from "@bbos/shared";
import { MUNICIPALITY_COORDS } from "./br-municipality-coords";

/**
 * Mapa da turma: transforma o que cada convidado digitou em "De onde você está
 * provando?" (ex.: "Londrina · PR", "maringa-pr", "Curitiba") numa cidade
 * oficial do IBGE com posição no mapa. O que não der para reconhecer fica na
 * lista "outros lugares", sem sumir.
 */

export type MapCity = { city: string; uf: string; count: number; lat: number; lng: number };
export type ClassMap = {
  people: number;
  cities: MapCity[];
  states: Array<{ uf: string; name: string; count: number }>;
  others: Array<{ label: string; count: number }>;
};

let coords: Map<string, [number, number]> | null = null;
function coordOf(ibgeCode: string): [number, number] | null {
  if (!coords) {
    coords = new Map();
    for (const item of MUNICIPALITY_COORDS.split("|")) {
      const at = item.indexOf(":");
      const [lat, lng] = item.slice(at + 1).split(",").map(Number);
      if (Number.isFinite(lat) && Number.isFinite(lng)) coords.set(item.slice(0, at), [lat!, lng!]);
    }
  }
  return coords.get(ibgeCode) ?? null;
}

let byName: Map<string, BrMunicipality[]> | null = null;
function municipalitiesNamed(key: string): BrMunicipality[] {
  if (!byName) {
    byName = new Map();
    for (const { uf } of BR_STATES)
      for (const m of brMunicipalities(uf)) {
        const k = cityKey(m.name);
        byName.set(k, [...(byName.get(k) ?? []), m]);
      }
  }
  return byName.get(key) ?? [];
}

/** Quando o nome existe em mais de um estado e a pessoa não disse qual, fica o mais perto de nós. */
const NEAR_FIRST = ["PR", "SP", "SC", "MS", "MG", "RS", "RJ", "GO", "DF", "ES", "MT"];

/** "Londrina · PR", "Londrina - PR", "Londrina/PR", "Londrina, Paraná", "Londrina PR" ou só "Londrina". */
export function locateCity(raw: string | null | undefined): BrMunicipality | null {
  const text = String(raw ?? "").replace(/\s+/g, " ").trim();
  if (!text) return null;
  const split = text.match(/^(.+?)\s*(?:[·•\-–—/,|(]|\s)\s*([A-Za-zÀ-ÿ ]{2,25}?)\)?\s*$/);
  if (split) {
    const uf = brStateUf(split[2]);
    if (uf) {
      const hit = findBrMunicipality(uf, split[1]);
      if (hit) return hit;
    }
  }
  const all = municipalitiesNamed(cityKey(text.replace(/[·•|]/g, " ").replace(/\s+/g, " ")));
  if (!all.length) return null;
  return [...all].sort((a, b) => rank(a.uf) - rank(b.uf))[0]!;
}
const rank = (uf: string) => { const i = NEAR_FIRST.indexOf(uf); return i < 0 ? 99 : i; };

export function classMap(entries: Array<string | null | undefined>): ClassMap {
  const cities = new Map<string, MapCity>();
  const states = new Map<string, number>();
  const others = new Map<string, { label: string; count: number }>();
  let people = 0;
  for (const raw of entries) {
    const label = String(raw ?? "").replace(/\s+/g, " ").trim();
    if (!label) continue;
    people += 1;
    const m = locateCity(label);
    const at = m ? coordOf(m.ibgeCode) : null;
    if (!m || !at) {
      const key = cityKey(label);
      const cur = others.get(key) ?? { label, count: 0 };
      others.set(key, { ...cur, count: cur.count + 1 });
      continue;
    }
    const cur = cities.get(m.ibgeCode) ?? { city: m.name, uf: m.uf, count: 0, lat: at[0], lng: at[1] };
    cities.set(m.ibgeCode, { ...cur, count: cur.count + 1 });
    states.set(m.uf, (states.get(m.uf) ?? 0) + 1);
  }
  const byCount = <T extends { count: number }>(a: T, b: T) => b.count - a.count;
  return {
    people,
    cities: [...cities.values()].sort((a, b) => byCount(a, b) || a.city.localeCompare(b.city, "pt-BR")),
    states: [...states.entries()].map(([uf, count]) => ({ uf, name: BR_STATES.find((s) => s.uf === uf)?.name ?? uf, count })).sort(byCount),
    others: [...others.values()].sort(byCount),
  };
}

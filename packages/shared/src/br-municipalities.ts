import { MUNICIPALITY_DATA } from "./br-municipalities-data.js";

/**
 * Estados e municípios oficiais (IBGE). A cidade de um cadastro sempre vem
 * desta lista: primeiro o estado, depois só as cidades daquele estado.
 */
export const BR_STATES: ReadonlyArray<{ uf: string; name: string }> = [
  { uf: "AC", name: "Acre" }, { uf: "AL", name: "Alagoas" }, { uf: "AP", name: "Amapá" }, { uf: "AM", name: "Amazonas" },
  { uf: "BA", name: "Bahia" }, { uf: "CE", name: "Ceará" }, { uf: "DF", name: "Distrito Federal" }, { uf: "ES", name: "Espírito Santo" },
  { uf: "GO", name: "Goiás" }, { uf: "MA", name: "Maranhão" }, { uf: "MT", name: "Mato Grosso" }, { uf: "MS", name: "Mato Grosso do Sul" },
  { uf: "MG", name: "Minas Gerais" }, { uf: "PA", name: "Pará" }, { uf: "PB", name: "Paraíba" }, { uf: "PR", name: "Paraná" },
  { uf: "PE", name: "Pernambuco" }, { uf: "PI", name: "Piauí" }, { uf: "RJ", name: "Rio de Janeiro" }, { uf: "RN", name: "Rio Grande do Norte" },
  { uf: "RS", name: "Rio Grande do Sul" }, { uf: "RO", name: "Rondônia" }, { uf: "RR", name: "Roraima" }, { uf: "SC", name: "Santa Catarina" },
  { uf: "SP", name: "São Paulo" }, { uf: "SE", name: "Sergipe" }, { uf: "TO", name: "Tocantins" },
];

export type BrMunicipality = { ibgeCode: string; name: string; uf: string };

const cache = new Map<string, BrMunicipality[]>();

/** Sigla do estado (aceita "pr", "Paraná", "PARANA"); null se não for um estado do Brasil. */
export function brStateUf(value: unknown): string | null {
  const text = String(value ?? "").trim();
  if (!text) return null;
  const upper = text.toUpperCase();
  if (MUNICIPALITY_DATA[upper]) return upper;
  const key = cityKey(text);
  return BR_STATES.find((s) => cityKey(s.name) === key)?.uf ?? null;
}

/** Cidades do estado, em ordem alfabética. */
export function brMunicipalities(uf: string): BrMunicipality[] {
  const code = brStateUf(uf);
  if (!code) return [];
  const hit = cache.get(code);
  if (hit) return hit;
  const list = (MUNICIPALITY_DATA[code] ?? "").split("|").filter(Boolean).map((item) => {
    const at = item.indexOf(":");
    return { ibgeCode: item.slice(0, at), name: item.slice(at + 1), uf: code };
  });
  cache.set(code, list);
  return list;
}

/** Chave para comparar nomes: sem acento, minúsculas, espaços e apóstrofos uniformes. */
export function cityKey(value: unknown) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[’`´]/g, "'")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** Município oficial com esse nome no estado (ignora acento e maiúsculas); null se não existir. */
export function findBrMunicipality(uf: unknown, city: unknown): BrMunicipality | null {
  const code = brStateUf(uf);
  const key = cityKey(city);
  if (!code || !key) return null;
  return brMunicipalities(code).find((m) => cityKey(m.name) === key) ?? null;
}

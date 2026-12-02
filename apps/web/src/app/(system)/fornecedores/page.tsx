"use client";

import { isValidCnpj, normalizeTaxId } from "@bbos/shared";
import { formatCnpj as formatCnpjInput } from "@/lib/signa-end-customer-form";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Pencil, Plus, Search, X } from "lucide-react";
import { getApiBaseUrl } from "@/lib/api-url";
import { brazilianCepDigits, formatBrazilianCep, lookupBrazilianCep } from "@/lib/brazil-address";
import { useBrazilianCepAutofill } from "@/lib/use-brazilian-cep-autofill";
import { useCnpjRegistryAutofill } from "@/lib/use-cnpj-registry-autofill";
import { CnpjRegistryPanel, CnpjSearchButton } from "@/components/cnpj-registry-panel";
import { supplierStats, type SupplierPurchase } from "@/lib/supplier-stats";

const API = `${getApiBaseUrl()}/green-coffee-purchases`;
const input =
  "w-full rounded-xl border bg-stone-50 px-3 py-2.5 text-sm outline-none focus:border-forest-700";
const states = [
  "AC",
  "AL",
  "AP",
  "AM",
  "BA",
  "CE",
  "DF",
  "ES",
  "GO",
  "MA",
  "MT",
  "MS",
  "MG",
  "PA",
  "PB",
  "PR",
  "PE",
  "PI",
  "RJ",
  "RN",
  "RS",
  "RO",
  "RR",
  "SC",
  "SP",
  "SE",
  "TO",
];
const stateNames: Record<string, string> = {
  PR: "Paraná",
  AC: "Acre",
  AL: "Alagoas",
  AP: "Amapá",
  AM: "Amazonas",
  CE: "Ceará",
  DF: "Distrito Federal",
  MA: "Maranhão",
  MT: "Mato Grosso",
  MS: "Mato Grosso do Sul",
  PA: "Pará",
  PB: "Paraíba",
  PE: "Pernambuco",
  PI: "Piauí",
  RN: "Rio Grande do Norte",
  RS: "Rio Grande do Sul",
  RR: "Roraima",
  SC: "Santa Catarina",
  SE: "Sergipe",
  TO: "Tocantins",
  SP: "São Paulo",
  MG: "Minas Gerais",
  ES: "Espírito Santo",
  BA: "Bahia",
  RJ: "Rio de Janeiro",
  RO: "Rondônia",
  GO: "Goiás",
};
const types = [
  ["RURAL_PERSON", "Produtor Rural"],
  ["COMPANY", "Empresa"],
  ["COOPERATIVE", "Cooperativa"],
  ["ASSOCIATION", "Associação"],
  ["EXPORTER", "Exportador"],
  ["OTHER", "Outro"],
];
type Region = { id: string; state: string; name: string };
type Municipality = {
  ibgeCode: string;
  name: string;
  state: string;
  stateIbgeCode?: string;
};
type Species = {
  id: string;
  code: string;
  name: string;
  varieties: { id: string; name: string }[];
};
type Unit = {
  id: string;
  name: string;
  originType: "FARM" | "COOPERATIVE_UNIT" | "ORIGIN_UNIT";
  state: string;
  municipality?: string | null;
  ibgeCityCode?: string | null;
  postalCode?: string | null;
  district?: string | null;
  address?: string | null;
  addressComplement?: string | null;
  active: boolean;
  coffeeRegion?: Region | null;
  productions?: {
    species: Species;
    cultivar?: { name: string } | null;
    harvest?: string | null;
  }[];
};
const originTypeText: Record<Unit["originType"], string> = {
  FARM: "Fazenda / propriedade",
  COOPERATIVE_UNIT: "Unidade da cooperativa",
  ORIGIN_UNIT: "Unidade de origem / recebimento",
};
const originVocabulary = (supplierType: string) => {
  if (supplierType === "COOPERATIVE") return {
    action: "Unidades e origens",
    empty: "Nenhuma unidade ou origem vinculada à cooperativa.",
    title: "Nova unidade ou origem da cooperativa",
    name: "Nome da unidade ou propriedade",
    saved: "Unidade/origem da cooperativa cadastrada.",
  };
  if (supplierType === "RURAL_PERSON") return {
    action: "Fazendas",
    empty: "Nenhuma fazenda ou propriedade cadastrada.",
    title: "Nova fazenda ou propriedade",
    name: "Nome da fazenda ou propriedade",
    saved: "Fazenda/propriedade cadastrada.",
  };
  return {
    action: "Unidades e origens",
    empty: "Nenhuma unidade ou origem cadastrada.",
    title: "Nova unidade ou origem",
    name: "Nome da unidade ou origem",
    saved: "Unidade/origem cadastrada.",
  };
};
type Supplier = {
  id: string;
  name: string;
  tradeName?: string | null;
  legalName?: string | null;
  taxId?: string | null;
  supplierType: string;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  postalCode?: string | null;
  district?: string | null;
  address?: string | null;
  addressComplement?: string | null;
  ibgeCityCode?: string | null;
  taxIdVerificationStatus?: VerificationStatus;
  taxIdVerifiedAt?: string | null;
  stateRegistration?: string | null;
  stateRegistrationType?: "NUMBER" | "EXEMPT" | "NON_TAXPAYER";
  stateRegistrationVerificationStatus?: VerificationStatus;
  stateRegistrationVerifiedAt?: string | null;
  active: boolean;
  originUnits: Unit[];
};
type SupplierContact = {
  id: string;
  name: string;
  role?: string | null;
  whatsapp?: string | null;
  email?: string | null;
  isPrimary: boolean;
  canConfirmBusiness: boolean;
  active: boolean;
};
type VerificationStatus =
  | "VERIFIED_ACTIVE"
  | "VERIFIED_INACTIVE"
  | "INVALID"
  | "NOT_VERIFIED"
  | "SERVICE_UNAVAILABLE";
const verificationText: Record<VerificationStatus, string> = {
  VERIFIED_ACTIVE: "✅ Ativo",
  VERIFIED_INACTIVE: "❌ Inativo",
  INVALID: "❌ Inválido",
  NOT_VERIFIED: "⚠ Não verificado",
  SERVICE_UNAVAILABLE: "⚠ Serviço indisponível",
};
const digitsOnly = (value: string) => value.replace(/\D/g, "");
const validCpf = (value: string) => {
  const digits = digitsOnly(value);
  if (digits.length !== 11 || /^(\d)\1+$/.test(digits)) return false;
  const check = (length: number) => {
    const sum = Array.from(
      { length },
      (_, index) => Number(digits[index]) * (length + 1 - index),
    ).reduce((total, item) => total + item, 0);
    const remainder = (sum * 10) % 11;
    return remainder === 10 ? 0 : remainder;
  };
  return check(9) === Number(digits[9]) && check(10) === Number(digits[10]);
};
const formatTaxId = (value: string) => {
  // Letters mean the new alphanumeric CNPJ (Receita, from July 2026).
  if (/[a-z]/i.test(value)) return formatCnpjInput(value);
  const digits = digitsOnly(value).slice(0, 14);
  if (digits.length <= 11)
    return digits
      .replace(/(\d{3})(\d)/, "$1.$2")
      .replace(/(\d{3})(\d)/, "$1.$2")
      .replace(/(\d{3})(\d{1,2})$/, "$1-$2");
  return digits
    .replace(/(\d{2})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d)/, "$1/$2")
    .replace(/(\d{4})(\d{1,2})$/, "$1-$2");
};
const taxIdMessage = (value: string) => {
  const taxId = normalizeTaxId(value);
  if (!taxId) return "";
  if (/[A-Z]/.test(taxId)) return taxId.length < 14 ? "CNPJ incompleto" : isValidCnpj(taxId) ? "" : "CNPJ inválido";
  if (taxId.length < 11) return "CPF/CNPJ incompleto";
  if (taxId.length === 11) return validCpf(taxId) ? "" : "CPF inválido";
  if (taxId.length < 14) return "CNPJ incompleto";
  return isValidCnpj(taxId) ? "" : "CNPJ inválido";
};

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    credentials: "include",
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(data.message ?? "Não foi possível concluir a operação.");
  return data as T;
}
export default function SuppliersPage() {
  const [items, setItems] = useState<Supplier[]>([]);
  const [regions, setRegions] = useState<Region[]>([]);
  const [species, setSpecies] = useState<Species[]>([]);
  const [municipalities, setMunicipalities] = useState<Municipality[]>([]);
  const [unitMunicipalities, setUnitMunicipalities] = useState<Municipality[]>(
    [],
  );
  const [municipalityLoading, setMunicipalityLoading] = useState(false);
  const [query, setQuery] = useState("");
  const [stateFilter, setStateFilter] = useState("");
  const [activeFilter, setActiveFilter] = useState("true");
  const [supplierOpen, setSupplierOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
  const [detailsSupplier, setDetailsSupplier] = useState<Supplier | null>(null);
  const [purchases, setPurchases] = useState<SupplierPurchase[]>([]);
  useEffect(() => {
    void fetch(API, { credentials: "include", cache: "no-store" })
      .then((r) => (r.ok ? r.json() : []))
      .then((rows) => setPurchases(Array.isArray(rows) ? rows : []))
      .catch(() => setPurchases([]));
  }, []);
  const [unitSupplier, setUnitSupplier] = useState<Supplier | null>(null);
  const [unitState, setUnitState] = useState("");
  const [supplierState, setSupplierState] = useState("");
  const [supplierCity, setSupplierCity] = useState("");
  const [supplierIbgeCityCode, setSupplierIbgeCityCode] = useState("");
  const [supplierTaxId, setSupplierTaxId] = useState("");
  const [taxIdError, setTaxIdError] = useState("");
  const [stateRegistrationType, setStateRegistrationType] = useState<
    "NUMBER" | "EXEMPT" | "NON_TAXPAYER"
  >("NUMBER");
  const [supplierCep, setSupplierCep] = useState("");
  const [supplierDistrict, setSupplierDistrict] = useState("");
  const [supplierAddress, setSupplierAddress] = useState("");
  const [supplierComplement, setSupplierComplement] = useState("");
  const [supplierCountry, setSupplierCountry] = useState("Brasil");
  const [cepStatus, setCepStatus] = useState<
    "idle" | "loading" | "found" | "not-found" | "error"
  >("idle");
  const [unitCity, setUnitCity] = useState("");
  const [unitIbgeCityCode, setUnitIbgeCityCode] = useState("");
  const [unitCep, setUnitCep] = useState("");
  const [unitDistrict, setUnitDistrict] = useState("");
  const [unitAddress, setUnitAddress] = useState("");
  const [unitComplement, setUnitComplement] = useState("");
  const [productionSpeciesId, setProductionSpeciesId] = useState("");
  const [cultivarQuery, setCultivarQuery] = useState("");
  const [selectedCultivarIds, setSelectedCultivarIds] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [contacts, setContacts] = useState<SupplierContact[]>([]);
  const [contactsLoading, setContactsLoading] = useState(false);
  const [contactOpen, setContactOpen] = useState(false);
  const [editingContact, setEditingContact] = useState<SupplierContact | null>(null);
  const [contactName, setContactName] = useState("");
  const [contactRole, setContactRole] = useState("");
  const [contactWhatsapp, setContactWhatsapp] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactPrimary, setContactPrimary] = useState(false);
  const [contactAuthorized, setContactAuthorized] = useState(false);
  const [contactActive, setContactActive] = useState(true);
  const [contactMessage, setContactMessage] = useState("");
  const supplierFormRef = useRef<HTMLFormElement | null>(null);
  // Street + number from the Receita lookup survive the CEP lookup that follows.
  const pendingAddressRef = useRef<{ cep: string; address: string } | null>(null);
  // CNPJ first: the free Receita Federal registry fills the form; all editable.
  const supplierCnpjLookup = useCnpjRegistryAutofill({
    cnpj: normalizeTaxId(supplierTaxId).length === 14 ? supplierTaxId : "",
    enabled: supplierOpen && !editingSupplier,
    onResolved: (record, context) => {
      const form = supplierFormRef.current;
      const put = (name: string, value: string | null | undefined, previous: string | null | undefined) => {
        const field = form?.elements.namedItem(name) as HTMLInputElement | null;
        if (!field || !value) return;
        const current = field.value.trim();
        if (context.overwrite || !current || current === (previous ?? "")) field.value = value;
      };
      const before = context.previous;
      put("name", record.legalName, before?.legalName);
      put("tradeName", record.tradeName, before?.tradeName);
      put("contactPhone", record.phone, before?.phone);
      put("contactEmail", record.email, before?.email);
      if (record.suggestedStateRegistration) {
        setStateRegistrationType("NUMBER");
        window.setTimeout(() => put("stateRegistration", record.suggestedStateRegistration, before?.suggestedStateRegistration), 0);
      }
      if (record.postalCode) {
        const street = [record.street, record.number].filter(Boolean).join(", ");
        pendingAddressRef.current = street ? { cep: record.postalCode, address: street } : null;
        if (record.complement) setSupplierComplement((current) => (context.overwrite || !current ? record.complement ?? "" : current));
        setSupplierCep(record.postalCode);
      }
    },
  });
  const unitCepLookup = useBrazilianCepAutofill({
    postalCode: unitCep,
    enabled: Boolean(unitSupplier),
    onResolved: (result) => {
      setUnitCep(result.postalCode);
      setUnitState(result.state);
      setUnitCity(result.city);
      setUnitIbgeCityCode(result.ibgeCityCode ?? "");
      setUnitDistrict((current) => result.district || current);
      setUnitAddress((current) => result.address || current);
      setUnitMunicipalities((current) =>
        current.some((item) => item.name === result.city && item.state === result.state)
          ? current
          : [...current, { ibgeCode: result.ibgeCityCode ?? `cep-${result.city}`, name: result.city, state: result.state }],
      );
    },
  });

  const load = async () => {
    const [suppliers, refs] = await Promise.all([
      request<Supplier[]>(
        `${API}/suppliers?active=${activeFilter}${stateFilter ? `&state=${stateFilter}` : ""}`,
      ),
      request<{ regions: Region[]; species: Species[] }>(`${API}/references`),
    ]);
    setItems(suppliers);
    setRegions(refs.regions);
    setSpecies(refs.species);
  };
  useEffect(() => {
    void load().catch((error) =>
      setMessage(
        error instanceof Error
          ? error.message
          : "Falha ao carregar fornecedores.",
      ),
    );
  }, [activeFilter, stateFilter]);
  useEffect(() => {
    if (!supplierState) {
      setMunicipalities([]);
      return;
    }
    setMunicipalityLoading(true);
    void request<Municipality[]>(
      `${API}/references/municipalities?state=${supplierState}`,
    )
      .then((items) =>
        setMunicipalities((current) =>
          current.find(
            (item) =>
              item.name === supplierCity && item.state === supplierState,
          )
            ? [...items, current.find((item) => item.name === supplierCity)!]
            : items,
        ),
      )
      .catch(() => setMunicipalities([]))
      .finally(() => setMunicipalityLoading(false));
  }, [supplierState]);
  useEffect(() => {
    if (!unitState) {
      setUnitMunicipalities([]);
      return;
    }
    void request<Municipality[]>(
      `${API}/references/municipalities?state=${unitState}`,
    )
      .then((items) =>
        setUnitMunicipalities((current) => {
          const resolved = current.find((item) => item.name === unitCity && item.state === unitState);
          return resolved && !items.some((item) => item.name === resolved.name) ? [...items, resolved] : items;
        }),
      )
      .catch(() => setUnitMunicipalities([]));
  }, [unitCity, unitState]);
  useEffect(() => {
    if (editingSupplier && supplierOpen) {
      setSupplierState(editingSupplier.state ?? "");
      setSupplierCity(editingSupplier.city ?? "");
      setSupplierIbgeCityCode(editingSupplier.ibgeCityCode ?? "");
      setSupplierTaxId(editingSupplier.taxId ?? "");
      setStateRegistrationType(
        editingSupplier.stateRegistrationType ?? "NUMBER",
      );
      setSupplierCep(editingSupplier.postalCode ?? "");
      setSupplierDistrict(editingSupplier.district ?? "");
      setSupplierAddress(editingSupplier.address ?? "");
      setSupplierComplement(editingSupplier.addressComplement ?? "");
      setSupplierCountry(editingSupplier.country ?? "Brasil");
    }
  }, [editingSupplier, supplierOpen]);
  useEffect(() => {
    if (unitSupplier) {
      setUnitState("");
      setUnitCity("");
      setUnitIbgeCityCode("");
      setUnitCep("");
      setUnitDistrict("");
      setUnitAddress("");
      setUnitComplement("");
      setProductionSpeciesId("");
      setCultivarQuery("");
      setSelectedCultivarIds([]);
    }
  }, [unitSupplier]);
  useEffect(() => {
    if (!detailsSupplier) {
      setContacts([]);
      return;
    }
    setContactsLoading(true);
    void request<SupplierContact[]>(`${API}/suppliers/${detailsSupplier.id}/contacts?includeInactive=true`)
      .then(setContacts)
      .catch(() => setContactMessage("Não foi possível carregar os contatos."))
      .finally(() => setContactsLoading(false));
  }, [detailsSupplier]);

  const filtered = useMemo(
    () =>
      items.filter((item) =>
        `${item.name} ${item.tradeName ?? ""} ${item.legalName ?? ""} ${item.taxId ?? ""}`
          .toLowerCase()
          .includes(query.toLowerCase()),
      ),
    [items, query],
  );
  const availableCultivars = useMemo(
    () => species.find((item) => item.id === productionSpeciesId)?.varieties ?? [],
    [productionSpeciesId, species],
  );
  const visibleCultivars = useMemo(() => {
    const term = cultivarQuery.trim().toLocaleLowerCase("pt-BR");
    return term
      ? availableCultivars.filter((cultivar) => cultivar.name.toLocaleLowerCase("pt-BR").includes(term))
      : availableCultivars;
  }, [availableCultivars, cultivarQuery]);
  const saveSupplier = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const values: Record<string, unknown> = Object.fromEntries(form);
    values.active = form.get("active") === "true";
    values.taxId = normalizeTaxId(supplierTaxId) || undefined;
    values.stateRegistration =
      stateRegistrationType === "NUMBER"
        ? form.get("stateRegistration") || undefined
        : undefined;
    values.stateRegistrationType = stateRegistrationType;
    if (taxIdError) {
      setMessage(taxIdError);
      return;
    }
    try {
      await request(
        `${API}${editingSupplier ? `/suppliers/${editingSupplier.id}` : "/suppliers"}`,
        {
          method: editingSupplier ? "PATCH" : "POST",
          body: JSON.stringify(values),
        },
      );
      setSupplierOpen(false);
      setEditingSupplier(null);
      setMessage(
        editingSupplier ? "Fornecedor atualizado." : "Fornecedor cadastrado.",
      );
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Falha ao salvar fornecedor.",
      );
    }
  };
  const handleCepLookup = async () => {
    if (supplierCountry !== "Brasil") return;
    const digits = supplierCep.replace(/\D/g, "");
    if (digits.length !== 8) return;
    setCepStatus("loading");
    try {
      const result = await lookupBrazilianCep(supplierCep);
      if (!result) {
        setCepStatus("not-found");
        return;
      }
      setCepStatus("found");
      setSupplierState(result.state);
      setSupplierCity(result.city);
      setSupplierIbgeCityCode(result.ibgeCityCode ?? "");
      setSupplierDistrict(result.district);
      const pending = pendingAddressRef.current;
      setSupplierAddress(pending && pending.cep === digits ? pending.address : result.address);
      pendingAddressRef.current = null;
      setMunicipalities((current) =>
        current.some((item) => item.name === result.city)
          ? current
          : [
              ...current,
              {
                ibgeCode: result.ibgeCityCode ?? `cep-${result.city}`,
                name: result.city,
                state: result.state,
              },
            ],
      );
    } catch {
      setCepStatus("error");
    }
  };
  useEffect(() => {
    if (supplierCountry !== "Brasil") return;
    if (supplierCep.replace(/\D/g, "").length !== 8) return;
    const timer = window.setTimeout(() => void handleCepLookup(), 250);
    return () => window.clearTimeout(timer);
  }, [supplierCep, supplierCountry]);
  const saveUnit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!unitSupplier) return;
    const form = new FormData(event.currentTarget);
    const data = Object.fromEntries(form);
    const cultivarIds = form.getAll("cultivarIds").map(String);
    try {
      const unit = await request<Unit>(
        `${API}/suppliers/${unitSupplier.id}/origin-units`,
        { method: "POST", body: JSON.stringify(data) },
      );
      const speciesId = String(form.get("productionSpeciesId") || "");
      if (speciesId)
        await request(
          `${API}/suppliers/${unitSupplier.id}/origin-units/${unit.id}/production`,
          {
            method: "POST",
            body: JSON.stringify({
              speciesId,
              cultivarIds,
              harvest: form.get("productionHarvest") || undefined,
            }),
          },
        );
      setUnitSupplier(null);
      setMessage(originVocabulary(unitSupplier.supplierType).saved);
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Falha ao cadastrar unidade.",
      );
    }
  };
  const verify = async (
    supplierId: string,
    kind: "tax-id" | "state-registration",
  ) => {
    try {
      await request(`${API}/suppliers/${supplierId}/${kind}/verify`, {
        method: "POST",
      });
      setMessage("Verificação cadastral atualizada.");
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Não foi possível verificar o cadastro.",
      );
    }
  };
  const openContact = (contact?: SupplierContact) => {
    setEditingContact(contact ?? null);
    setContactName(contact?.name ?? "");
    setContactRole(contact?.role ?? "");
    setContactWhatsapp(contact?.whatsapp ?? "");
    setContactEmail(contact?.email ?? "");
    setContactPrimary(contact?.isPrimary ?? false);
    setContactAuthorized(contact?.canConfirmBusiness ?? false);
    setContactActive(contact?.active ?? true);
    setContactMessage("");
    setContactOpen(true);
  };
  const saveContact = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!detailsSupplier) return;
    if (!contactName.trim()) {
      setContactMessage("Informe ao menos o nome do contato.");
      return;
    }
    try {
      const body = {
        name: contactName.trim(),
        role: contactRole.trim() || undefined,
        whatsapp: contactWhatsapp.trim() || undefined,
        email: contactEmail.trim() || undefined,
        isPrimary: contactPrimary,
        canConfirmBusiness: contactAuthorized,
        active: contactActive,
      };
      const url = editingContact
        ? `${API}/suppliers/${detailsSupplier.id}/contacts/${editingContact.id}`
        : `${API}/suppliers/${detailsSupplier.id}/contacts`;
      await request(url, { method: editingContact ? "PATCH" : "POST", body: JSON.stringify(body) });
      setContactOpen(false);
      setContactMessage("Contato atualizado.");
      const updated = await request<SupplierContact[]>(`${API}/suppliers/${detailsSupplier.id}/contacts?includeInactive=true`);
      setContacts(updated);
    } catch (cause) {
      setContactMessage(cause instanceof Error ? cause.message : "Não foi possível salvar o contato.");
    }
  };
  const yearKey = String(new Date().getFullYear());
  const validPurchases = purchases.filter((p) => !["REJECTED", "DRAFT"].includes(p.approvalStatus) && p.operationalStatus !== "CANCELLED");
  const yearPurchases = validPurchases.filter((p) => (p.purchasedAt ?? p.createdAt ?? "").startsWith(yearKey));
  const yearKg = yearPurchases.reduce((sum, p) => sum + Number(p.contractedWeightKg), 0);
  const yearValue = yearPurchases.reduce((sum, p) => sum + Number(p.totalValue), 0);
  const suppliersThisYear = new Set(yearPurchases.map((p) => p.supplier?.id ?? p.supplierId)).size;
  const headerKpis = [
    { label: "Fornecedores", value: String(items.length), note: activeFilter === "true" ? "ativos" : activeFilter === "false" ? "inativos" : "no total" },
    { label: `Compraram em ${yearKey}`, value: String(suppliersThisYear), note: `${yearPurchases.length} compra(s)` },
    { label: "Comprado no ano", value: `${Math.round(yearKg).toLocaleString("pt-BR")} kg`, note: `${Math.round(yearKg / 60).toLocaleString("pt-BR")} sacas` },
    { label: "Preço médio", value: yearKg ? `R$ ${(yearValue / yearKg).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}/kg` : "—", note: "das compras do ano" },
  ];
  const details = detailsSupplier ? supplierStats(purchases, detailsSupplier.id) : null;
  return (
    <div className="mx-auto max-w-[1280px] text-[#1d2d3e]">
      <section className="overflow-hidden rounded-xl border border-[#d9e1e8] bg-white">
        <div className="flex flex-wrap items-start justify-between gap-3 px-4 pb-2.5 pt-3.5 sm:px-5">
          <div>
            <p className="text-[11.5px] text-[#556b82]"><Link href="/cafe-verde" className="inline-flex items-center gap-1 hover:text-[#0a6ed1]"><ArrowLeft size={12} />Compras</Link> › Fornecedores</p>
            <h1 className="mt-0.5 text-[21px] font-bold">Fornecedores</h1>
          </div>
          <button
            type="button"
            onClick={() => {
            setEditingSupplier(null);
            setSupplierState("");
            setSupplierCity("");
            setSupplierIbgeCityCode("");
            setSupplierTaxId("");
            setTaxIdError("");
            setStateRegistrationType("NUMBER");
            setSupplierCep("");
            setSupplierDistrict("");
            setSupplierAddress("");
            setSupplierComplement("");
            setSupplierCountry("Brasil");
            setCepStatus("idle");
            setSupplierOpen(true);
          }}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#0e191d] px-3.5 text-[12px] font-bold text-white"
          >
            <Plus size={14} />
            Novo fornecedor
          </button>
        </div>
        <dl className="grid grid-cols-2 border-t border-[#d9e1e8] lg:grid-cols-4">
          {headerKpis.map((k) => (
            <div key={k.label} className="border-b border-r border-[#d9e1e8] px-4 py-2.5 lg:border-b-0 lg:last:border-r-0 sm:px-5">
              <dt className="text-[10.5px] font-bold uppercase tracking-[.06em] text-[#556b82]">{k.label}</dt>
              <dd className="mt-0.5 text-[18px] font-bold">{k.value}</dd>
              <dd className="text-[11.5px] text-[#556b82]">{k.note}</dd>
            </div>
          ))}
        </dl>
      </section>
      {message && (
        <p className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-800">
          {message}
        </p>
      )}
      <div className="mt-3 flex flex-col gap-2 md:flex-row">
        <label className="flex flex-1 items-center gap-2 rounded-xl border bg-white px-3">
          <Search size={15} className="text-stone-400" />
          <input
            className="w-full py-3 text-sm outline-none"
            placeholder="Buscar nome, CPF/CNPJ..."
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <select
          className={input + " md:max-w-48"}
          value={stateFilter}
          onChange={(event) => setStateFilter(event.target.value)}
        >
          <option value="">Todos os estados</option>
          {states.map((state) => (
            <option key={state}>{state}</option>
          ))}
        </select>
        <select
          className={input + " md:max-w-44"}
          value={activeFilter}
          onChange={(event) => setActiveFilter(event.target.value)}
        >
          <option value="true">Ativos</option>
          <option value="false">Inativos</option>
          <option value="">Todos</option>
        </select>
      </div>
      {/* List report (SAP Fiori): one row per supplier, actions at the end. */}
      <section aria-label="Fornecedores" className="mt-3 overflow-hidden rounded-xl border border-[#d9e1e8] bg-white">
        <ul className="divide-y divide-stone-100 md:hidden">
          {filtered.map((supplier) => (
            <li key={supplier.id}>
              <button type="button" onClick={() => setDetailsSupplier(supplier)} className="grid w-full grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 px-4 py-3 text-left">
                <span className="truncate font-semibold">{supplier.tradeName || supplier.name}</span>
                <span className="text-xs text-stone-500">{supplier.state || "—"}</span>
                <span className="truncate text-xs text-stone-500">{supplier.taxId || "Documento não informado"} · {supplier.city || "—"}</span>
                <span className="text-xs text-stone-500">{supplier.originUnits.length} unid.</span>
              </button>
            </li>
          ))}
        </ul>
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full min-w-[860px] text-left text-sm">
            <thead className="bg-[#f5f6f7] text-[10.5px] uppercase tracking-[.05em] text-[#556b82]">
              <tr>
                <th scope="col" className="px-4 py-2.5 font-medium">Fornecedor</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Tipo</th>
                <th scope="col" className="px-4 py-2.5 font-medium">CPF / CNPJ</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Cidade</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Unidades e origens</th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">Comprado</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Situação</th>
                <th scope="col" className="px-4 py-2.5 font-medium"><span className="sr-only">Ações</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {filtered.map((supplier) => {
                const verified = supplier.taxIdVerificationStatus === "VERIFIED_ACTIVE";
                return (
                  <tr key={supplier.id} className="hover:bg-stone-50">
                    <td className="max-w-[18rem] px-4 py-2.5">
                      <button type="button" onClick={() => setDetailsSupplier(supplier)} className="block max-w-full truncate text-left font-semibold underline decoration-stone-300 underline-offset-4 hover:decoration-stone-800">
                        {supplier.tradeName || supplier.name}
                      </button>
                      {supplier.legalName && supplier.legalName !== (supplier.tradeName || supplier.name) && (
                        <span className="block truncate text-[11px] text-stone-500">{supplier.legalName}</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-stone-600">{types.find(([value]) => value === supplier.supplierType)?.[1] ?? supplier.supplierType}</td>
                    <td className="whitespace-nowrap px-4 py-2.5 tabular-nums text-stone-700">
                      {supplier.taxId || "—"}
                      <span className={`ml-2 rounded px-1.5 py-0.5 text-[10px] font-semibold ${verified ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"}`}>
                        {verified ? "verificado" : "não verificado"}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-stone-700">{supplier.city || "—"}{supplier.state ? `/${supplier.state}` : ""}</td>
                    <td className="px-4 py-2.5 text-xs text-stone-600">
                      {supplier.originUnits.length ? (
                        <button type="button" onClick={() => setDetailsSupplier(supplier)} className="underline underline-offset-2">
                          {supplier.originUnits.length} {supplier.originUnits.length === 1 ? "unidade" : "unidades"}
                        </button>
                      ) : (
                        <span className="text-stone-400">nenhuma</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right text-stone-700">{(() => { const st = supplierStats(purchases, supplier.id); return st.count ? <>{Math.round(st.kg).toLocaleString("pt-BR")} kg<span className="block text-[11px] text-stone-500">{st.count} compra(s)</span></> : <span className="text-stone-400">—</span>; })()}</td>
                    <td className="px-4 py-2.5">
                      <span className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${supplier.active ? "bg-emerald-50 text-emerald-800" : "bg-stone-100 text-stone-600"}`}>
                        {supplier.active ? "Ativo" : "Inativo"}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right">
                      <button
                        type="button"
                        aria-label={`Editar ${supplier.tradeName || supplier.name}`}
                        onClick={() => {
                          setEditingSupplier(supplier);
                          setSupplierState(supplier.state ?? "");
                          setSupplierTaxId(supplier.taxId ?? "");
                          setSupplierCountry(supplier.country ?? "Brasil");
                          setSupplierOpen(true);
                        }}
                        className="rounded-md p-1.5 text-stone-500 hover:bg-stone-100 hover:text-stone-900"
                      >
                        <Pencil size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setUnitSupplier(supplier);
                          setUnitState(supplier.state ?? "");
                        }}
                        className="ml-1 rounded-md px-2 py-1 text-[11px] font-semibold text-stone-600 hover:bg-stone-100"
                      >
                        + {supplier.supplierType === "COOPERATIVE" ? "Unidade" : "Origem"}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {filtered.length === 0 && (
          <div className="p-12 text-center text-sm text-stone-500">Nenhum fornecedor encontrado.</div>
        )}
        <p className="border-t border-stone-100 px-4 py-2 text-[11px] text-stone-400">{filtered.length} fornecedor(es)</p>
      </section>
      {supplierOpen && (
        <div className="fixed inset-0 z-[70] grid place-items-center bg-forest-950/30 p-3">
          <form
            ref={supplierFormRef}
            key={editingSupplier?.id ?? "new"}
            onSubmit={(event) => void saveSupplier(event)}
            className="flex max-h-[95vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl bg-white p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold">
                {editingSupplier ? "Editar fornecedor" : "Novo fornecedor"}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setSupplierOpen(false);
                  setEditingSupplier(null);
                }}
              >
                <X />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto pb-8 pr-1">
              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                <label className="text-sm font-semibold">
                  Tipo
                  <select
                    name="supplierType"
                    className={input}
                    defaultValue={
                      editingSupplier?.supplierType ?? "RURAL_PERSON"
                    }
                  >
                    {types.map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-sm font-semibold sm:col-span-2">
                  CPF/CNPJ
                  <span className="flex gap-2">
                  <input
                    name="taxId"
                    value={formatTaxId(supplierTaxId)}
                    onChange={(event) => {
                      const value = formatTaxId(event.target.value);
                      setSupplierTaxId(value);
                      setTaxIdError(taxIdMessage(value));
                    }}
                    className={input}
                  />
                  {normalizeTaxId(supplierTaxId).length >= 12 && (
                    <CnpjSearchButton onClick={supplierCnpjLookup.search} busy={supplierCnpjLookup.busy} className="mt-1" />
                  )}
                  </span>
                  {supplierCnpjLookup.statusText && (
                    <span className={`mt-1 block text-xs font-medium ${supplierCnpjLookup.warning ? "text-amber-800" : "text-stone-500"}`}>
                      {supplierCnpjLookup.statusText}
                    </span>
                  )}
                  <span className="mt-1 block text-xs font-medium text-stone-500">
                    Situação cadastral:{" "}
                    {editingSupplier?.taxIdVerificationStatus
                      ? verificationText[
                          editingSupplier.taxIdVerificationStatus
                        ]
                      : "⚠ Não verificado"}
                    {editingSupplier?.taxIdVerifiedAt
                      ? ` · Consultado em ${new Date(editingSupplier.taxIdVerifiedAt).toLocaleString("pt-BR")}`
                      : ""}
                  </span>
                  {taxIdError && (
                    <span className="mt-1 block text-xs font-medium text-red-700">
                      {taxIdError}
                    </span>
                  )}
                  {editingSupplier && (
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          void verify(editingSupplier.id, "tax-id")
                        }
                        className="text-xs font-bold text-forest-700"
                      >
                        Consultar cadastro
                      </button>
                      {editingSupplier.taxIdVerificationStatus && (
                        <span className="text-xs font-medium text-stone-500">
                          {
                            verificationText[
                              editingSupplier.taxIdVerificationStatus
                            ]
                          }
                          {editingSupplier.taxIdVerifiedAt
                            ? ` · ${new Date(editingSupplier.taxIdVerifiedAt).toLocaleString("pt-BR")}`
                            : ""}
                        </span>
                      )}
                    </div>
                  )}
                </label>
                {supplierCnpjLookup.record && (
                  <div className="sm:col-span-2">
                    <CnpjRegistryPanel record={supplierCnpjLookup.record} />
                  </div>
                )}
                <label className="text-sm font-semibold">
                  Nome/Razão social
                  <input
                    name="name"
                    required
                    defaultValue={editingSupplier?.name ?? ""}
                    className={input}
                  />
                </label>
                <label className="text-sm font-semibold">
                  Nome fantasia
                  <input
                    name="tradeName"
                    defaultValue={editingSupplier?.tradeName ?? ""}
                    className={input}
                  />
                </label>
                <label className="text-sm font-semibold">
                  Situação da IE
                  <select
                    name="stateRegistrationType"
                    className={input}
                    value={stateRegistrationType}
                    onChange={(event) =>
                      setStateRegistrationType(
                        event.target.value as
                          "NUMBER" | "EXEMPT" | "NON_TAXPAYER",
                      )
                    }
                  >
                    <option value="NUMBER">Número</option>
                    <option value="EXEMPT">Isento</option>
                    <option value="NON_TAXPAYER">Não contribuinte</option>
                  </select>
                  {stateRegistrationType === "NUMBER" && (
                    <>
                      <span className="mt-2 block text-xs text-stone-500">
                        Inscrição Estadual
                      </span>
                      <input
                        name="stateRegistration"
                        defaultValue={editingSupplier?.stateRegistration ?? ""}
                        className={input}
                      />
                    </>
                  )}
                  {editingSupplier && (
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          void verify(editingSupplier.id, "state-registration")
                        }
                        className="text-xs font-bold text-forest-700"
                      >
                        Consultar cadastro
                      </button>
                      {editingSupplier.stateRegistrationVerificationStatus && (
                        <span className="text-xs font-medium text-stone-500">
                          {
                            verificationText[
                              editingSupplier
                                .stateRegistrationVerificationStatus
                            ]
                          }
                          {editingSupplier.stateRegistrationVerifiedAt
                            ? ` · ${new Date(editingSupplier.stateRegistrationVerifiedAt).toLocaleString("pt-BR")}`
                            : ""}
                        </span>
                      )}
                    </div>
                  )}
                </label>
                <p className="mt-2 text-xs font-bold uppercase tracking-[.1em] text-stone-500 sm:col-span-2">Contato</p>
                <label className="text-sm font-semibold">
                  Telefone
                  <input name="contactPhone" className={input} />
                </label>
                <label className="text-sm font-semibold">
                  WhatsApp
                  <input name="whatsapp" className={input} />
                </label>
                <label className="text-sm font-semibold">
                  E-mail
                  <input name="contactEmail" type="email" className={input} />
                </label>
                <label className="text-sm font-semibold">
                  Contato principal
                  <input name="contactName" className={input} />
                </label>
                <p className="mt-2 text-xs font-bold uppercase tracking-[.1em] text-stone-500 sm:col-span-2">Endereço</p>
                <label className="text-sm font-semibold">
                  CEP
                  <input
                    name="postalCode"
                    inputMode="numeric"
                    pattern="[0-9]{5}-?[0-9]{3}"
                    placeholder="00000-000"
                    value={supplierCep.replace(/(\d{5})(\d)/, "$1-$2")}
                    onChange={(event) => {
                      setCepStatus("idle");
                      setSupplierCep(
                        event.target.value.replace(/\D/g, "").slice(0, 8),
                      );
                    }}
                    className={input}
                  />
                  {cepStatus !== "idle" && (
                    <span className="mt-1 block text-xs text-stone-500">
                      {cepStatus === "loading"
                        ? "Consultando CEP..."
                        : cepStatus === "found"
                          ? supplierAddress || supplierDistrict
                            ? "Endereço preenchido automaticamente."
                            : "CEP geral: município e estado preenchidos. Informe o logradouro."
                          : cepStatus === "not-found"
                            ? "CEP não encontrado."
                            : "Serviço de CEP indisponível."}
                    </span>
                  )}
                </label>
                <label className="text-sm font-semibold">
                  País
                  <select
                    name="country"
                    className={input}
                    value={supplierCountry}
                    onChange={(event) => setSupplierCountry(event.target.value)}
                  >
                    <option value="Brasil">Brasil</option>
                  </select>
                </label>
                <label className="text-sm font-semibold">
                  Estado
                  <select
                    name="state"
                    className={input}
                    value={supplierState}
                    onChange={(event) => {
                      setSupplierState(event.target.value);
                      setSupplierCity("");
                      setSupplierIbgeCityCode("");
                    }}
                  >
                    <option value="">Selecione o estado</option>
                    {states.map((state) => (
                      <option key={state} value={state}>
                        {state} — {stateNames[state]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-sm font-semibold">
                  Município
                  <select
                    name="city"
                    className={input}
                    value={supplierCity}
                    onChange={(event) => {
                      const city = municipalities.find(
                        (item) => item.name === event.target.value,
                      );
                      setSupplierCity(event.target.value);
                      setSupplierIbgeCityCode(city?.ibgeCode ?? "");
                    }}
                    disabled={!supplierState}
                  >
                    <option value="">Selecione o município</option>
                    {municipalities.map((city) => (
                      <option key={city.ibgeCode} value={city.name}>
                        {city.name}
                      </option>
                    ))}
                  </select>
                </label>
                <input
                  type="hidden"
                  name="ibgeCityCode"
                  value={supplierIbgeCityCode}
                />
                <label className="text-sm font-semibold">
                  Bairro / Distrito / Localidade
                  <input
                    name="district"
                    value={supplierDistrict}
                    onChange={(event) =>
                      setSupplierDistrict(event.target.value)
                    }
                    className={input}
                  />
                </label>
                <label className="text-sm font-semibold sm:col-span-2">
                  Endereço
                  <input
                    name="address"
                    value={supplierAddress}
                    onChange={(event) => setSupplierAddress(event.target.value)}
                    className={input}
                  />
                </label>
                <label className="text-sm font-semibold sm:col-span-2">
                  Complemento
                  <input
                    name="addressComplement"
                    value={supplierComplement}
                    onChange={(event) =>
                      setSupplierComplement(event.target.value)
                    }
                    className={input}
                  />
                </label>
                <label className="flex items-center gap-2 text-sm font-semibold sm:col-span-2">
                  <input
                    type="checkbox"
                    name="active"
                    value="true"
                    defaultChecked={editingSupplier?.active ?? true}
                  />{" "}
                  Ativo
                </label>
              </div>
            </div>
            <div className="sticky bottom-0 mt-4 flex justify-end gap-2 border-t border-stone-200 bg-white pt-4">
              <button
                type="button"
                onClick={() => {
                  setSupplierOpen(false);
                  setEditingSupplier(null);
                }}
                className="min-h-11 rounded-xl border border-stone-200 px-4 text-sm font-bold text-stone-700"
              >
                Cancelar
              </button>
              <button className="min-h-11 rounded-xl bg-forest-900 px-4 text-sm font-bold text-white">
                Salvar fornecedor
              </button>
            </div>
          </form>
        </div>
      )}
      {detailsSupplier && details && (
        <div className="fixed inset-0 z-[70] flex justify-end bg-black/25" onClick={(event) => { if (event.target === event.currentTarget) setDetailsSupplier(null); }}>
          <aside role="dialog" aria-modal="true" aria-label={`Fornecedor ${detailsSupplier.name}`} className="h-dvh w-full max-w-3xl overflow-y-auto bg-white p-4 text-[#1d2d3e] shadow-2xl sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11.5px] text-[#556b82]">Compras › Fornecedores</p>
                <h2 className="mt-0.5 flex flex-wrap items-center gap-2 text-[21px] font-bold">{detailsSupplier.tradeName || detailsSupplier.name}<span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${detailsSupplier.active ? "bg-[#e7f4ea] text-[#256f3a]" : "bg-stone-100 text-stone-600"}`}>{detailsSupplier.active ? "ativo" : "inativo"}</span></h2>
                <p className="text-[12px] text-[#556b82]">{types.find(([value]) => value === detailsSupplier.supplierType)?.[1] ?? detailsSupplier.supplierType} · {detailsSupplier.taxId || "documento não informado"} · {detailsSupplier.city || "—"}/{detailsSupplier.state || "—"}</p>
              </div>
              <div className="flex items-center gap-2">
                <Link href="/compras-cafe-verde" className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#0e191d] px-3 text-[12px] font-bold text-white"><Plus size={14} />Nova compra</Link>
                <button type="button" aria-label="Fechar" onClick={() => setDetailsSupplier(null)} className="p-1"><X /></button>
              </div>
            </div>
            <dl className="mt-3 grid grid-cols-2 overflow-hidden rounded-lg border border-[#d9e1e8] sm:grid-cols-4">
              {[
                { label: "Comprado", value: `${Math.round(details.kg).toLocaleString("pt-BR")} kg`, note: `${details.count} compra(s)` },
                { label: "Preço médio", value: details.pricePerKg === null ? "—" : `R$ ${details.pricePerKg.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, note: "por kg" },
                { label: "Pontuação", value: details.avgScore === null ? "—" : details.avgScore.toLocaleString("pt-BR", { maximumFractionDigits: 1 }), note: "mínima contratada, média" },
                { label: "No prazo", value: details.onTimePercent === null ? "—" : `${details.onTimePercent}%`, note: "entregas com previsão" },
              ].map((k) => (
                <div key={k.label} className="border-b border-r border-[#d9e1e8] px-3.5 py-2 sm:border-b-0 sm:last:border-r-0">
                  <dt className="text-[10.5px] font-bold uppercase tracking-[.06em] text-[#556b82]">{k.label}</dt>
                  <dd className={`text-[16px] font-bold ${k.label === "No prazo" && details.onTimePercent !== null ? (details.onTimePercent >= 80 ? "text-[#256f3a]" : "text-[#e76500]") : ""}`}>{k.value}</dd>
                  <dd className="text-[11px] text-[#556b82]">{k.note}</dd>
                </div>
              ))}
            </dl>
            <h3 className="mb-2 mt-4 flex items-center gap-2 text-[14px] font-bold">Compras <span className="rounded-full bg-[#e8f1fb] px-2 py-px text-[11px] font-bold text-[#0a6ed1]">{details.purchases.length}</span></h3>
            <div className="overflow-x-auto rounded-lg border border-[#d9e1e8]">
              <table className="w-full min-w-[520px] text-[12.5px]">
                <thead><tr className="bg-[#f5f6f7] text-left text-[10.5px] uppercase tracking-[.05em] text-[#556b82]"><th className="px-3 py-2 font-bold">Compra</th><th className="px-3 py-2 font-bold">Data</th><th className="px-3 py-2 text-right font-bold">kg</th><th className="px-3 py-2 text-right font-bold">R$/kg</th><th className="px-3 py-2 text-right font-bold">Pts</th></tr></thead>
                <tbody>
                  {details.purchases.length === 0 && <tr><td colSpan={5} className="px-3 py-4 text-center text-[#556b82]">Nenhuma compra com este fornecedor.</td></tr>}
                  {details.purchases.slice(0, 12).map((p) => (
                    <tr key={p.id} className="border-t border-[#eef1f4]">
                      <td className="px-3 py-2"><Link href={`/compras-cafe-verde/${p.id}`} className="font-bold hover:text-[#0a6ed1]">{p.purchaseNumber}</Link></td>
                      <td className="px-3 py-2">{new Date(p.purchasedAt ?? p.createdAt ?? Date.now()).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}</td>
                      <td className="px-3 py-2 text-right">{Math.round(Number(p.contractedWeightKg)).toLocaleString("pt-BR")}</td>
                      <td className="px-3 py-2 text-right">{Number(p.contractedWeightKg) ? (Number(p.totalValue) / Number(p.contractedWeightKg)).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "—"}</td>
                      <td className="px-3 py-2 text-right">{p.minimumScore ? Number(p.minimumScore).toLocaleString("pt-BR") : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <h3 className="mb-2 mt-4 flex items-center gap-2 text-[14px] font-bold">{detailsSupplier.supplierType === "COOPERATIVE" ? "Unidades" : "Fazendas e origens"} <span className="rounded-full bg-[#e8f1fb] px-2 py-px text-[11px] font-bold text-[#0a6ed1]">{detailsSupplier.originUnits.length}</span></h3>
            <div className="overflow-hidden rounded-lg border border-[#d9e1e8]">
              {detailsSupplier.originUnits.length === 0 ? <p className="px-3 py-3 text-[12.5px] text-[#556b82]">Nenhuma origem cadastrada.</p> : detailsSupplier.originUnits.map((unit) => (
                <div key={unit.id} className="flex items-center justify-between gap-2 border-t border-[#eef1f4] px-3 py-2 text-[12.5px] first:border-t-0">
                  <span className="font-semibold">{unit.name}</span>
                  <span className="text-[#556b82]">{[unit.municipality, unit.state].filter(Boolean).join("/") || "—"}{unit.active ? "" : " · inativa"}</span>
                </div>
              ))}
            </div>
            <section className="mt-4 border-t border-[#d9e1e8] pt-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="font-bold">Contatos</h3>
                  <p className="mt-1 text-xs text-stone-500">Pessoas comerciais; contato comercial não é signatário jurídico.</p>
                </div>
                <button type="button" onClick={() => openContact()} className="inline-flex items-center gap-1.5 rounded-xl bg-forest-900 px-3 py-2 text-xs font-bold text-white"><Plus size={14} /> Adicionar</button>
              </div>
              {contactMessage && <p className="mt-3 rounded-xl bg-stone-50 p-3 text-xs font-semibold text-stone-700">{contactMessage}</p>}
              {contactsLoading && <p className="mt-4 text-sm text-stone-500">Carregando contatos...</p>}
              {!contactsLoading && contacts.length === 0 && <div className="mt-4 rounded-xl border border-dashed p-4 text-sm text-stone-500"><p>Nenhum contato cadastrado.</p>{detailsSupplier.supplierType === "RURAL_PERSON" && <button type="button" onClick={() => { setContactName(detailsSupplier.name); setContactRole("Produtor / proprietário"); setContactPrimary(true); setContactAuthorized(true); setContactOpen(true); }} className="mt-2 font-bold text-forest-700">Usar o próprio produtor como contato</button>}</div>}
              <div className="mt-4 space-y-2">
                {contacts.map((contact) => <div key={contact.id} className="flex flex-col gap-3 rounded-xl border border-stone-200 p-3 sm:flex-row sm:items-center sm:justify-between"><div><div className="flex flex-wrap items-center gap-2"><p className="text-sm font-semibold">{contact.name}</p>{contact.isPrimary && contact.active && <span className="rounded-full bg-emerald-50 px-2 py-1 text-[10px] font-bold text-emerald-700">Principal</span>}{contact.canConfirmBusiness && <span className="rounded-full bg-amber-50 px-2 py-1 text-[10px] font-bold text-amber-800">Pode confirmar</span>}{!contact.active && <span className="rounded-full bg-stone-100 px-2 py-1 text-[10px] font-bold text-stone-600">Inativo</span>}</div><p className="mt-1 text-xs text-stone-500">{contact.role || "Função não informada"}{contact.whatsapp ? ` · ${contact.whatsapp}` : ""}{contact.email ? ` · ${contact.email}` : ""}</p></div><button type="button" onClick={() => openContact(contact)} className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-xl border border-stone-200 px-3 text-xs font-bold"><Pencil size={13} /> Editar</button></div>)}
              </div>
            </section>
          </aside>
        </div>
      )}
      {contactOpen && detailsSupplier && (
        <div className="fixed inset-0 z-[60] grid place-items-center bg-forest-950/30 p-3">
          <form onSubmit={(event) => void saveContact(event)} className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between"><div><p className="text-xs font-bold uppercase tracking-[.14em] text-forest-700">{detailsSupplier.name}</p><h2 className="mt-1 text-xl font-bold">{editingContact ? "Editar contato" : "Adicionar contato"}</h2></div><button type="button" aria-label="Fechar" onClick={() => setContactOpen(false)}><X /></button></div>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <label className="text-sm font-semibold sm:col-span-2">Nome completo<input required value={contactName} onChange={(event) => setContactName(event.target.value)} className={input} /></label>
              <label className="text-sm font-semibold">Cargo/Função<input value={contactRole} onChange={(event) => setContactRole(event.target.value)} placeholder="Comercial, Logística..." className={input} /></label>
              <label className="text-sm font-semibold">WhatsApp/Telefone<input value={contactWhatsapp} onChange={(event) => setContactWhatsapp(event.target.value)} className={input} /></label>
              <label className="text-sm font-semibold sm:col-span-2">E-mail<input type="email" value={contactEmail} onChange={(event) => setContactEmail(event.target.value)} className={input} /></label>
              <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={contactPrimary} onChange={(event) => setContactPrimary(event.target.checked)} /> Contato principal</label>
              <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={contactAuthorized} onChange={(event) => setContactAuthorized(event.target.checked)} /> Autorizado a confirmar</label>
              {editingContact && <label className="flex items-center gap-2 text-sm font-semibold sm:col-span-2"><input type="checkbox" checked={contactActive} onChange={(event) => setContactActive(event.target.checked)} /> Ativo</label>}
            </div>
            {contactMessage && <p className="mt-3 text-sm font-semibold text-red-700">{contactMessage}</p>}
            <div className="mt-6 flex justify-end gap-2 border-t border-stone-200 pt-4"><button type="button" onClick={() => setContactOpen(false)} className="min-h-10 rounded-xl border border-stone-200 px-4 text-sm font-bold">Cancelar</button><button type="submit" className="min-h-10 rounded-xl bg-forest-900 px-4 text-sm font-bold text-white">Salvar contato</button></div>
          </form>
        </div>
      )}
      {unitSupplier && (
        <div className="fixed inset-0 z-[70] grid place-items-center bg-forest-950/30 p-3">
          <form
            onSubmit={(event) => void saveUnit(event)}
            className="max-h-[95vh] w-full max-w-3xl overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-bold uppercase text-forest-700">
                  {unitSupplier.name}
                </p>
                <h2 className="text-xl font-bold">{originVocabulary(unitSupplier.supplierType).title}</h2>
              </div>
              <button type="button" onClick={() => setUnitSupplier(null)}>
                <X />
              </button>
            </div>
            {unitSupplier.supplierType === "COOPERATIVE" && (
              <p className="mt-4 rounded-xl border border-emerald-100 bg-emerald-50 p-3 text-sm text-emerald-950">
                Cadastre a unidade local da cooperativa como <b>Unidade da cooperativa</b>. Quando houver rastreabilidade até uma propriedade produtora, cadastre-a como <b>Fazenda / propriedade</b>.
              </p>
            )}
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <label className="text-sm font-semibold">
                {originVocabulary(unitSupplier.supplierType).name}
                <input required name="name" className={input} />
              </label>
              <label className="text-sm font-semibold">
                Tipo de origem
                <select
                  name="originType"
                  className={input}
                  defaultValue={unitSupplier.supplierType === "COOPERATIVE" ? "COOPERATIVE_UNIT" : unitSupplier.supplierType === "RURAL_PERSON" ? "FARM" : "ORIGIN_UNIT"}
                >
                  <option value="COOPERATIVE_UNIT">Unidade da cooperativa</option>
                  <option value="FARM">Fazenda / propriedade</option>
                  <option value="ORIGIN_UNIT">Unidade de origem / recebimento</option>
                </select>
              </label>
              <label className="text-sm font-semibold">
                CPF/CNPJ próprio
                <input name="taxId" className={input} />
              </label>
              <label className="text-sm font-semibold">
                Inscrição Estadual
                <input name="stateRegistration" className={input} />
              </label>
              <label className="text-sm font-semibold">
                País
                <select name="country" className={input} defaultValue="Brasil">
                  <option value="Brasil">Brasil</option>
                </select>
              </label>
              <label className="text-sm font-semibold">
                Estado
                <select
                  required
                  name="state"
                  className={input}
                  value={unitState}
                  onChange={(event) => {
                    setUnitState(event.target.value);
                    setUnitCity("");
                    setUnitIbgeCityCode("");
                  }}
                >
                  <option value="">Selecione o estado</option>
                  {states.map((state) => (
                    <option key={state} value={state}>
                      {state} — {stateNames[state]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm font-semibold">
                Município
                <select
                  required
                  name="municipality"
                  className={input}
                  value={unitCity}
                  onChange={(event) => {
                    const city = unitMunicipalities.find(
                      (item) => item.name === event.target.value,
                    );
                    setUnitCity(event.target.value);
                    setUnitIbgeCityCode(city?.ibgeCode ?? "");
                  }}
                  disabled={!unitState}
                >
                  <option value="">
                    {municipalityLoading
                      ? "Carregando municípios..."
                      : "Selecione o município"}
                  </option>
                  {unitMunicipalities.map((city) => (
                    <option key={city.ibgeCode} value={city.name}>
                      {city.name}
                    </option>
                  ))}
                </select>
              </label>
              <input
                type="hidden"
                name="ibgeCityCode"
                value={unitIbgeCityCode}
              />
              <label className="text-sm font-semibold">
                CEP
                <input
                  name="postalCode"
                  inputMode="numeric"
                  pattern="[0-9]{5}-?[0-9]{3}"
                  placeholder="00000-000"
                  autoComplete="postal-code"
                  value={formatBrazilianCep(unitCep)}
                  onChange={(event) => setUnitCep(brazilianCepDigits(event.target.value))}
                  className={input}
                />
                {unitCepLookup.statusText && (
                  <span className={`mt-1 block text-xs ${unitCepLookup.status === "found" ? "text-emerald-700" : unitCepLookup.status === "not-found" || unitCepLookup.status === "error" ? "text-amber-700" : "text-stone-500"}`}>
                    {unitCepLookup.statusText}
                  </span>
                )}
              </label>
              <label className="text-sm font-semibold">
                Bairro / Distrito / Localidade
                <input name="district" value={unitDistrict} onChange={(event) => setUnitDistrict(event.target.value)} className={input} />
              </label>
              <label className="text-sm font-semibold">
                Região cafeeira
                <select name="coffeeRegionId" className={input}>
                  <option value="">Selecione</option>
                  {regions
                    .filter((region) => region.state === unitState)
                    .map((region) => (
                      <option key={region.id} value={region.id}>
                        {region.name}
                      </option>
                    ))}
                </select>
              </label>
              <label className="text-sm font-semibold sm:col-span-2">
                Endereço
                <input name="address" value={unitAddress} onChange={(event) => setUnitAddress(event.target.value)} className={input} />
              </label>
              <label className="text-sm font-semibold sm:col-span-2">
                Complemento
                <input name="addressComplement" value={unitComplement} onChange={(event) => setUnitComplement(event.target.value)} className={input} />
              </label>
              <label className="text-sm font-semibold">
                Área de café (ha)
                <input
                  name="coffeeAreaHa"
                  type="number"
                  step="0.01"
                  className={input}
                />
              </label>
              <label className="text-sm font-semibold">
                Altitude (m)
                <input
                  name="altitudeMeters"
                  type="number"
                  step="0.01"
                  className={input}
                />
              </label>
              <label className="text-sm font-semibold">
                Espécie produzida
                <select
                  name="productionSpeciesId"
                  className={input}
                  value={productionSpeciesId}
                  onChange={(event) => {
                    setProductionSpeciesId(event.target.value);
                    setCultivarQuery("");
                    setSelectedCultivarIds([]);
                  }}
                >
                  <option value="">Opcional</option>
                  {species.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm font-semibold">
                Safra da produção
                <input
                  name="productionHarvest"
                  placeholder="2026/27"
                  className={input}
                />
              </label>
              <div className="sm:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold">
                    Cultivares produzidas (opcional)
                    {selectedCultivarIds.length > 0 && (
                      <span className="ml-2 font-normal text-forest-700">
                        {selectedCultivarIds.length} selecionada{selectedCultivarIds.length === 1 ? "" : "s"}
                      </span>
                    )}
                  </p>
                  {availableCultivars.length > 0 && (
                    <div className="flex gap-2">
                      <button type="button" className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold" onClick={() => setSelectedCultivarIds((current) => Array.from(new Set([...current, ...visibleCultivars.map((item) => item.id)])))}>
                        {cultivarQuery ? "Selecionar exibidas" : "Selecionar todas"}
                      </button>
                      <button type="button" className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold" onClick={() => setSelectedCultivarIds([])}>
                        Limpar
                      </button>
                    </div>
                  )}
                </div>
                {availableCultivars.length > 8 && (
                  <input type="search" value={cultivarQuery} onChange={(event) => setCultivarQuery(event.target.value)} placeholder="Buscar cultivar..." className={`${input} mt-2`} />
                )}
                <div className="mt-2 grid max-h-48 grid-cols-2 gap-2 overflow-y-auto rounded-xl border border-stone-200 bg-stone-50 p-2 sm:grid-cols-3 lg:grid-cols-4">
                  {visibleCultivars.map((cultivar) => {
                    const selected = selectedCultivarIds.includes(cultivar.id);
                    return (
                    <label
                      key={cultivar.id}
                      className={`cursor-pointer rounded-lg border px-2 py-2 text-xs ${selected ? "border-forest-700 bg-emerald-50 font-semibold text-forest-900" : "border-transparent bg-white"}`}
                    >
                      <input
                        type="checkbox"
                        name="cultivarIds"
                        value={cultivar.id}
                        checked={selected}
                        onChange={() => setSelectedCultivarIds((current) => selected ? current.filter((id) => id !== cultivar.id) : [...current, cultivar.id])}
                        className="mr-1"
                      />
                      {cultivar.name}
                    </label>
                    );
                  })}
                  {!visibleCultivars.length && (
                    <p className="col-span-full px-2 py-3 text-xs text-stone-500">
                      {productionSpeciesId ? "Nenhuma cultivar encontrada para esta busca." : "Selecione primeiro a espécie produzida."}
                    </p>
                  )}
                </div>
              </div>
            </div>
            <button className="mt-5 min-h-11 rounded-xl bg-forest-900 px-4 text-sm font-bold text-white">
              Salvar origem
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

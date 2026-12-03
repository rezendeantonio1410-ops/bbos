"use client";

import { useMemo } from "react";
import { BR_STATES, brMunicipalities, cityKey } from "@bbos/shared/br-municipalities";

/**
 * Estado e cidade sempre da lista oficial do IBGE: escolhe o estado e a lista
 * mostra só as cidades dele. Nada é digitado, então não há "londrins".
 */
export function StateSelect({ value, onChange, className, ariaLabel = "Estado", placeholder = "Estado", required }: { value: string; onChange: (uf: string) => void; className?: string; ariaLabel?: string; placeholder?: string; required?: boolean }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={className} aria-label={ariaLabel} required={required}>
      <option value="">{placeholder}</option>
      {BR_STATES.map((s) => <option key={s.uf} value={s.uf}>{s.uf} — {s.name}</option>)}
    </select>
  );
}

export function CitySelect({ state, value, onChange, className, ariaLabel = "Cidade", required }: { state: string; value: string; onChange: (city: string, ibgeCode: string) => void; className?: string; ariaLabel?: string; required?: boolean }) {
  const cities = useMemo(() => brMunicipalities(state), [state]);
  // Nome gravado antes da lista (ex.: "LONDRINA") aparece já como o oficial.
  const match = value ? cities.find((c) => cityKey(c.name) === cityKey(value)) : undefined;
  const outside = Boolean(value) && !match;
  return (
    <>
      <select
        value={match?.name ?? (outside ? `__fora__${value}` : "")}
        onChange={(e) => {
          const city = cities.find((c) => c.name === e.target.value);
          onChange(city?.name ?? "", city?.ibgeCode ?? "");
        }}
        disabled={!cities.length}
        className={className}
        aria-label={ariaLabel}
        aria-invalid={outside || undefined}
        required={required}
      >
        <option value="">{cities.length ? "Escolha a cidade" : "Escolha o estado primeiro"}</option>
        {outside && <option value={`__fora__${value}`} disabled>{value} (fora da lista)</option>}
        {cities.map((c) => <option key={c.ibgeCode} value={c.name}>{c.name}</option>)}
      </select>
      {outside && <span role="alert" className="mt-1 block text-[12px] font-semibold text-red-700">“{value}” não existe em {state}. Escolha a cidade na lista.</span>}
    </>
  );
}

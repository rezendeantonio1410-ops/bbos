"use client";

import { ROASTED_PRODUCT_LINES, PRODUCT_LINE_LABELS, type ProductLine } from "@bbos/shared/product-presentation";

/** Ordem das linhas na escolha: qualidade crescente, café verde por último. */
const LINE_ORDER: readonly string[] = [...ROASTED_PRODUCT_LINES, "GREEN_COFFEE"];

export type PickerVariant = {
  productVariantId: string;
  lineCode: string;
  line: string;
  product: string;
  sku: string;
  presentationGrams: number;
};

const grams = (g: number) => (g >= 1000 ? `${g / 1000} kg` : `${g} g`);

/** Linhas presentes na lista, na ordem de qualidade. */
export function pickerLines(variants: PickerVariant[]) {
  const present = new Map<string, string>();
  for (const v of variants) if (!present.has(v.lineCode)) present.set(v.lineCode, v.line);
  const rank = (code: string) => { const i = LINE_ORDER.indexOf(code); return i < 0 ? LINE_ORDER.length : i; };
  return [...present.entries()]
    .sort((a, b) => rank(a[0]) - rank(b[0]) || a[1].localeCompare(b[1], "pt-BR"))
    .map(([code, label]) => ({ code, label: PRODUCT_LINE_LABELS[code as ProductLine] ?? label }));
}

/** Produtos de uma linha, sem repetir o mesmo item, em ordem alfabética e de tamanho. */
export function pickerProducts(variants: PickerVariant[], lineCode: string) {
  const seen = new Set<string>();
  return variants
    .filter((v) => v.lineCode === lineCode && !seen.has(v.productVariantId) && seen.add(v.productVariantId))
    .sort((a, b) => a.product.localeCompare(b.product, "pt-BR") || a.presentationGrams - b.presentationGrams);
}

/**
 * Escolha do item em dois passos: primeiro a linha (Superior → Raros), depois
 * só os produtos dela. Evita confundir cafés de nomes parecidos em linhas
 * diferentes. Se o item já tem produto, a linha vem dele.
 */
export function LineProductPicker({
  variants, lineCode, variantId, takenIds = [], disabled, showSku, onChange,
}: {
  variants: PickerVariant[];
  lineCode?: string;
  variantId: string;
  takenIds?: string[];
  disabled?: boolean;
  showSku?: boolean;
  onChange: (next: { lineCode: string; variantId: string }) => void;
}) {
  const lines = pickerLines(variants);
  const current = lineCode || variants.find((v) => v.productVariantId === variantId)?.lineCode || "";
  const products = current ? pickerProducts(variants, current) : [];
  const box = "rounded-lg border bg-white px-2.5 py-1.5 text-xs disabled:cursor-not-allowed disabled:bg-stone-100 disabled:text-stone-400";
  return (
    <div className="flex gap-1.5">
      <select
        aria-label="Linha"
        disabled={disabled}
        value={current}
        onChange={(e) => {
          const next = e.target.value;
          const keep = variants.some((v) => v.productVariantId === variantId && v.lineCode === next);
          onChange({ lineCode: next, variantId: keep ? variantId : "" });
        }}
        className={`${box} w-[7.5rem] shrink-0 font-semibold`}
      >
        <option value="">Linha</option>
        {lines.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
      </select>
      <select
        aria-label="Produto"
        disabled={disabled || !current}
        value={variantId}
        onChange={(e) => onChange({ lineCode: current, variantId: e.target.value })}
        className={`${box} min-w-0 flex-1`}
      >
        <option value="">{current ? "Produto" : "Escolha a linha primeiro"}</option>
        {products.map((v) => (
          <option key={v.productVariantId} value={v.productVariantId} disabled={takenIds.includes(v.productVariantId) && v.productVariantId !== variantId}>
            {v.product} · {grams(v.presentationGrams)}{showSku ? ` · ${v.sku}` : ""}
          </option>
        ))}
      </select>
    </div>
  );
}

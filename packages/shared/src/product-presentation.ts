export const PRODUCT_LINES = [
  "GREEN_COFFEE",
  "RAROS",
  "EPICOS",
  "CLASSICOS",
  "GOURMET",
  "SUPERIOR",
] as const;
export type ProductLine = (typeof PRODUCT_LINES)[number];
/** Linhas torradas em qualidade crescente (da esquerda para a direita). */
export const ROASTED_PRODUCT_LINES = [
  "SUPERIOR",
  "GOURMET",
  "CLASSICOS",
  "EPICOS",
  "RAROS",
] as const;
export type ProductPresentationWeightG = 250 | 500 | 1000 | 30000 | 60000;
export const PRODUCT_LINE_LABELS: Record<ProductLine, string> = {
  GREEN_COFFEE: "Café Verde",
  RAROS: "Raros",
  EPICOS: "Épicos",
  CLASSICOS: "Clássicos",
  GOURMET: "Gourmet",
  SUPERIOR: "Superior",
};
export const PRODUCT_LINE_META: Record<
  ProductLine,
  { slug: string; description: string; positioning: string; sortOrder: number }
> = {
  GREEN_COFFEE: {
    slug: "cafe-verde",
    description:
      "Café verde comercializável, com cadastro fiscal e logístico próprio.",
    positioning: "Matéria-prima e exportação",
    sortOrder: 6,
  },
  RAROS: {
    slug: "raros",
    description:
      "Microlotes de disponibilidade excepcional e expressão singular.",
    positioning: "Exclusividade e origem",
    sortOrder: 1,
  },
  EPICOS: {
    slug: "epicos",
    description: "Cafés de alta complexidade para experiências memoráveis.",
    positioning: "Experiência e descoberta",
    sortOrder: 2,
  },
  CLASSICOS: {
    slug: "classicos",
    description: "Perfis consistentes para consumo recorrente e versátil.",
    positioning: "Consistência e equilíbrio",
    sortOrder: 3,
  },
  GOURMET: {
    slug: "gourmet",
    description: "Cafés equilibrados com qualidade acessível e confiável.",
    positioning: "Qualidade cotidiana",
    sortOrder: 4,
  },
  SUPERIOR: {
    slug: "superior",
    description: "Cafés de entrada, bem torrados, para o dia a dia com o melhor custo.",
    positioning: "Entrada e custo",
    sortOrder: 5,
  },
};
export const PRODUCT_PRESENTATION_RULES: Readonly<
  Record<ProductLine, readonly ProductPresentationWeightG[]>
> = {
  GREEN_COFFEE: [1000, 30000, 60000],
  RAROS: [250],
  EPICOS: [250],
  CLASSICOS: [250, 500, 1000],
  GOURMET: [250, 500, 1000],
  SUPERIOR: [250, 500, 1000],
};
export type CreateProductSkuInput = {
  line: ProductLine;
  productName: string;
  sku: string;
  packageWeightG: number;
};
export type CatalogSku = CreateProductSkuInput & {
  id: string;
  commercialUnit: "UN" | "KG";
  active: boolean;
  stockUnits: number;
  salesAmount: number;
  grossWeightG: number;
  packageWidthCm: number;
  packageHeightCm: number;
  packageDepthCm: number;
  retailPrice: number;
  maxDiscountPercent: number;
  minimumPrice: number;
  gtin?: string | null;
  ncm: string;
  originCode: number;
  cest?: string | null;
  productionType: "P" | "T";
  fiscalValidated: boolean;
  blingSync?: {
    state:
      | "SYNCED"
      | "QUEUED"
      | "PROCESSING"
      | "RETRYING"
      | "PENDING_VALIDATION"
      | "NOT_QUEUED";
    label: string;
    lastError?: string | null;
  };
};
export type CatalogProduct = {
  id: string;
  line: ProductLine;
  name: string;
  active: boolean;
  commercialKind: "STANDARD" | "WHITE_LABEL";
  baseCoffeeProductId?: string | null;
  baseCoffeeProductName?: string | null;
  marginPercent: number;
  productionKg: number;
  storefrontImages?: StorefrontProductImage[];
  skus: CatalogSku[];
};

export type StorefrontProductImage = {
  id: string;
  fileName: string;
  mimeType: string;
  sortOrder: number;
  isPrimary: boolean;
  useInHero: boolean;
  updatedAt: string;
};

export type ProductionVariantEligibility = {
  id: string;
  active: boolean;
  netWeightGrams: number;
  product: {
    active: boolean;
    productLine: { active: boolean; code: ProductLine };
  };
};

export function validateProductionVariantEligibility<
  T extends ProductionVariantEligibility,
>(variant: T | null | undefined): T {
  if (!variant) throw new Error("Apresentação/SKU não encontrada.");
  if (!variant.active) throw new Error("A apresentação/SKU está inativa.");
  if (!variant.product.active) throw new Error("O produto está inativo.");
  if (!variant.product.productLine.active)
    throw new Error("A linha de produto está inativa.");
  // A variante identifica a linha e o perfil enquanto a torra permanece a
  // granel, em kg. O formato do pacote só é validado no catálogo/embalagem.
  return variant;
}

export function resolveLegacyProductVariant<
  T extends { id: string; sku: string },
>(legacySku: string | null | undefined, variants: readonly T[]): T | null {
  const normalized = legacySku?.trim().toLocaleUpperCase("pt-BR");
  if (!normalized) return null;
  const matches = variants.filter(
    (variant) => variant.sku.trim().toLocaleUpperCase("pt-BR") === normalized,
  );
  return matches.length === 1 ? matches[0]! : null;
}
export type CreateCatalogProductInput = CreateProductSkuInput & {
  productCode?: string;
  description?: string;
  commercialKind?: "STANDARD" | "WHITE_LABEL";
  baseCoffeeProductId?: string;
  commercialUnit: "UN" | "KG";
  active: boolean;
  grossWeightG: number;
  packageWidthCm: number;
  packageHeightCm: number;
  packageDepthCm: number;
  retailPrice: number;
  maxDiscountPercent: number;
  gtin?: string;
  ncm: string;
  originCode: number;
  cest?: string;
  productionType: "P" | "T";
  fiscalValidated: boolean;
};

export type CreateProductVariantInput = {
  sku: string;
  packageWeightG: number;
  commercialUnit: "UN" | "KG";
  active: boolean;
  grossWeightG: number;
  packageWidthCm: number;
  packageHeightCm: number;
  packageDepthCm: number;
  retailPrice: number;
  maxDiscountPercent: number;
  gtin?: string;
  ncm: string;
  originCode: number;
  cest?: string;
  productionType: "P" | "T";
  fiscalValidated: boolean;
};

const digits = (value: unknown) => String(value ?? "").replace(/\D/g, "");

export function isValidGtin(value: string) {
  const normalized = digits(value);
  if (![8, 12, 13, 14].includes(normalized.length)) return false;
  const body = normalized.slice(0, -1);
  const expected = Number(normalized.at(-1));
  const sum = [...body]
    .reverse()
    .reduce(
      (total, item, index) => total + Number(item) * (index % 2 === 0 ? 3 : 1),
      0,
    );
  return (10 - (sum % 10)) % 10 === expected;
}

export function validateCreateCatalogProduct(
  input: CreateCatalogProductInput,
): CreateCatalogProductInput {
  const base = validateCreateProductSku(input);
  const grossWeightG = Number(input.grossWeightG);
  const retailPrice = Number(input.retailPrice);
  const maxDiscountPercent = Number(input.maxDiscountPercent);
  const packageWidthCm = Number(input.packageWidthCm);
  const packageHeightCm = Number(input.packageHeightCm);
  const packageDepthCm = Number(input.packageDepthCm);
  const ncm = digits(input.ncm);
  const cest = digits(input.cest);
  const gtin = digits(input.gtin);
  const originCode = Number(input.originCode);
  const commercialKind = input.commercialKind ?? "STANDARD";
  const baseCoffeeProductId = String(input.baseCoffeeProductId ?? "").trim();

  if (!["STANDARD", "WHITE_LABEL"].includes(commercialKind))
    throw new Error("Tipo comercial do produto inválido.");
  if (commercialKind === "WHITE_LABEL" && base.line === "GREEN_COFFEE")
    throw new Error("White Label deve pertencer a uma linha de café torrado.");
  if (commercialKind === "WHITE_LABEL" && !baseCoffeeProductId)
    throw new Error(
      "Selecione a linha e o café-base em que este White Label se enquadra.",
    );

  if (!Number.isFinite(grossWeightG) || grossWeightG < base.packageWeightG)
    throw new Error("O peso bruto não pode ser menor que o peso líquido.");
  if (
    [packageWidthCm, packageHeightCm, packageDepthCm].some(
      (value) => !Number.isFinite(value) || value <= 0,
    )
  )
    throw new Error("Informe largura, altura e profundidade maiores que zero.");
  if (!Number.isFinite(retailPrice) || retailPrice <= 0)
    throw new Error("Informe um preço de venda maior que zero.");
  if (
    !Number.isFinite(maxDiscountPercent) ||
    maxDiscountPercent < 0 ||
    maxDiscountPercent > 100
  )
    throw new Error("O desconto máximo deve ficar entre 0% e 100%.");
  if (!/^\d{8}$/.test(ncm)) throw new Error("O NCM deve conter 8 dígitos.");
  if (cest && !/^\d{7}$/.test(cest))
    throw new Error("O CEST deve conter 7 dígitos.");
  if (!Number.isInteger(originCode) || originCode < 0 || originCode > 8)
    throw new Error("A origem fiscal deve ficar entre 0 e 8.");
  if (gtin && !isValidGtin(gtin))
    throw new Error("O GTIN/EAN informado é inválido.");
  if (!["P", "T"].includes(input.productionType))
    throw new Error("Tipo de produção inválido.");

  return {
    ...input,
    ...base,
    grossWeightG,
    retailPrice,
    maxDiscountPercent,
    packageWidthCm,
    packageHeightCm,
    packageDepthCm,
    ncm,
    cest: cest || undefined,
    gtin: gtin || undefined,
    originCode,
    commercialKind,
    baseCoffeeProductId:
      commercialKind === "WHITE_LABEL" ? baseCoffeeProductId : undefined,
  };
}

export const normalizeProductCode = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .toLocaleUpperCase("pt-BR");

export const productSlug = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

type CatalogIdentityProduct = Omit<CatalogProduct, "skus"> & {
  skus: Array<
    CreateProductSkuInput &
      Pick<
        CatalogSku,
        "id" | "commercialUnit" | "active" | "stockUnits" | "salesAmount"
      >
  >;
};

export const PRODUCT_CATALOG_DEMO: CatalogIdentityProduct[] = [
  {
    id: "classicos-caramelo",
    line: "CLASSICOS",
    name: "Caramelo",
    active: true,
    commercialKind: "STANDARD",
    marginPercent: 22.8,
    productionKg: 1480,
    skus: [
      {
        id: "sku-caramelo-500",
        line: "CLASSICOS",
        productName: "Caramelo",
        sku: "CLA-CAR-500",
        packageWeightG: 500,
        commercialUnit: "UN",
        active: true,
        stockUnits: 1240,
        salesAmount: 98600,
      },
      {
        id: "sku-caramelo-1k",
        line: "CLASSICOS",
        productName: "Caramelo",
        sku: "CLA-CAR-1K",
        packageWeightG: 1000,
        commercialUnit: "UN",
        active: true,
        stockUnits: 680,
        salesAmount: 74100,
      },
    ],
  },
  {
    id: "classicos-doce-leite",
    line: "CLASSICOS",
    name: "Doce de Leite",
    active: true,
    commercialKind: "STANDARD",
    marginPercent: 21.6,
    productionKg: 1160,
    skus: [
      {
        id: "sku-doce-500",
        line: "CLASSICOS",
        productName: "Doce de Leite",
        sku: "CLA-DOC-500",
        packageWeightG: 500,
        commercialUnit: "UN",
        active: true,
        stockUnits: 940,
        salesAmount: 81200,
      },
      {
        id: "sku-doce-1k",
        line: "CLASSICOS",
        productName: "Doce de Leite",
        sku: "CLA-DOC-1K",
        packageWeightG: 1000,
        commercialUnit: "UN",
        active: true,
        stockUnits: 430,
        salesAmount: 53800,
      },
    ],
  },
  {
    id: "classicos-aureo",
    line: "CLASSICOS",
    name: "Áureo",
    active: true,
    commercialKind: "STANDARD",
    marginPercent: 24.1,
    productionKg: 920,
    skus: [
      {
        id: "sku-aureo-500",
        line: "CLASSICOS",
        productName: "Áureo",
        sku: "CLA-AUR-500",
        packageWeightG: 500,
        commercialUnit: "UN",
        active: true,
        stockUnits: 760,
        salesAmount: 69400,
      },
      {
        id: "sku-aureo-1k",
        line: "CLASSICOS",
        productName: "Áureo",
        sku: "CLA-AUR-1K",
        packageWeightG: 1000,
        commercialUnit: "UN",
        active: true,
        stockUnits: 380,
        salesAmount: 44700,
      },
    ],
  },
  {
    id: "gourmet-melpo",
    line: "GOURMET",
    name: "Melpo",
    active: true,
    commercialKind: "STANDARD",
    marginPercent: 25.3,
    productionKg: 780,
    skus: [
      {
        id: "sku-melpo-500",
        line: "GOURMET",
        productName: "Melpo",
        sku: "GOU-MEL-500",
        packageWeightG: 500,
        commercialUnit: "UN",
        active: true,
        stockUnits: 620,
        salesAmount: 62200,
      },
      {
        id: "sku-melpo-1k",
        line: "GOURMET",
        productName: "Melpo",
        sku: "GOU-MEL-1K",
        packageWeightG: 1000,
        commercialUnit: "UN",
        active: true,
        stockUnits: 310,
        salesAmount: 38200,
      },
    ],
  },
];
export class ProductPresentationRuleError extends Error {
  readonly line: ProductLine;
  readonly packageWeightG: number;
  constructor(message: string, line: ProductLine, packageWeightG: number) {
    super(message);
    this.name = "ProductPresentationRuleError";
    this.line = line;
    this.packageWeightG = packageWeightG;
  }
}
export const isProductLine = (value: unknown): value is ProductLine =>
  typeof value === "string" && PRODUCT_LINES.includes(value as ProductLine);
export const getAllowedPresentations = (
  line: ProductLine,
): readonly ProductPresentationWeightG[] => PRODUCT_PRESENTATION_RULES[line];
export const isPresentationAllowed = (
  line: ProductLine,
  packageWeightG: number,
): packageWeightG is ProductPresentationWeightG =>
  PRODUCT_PRESENTATION_RULES[line].some((weight) => weight === packageWeightG);
export function assertProductPresentationAllowed(
  line: ProductLine,
  packageWeightG: number,
): asserts packageWeightG is ProductPresentationWeightG {
  if (isPresentationAllowed(line, packageWeightG)) return;
  const allowed = PRODUCT_PRESENTATION_RULES[line]
    .map((weight) => (weight === 1000 ? "1 kg" : `${weight} g`))
    .join(" ou ");
  throw new ProductPresentationRuleError(
    `${PRODUCT_LINE_LABELS[line]} permite somente apresentação ${allowed}.`,
    line,
    packageWeightG,
  );
}
export function validateCreateProductSku(
  input: CreateProductSkuInput,
): CreateProductSkuInput {
  if (!isProductLine(input.line)) throw new Error("Linha de produto inválida.");
  if (!input.productName.trim()) throw new Error("Produto é obrigatório.");
  if (!input.sku.trim()) throw new Error("SKU é obrigatório.");
  assertProductPresentationAllowed(input.line, input.packageWeightG);
  return {
    ...input,
    productName: input.productName.trim(),
    sku: input.sku.trim().toLocaleUpperCase("pt-BR"),
  };
}

export function assertCatalogSkuAvailable(
  catalog: readonly CatalogIdentityProduct[],
  input: CreateProductSkuInput,
) {
  const valid = validateCreateProductSku(input);
  const normalizedName = valid.productName.toLocaleLowerCase("pt-BR");
  const duplicateSku = catalog.some((product) =>
    product.skus.some(
      (variant) =>
        variant.sku.toLocaleUpperCase("pt-BR") ===
        valid.sku.toLocaleUpperCase("pt-BR"),
    ),
  );
  if (duplicateSku) throw new Error(`O SKU ${valid.sku} já está cadastrado.`);
  const product = catalog.find(
    (item) =>
      item.line === valid.line &&
      item.name.toLocaleLowerCase("pt-BR") === normalizedName,
  );
  if (
    product?.skus.some(
      (variant) => variant.packageWeightG === valid.packageWeightG,
    )
  ) {
    const presentation =
      valid.packageWeightG === 1000 ? "1 kg" : `${valid.packageWeightG} g`;
    throw new Error(
      `${valid.productName} já possui a apresentação ${presentation}.`,
    );
  }
  return valid;
}

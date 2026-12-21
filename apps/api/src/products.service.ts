import { Injectable } from "@nestjs/common";
import {
  getAllowedPresentations,
  PRODUCT_LINE_LABELS,
  PRODUCT_LINES,
  validateCreateProductSku,
  validateCreateCatalogProduct,
  type CreateProductSkuInput,
  type CreateCatalogProductInput,
  type CreateProductVariantInput,
  type ProductLine,
  // @ts-expect-error Nest uses legacy Node resolution; runtime resolves the package export.
} from "@bbos/shared/product-presentation";
import { ProductsRepository } from "./products.repository";

@Injectable()
export class ProductsService {
  constructor(private readonly repository: ProductsRepository) {}

  listCatalog(companyId: string) {
    return this.repository.listCatalog(companyId);
  }

  listLines(companyId: string) {
    return this.repository.listLines(companyId);
  }

  getProduct(id: string, companyId: string) {
    return this.repository.findProduct(id, companyId);
  }

  createProduct(input: CreateCatalogProductInput, companyId: string) {
    validateCreateCatalogProduct(input);
    return this.repository.createProduct(input, companyId);
  }

  suggestNcm(companyId: string, kind: "ROASTED" | "GREEN") {
    return this.repository.suggestNcm(companyId, kind);
  }

  createVariant(
    productId: string,
    input: CreateProductVariantInput,
    companyId: string,
  ) {
    return this.repository.createVariant(productId, input, companyId);
  }

  managementVariants(companyId: string) {
    return this.repository.managementVariants(companyId);
  }

  updateCatalogStatus(
    id: string,
    input: { name?: string; active?: boolean },
    companyId: string,
  ) {
    return this.repository.updateCatalogStatus(id, input, companyId);
  }

  updateProduct(
    id: string,
    input: {
      name?: string;
      description?: string;
      active?: boolean;
      commercialKind?: "STANDARD" | "WHITE_LABEL";
      baseCoffeeProductId?: string | null;
    },
    companyId: string,
  ) {
    return this.repository.updateProduct(id, input, companyId);
  }

  updateVariant(id: string, input: { active: boolean }, companyId: string) {
    return this.repository.updateVariant(id, input, companyId);
  }

  confirmVariantFiscal(
    id: string,
    input: Parameters<ProductsRepository["confirmVariantFiscal"]>[1],
    companyId: string,
  ) {
    return this.repository.confirmVariantFiscal(id, input, companyId);
  }

  addStorefrontImage(
    productId: string,
    companyId: string,
    file: { originalname: string; mimetype: string; buffer: Buffer },
  ) {
    return this.repository.addStorefrontImage(productId, companyId, file);
  }

  updateStorefrontImage(
    productId: string,
    imageId: string,
    companyId: string,
    input: { isPrimary?: boolean; useInHero?: boolean; sortOrder?: number },
  ) {
    return this.repository.updateStorefrontImage(
      productId,
      imageId,
      companyId,
      input,
    );
  }

  deleteStorefrontImage(productId: string, imageId: string, companyId: string) {
    return this.repository.deleteStorefrontImage(productId, imageId, companyId);
  }

  listPublicStorefrontImages(companyId: string) {
    return this.repository.listPublicStorefrontImages(companyId);
  }

  getPublicStorefrontImage(imageId: string, companyId: string) {
    return this.repository.getPublicStorefrontImage(imageId, companyId);
  }

  getPresentationRules() {
    return PRODUCT_LINES.map((line: ProductLine) => ({
      line,
      label: PRODUCT_LINE_LABELS[line],
      presentations: getAllowedPresentations(line),
    }));
  }

  getPresentationsForLine(line: ProductLine) {
    return {
      line,
      label: PRODUCT_LINE_LABELS[line],
      presentations: getAllowedPresentations(line),
    };
  }

  validateSku(input: CreateProductSkuInput) {
    return { valid: true, sku: validateCreateProductSku(input) };
  }
}

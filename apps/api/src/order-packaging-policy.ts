import type { Prisma } from "@bbos/database";

export function isSignaPackagingOrder(customerName?: string | null, partner?: { name?: string | null; portalAccessLevel?: string | null } | null) {
  const signa = (name?: string | null) => String(name ?? "").trim().toLowerCase() === "signa coffee";
  return signa(customerName) || (partner?.portalAccessLevel === "DISTRIBUTOR" && signa(partner.name));
}

/** Resolve the owner from trusted order data, including Signa fiscal recipients. */
export async function customerSuppliesPackaging(
  tx: Prisma.TransactionClient, companyId: string, salesOrderItemId?: string,
): Promise<boolean> {
  if (!salesOrderItemId) return false;
  const rows = await tx.$queryRawUnsafe<Array<{ supplied: boolean }>>(
    `SELECT (LOWER(TRIM(c.name))='signa coffee' OR
             (p."portalAccessLevel"='DISTRIBUTOR' AND LOWER(TRIM(p.name))='signa coffee')) AS supplied
       FROM "SalesOrderItem" i
       JOIN "SalesOrder" o ON o.id=i."salesOrderId" AND o."companyId"=i."companyId"
       JOIN "Customer" c ON c.id=o."customerId" AND c."companyId"=o."companyId"
       LEFT JOIN "StorefrontPartner" p ON p.id=o."createdByStorefrontPartnerId" AND p."companyId"=o."companyId"
      WHERE i.id=$1 AND i."companyId"=$2`,
    salesOrderItemId, companyId,
  );
  return rows[0]?.supplied === true;
}

export function suppliedPackagingMaterials<T extends { materialType: string; materialName: string; unitCost: number }>(materials: T[], supplied: boolean): T[] {
  return materials.map((item) => supplied && item.materialType === "PACKAGE"
    ? { ...item, materialName: `${item.materialName} · fornecida pela Signa`, unitCost: 0 }
    : { ...item });
}

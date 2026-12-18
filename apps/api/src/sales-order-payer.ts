/**
 * Who owes the receivable of an order. Usually the order customer; when the
 * NF-e goes to someone else (Signa billing straight to its client), the
 * payer recorded on the order (raw column "payerCustomerId").
 */
type RawQuery = { $queryRawUnsafe<T = unknown>(query: string, ...values: unknown[]): Promise<T> };

export async function receivableCustomerId(database: Partial<RawQuery> | object, orderId: string, orderCustomerId: string): Promise<string> {
  // Test doubles without raw SQL keep the order customer.
  if (!("$queryRawUnsafe" in database) || typeof database.$queryRawUnsafe !== "function") return orderCustomerId;
  const rows = await database.$queryRawUnsafe<Array<{ payerCustomerId: string | null }>>(
    `SELECT "payerCustomerId" FROM "SalesOrder" WHERE id=$1`,
    orderId,
  );
  return rows?.[0]?.payerCustomerId || orderCustomerId;
}

/** SQL for the customer whose credit and receivables an order uses. */
export const ORDER_PAYER_SQL = (alias: string) => `COALESCE(${alias}."payerCustomerId",${alias}."customerId")`;

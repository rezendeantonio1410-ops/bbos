import { CUSTOMER_PRICE_PROFILE_ALIASES } from "@bbos/shared";

export function customerPriceProfilePredicate() {
  const groups = new Map<string, string[]>();
  for (const [alias, profile] of Object.entries(CUSTOMER_PRICE_PROFILE_ALIASES)) {
    const list = groups.get(profile) ?? []; list.push(alias); groups.set(profile, list);
  }
  const quote = (value: string) => "'" + value.replace(/'/g, "''") + "'";
  const normalized = `btrim(regexp_replace(translate(lower(COALESCE(c.segment,'')), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc'), '[^a-z0-9]+', ' ', 'g'))`;
  const cases = [...groups].map(([profile, aliases]) => `WHEN ${normalized} IN (${aliases.map(quote).join(',')}) THEN ${quote(profile)}`).join(' ');
  const whiteLabelAliases = (groups.get("WHITE_LABEL") ?? []).map(quote).join(',');
  // Existing negotiated White Label prices remain authoritative even when no generic
  // White Label base row exists for that SKU. The resolver still applies the private
  // price, scoped to this exact company/customer/variant/currency and validity window.
  return `(sc.code = CASE ${cases} ELSE sc.code END OR (
    ${normalized} IN (${whiteLabelAliases}) AND EXISTS (
      SELECT 1 FROM "CustomerProductPrice" negotiated
      WHERE negotiated."companyId"=c."companyId" AND negotiated."customerId"=c.id
        AND negotiated."productVariantId"=pp."productVariantId" AND negotiated.currency=pp.currency
        AND negotiated.active=true
        AND (negotiated."validFrom" IS NULL OR negotiated."validFrom"<=NOW())
        AND (negotiated."validUntil" IS NULL OR negotiated."validUntil">=NOW())
    )
  ))`;
}

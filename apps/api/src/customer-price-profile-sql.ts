import { CUSTOMER_PRICE_PROFILE_ALIASES } from "@bbos/shared";

export function customerPriceProfilePredicate() {
  const groups = new Map<string, string[]>();
  for (const [alias, profile] of Object.entries(CUSTOMER_PRICE_PROFILE_ALIASES)) {
    const list = groups.get(profile) ?? []; list.push(alias); groups.set(profile, list);
  }
  const quote = (value: string) => "'" + value.replace(/'/g, "''") + "'";
  const normalized = `btrim(regexp_replace(translate(lower(COALESCE(c.segment,'')), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc'), '[^a-z0-9]+', ' ', 'g'))`;
  const cases = [...groups].map(([profile, aliases]) => `WHEN ${normalized} IN (${aliases.map(quote).join(',')}) THEN ${quote(profile)}`).join(' ');
  return `sc.code = CASE ${cases} ELSE sc.code END`;
}

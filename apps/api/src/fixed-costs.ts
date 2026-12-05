export type FixedGroup = "rent" | "marketing" | "payroll" | "other";
export type FixedItem = { label: string; category: string; group: FixedGroup; monthly: number; source: "cadastro" | "media-90-dias" };

const norm = (s: string) => s.trim().toLocaleLowerCase("pt-BR");

/**
 * Custo fixo mensal para a projeção.
 * 1) Despesas fixas cadastradas (RecurringExpense ativas) valem pelo valor mensal.
 * 2) Categorias de contas a pagar sem nenhuma despesa cadastrada entram pela média dos últimos 90 dias (total/3).
 */
export function monthlyFixedCosts(
  recurring: Array<{ label: string; category: string; amount: number }>,
  payables: Array<{ category: string; total: number }>,
  group: (category: string) => FixedGroup,
): { fixed: Record<FixedGroup, number>; items: FixedItem[] } {
  const fixed: Record<FixedGroup, number> = { rent: 0, marketing: 0, payroll: 0, other: 0 };
  const items: FixedItem[] = [];
  const covered = new Set<string>();
  for (const r of recurring) {
    const amount = Number(r.amount) || 0;
    if (amount <= 0) continue;
    const g = group(r.category);
    fixed[g] += amount;
    covered.add(norm(r.category));
    items.push({ label: r.label, category: r.category, group: g, monthly: Math.round(amount * 100) / 100, source: "cadastro" });
  }
  for (const p of payables) {
    if (covered.has(norm(p.category))) continue;
    const monthly = (Number(p.total) || 0) / 3;
    if (monthly <= 0) continue;
    const g = group(p.category);
    fixed[g] += monthly;
    items.push({ label: p.category, category: p.category, group: g, monthly: Math.round(monthly * 100) / 100, source: "media-90-dias" });
  }
  items.sort((a, b) => b.monthly - a.monthly);
  return { fixed, items };
}

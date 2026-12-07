import { computePlan, type PlanningAssumptions, type PlanningResult, type PlanningMonthStatus } from '@bbos/shared';
export function planningExpenseBreakdown(a: PlanningAssumptions, result: PlanningResult & { statuses?: PlanningMonthStatus[] }) {
  const included = result.months.filter((_, i) => result.statuses?.[i] !== 'nodata');
  const round = (v: number) => Math.round(v * 100) / 100;
  const rows = a.expenses.map(e => ({ id: e.id, label: e.label, monthly: e.monthly, months: included.filter(m => m.month >= (e.startMonth ?? 1)).length })).map(e => ({ ...e, amount: round(e.monthly * e.months) }));
  const plan = computePlan(a);
  const marketingPremise = round(included.reduce((sum, m) => sum + (plan.months.find(p => p.month === m.month)?.marketing ?? 0), 0));
  const expensePremise = round(rows.reduce((sum, e) => sum + e.amount, 0));
  return { rows, expensePremise, marketingPremise, expenseAdjustment: round(result.totals.expenses - expensePremise), marketingAdjustment: round(result.totals.marketing - marketingPremise), total: round(result.totals.expenses + result.totals.marketing), months: included };
}

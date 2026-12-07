import { salesGroup, type SalesGroup } from "./sales-group";

/**
 * Tendências do Painel executivo. A receita vem das notas fiscais de venda
 * autorizadas (desde a NF 000001, Bling + BBOS); as despesas entram no mês a
 * que pertencem (competência). Funções puras, testadas em executive-trends.test.ts.
 */

export type FiscalSale = {
  day: string; // AAAA-MM-DD
  amount: number;
  customerKey: string; // id do cliente ou nome do destinatário
  customerName: string;
  segment: string | null;
  partnerB2B: boolean;
  webStore: boolean;
};

export type PayableRow = { day: string; category: string; amount: number; paidAt?: string | null };

/** Categorias de compra de estoque: viram custo quando o café é vendido, não no mês da compra. */
const STOCK_CATEGORIES = ["COMPRA_CAFE_VERDE", "Café verde", "Compra de café verde"];
const FINANCE_CATEGORIES = ["Tarifas bancárias", "Juros", "Juros e multas", "IOF"];
const RENT = "Aluguel";

const monthOf = (day: string) => day.slice(0, 7);
const round = (n: number) => Math.round(n * 100) / 100;
const prevMonth = (key: string) => {
  const [y = 0, m = 1] = key.split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
};
const nextMonth = (key: string) => {
  const [y = 0, m = 1] = key.split("-").map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
};

/** Meses de `from` até `to` (AAAA-MM), inclusive. */
export function monthRange(from: string, to: string) {
  const out: string[] = [];
  for (let key = from; key <= to && out.length < 120; key = nextMonth(key)) out.push(key);
  return out;
}

/**
 * Aluguel por competência: é pago depois de vencido, então o pagamento do mês M
 * é o aluguel do mês M-1. O que passar do valor fixo é juros (despesa financeira
 * do mês do pagamento). Do primeiro mês de aluguel até o mês atual, mês sem
 * pagamento entra com o valor fixo previsto.
 */
export function rentByCompetence(payments: Array<{ day: string; amount: number }>, monthlyRent: number | null, currentMonth: string) {
  const rent = new Map<string, number>();
  const interest = new Map<string, number>();
  const expected = new Set<string>();
  for (const p of [...payments].sort((a, b) => a.day.localeCompare(b.day))) {
    const competence = prevMonth(monthOf(p.day));
    const base = monthlyRent && p.amount > monthlyRent ? monthlyRent : p.amount;
    rent.set(competence, round((rent.get(competence) ?? 0) + base));
    if (monthlyRent && p.amount > monthlyRent) interest.set(monthOf(p.day), round((interest.get(monthOf(p.day)) ?? 0) + p.amount - monthlyRent));
  }
  const first = [...rent.keys()].sort()[0];
  if (first && monthlyRent) {
    for (const key of monthRange(first, currentMonth)) {
      if (!rent.has(key)) {
        rent.set(key, monthlyRent);
        expected.add(key);
      }
    }
  }
  return { rent, interest, expected };
}

export type TrendMonth = {
  month: string;
  revenue: number;
  invoices: number;
  operating: number;
  rent: number;
  finance: number;
  expenses: number;
  result: number;
  rentExpected: boolean;
  partial: boolean;
};

export function monthlyTrend(input: { sales: FiscalSale[]; payables: PayableRow[]; monthlyRent: number | null; currentMonth: string; today: string }) {
  const revenue = new Map<string, { value: number; count: number }>();
  for (const s of input.sales) {
    const key = monthOf(s.day);
    const cur = revenue.get(key) ?? { value: 0, count: 0 };
    revenue.set(key, { value: cur.value + s.amount, count: cur.count + 1 });
  }
  const rentPayments = input.payables.filter((p) => p.category === RENT).map((p) => ({ day: p.paidAt ?? p.day, amount: p.amount }));
  const rent = rentByCompetence(rentPayments, input.monthlyRent, input.currentMonth);
  const operating = new Map<string, number>();
  const finance = new Map<string, number>(rent.interest);
  for (const p of input.payables) {
    if (p.category === RENT || STOCK_CATEGORIES.includes(p.category)) continue;
    const key = monthOf(p.day);
    const target = FINANCE_CATEGORIES.includes(p.category) ? finance : operating;
    target.set(key, (target.get(key) ?? 0) + p.amount);
  }
  const keys = [...revenue.keys(), ...operating.keys(), ...rent.rent.keys()].filter((k) => k <= input.currentMonth).sort();
  if (!keys.length) return [] as TrendMonth[];
  return monthRange(keys[0]!, input.currentMonth).map((month): TrendMonth => {
    const r = round(revenue.get(month)?.value ?? 0);
    const o = round(operating.get(month) ?? 0);
    const a = round(rent.rent.get(month) ?? 0);
    const f = round(finance.get(month) ?? 0);
    const expenses = round(o + a + f);
    return { month, revenue: r, invoices: revenue.get(month)?.count ?? 0, operating: o, rent: a, finance: f, expenses, result: round(r - expenses), rentExpected: rent.expected.has(month), partial: month === input.currentMonth };
  });
}

/** Mix por grupo de venda em cada mês (mesmos grupos dos relatórios). */
export function monthlyMix(sales: FiscalSale[], months: string[]) {
  return months.map((month) => {
    const groups = new Map<SalesGroup, number>();
    for (const s of sales) {
      if (monthOf(s.day) !== month) continue;
      const g = salesGroup({ partnerB2B: s.partnerB2B, webStore: s.webStore, segment: s.segment });
      groups.set(g, (groups.get(g) ?? 0) + s.amount);
    }
    const total = round([...groups.values()].reduce((a, b) => a + b, 0));
    return { month, total, groups: [...groups].map(([name, value]) => ({ name, value: round(value) })).sort((a, b) => b.value - a.value) };
  });
}

/** Curva ABC: clientes em ordem de receita, com o acumulado em %. */
export function pareto(sales: FiscalSale[], top = 8) {
  const by = new Map<string, { name: string; value: number; invoices: number }>();
  for (const s of sales) {
    const cur = by.get(s.customerKey) ?? { name: s.customerName, value: 0, invoices: 0 };
    by.set(s.customerKey, { ...cur, value: cur.value + s.amount, invoices: cur.invoices + 1 });
  }
  const list = [...by.values()].sort((a, b) => b.value - a.value);
  const total = list.reduce((sum, c) => sum + c.value, 0);
  let cum = 0;
  const rows = list.slice(0, top).map((c) => {
    cum += c.value;
    return { name: c.name, value: round(c.value), invoices: c.invoices, cumulative: total ? round((100 * cum) / total) : 0 };
  });
  const rest = list.slice(top);
  const for80 = (() => {
    let acc = 0;
    for (let i = 0; i < list.length; i++) {
      acc += list[i]!.value;
      if (total && acc / total >= 0.8) return i + 1;
    }
    return list.length;
  })();
  // Concentração (HHI): soma dos quadrados das participações; acima de 0,25 é alta.
  const hhi = total ? round(list.reduce((sum, c) => sum + (c.value / total) ** 2, 0)) : 0;
  return { total: round(total), customers: list.length, for80, hhi, rows, rest: rest.length ? { count: rest.length, value: round(rest.reduce((s, c) => s + c.value, 0)) } : null };
}

/** Notas de venda por dia da semana (1 = segunda ... 7 = domingo). */
export function weekdays(sales: FiscalSale[]) {
  const counts = Array.from({ length: 7 }, () => 0);
  for (const s of sales) {
    const dow = new Date(`${s.day}T12:00:00Z`).getUTCDay();
    counts[(dow + 6) % 7]! += 1;
  }
  return counts;
}

/** Contas a receber por faixa de vencimento. */
export function receivableAging(rows: Array<{ due: string; open: number }>, today: string) {
  const in7 = new Date(`${today}T12:00:00Z`);
  in7.setUTCDate(in7.getUTCDate() + 7);
  const limit = in7.toISOString().slice(0, 10);
  const out = { overdue: 0, today: 0, next7: 0, later: 0, overdueCount: 0 };
  for (const r of rows) {
    if (r.due < today) {
      out.overdue += r.open;
      out.overdueCount += 1;
    } else if (r.due === today) out.today += r.open;
    else if (r.due <= limit) out.next7 += r.open;
    else out.later += r.open;
  }
  return { overdue: round(out.overdue), today: round(out.today), next7: round(out.next7), later: round(out.later), overdueCount: out.overdueCount };
}

/**
 * Caixa nas próximas 4 semanas: o que entra (a receber que vence) e o que sai
 * (a pagar e despesas fixas sem título), com o saldo previsto ao fim de cada semana.
 * O que já está vencido de pagar sai na primeira semana; o vencido a receber não entra.
 */
export function cashWeeks(input: {
  cash: number | null;
  today: string;
  receivables: Array<{ due: string; open: number }>;
  payables: Array<{ due: string; open: number }>;
  recurring: Array<{ dayOfMonth: number; amount: number; label: string }>;
  recurringCovered: (label: string, due: string) => boolean;
}) {
  const start = new Date(`${input.today}T12:00:00Z`);
  const weeks = Array.from({ length: 4 }, (_, i) => {
    const from = new Date(start);
    from.setUTCDate(from.getUTCDate() + i * 7);
    const to = new Date(from);
    to.setUTCDate(to.getUTCDate() + 6);
    return { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10), inflow: 0, outflow: 0, balance: null as number | null };
  });
  const place = (due: string) => weeks.findIndex((w) => due >= w.from && due <= w.to);
  for (const r of input.receivables) {
    const i = place(r.due);
    if (i >= 0) weeks[i]!.inflow += r.open;
  }
  for (const p of input.payables) {
    const i = p.due < input.today ? 0 : place(p.due);
    if (i >= 0) weeks[i]!.outflow += p.open;
  }
  for (const r of input.recurring) {
    for (const w of weeks) {
      for (let d = new Date(`${w.from}T12:00:00Z`); d.toISOString().slice(0, 10) <= w.to; d.setUTCDate(d.getUTCDate() + 1)) {
        const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
        if (d.getUTCDate() === Math.min(r.dayOfMonth, last)) {
          const due = d.toISOString().slice(0, 10);
          if (!input.recurringCovered(r.label, due)) w.outflow += r.amount;
        }
      }
    }
  }
  let balance = input.cash;
  return weeks.map((w) => {
    if (balance !== null) balance = round(balance + w.inflow - w.outflow);
    return { ...w, inflow: round(w.inflow), outflow: round(w.outflow), balance };
  });
}

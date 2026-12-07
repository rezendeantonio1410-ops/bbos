import { addDays, brDay, weekOf } from "./signa-portal-insights";

export type ControlOrder = { id: string; orderedAt: string; status: string; totalAmount: number | string; volumeKg?: number | string | null };
/** Calendar days in São Paulo; cancelled/future orders never become purchases. */
export function controlPurchases<T extends ControlOrder>(orders: readonly T[], today: string, days: number | null) {
  const start = days ? addDays(today, 1 - days) : "0000-00-00";
  return orders.filter(order => { const day = brDay(order.orderedAt); return order.status !== "CANCELLED" && day >= start && day <= today; });
}
export function controlWeeks(orders: readonly ControlOrder[], today: string) {
  return Array.from({ length: 8 }, (_, index) => {
    const day = addDays(weekOf(today), (index - 7) * 7);
    const matches = orders.filter(order => weekOf(brDay(order.orderedAt)) === day);
    return { day, orders: matches.length, kg: matches.reduce((sum, order) => sum + Number(order.volumeKg || 0), 0), value: matches.reduce((sum, order) => sum + Number(order.totalAmount || 0), 0) };
  });
}

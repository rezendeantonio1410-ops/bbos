/** Monetary fields for the full replacement of an unissued Bling export draft.
 * Source prices and freight remain in the order currency; convert once only.
 * Installments are fiscal payment metadata, never new receipts in BBOS.
 */
export function exportInvoiceValues(order: any, sourceItems: any[], draft: any) {
  const round = (v: number) => Math.round(v * 100) / 100;
  const currency = String(order.currency ?? "BRL").toUpperCase();
  const rate = currency === "BRL" ? 1 : Number(order.exchangeRateToBrl);
  if (!Number.isFinite(rate) || rate <= 0) throw new Error("Cotação de exportação inválida.");
  const originals = Array.isArray(draft.itens) ? draft.itens : [];
  if (originals.length !== sourceItems.length) throw new Error("Itens da NF-e diferem do pedido BBOS.");
  const used = new Set<number>();
  const itens = originals.map((item: any) => {
    const index = sourceItems.findIndex((row, i) => !used.has(i) && row.sku === item.codigo && Number(row.quantity) === Number(item.quantidade));
    if (index < 0) throw new Error("SKU ou quantidade da NF-e difere do pedido BBOS.");
    used.add(index);
    return { ...item, valor: round(Number(sourceItems[index].unitPrice) * rate) };
  });
  const frete = round(Number(order.freight ?? 0) * rate);
  const desconto = round(Number(order.discount ?? 0) * rate);
  const total = round(itens.reduce((sum: number, item: any) => sum + Number(item.quantidade) * item.valor, 0) + frete - desconto);
  if (Math.abs(total - round(Number(order.totalAmount) * rate)) > 0.02) {
    throw new Error("Totais fiscais não conferem com o pedido BBOS. Revise preços e descontos antes da emissão.");
  }
  const originalParcels = Array.isArray(draft.parcelas) ? draft.parcelas : [];
  const priorTotal = originalParcels.reduce((sum: number, p: any) => sum + Number(p.valor ?? 0), 0);
  if (originalParcels.length && (!Number.isFinite(priorTotal) || priorTotal <= 0)) throw new Error("Parcelas fiscais inválidas.");
  let allocated = 0;
  const parcelas = originalParcels.map((p: any, i: number) => {
    const valor = i === originalParcels.length - 1 ? round(total - allocated) : round(total * Number(p.valor) / priorTotal);
    allocated = round(allocated + valor);
    return { ...p, valor };
  });
  return {
    itens, parcelas, desconto, seguro: 0, despesas: 0,
    transporte: {
      fretePorConta: Number(draft.transporte?.fretePorConta ?? (order.freightResponsibility === "CUSTOMER" ? 1 : 0)),
      frete,
      ...(draft.transporte?.transportador?.nome ? { transportador: draft.transporte.transportador } : {}),
      ...(draft.transporte?.volumes?.length ? { volumes: draft.transporte.volumes } : {}),
      ...(draft.transporte?.etiqueta ? { etiqueta: draft.transporte.etiqueta } : {}),
    },
    total,
  };
}

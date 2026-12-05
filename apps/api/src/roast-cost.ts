/**
 * Custo do café torrado por mês, pelo método da capacidade de referência (CPC 16, item 13).
 *
 * - O que varia com a torra (café verde e gás/energia) entra pelo gasto real.
 * - O custo fixo das máquinas (depreciação + manutenção) é dividido pelo volume de
 *   referência (meta). Se o mês torrou menos, a sobra vira ociosidade (despesa do mês)
 *   e o estoque não fica mais caro. Se torrou mais que a meta, divide pelo volume real.
 */

export type RoastMachine = {
  code: string;
  name: string;
  purchaseValue: number;
  residualValue: number;
  usefulLifeMonths: number;
  maintenancePerMonth: number;
  energyKwhPerHour: number;
  energyRatePerKwh: number;
  gasPerHour: number;
  gasRatePerUnit: number;
  otherPerHour: number;
  fundingSource?: string;
};

export type RoastBatch = {
  id: string;
  orderId: string;
  orderCode: string;
  product: string;
  day: string;
  greenKg: number;
  roastedKg: number;
  /** Custo do café verde consumido nesta torra (R$). Nulo quando a OP não tem consumo. */
  greenCost: number | null;
};

const round = (value: number, digits = 2) => {
  const factor = 10 ** digits;
  return Math.round((value + Number.EPSILON) * factor) / factor;
};

export function machineMonthlyFixed(machine: RoastMachine) {
  const life = machine.usefulLifeMonths > 0 ? machine.usefulLifeMonths : 0;
  const depreciation = life
    ? Math.max(0, machine.purchaseValue - machine.residualValue) / life
    : 0;
  return { depreciation, maintenance: Math.max(0, machine.maintenancePerMonth) };
}

export function machineVariablePerHour(machine: RoastMachine) {
  return {
    energy: machine.energyKwhPerHour * machine.energyRatePerKwh,
    gas: machine.gasPerHour * machine.gasRatePerUnit,
    other: machine.otherPerHour,
  };
}

/** Distribui o custo do café verde de cada OP pelas torras, proporcional ao verde de cada uma. */
export function allocateGreenCost(
  batches: Array<Omit<RoastBatch, "greenCost">>,
  orderGreen: Map<string, { kg: number; cost: number }>,
): RoastBatch[] {
  return batches.map((batch) => {
    const order = orderGreen.get(batch.orderId);
    if (!order || order.kg <= 0 || order.cost <= 0) return { ...batch, greenCost: null };
    return { ...batch, greenCost: (order.cost / order.kg) * batch.greenKg };
  });
}

export function computeRoastMonth(input: {
  batches: RoastBatch[];
  machines: RoastMachine[];
  referenceKg: number;
  minutesPerBatch: number;
}) {
  const batches = input.batches.filter((batch) => batch.roastedKg > 0);
  const minutes = Math.max(0, input.minutesPerBatch);
  const referenceKg = Math.max(0, input.referenceKg);
  const fixed = input.machines.reduce(
    (sum, machine) => {
      const item = machineMonthlyFixed(machine);
      return {
        depreciation: sum.depreciation + item.depreciation,
        maintenance: sum.maintenance + item.maintenance,
      };
    },
    { depreciation: 0, maintenance: 0 },
  );
  const variable = input.machines.reduce(
    (sum, machine) => {
      const item = machineVariablePerHour(machine);
      return { energy: sum.energy + item.energy, gas: sum.gas + item.gas, other: sum.other + item.other };
    },
    { energy: 0, gas: 0, other: 0 },
  );
  const variablePerHour = variable.energy + variable.gas + variable.other;
  const fixedMonthly = fixed.depreciation + fixed.maintenance;

  const greenKg = batches.reduce((sum, batch) => sum + batch.greenKg, 0);
  const roastedKg = batches.reduce((sum, batch) => sum + batch.roastedKg, 0);
  const missingGreen = batches.filter((batch) => batch.greenCost == null);
  const greenCost = batches.reduce((sum, batch) => sum + (batch.greenCost ?? 0), 0);
  const machineHours = (batches.length * minutes) / 60;
  const utilitiesCost = machineHours * variablePerHour;
  const divisor = Math.max(referenceKg, roastedKg);
  const fixedPerKg = divisor > 0 ? fixedMonthly / divisor : 0;
  const absorbedFixed = fixedPerKg * roastedKg;
  const idleCost = Math.max(0, fixedMonthly - absorbedFixed);
  const utilitiesPerBatch = (minutes / 60) * variablePerHour;

  const batchCosts = batches.map((batch) => {
    const total = (batch.greenCost ?? 0) + utilitiesPerBatch + fixedPerKg * batch.roastedKg;
    return {
      ...batch,
      totalCost: total,
      costPerKg: batch.roastedKg > 0 ? total / batch.roastedKg : 0,
    };
  });

  const orders = new Map<string, {
    orderId: string; orderCode: string; product: string; day: string; batches: number;
    greenKg: number; roastedKg: number; greenCost: number; totalCost: number; missingGreen: boolean;
  }>();
  for (const batch of batchCosts) {
    const current = orders.get(batch.orderId) ?? {
      orderId: batch.orderId, orderCode: batch.orderCode, product: batch.product, day: batch.day,
      batches: 0, greenKg: 0, roastedKg: 0, greenCost: 0, totalCost: 0, missingGreen: false,
    };
    current.batches += 1;
    current.greenKg += batch.greenKg;
    current.roastedKg += batch.roastedKg;
    current.greenCost += batch.greenCost ?? 0;
    current.totalCost += batch.totalCost;
    current.missingGreen ||= batch.greenCost == null;
    if (batch.day < current.day) current.day = batch.day;
    orders.set(batch.orderId, current);
  }

  const totalCost = greenCost + utilitiesCost + absorbedFixed;
  const perKg = (value: number) => (roastedKg > 0 ? value / roastedKg : 0);
  return {
    batches: batches.length,
    greenKg: round(greenKg, 3),
    roastedKg: round(roastedKg, 3),
    lossPercent: greenKg > 0 ? round(((greenKg - roastedKg) / greenKg) * 100, 2) : 0,
    machineHours: round(machineHours, 2),
    minutesPerBatch: minutes,
    referenceKg,
    referenceUse: referenceKg > 0 ? round(roastedKg / referenceKg, 4) : null,
    variablePerHour: round(variablePerHour, 4),
    fixed: { depreciation: round(fixed.depreciation), maintenance: round(fixed.maintenance), monthly: round(fixedMonthly) },
    greenCost: round(greenCost),
    utilitiesCost: round(utilitiesCost),
    absorbedFixed: round(absorbedFixed),
    idleCost: round(idleCost),
    totalCost: round(totalCost),
    costPerKg: round(perKg(totalCost), 4),
    perKg: {
      green: round(perKg(greenCost), 4),
      utilities: round(perKg(utilitiesCost), 4),
      fixed: round(fixedPerKg, 4),
      fixedIfActual: roastedKg > 0 ? round(fixedMonthly / roastedKg, 4) : null,
    },
    greenCostPerGreenKg: greenKg > 0 ? round(greenCost / Math.max(greenKg - missingGreen.reduce((s, b) => s + b.greenKg, 0), 0.000001), 4) : 0,
    missingGreenBatches: missingGreen.length,
    orders: [...orders.values()]
      .sort((a, b) => a.day.localeCompare(b.day) || a.orderCode.localeCompare(b.orderCode))
      .map((order) => ({
        ...order,
        greenKg: round(order.greenKg, 3),
        roastedKg: round(order.roastedKg, 3),
        lossPercent: order.greenKg > 0 ? round(((order.greenKg - order.roastedKg) / order.greenKg) * 100, 2) : 0,
        greenCost: round(order.greenCost),
        totalCost: round(order.totalCost),
        costPerKg: order.roastedKg > 0 ? round(order.totalCost / order.roastedKg, 4) : 0,
      })),
    batchCosts: batchCosts.map((batch) => ({ id: batch.id, orderId: batch.orderId, costPerKg: round(batch.costPerKg, 4) })),
  };
}

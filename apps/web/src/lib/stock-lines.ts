/** Linhas na ordem da casa (do mais nobre ao de volume). */
export const LINE_ORDER = [
  { code: "RAROS", name: "Raros" },
  { code: "EPICOS", name: "Épicos" },
  { code: "CLASSICOS", name: "Clássicos" },
  { code: "GOURMET", name: "Gourmet" },
  { code: "SUPERIOR", name: "Superior" },
] as const;

export type GreenLotForLines = { id: string; kg: number; lines: string[] };

export type GreenLine = {
  code: string;
  name: string;
  /** kg de lotes liberados só para esta linha. */
  exclusiveKg: number;
  /** kg de lotes que esta linha divide com outras. */
  sharedKg: number;
  /** Máximo que a linha pode usar (exclusivo + dividido). */
  totalKg: number;
  lotCount: number;
  /** Outras linhas com quem divide lote. */
  sharesWith: string[];
};

const round = (value: number) => Math.round(value * 1000) / 1000;

/**
 * Café verde por linha. Um lote liberado para mais de uma linha aparece em
 * todas elas (por isso a soma das linhas pode passar do total da empresa).
 */
export function greenByLine(lots: GreenLotForLines[]): { lines: GreenLine[]; totalKg: number; withoutLineKg: number } {
  const names = new Map<string, string>(LINE_ORDER.map((line) => [line.code, line.name]));
  const lines = LINE_ORDER.map<GreenLine>((line) => ({ code: line.code, name: line.name, exclusiveKg: 0, sharedKg: 0, totalKg: 0, lotCount: 0, sharesWith: [] }));
  const byCode = new Map(lines.map((line) => [line.code, line]));
  let totalKg = 0;
  let withoutLineKg = 0;
  for (const lot of lots) {
    const kg = Number(lot.kg) || 0;
    if (kg <= 0) continue;
    totalKg += kg;
    const codes = [...new Set(lot.lines)].filter((code) => byCode.has(code));
    if (!codes.length) { withoutLineKg += kg; continue; }
    for (const code of codes) {
      const line = byCode.get(code)!;
      line.lotCount += 1;
      if (codes.length === 1) line.exclusiveKg += kg;
      else {
        line.sharedKg += kg;
        for (const other of codes) if (other !== code && !line.sharesWith.includes(names.get(other)!)) line.sharesWith.push(names.get(other)!);
      }
    }
  }
  for (const line of lines) {
    line.exclusiveKg = round(line.exclusiveKg);
    line.sharedKg = round(line.sharedKg);
    line.totalKg = round(line.exclusiveKg + line.sharedKg);
    line.sharesWith.sort((a, b) => LINE_ORDER.findIndex((l) => l.name === a) - LINE_ORDER.findIndex((l) => l.name === b));
  }
  return { lines, totalKg: round(totalKg), withoutLineKg: round(withoutLineKg) };
}

export type RoastForWeeks = { startedAt: string | null; inputKg: number; outputKg: number };
export type RoastWeek = { start: string; label: string; outputKg: number; lossPercent: number | null; count: number };

/** Segunda-feira (AAAA-MM-DD) da semana de uma data AAAA-MM-DD. */
export function weekStart(iso: string): string {
  const date = new Date(`${iso.slice(0, 10)}T12:00:00Z`);
  const shift = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - shift);
  return date.toISOString().slice(0, 10);
}

/** Torrado e perda por semana, das últimas `weeks` semanas até `today`. Semanas sem torra aparecem com zero. */
export function roastWeeks(roasts: RoastForWeeks[], today: string, weeks = 7): RoastWeek[] {
  const last = weekStart(today);
  const starts: string[] = [];
  for (let i = weeks - 1; i >= 0; i -= 1) {
    const date = new Date(`${last}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() - i * 7);
    starts.push(date.toISOString().slice(0, 10));
  }
  const acc = new Map(starts.map((start) => [start, { input: 0, output: 0, count: 0 }]));
  for (const roast of roasts) {
    if (!roast.startedAt || !(roast.outputKg > 0)) continue;
    const bucket = acc.get(weekStart(roast.startedAt));
    if (!bucket) continue;
    bucket.input += roast.inputKg;
    bucket.output += roast.outputKg;
    bucket.count += 1;
  }
  return starts.map((start) => {
    const bucket = acc.get(start)!;
    return {
      start,
      label: `${start.slice(8, 10)}/${start.slice(5, 7)}`,
      outputKg: round(bucket.output),
      lossPercent: bucket.input > 0 ? Math.round((1 - bucket.output / bucket.input) * 1000) / 10 : null,
      count: bucket.count,
    };
  });
}

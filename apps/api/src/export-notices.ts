/**
 * Avisos ao cliente durante o envio internacional. Cada etapa vira um evento
 * público do pedido (aparece na página de acompanhamento e dispara o e-mail
 * automático) e gera a mensagem pronta para o WhatsApp em 1 toque.
 */

export const EXPORT_STAGES = {
  EXPORT_SHIPPED: "Embarcado",
  EXPORT_IN_TRANSIT: "Em trânsito",
  EXPORT_CUSTOMS: "Na alfândega",
  EXPORT_DELIVERED: "Entregue",
} as const;

export type ExportStage = keyof typeof EXPORT_STAGES;

export function parseExportStage(value: unknown): ExportStage {
  const stage = String(value ?? "").trim().toUpperCase();
  if (!(stage in EXPORT_STAGES)) throw new Error("Etapa do envio inválida.");
  return stage as ExportStage;
}

export type ExportNoticeContext = {
  customerName: string;
  orderCode: string;
  modeLabel?: string | null;
  origin?: string | null;
  destination?: string | null;
  trackingCode?: string | null;
  trackingUrl?: string | null;
};

const SMALL_WORDS = new Set(["de", "da", "do", "das", "dos", "e", "of", "the"]);
/** "são josé dos campos" → "São José dos Campos". */
const titleCase = (value: string) =>
  value
    .trim()
    .split(/\s+/)
    .map((word, index) => {
      const lower = word.toLowerCase();
      if (index > 0 && SMALL_WORDS.has(lower)) return lower;
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(" ");

/** Título e detalhe do evento público (página de acompanhamento e e-mail). */
export function exportStageEvent(stage: ExportStage, ctx: ExportNoticeContext) {
  const destination = ctx.destination ? titleCase(ctx.destination) : "o destino";
  const origin = ctx.origin ? titleCase(ctx.origin) : "o Brasil";
  const mode = ctx.modeLabel ? ctx.modeLabel.toLowerCase() : "internacional";
  const tracking = ctx.trackingCode ? ` Rastreio: ${ctx.trackingCode}.` : "";
  switch (stage) {
    case "EXPORT_SHIPPED":
      return {
        title: "Pedido embarcado",
        detail: `Seu café saiu de ${origin} por transporte ${mode} com destino a ${destination}.${tracking}`,
      };
    case "EXPORT_IN_TRANSIT":
      return { title: "Em trânsito", detail: `Seu café está a caminho de ${destination}.${tracking}` };
    case "EXPORT_CUSTOMS":
      return {
        title: "Na alfândega",
        detail: `Seu café chegou e está na liberação da alfândega em ${destination}. Avisaremos assim que for liberado.`,
      };
    case "EXPORT_DELIVERED":
      return { title: "Pedido entregue", detail: `Seu café foi entregue em ${destination}. Bom café!` };
  }
}

/** Mensagem pronta para o WhatsApp, em nome da Bispo Coffees. */
export function exportWhatsText(stage: ExportStage, ctx: ExportNoticeContext) {
  const first = ctx.customerName.trim().split(/\s+/)[0] || "";
  const hi = `Olá${first ? `, ${first}` : ""}! Aqui é da Bispo Coffees.`;
  const { detail } = exportStageEvent(stage, ctx);
  const link = ctx.trackingUrl ? `\n\nAcompanhe o pedido ${ctx.orderCode}: ${ctx.trackingUrl}` : ` (pedido ${ctx.orderCode})`;
  return `${hi} ${detail}${link}`;
}

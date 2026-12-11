/**
 * Pix direto na conta da Bispo, pela chave CNPJ (cadastrada no Itaú), sem
 * passar pelo Mercado Pago. Gera o BR Code com valor e identificador do
 * pedido. Sem a API do banco, o BBOS não sabe sozinho que o Pix caiu: a
 * confirmação é feita pela equipe (botão "Confirmar Pix") ou pelo extrato.
 *
 * Liga/desliga pela variável PIX_PROVIDER da API:
 * - "mercado_pago" (padrão): continua como antes.
 * - "cnpj": Pix da loja e do link de pagamento do pedido passa a ser direto.
 */
import * as QRCode from "qrcode";
import { BISPO_PIX_KEY, buildBillingPix, pixTxid } from "./billing-pix";

export const PIX_DIRECT_PROVIDER = "PIX_CNPJ";
export type PixProvider = "MERCADO_PAGO" | typeof PIX_DIRECT_PROVIDER;

export function pixProvider(env: NodeJS.ProcessEnv = process.env): PixProvider {
  const raw = String(env.PIX_PROVIDER ?? "").trim().toLowerCase().replace(/[\s-]/g, "_");
  return ["cnpj", "pix_cnpj", "direto", "itau"].includes(raw) ? PIX_DIRECT_PROVIDER : "MERCADO_PAGO";
}

/** Tempo que o QR fica na tela como "válido" (o BR Code estático não expira no banco). */
export const DIRECT_PIX_DISPLAY_SECONDS = 86400;

export type DirectPix = {
  txid: string;
  qrCode: string;
  qrCodeBase64: string;
  ticketUrl: null;
  expiresInSeconds: number;
  manual: true;
  key: string;
};

/** seed: algo único e estável por tentativa de pagamento (nunca o id do banco em claro). */
export async function buildDirectPix(amountCents: number, seed: string): Promise<DirectPix> {
  const qrCode = buildBillingPix(amountCents, seed);
  const dataUrl = await QRCode.toDataURL(qrCode, { errorCorrectionLevel: "M", margin: 1, width: 360 });
  return {
    txid: pixTxid(seed),
    qrCode,
    qrCodeBase64: dataUrl.replace(/^data:image\/png;base64,/, ""),
    ticketUrl: null,
    expiresInSeconds: DIRECT_PIX_DISPLAY_SECONDS,
    manual: true,
    key: BISPO_PIX_KEY,
  };
}

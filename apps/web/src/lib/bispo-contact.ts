/** Canal oficial "Fale conosco" da Bispo (WhatsApp). Usado só na loja. */
export const BISPO_WHATSAPP = "5543991308743";
export const BISPO_WHATSAPP_LABEL = "(43) 99130-8743";

export function bispoWhatsappUrl(text = "Olá! Vim pela loja da Bispo e queria uma ajuda para escolher meu café.") {
  return `https://wa.me/${BISPO_WHATSAPP}?text=${encodeURIComponent(text)}`;
}

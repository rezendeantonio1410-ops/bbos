/**
 * Entrega própria da Bispo em Londrina (moto ou carro da equipe).
 * CEP de Londrina: 86000-000 a 86099-999. Custa R$ 12,50 e fica grátis
 * a partir de R$ 270,00, a mesma regra do frete grátis da loja.
 * Usa o tipo de frete FIXED: não compra etiqueta no Melhor Envio; a equipe
 * entrega e registra em "Entregue por outro meio".
 */
export const LOCAL_DELIVERY_SERVICE_ID = "BISPO_LONDRINA";
export const LOCAL_DELIVERY_PRICE_CENTS = 1250;
export const LOCAL_DELIVERY_DAYS = 2;

export function isLondrinaPostalCode(postalCode: string) {
  const value = Number(String(postalCode ?? "").replace(/\D/g, ""));
  return String(postalCode ?? "").replace(/\D/g, "").length === 8 && value >= 86000000 && value <= 86099999;
}

export function localDeliveryOption() {
  return {
    provider: "FIXED" as const,
    serviceId: LOCAL_DELIVERY_SERVICE_ID,
    serviceName: "Entrega Bispo em Londrina",
    carrierName: "Bispo Coffees",
    providerPriceCents: LOCAL_DELIVERY_PRICE_CENTS,
    deliveryDays: LOCAL_DELIVERY_DAYS,
    postingType: "Entregue pela equipe da Bispo",
    customerLabel: "Entrega Bispo" as const,
    rawResponse: { localDelivery: true, city: "Londrina" },
  };
}

/** Junta a entrega própria às opções da transportadora. Com frete grátis em Londrina, fica só a entrega Bispo. */
export function withLocalDelivery<T>(postalCode: string, options: T[], free: boolean): Array<T | ReturnType<typeof localDeliveryOption>> {
  if (!isLondrinaPostalCode(postalCode)) return options;
  return free ? [localDeliveryOption()] : [localDeliveryOption(), ...options];
}

const topics = [
  [
    "white_label",
    /white\s*label|marca (?:propria|minha)|minha (?:propria )?marca|com a minha marca/,
    "Que volume e tamanho de embalagem você imagina para a sua marca?",
  ],
  ["resale", /revend[ae]|revender/, "Onde você pretende revender os cafés?"],
  [
    "green_coffee",
    /cafe verde|graos? (?:crus?|verdes?)/,
    "Que perfil de café verde e volume você procura?",
  ],
  [
    "international",
    /exporta|importa|container|conteiner/,
    "Qual é o destino previsto para o café?",
  ],
  [
    "hospitality",
    /cafeteria|restaurante|hotel/,
    "Como vocês preparam o café no estabelecimento?",
  ],
  [
    "workplace",
    /escritorio|minha empresa|nossa empresa/,
    "Quantas pessoas costumam tomar café na empresa?",
  ],
  [
    "home",
    /em casa|para casa|consumo pessoal/,
    "Como você costuma preparar seu café em casa?",
  ],
  [
    "education",
    /aprender|curso|aula/,
    "Que parte do café você gostaria de conhecer melhor?",
  ],
] as const;

export function assistInbound(text: string | null) {
  const normalized = (text ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  const matches = topics.filter(([, pattern]) => pattern.test(normalized));
  let followUp: string | undefined = matches[0]?.[2];
  if (matches.some(([id]) => id === "white_label")) {
    const volume =
      /\d+[.,]?\d*\s*(?:kg|quilos?|sacas?|pacotes?|toneladas?)/.test(
        normalized,
      );
    const size = /\d+\s*(?:g\b|gramas?)/.test(normalized);
    if (volume && size)
      followUp =
        "Entendi o volume e a embalagem. Vou encaminhar esses detalhes à equipe de marca própria para preparar a proposta.";
    else if (volume)
      followUp = "Qual tamanho de embalagem você imagina para a sua marca?";
    else if (size)
      followUp = "Qual volume você imagina para a primeira produção?";
  }
  if (!matches.length && espressoCandidate(text))
    followUp =
      "Vou conferir no catálogo as opções de espresso para o seu perfil.";
  // Reviewers see the original message and can edit this suggestion before replying in Instagram.
  return {
    interests: matches.map(([id]) => id),
    suggestion:
      followUp ??
      (text
        ? "O que você está buscando no mundo do café?"
        : "Recebemos seu anexo. A equipe vai conferir e seguir com o atendimento."),
  };
}

export function espressoCandidate(message: string | null) {
  const text = (message ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  if (!/espress?o|expresso/.test(text)) return null;
  if (/desafio|raro/.test(text)) return "Raros";
  if (/muito complexo|singular/.test(text)) return "Singular";
  if (/frutad|tangerina/.test(text)) return "Tangerina";
  return "Caramelo";
}

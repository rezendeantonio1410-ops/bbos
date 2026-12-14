/**
 * Pontos clicáveis dos slides da aula (telão). Cada caixa é [x, y, largura, altura]
 * em pixels do slide de 1920 × 1080. Os pontos podem começar com <b>Rótulo:</b>.
 */
export type SlideSpot = { boxes: Array<[number, number, number, number]>; color: string; title: string; summary: string; points: string[]; inClass: string };

export const SLIDE_SPOTS: Record<string, SlideSpot[]> = {
 "brain": [
  {
   "boxes": [
    [
     1250,
     58,
     600,
     122
    ]
   ],
   "color": "#e9a23b",
   "title": "Teste rápido: tape o nariz",
   "summary": "Prova de que boa parte do sabor é cheiro.",
   "points": [
    "Tape o nariz e tome um gole de café: sobra só o amargo e um pouco de ácido, o que a língua sente.",
    "Solte o nariz ainda com o café na boca: o aroma sobe por dentro, pela garganta, e o sabor “acende”.",
    "É o mesmo motivo de tudo ficar sem graça quando estamos gripados."
   ],
   "inClass": "Todos ao mesmo tempo: tapem o nariz, um gole, contem até 3 e soltem."
  },
  {
   "boxes": [
    [
     1250,
     210,
     600,
     178
    ]
   ],
   "color": "#c8452a",
   "title": "Gosto · pela língua",
   "summary": "Os 5 gostos básicos: doce, ácido, salgado, amargo e umami.",
   "points": [
    "Quem sente são as papilas gustativas, espalhadas pela língua inteira. Cada uma tem dezenas de células receptoras.",
    "O sinal vai pelos nervos até o núcleo do trato solitário, no tronco encefálico, passa pelo tálamo e chega à ínsula, o “córtex do gosto”.",
    "No café, a língua mostra o doce, a acidez e o amargor. As notas de fruta, chocolate e flor não vêm daqui: vêm do nariz."
   ],
   "inClass": "Lembre os copinhos da Parte 2: cada um é um desses 5 gostos."
  },
  {
   "boxes": [
    [
     1250,
     408,
     600,
     178
    ]
   ],
   "color": "#1f8a7c",
   "title": "Aroma · pelo nariz",
   "summary": "A maior parte do sabor. Chega por dois caminhos.",
   "points": [
    "Por fora (ortonasal): quando você cheira a xícara antes de beber.",
    "Por dentro (retronasal): ao engolir, o aroma sobe da boca pela parte de trás da garganta até o nariz. É esse que a gente chama de “sabor”.",
    "O nariz tem cerca de 400 tipos de receptores e consegue diferenciar milhares de cheiros. O café tem mais de 800 compostos de aroma.",
    "O sinal vai do bulbo olfatório direto ao córtex piriforme, sem passar primeiro pelo tálamo. Por isso cheiro traz memória e emoção tão rápido."
   ],
   "inClass": "Cheire o café antes e depois prove: compare o que aparece em cada momento."
  },
  {
   "boxes": [
    [
     1250,
     606,
     600,
     178
    ]
   ],
   "color": "#0a6ed1",
   "title": "Toque · na boca",
   "summary": "Temperatura, textura, adstringência e corpo.",
   "points": [
    "Corpo é a sensação de peso na boca: um café pode parecer leve como chá ou encorpado como leite.",
    "Adstringência é aquela sensação de boca “seca”, como banana verde ou chá muito forte.",
    "Temperatura muda tudo: quente, sentimos menos o doce; ao esfriar, o doce e a acidez aparecem mais.",
    "Quem leva essas sensações é o nervo trigêmeo, até o tronco encefálico, tálamo e córtex."
   ],
   "inClass": "Prove o mesmo café quente e depois morno: o que mudou?"
  },
  {
   "boxes": [
    [
     1250,
     804,
     600,
     86
    ]
   ],
   "color": "#0b2024",
   "title": "Tudo se junta no córtex orbitofrontal",
   "summary": "É ali que gosto, aroma e toque viram uma coisa só: o sabor.",
   "points": [
    "Fica logo atrás dos olhos. Recebe os três caminhos ao mesmo tempo.",
    "Junta com a memória e a emoção: é onde o cérebro decide “gostei” ou “não gostei”.",
    "Por isso o mesmo café pode lembrar a casa da avó para uma pessoa e nada para outra."
   ],
   "inClass": "Pergunte à turma: algum cheiro de café já te lembrou um lugar ou uma pessoa?"
  },
  {
   "boxes": [
    [
     590,
     360,
     146,
     40
    ]
   ],
   "color": "#8a5fbf",
   "title": "Ínsula",
   "summary": "O “córtex do gosto”.",
   "points": [
    "É a primeira região do córtex a receber o sinal da língua.",
    "Reconhece qual dos 5 gostos é e com que intensidade.",
    "Também participa de sensações do corpo, como nojo e prazer."
   ],
   "inClass": ""
  },
  {
   "boxes": [
    [
     550,
     460,
     96,
     40
    ]
   ],
   "color": "#0a6ed1",
   "title": "Tálamo",
   "summary": "A “central de distribuição” do cérebro.",
   "points": [
    "Quase todos os sentidos passam por ele antes de chegar ao córtex: gosto, toque, visão e audição.",
    "O olfato é a exceção: vai direto ao córtex piriforme."
   ],
   "inClass": ""
  },
  {
   "boxes": [
    [
     842,
     438,
     220,
     40
    ]
   ],
   "color": "#d48a1c",
   "title": "Córtex orbitofrontal",
   "summary": "Onde o sabor ganha nome e valor.",
   "points": [
    "Integra gosto, aroma e toque.",
    "Liga o sabor ao prazer e à memória.",
    "Muda com a experiência: quanto mais você prova, mais ele aprende a separar as notas."
   ],
   "inClass": ""
  },
  {
   "boxes": [
    [
     920,
     646,
     186,
     40
    ]
   ],
   "color": "#1f8a7c",
   "title": "Bulbo olfatório",
   "summary": "A primeira parada do cheiro.",
   "points": [
    "Fica logo acima do nariz.",
    "Recebe os sinais dos receptores de cheiro e organiza o “desenho” de cada aroma.",
    "Leva o sinal direto para o córtex piriforme."
   ],
   "inClass": ""
  },
  {
   "boxes": [
    [
     500,
     640,
     196,
     40
    ]
   ],
   "color": "#1f8a7c",
   "title": "Córtex piriforme",
   "summary": "Onde o cheiro é reconhecido.",
   "points": [
    "Identifica o aroma: “isso é chocolate”, “isso é fruta vermelha”.",
    "Fica muito perto das áreas de memória e emoção, por isso um cheiro traz lembranças tão fortes."
   ],
   "inClass": ""
  },
  {
   "boxes": [
    [
     410,
     724,
     270,
     40
    ]
   ],
   "color": "#0a6ed1",
   "title": "Núcleos do trigêmeo",
   "summary": "Recebem o toque da boca.",
   "points": [
    "O nervo trigêmeo leva temperatura, textura, ardência e adstringência.",
    "É ele que sente a “picância” da pimenta e o frescor da hortelã."
   ],
   "inClass": ""
  },
  {
   "boxes": [
    [
     380,
     820,
     276,
     40
    ]
   ],
   "color": "#c8452a",
   "title": "Núcleo do trato solitário",
   "summary": "A entrada do gosto no cérebro.",
   "points": [
    "Fica no tronco encefálico.",
    "Recebe os sinais das papilas da língua e manda para o tálamo."
   ],
   "inClass": ""
  },
  {
   "boxes": [
    [
     90,
     930,
     390,
     110
    ]
   ],
   "color": "#0b2024",
   "title": "1 · Detecção",
   "summary": "Língua, nariz e boca percebem.",
   "points": [
    "Em menos de um segundo, os três sentidos captam o café ao mesmo tempo.",
    "Cada um manda o sinal pelo seu próprio nervo."
   ],
   "inClass": ""
  },
  {
   "boxes": [
    [
     530,
     930,
     390,
     110
    ]
   ],
   "color": "#0b2024",
   "title": "2 · Primeiro processamento",
   "summary": "Cada sinal na sua via.",
   "points": [
    "Gosto e toque passam pelo tronco encefálico e pelo tálamo.",
    "O cheiro vai do bulbo olfatório ao córtex piriforme."
   ],
   "inClass": ""
  },
  {
   "boxes": [
    [
     970,
     930,
     390,
     110
    ]
   ],
   "color": "#0b2024",
   "title": "3 · Integração",
   "summary": "Ínsula e regiões associativas.",
   "points": [
    "O cérebro junta os sinais e forma uma impressão única.",
    "É aqui que gosto e aroma deixam de ser separados."
   ],
   "inClass": ""
  },
  {
   "boxes": [
    [
     1410,
     930,
     420,
     110
    ]
   ],
   "color": "#0b2024",
   "title": "4 · Avaliação e experiência",
   "summary": "Orbitofrontal: prazer e memória.",
   "points": [
    "O cérebro compara com o que você já provou e dá um nome: “caramelo”, “laranja”.",
    "Treinar é isso: quanto mais você prova e anota, mais nomes o cérebro aprende."
   ],
   "inClass": "É exatamente o que vamos fazer nas rodadas de prova."
  }
 ],
 "acids": [
  {
   "boxes": [
    [
     48,
     358,
     350,
     493
    ]
   ],
   "color": "#d99a0e",
   "title": "Cítrica · como laranja e limão",
   "summary": "A acidez mais comum no café. Viva, rápida e refrescante.",
   "points": [
    "<b>Onde sente:</b> nas laterais da língua, logo no primeiro gole. A boca enche de saliva na hora.",
    "<b>Como é:</b> um “brilho” rápido que aparece e some logo. Lembra morder um gomo de laranja ou tangerina.",
    "<b>No final:</b> deixa a boca limpa e com vontade de outro gole.",
    "<b>Quando aparece mais:</b> em cafés de torra clara e quando o café amorna um pouco."
   ],
   "inClass": "Pense na diferença entre suco de laranja (cítrica doce) e limão puro (cítrica forte). No café ela vem bem mais suave."
  },
  {
   "boxes": [
    [
     416,
     358,
     351,
     493
    ]
   ],
   "color": "#4f9a2f",
   "title": "Málica · como maçã verde e pera",
   "summary": "Acidez suculenta e crocante, que dura mais na boca.",
   "points": [
    "<b>Onde sente:</b> espalhada pela boca, com uma sensação de “suco” escorrendo.",
    "<b>Como é:</b> um azedinho limpo e firme, como morder uma maçã verde. Mais lenta e mais longa que a cítrica.",
    "<b>No final:</b> fica uma leve sensação de fruta fresca, sem secar a boca.",
    "<b>Quando aparece mais:</b> em cafés de altitude, que amadurecem devagar."
   ],
   "inClass": "Lembre da mordida na maçã verde: aquele azedinho que demora a sumir é a málica."
  },
  {
   "boxes": [
    [
     785,
     358,
     350,
     493
    ]
   ],
   "color": "#7b3f98",
   "title": "Tartárica · como uva e vinho",
   "summary": "Acidez vinosa, com um final que seca um pouco a boca.",
   "points": [
    "<b>Onde sente:</b> no meio da língua e no fundo da boca.",
    "<b>Como é:</b> lembra uva roxa, suco de uva integral ou vinho tinto. Mais “encorpada” que as outras.",
    "<b>No final:</b> deixa a boca levemente seca e áspera, como a casca da uva.",
    "<b>Quando aparece mais:</b> em cafés naturais (secos com a fruta) bem maduros, que lembram vinho."
   ],
   "inClass": "Se o café deixar a boca um pouco seca no final e lembrar uva, é a tartárica."
  },
  {
   "boxes": [
    [
     1153,
     358,
     351,
     493
    ]
   ],
   "color": "#4a7aa6",
   "title": "Lática · como iogurte natural",
   "summary": "A acidez mais suave e cremosa. Quase não parece ácida.",
   "points": [
    "<b>Onde sente:</b> envolve a boca inteira, sem picar.",
    "<b>Como é:</b> arredondada e macia, como iogurte natural ou coalhada. Dá sensação de cremosidade.",
    "<b>No final:</b> deixa a boca macia, com um leve azedinho de leite.",
    "<b>Quando aparece mais:</b> em cafés com fermentação controlada no processamento. É rara no café comum."
   ],
   "inClass": "Se o café parecer mais “redondo” e cremoso, sem ponta ácida, pode ser a lática."
  },
  {
   "boxes": [
    [
     1522,
     358,
     350,
     493
    ]
   ],
   "color": "#b8661c",
   "title": "Fosfórica · como refrigerante de cola",
   "summary": "Acidez brilhante que “faísca” na língua, sem gosto de fruta.",
   "points": [
    "<b>Onde sente:</b> na ponta e no meio da língua, como um formigamento leve.",
    "<b>Como é:</b> um brilho que pinica de leve, como as bolhinhas de um refrigerante de cola. Não lembra nenhuma fruta.",
    "<b>No final:</b> deixa a boca “acordada” e limpa.",
    "<b>Quando aparece mais:</b> é famosa nos cafés do Quênia. E um dos cafés de hoje tem!"
   ],
   "inClass": "Nas rodadas, se sentir um brilho que pinica mas não lembra fruta, marque fosfórica."
  },
  {
   "boxes": [
    [
     48,
     998,
     1300,
     58
    ]
   ],
   "color": "#1d2d3e",
   "title": "Como achar os ácidos na prova",
   "summary": "Três perguntas simples para cada café.",
   "points": [
    "<b>Quando aparece?</b> Logo no início (cítrica, fosfórica) ou devagar e longa (málica)?",
    "<b>Como é na boca?</b> Pica, escorre suco, seca ou fica cremosa?",
    "<b>Lembra o quê?</b> Laranja, maçã, uva, iogurte ou nenhuma fruta?",
    "Prove de novo quando o café amornar: a acidez fica mais fácil de sentir."
   ],
   "inClass": "Marque no celular a que você sentiu. Não existe resposta errada."
  }
 ],
 "history": [
  {
   "boxes": [
    [
     1182,
     250,
     690,
     83
    ],
    [
     931,
     633,
     56,
     56
    ]
   ],
   "color": "#8a5a3b",
   "title": "Etiópia · a descoberta",
   "summary": "O café arábica nasceu nas florestas do sudoeste da Etiópia.",
   "points": [
    "O pé de café crescia selvagem, na sombra das florestas da região de Kaffa.",
    "Diz a lenda que o pastor Kaldi viu as cabras agitadas depois de comer os frutinhos vermelhos e levou os frutos a um mosteiro.",
    "Antes de virar bebida, o fruto era mastigado ou misturado com gordura, como alimento de energia para viagens.",
    "A lenda de Kaldi só foi escrita em 1671, séculos depois. É mais história bonita do que fato."
   ],
   "inClass": "Ainda hoje existem milhares de variedades selvagens de café nas florestas da Etiópia."
  },
  {
   "boxes": [
    [
     1182,
     344,
     690,
     108
    ],
    [
     986,
     585,
     56,
     56
    ]
   ],
   "color": "#a0663f",
   "title": "Século XV · vira bebida",
   "summary": "No Iêmen, o café passa a ser torrado, moído e passado com água.",
   "points": [
    "Religiosos sufis bebiam café para ficar acordados nas orações da noite.",
    "O porto de Mocha, no Iêmen, virou o centro do comércio do café. Daí vem o nome “moca”.",
    "O café se espalhou por Meca, Cairo e Istambul, onde surgiram as primeiras casas de café.",
    "Os árabes tentavam impedir que as sementes saíssem vivas do país, mas elas acabaram levadas para a Índia."
   ],
   "inClass": ""
  },
  {
   "boxes": [
    [
     1182,
     463,
     690,
     83
    ],
    [
     696,
     307,
     56,
     56
    ]
   ],
   "color": "#c98a5a",
   "title": "Século XVII · as cafeterias",
   "summary": "O café chega à Europa e muda o jeito de as pessoas se encontrarem.",
   "points": [
    "Veneza abre uma das primeiras cafeterias da Europa por volta de 1645. Depois vêm Londres e Paris.",
    "Em Londres, eram chamadas de “universidades de um centavo”: pagando um café, você ouvia as conversas e notícias do dia.",
    "A famosa seguradora Lloyd's de Londres nasceu numa cafeteria.",
    "Foi o começo das cafeterias como lugar de conversa, negócio e ideias."
   ],
   "inClass": ""
  },
  {
   "boxes": [
    [
     1182,
     557,
     690,
     83
    ],
    [
     251,
     703,
     56,
     56
    ]
   ],
   "color": "#d9952f",
   "title": "1727 · chega ao Brasil",
   "summary": "Francisco de Melo Palheta traz as primeiras mudas da Guiana Francesa para o Pará.",
   "points": [
    "Palheta foi à Guiana Francesa resolver uma questão de fronteira. Os franceses não deixavam o café sair.",
    "Conta a história que ele voltou com sementes e mudas escondidas num buquê de flores.",
    "As primeiras plantações foram em Belém. Depois o café desceu para o Maranhão e chegou ao Rio de Janeiro."
   ],
   "inClass": ""
  },
  {
   "boxes": [
    [
     1182,
     651,
     690,
     108
    ],
    [
     275,
     874,
     56,
     56
    ]
   ],
   "color": "#b98a1c",
   "title": "Século XIX · o Brasil lidera",
   "summary": "O café vira a maior riqueza do país.",
   "points": [
    "As fazendas se espalham pelo Vale do Paraíba, entre Rio e São Paulo, e depois pelo interior paulista.",
    "Por volta de 1840, o Brasil já é o maior produtor de café do mundo.",
    "Ferrovias levam o café até o porto de Santos.",
    "Uma parte triste da história: as fazendas usaram trabalho escravizado até 1888. Depois chegaram muitos imigrantes, como italianos e, mais tarde, japoneses."
   ],
   "inClass": ""
  },
  {
   "boxes": [
    [
     1182,
     770,
     690,
     108
    ],
    [
     226,
     879,
     56,
     56
    ]
   ],
   "color": "#7d7a22",
   "title": "1930–1960 · Norte do Paraná",
   "summary": "O café abre cidades na terra roxa. É a nossa casa.",
   "points": [
    "Nos anos 1920 e 1930, a Companhia de Terras Norte do Paraná divide a região em lotes e atrai famílias de São Paulo, Minas, do Nordeste, da Itália e do Japão.",
    "Na terra roxa, muito fértil, nascem cidades como Londrina e Maringá, quase todas por causa do café.",
    "Nos anos 1960, o Paraná vira o maior produtor de café do Brasil.",
    "Em 18 de julho de 1975, a “geada negra” queimou os cafezais numa só noite. Muitas famílias trocaram o café por outras culturas.",
    "Hoje, a região volta com cafés especiais. O Norte Pioneiro do Paraná tem Indicação Geográfica desde 2012."
   ],
   "inClass": "Pergunte à turma: alguém tem família que plantou café no Paraná?"
  },
  {
   "boxes": [
    [
     1182,
     889,
     690,
     108
    ]
   ],
   "color": "#2f7d4f",
   "title": "Hoje · cafés especiais",
   "summary": "O Brasil produz cerca de 1 em cada 3 cafés do mundo.",
   "points": [
    "São dezenas de milhões de sacas por ano, de Minas Gerais ao Paraná.",
    "Café especial é o que passa de 80 pontos numa prova feita por provadores certificados, como José, Q-Grader.",
    "O que importa: origem, variedade, colheita no ponto, secagem cuidadosa e torra certa.",
    "De Londrina, a Bispo escolhe os cafés na prova, com José, e no campo, com Suzi."
   ],
   "inClass": "É o que vamos fazer daqui a pouco: provar como um provador."
  }
 ],
 "extraction": [
  {
   "boxes": [
    [
     48,
     222,
     1824,
     214
    ]
   ],
   "color": "#5c8a3a",
   "title": "O que a água tira do café",
   "summary": "Extrair é dissolver o sabor do pó. O segredo é parar no ponto.",
   "points": [
    "Do pó, a água consegue tirar cerca de 30% do peso. O ideal é tirar só uns 20%: entre 18% e 22%.",
    "<b>Extraiu pouco:</b> saem só os ácidos. O café fica azedo, ralo, às vezes salgado. Causa: moagem grossa demais, água fria ou pouco tempo.",
    "<b>No ponto:</b> ácidos e doces em equilíbrio, corpo e final limpo.",
    "<b>Extraiu demais:</b> saem os amargos e o que “amarra” a boca. Causa: moagem fina demais, água fervendo ou tempo demais."
   ],
   "inClass": "Azedo? Moa mais fino ou deixe mais tempo. Amargo? Moa mais grosso ou encurte o tempo."
  },
  {
   "boxes": [
    [
     48,
     456,
     442,
     184
    ]
   ],
   "color": "#b5651d",
   "title": "Moagem",
   "summary": "O tamanho do pó controla a velocidade da extração.",
   "points": [
    "Pó fino tem mais superfície em contato com a água: extrai mais rápido.",
    "Pó grosso extrai mais devagar e precisa de mais tempo.",
    "Cada método pede uma moagem: fina para espresso, média para coador, grossa para prensa.",
    "Moer na hora faz diferença: o aroma do pó moído começa a sumir em minutos."
   ],
   "inClass": "No kit, o café já vem moído no ponto certo para o drip."
  },
  {
   "boxes": [
    [
     510,
     456,
     440,
     184
    ]
   ],
   "color": "#b5651d",
   "title": "Proporção · 10 g para 150 ml",
   "summary": "Cerca de 1 parte de café para 15 de água.",
   "points": [
    "É a medida que deixa o café nem fraco nem forte demais.",
    "Para uma xícara grande (250 ml), use uns 16 g de café.",
    "Gosta mais forte? Mude para 1:13. Mais leve? 1:17. Mexa na proporção, não no tempo.",
    "Uma colher de sopa rasa de pó tem uns 6 a 7 g."
   ],
   "inClass": "Cada drip do kit já tem a dose certa."
  },
  {
   "boxes": [
    [
     970,
     456,
     441,
     184
    ]
   ],
   "color": "#b5651d",
   "title": "Temperatura · 90 a 96 °C",
   "summary": "Água quente demais queima; fria demais não extrai.",
   "points": [
    "Sem termômetro: ferveu, desligue e espere cerca de 1 minuto.",
    "Água fervendo (100 °C) puxa amargor e “amarra” a boca.",
    "Água abaixo de 85 °C extrai pouco: o café fica azedo e fraco.",
    "Torras mais claras aceitam água mais quente; torras escuras, um pouco menos."
   ],
   "inClass": "Você controla: na hora do drip, espere o minuto depois de ferver."
  },
  {
   "boxes": [
    [
     1430,
     456,
     442,
     184
    ]
   ],
   "color": "#b5651d",
   "title": "Tempo · cerca de 3 minutos",
   "summary": "Quanto tempo a água fica em contato com o pó.",
   "points": [
    "<b>Pré-infusão:</b> molhe o pó com um pouco de água e espere 30 s. O café “respira” e solta o gás da torra.",
    "Depois despeje o resto em 3 ou 4 vezes, sem encher demais.",
    "Cada método tem seu tempo: espresso 25 a 30 s, coador cerca de 3 min, prensa 4 min."
   ],
   "inClass": "Você controla: conte os 30 s da pré-infusão junto com o Maikon."
  },
  {
   "boxes": [
    [
     48,
     702,
     442,
     186
    ]
   ],
   "color": "#b5651d",
   "title": "V60 · coador cônico com filtro de papel",
   "summary": "Limpo e brilhante: realça a acidez e as notas de fruta.",
   "points": [
    "<b>Vantagens:</b> xícara limpa e clara, muito controle sobre o resultado, ótimo para cafés frutados.",
    "<b>Receita:</b> 15 g de café para 250 ml de água, moagem média-fina, água a 92–96 °C.",
    "<b>1.</b> Molhe o filtro com água quente e descarte essa água (tira o gosto de papel e aquece).",
    "<b>2.</b> Coloque o pó, faça um buraquinho no meio e despeje 30 ml. Espere 30 a 45 s.",
    "<b>3.</b> Despeje o resto em círculos, do centro para fora, em 2 ou 3 vezes, sem molhar o papel.",
    "<b>4.</b> Tudo deve escorrer entre 2 min 30 e 3 min.",
    "<b>Erro comum:</b> moagem fina demais entope o filtro e deixa amargo."
   ],
   "inClass": ""
  },
  {
   "boxes": [
    [
     510,
     702,
     440,
     186
    ]
   ],
   "color": "#b5651d",
   "title": "Chemex · coador com papel grosso",
   "summary": "Muito limpo e leve: o papel grosso segura óleos e borra.",
   "points": [
    "<b>Vantagens:</b> a xícara mais limpa de todas, ótima para várias pessoas, bonita na mesa.",
    "<b>Receita:</b> 30 g de café para 500 ml, moagem média-grossa, água a 92–96 °C.",
    "<b>1.</b> Encaixe o filtro com as 3 dobras do lado do bico e molhe bem. Descarte a água.",
    "<b>2.</b> Pré-infusão com 60 ml por 45 s.",
    "<b>3.</b> Despeje o resto em etapas, mantendo o nível da água mais ou menos constante.",
    "<b>4.</b> Tempo total de 4 a 5 min.",
    "<b>Erro comum:</b> moagem fina: o papel grosso entope e o café passa do ponto."
   ],
   "inClass": ""
  },
  {
   "boxes": [
    [
     970,
     702,
     441,
     186
    ]
   ],
   "color": "#b5651d",
   "title": "Prensa francesa · imersão com filtro de metal",
   "summary": "Encorpado e redondo: os óleos passam para a xícara.",
   "points": [
    "<b>Vantagens:</b> muito corpo, simples, não precisa de técnica de despejo nem de filtro de papel.",
    "<b>Receita:</b> 20 g de café para 300 ml, moagem grossa, água a 93–96 °C.",
    "<b>1.</b> Coloque o pó, despeje toda a água e mexa de leve.",
    "<b>2.</b> Tampe sem descer o êmbolo e espere 4 min.",
    "<b>3.</b> Mexa a camada de cima e retire a espuma com uma colher.",
    "<b>4.</b> Desça o êmbolo devagar e sirva tudo na hora.",
    "<b>Erro comum:</b> deixar o café na prensa: ele continua extraindo e amarga. E moagem fina vira borra na xícara."
   ],
   "inClass": ""
  },
  {
   "boxes": [
    [
     1430,
     702,
     442,
     186
    ]
   ],
   "color": "#1d2d3e",
   "title": "Espresso · pressão de 9 bar",
   "summary": "Intenso e concentrado, com crema: tudo em poucos segundos.",
   "points": [
    "<b>Vantagens:</b> sabor intenso, crema, rápido e base de cappuccino, latte e macchiato.",
    "<b>Receita:</b> cerca de 18 g de pó fino para 36 g de bebida (1 para 2), em 25 a 30 s, água a 90–94 °C.",
    "<b>1.</b> Distribua o pó por igual no porta-filtro.",
    "<b>2.</b> Compacte bem nivelado: torto, a água escapa pelo lado mais fraco.",
    "<b>3.</b> Escorra um pouco de água do grupo antes de encaixar.",
    "<b>4.</b> Saiu rápido demais (azedo)? Moa mais fino. Demorou demais (amargo)? Moa mais grosso.",
    "<b>Cuidado:</b> precisa de máquina e moedor bons; qualquer mudança pequena altera muito o resultado."
   ],
   "inClass": ""
  }
 ]
};

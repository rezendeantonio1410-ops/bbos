/**
 * Ilustrações didáticas da Aula guiada (SVG, sem dependências). Cada uma
 * mostra o "porquê" da etapa com uma imagem simples, baseada no que se sabe
 * sobre percepção sensorial.
 */

const INK = "#1d2d3e";
const MUTED = "#5b6b7a";

function Frame({ children, label }: { children: React.ReactNode; label: string }) {
  return <svg viewBox="0 0 360 150" width="100%" role="img" aria-label={label} className="rounded-2xl bg-[#faf7f2]">{children}</svg>;
}

/** Olfato retronasal: o aroma sobe da boca ao nariz por dentro. */
function Retronasal() {
  return (
    <Frame label="Caminho do aroma da boca para o nariz">
      <path d="M150 20 C210 18 250 50 252 92 C253 112 244 118 240 124 L232 140 L120 140 L118 112 C100 104 96 86 104 70 C96 66 98 56 108 54 C108 34 126 22 150 20 Z" fill="#efe4d6" stroke={INK} strokeWidth="2" />
      <path d="M104 70 C92 72 86 80 90 86 C96 88 102 86 106 84" fill="#efe4d6" stroke={INK} strokeWidth="2" />
      <ellipse cx="112" cy="100" rx="14" ry="5" fill="#8b4a2b" />
      <path d="M118 98 C140 92 150 78 140 64 C134 56 122 56 112 62" fill="none" stroke="#e76500" strokeWidth="3" strokeDasharray="5 4" markerEnd="url(#arr)" />
      <path d="M40 66 L92 70" stroke="#0a6ed1" strokeWidth="3" markerEnd="url(#arrb)" />
      <defs>
        <marker id="arr" markerWidth="8" markerHeight="8" refX="4" refY="4" orient="auto"><path d="M0 0 L8 4 L0 8 Z" fill="#e76500" /></marker>
        <marker id="arrb" markerWidth="8" markerHeight="8" refX="4" refY="4" orient="auto"><path d="M0 0 L8 4 L0 8 Z" fill="#0a6ed1" /></marker>
      </defs>
      <text x="14" y="56" fontSize="11" fill="#0a6ed1" fontWeight="700">cheirar de fora</text>
      <text x="160" y="56" fontSize="11" fill="#e76500" fontWeight="700">de dentro: retronasal</text>
      <text x="160" y="72" fontSize="10.5" fill={MUTED}>sorver forte leva o aroma</text>
      <text x="160" y="86" fontSize="10.5" fill={MUTED}>da boca até o nariz</text>
    </Frame>
  );
}

/** Acidez: brilho bom × azedo. */
function AcidSpectrum() {
  const stops = [["apagada", "#a9b4be"], ["suave", "#9cc98a"], ["vibrante", "#f2c230"], ["brilhante", "#f29a30"], ["azeda", "#bb0000"]] as const;
  return (
    <Frame label="Faixa de acidez de apagada a azeda">
      {stops.map(([label, color], i) => (
        <g key={label}>
          <rect x={20 + i * 64} y="46" width="60" height="26" rx="6" fill={color} />
          <text x={50 + i * 64} y="92" fontSize="11" textAnchor="middle" fill={INK}>{label}</text>
        </g>
      ))}
      <path d="M150 40 L150 30 L294 30 L294 40" fill="none" stroke="#256f3a" strokeWidth="2" />
      <text x="222" y="24" fontSize="11" textAnchor="middle" fill="#256f3a" fontWeight="700">acidez de qualidade</text>
      <circle cx="40" cy="122" r="7" fill="#f2c230" /><text x="52" y="126" fontSize="10.5" fill={MUTED}>dá água na boca? é acidez</text>
      <circle cx="210" cy="122" r="7" fill="#bb0000" /><text x="222" y="126" fontSize="10.5" fill={MUTED}>arde e incomoda? azedo</text>
    </Frame>
  );
}

/** Doçura: açúcares do grão que caramelizam na torra. */
function Caramelization() {
  const steps = [["açúcar", "#f5ecd6"], ["mel", "#e8c070"], ["caramelo", "#c98a3a"], ["mascavo", "#8b5a2b"], ["queimado", "#3a2418"]] as const;
  return (
    <Frame label="Escada da caramelização">
      {steps.map(([label, color], i) => (
        <g key={label}>
          <rect x={22 + i * 64} y={98 - i * 14} width="58" height={20 + i * 14} rx="6" fill={color} stroke="#d8cdbb" />
          <text x={51 + i * 64} y="136" fontSize="11" textAnchor="middle" fill={INK}>{label}</text>
        </g>
      ))}
      <path d="M30 34 L320 34" stroke={MUTED} strokeWidth="1.5" markerEnd="url(#arrc)" />
      <defs><marker id="arrc" markerWidth="8" markerHeight="8" refX="4" refY="4" orient="auto"><path d="M0 0 L8 4 L0 8 Z" fill={MUTED} /></marker></defs>
      <text x="30" y="26" fontSize="11" fill={MUTED}>mais torra →</text>
      <text x="200" y="26" fontSize="11" fill="#256f3a" fontWeight="700">doçura percebida mora no meio</text>
    </Frame>
  );
}

/** Corpo: peso na boca, do mais leve ao mais denso. */
function BodyLadder() {
  const glasses = [["água", 0.15, "#d7ecf7"], ["leite desnatado", 0.4, "#f4f4ef"], ["leite integral", 0.65, "#fbf6e6"], ["creme", 0.9, "#f6e7c8"]] as const;
  return (
    <Frame label="Copos de água a creme para comparar o corpo">
      {glasses.map(([label, level, color], i) => {
        const x = 30 + i * 82;
        return (
          <g key={label}>
            <path d={`M${x} 30 L${x + 52} 30 L${x + 46} 112 L${x + 6} 112 Z`} fill="#fff" stroke={INK} strokeWidth="2" />
            <path d={`M${x + 4} ${112 - 78 * level} L${x + 48} ${112 - 78 * level} L${x + 46} 112 L${x + 6} 112 Z`} fill={color} stroke="#d8cdbb" />
            {Array.from({ length: Math.round(level * 6) }, (_, k) => <circle key={k} cx={x + 14 + (k % 3) * 12} cy={104 - Math.floor(k / 3) * 10} r="2.4" fill="#c8a27a" opacity=".7" />)}
            <text x={x + 26} y="132" fontSize="10.5" textAnchor="middle" fill={INK}>{label}</text>
          </g>
        );
      })}
      <text x="180" y="20" fontSize="11" textAnchor="middle" fill={MUTED}>óleos e partículas finas = mais corpo</text>
    </Frame>
  );
}

/** Finalização: quanto tempo o sabor fica. */
function AftertasteTimeline() {
  return (
    <Frame label="Linha do tempo da finalização">
      <defs><linearGradient id="fade" x1="0" x2="1"><stop offset="0" stopColor="#8e5ea2" /><stop offset="1" stopColor="#8e5ea2" stopOpacity="0" /></linearGradient></defs>
      <rect x="30" y="50" width="300" height="24" rx="12" fill="#efe9f4" />
      <rect x="30" y="50" width="220" height="24" rx="12" fill="url(#fade)" />
      {[0, 5, 10, 15, 20, 25, 30].map((s) => <g key={s}><line x1={30 + s * 10} x2={30 + s * 10} y1="80" y2="88" stroke={MUTED} /><text x={30 + s * 10} y="102" fontSize="10.5" textAnchor="middle" fill={MUTED}>{s}s</text></g>)}
      <text x="30" y="36" fontSize="11" fill={INK} fontWeight="700">engoliu: comece a contar</text>
      <text x="30" y="126" fontSize="10.5" fill={MUTED}>curta (&lt; 5 s) · média · longa e agradável (&gt; 15 s) = sinal de qualidade</text>
    </Frame>
  );
}

/** Preferido: pódio. */
function Podium() {
  return (
    <Frame label="Pódio do café preferido">
      <rect x="130" y="50" width="100" height="80" rx="6" fill="#e9a23b" /><text x="180" y="96" fontSize="26" textAnchor="middle" fill="#fff" fontWeight="800">1º</text>
      <rect x="30" y="74" width="100" height="56" rx="6" fill="#a9b4be" /><text x="80" y="108" fontSize="22" textAnchor="middle" fill="#fff" fontWeight="800">2º</text>
      <rect x="230" y="90" width="100" height="40" rx="6" fill="#c9a27a" /><text x="280" y="116" fontSize="20" textAnchor="middle" fill="#fff" fontWeight="800">3º</text>
      <text x="180" y="36" fontSize="11" textAnchor="middle" fill={MUTED}>gosto pessoal: não há resposta errada</text>
    </Frame>
  );
}

export function StageIllustration({ stage }: { stage: string }) {
  if (stage === "flavor") return <Retronasal />;
  if (stage === "acidity") return <AcidSpectrum />;
  if (stage === "sweetness") return <Caramelization />;
  if (stage === "body") return <BodyLadder />;
  if (stage === "aftertaste") return <AftertasteTimeline />;
  if (stage === "favorite") return <Podium />;
  return null;
}

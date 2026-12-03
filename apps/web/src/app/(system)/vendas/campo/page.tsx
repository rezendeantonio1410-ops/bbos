"use client";

import { AnalyticsHero } from "@/components/analytics-ui";
import { FieldTeamReport } from "@/components/field-team-report";

/** Equipe em campo: km, tempo com clientes e venda por km (só liderança). */
export default function EquipeEmCampoPage() {
  return (
    <div className="mx-auto w-full max-w-[1260px] pb-10 text-stone-900">
      <AnalyticsHero title="Equipe em campo" question="Onde atuamos, quanto rendemos e o que melhorar?" photo="/brand/story/parana-dia-amanhecer.webp" position="center 62%" />
      <p className="mt-3 px-1 text-[13px] text-stone-500">Os dados vêm do BBOS Campo, entre <b>Iniciar dia</b> e <b>Encerrar dia</b>.</p>
      <FieldTeamReport />
    </div>
  );
}

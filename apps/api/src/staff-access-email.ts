import type { PasswordLinkPurpose } from "./password-link";

const escapeHtml = (value: unknown) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

export const STAFF_ROLE_LABEL: Record<string, string> = {
  ADMIN: "Administração",
  EXECUTIVE: "Diretoria",
  FINANCE: "Financeiro",
  INDUSTRIAL: "Produção",
  SALES: "Vendas",
  ACCOUNTANT: "Contabilidade",
  MARKETPLACE_OPERATOR: "Marketplaces",
  EXPORT_OPERATOR: "Exportações",
};

/** E-mail de convite ou troca de senha da equipe, com a chancela Bispo. */
export function renderStaffPasswordEmail(
  payload: {
    purpose: PasswordLinkPurpose;
    name: string;
    url: string;
    roleLabel?: string | null;
    companyName?: string | null;
    hours: number;
  },
  assets: { logoUrl: string; sealUrl: string },
) {
  const invite = payload.purpose === "INVITE";
  const firstName = String(payload.name ?? "").trim().split(/\s+/)[0] || "Olá";
  const eyebrow = invite ? "Convite de acesso" : "Troca de senha";
  const title = invite
    ? `${escapeHtml(firstName)}, seu acesso ao BBOS<br>está pronto.`
    : "Crie uma nova senha<br>para o BBOS.";
  const lead = invite
    ? `A ${escapeHtml(payload.companyName || "Bispo Coffees")} liberou para você o acesso ao BBOS${payload.roleLabel ? `, na área <b style="color:#FFFFFF">${escapeHtml(payload.roleLabel)}</b>` : ""}. Crie sua senha para entrar.`
    : "Recebemos um pedido para trocar a senha do seu acesso. Se foi você, use o botão abaixo.";
  const button = invite ? "Criar minha senha" : "Criar nova senha";
  const validity =
    payload.hours >= 24
      ? `${Math.round(payload.hours / 24)} dias`
      : `${payload.hours} hora${payload.hours === 1 ? "" : "s"}`;
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${eyebrow} · BBOS · Bispo Coffees</title></head><body style="margin:0;padding:0;background:#F1EEE8;color:#0E191D"><div style="display:none;max-height:0;overflow:hidden;opacity:0">${invite ? "Seu acesso ao BBOS está pronto." : "Link para criar uma nova senha."}&nbsp;&zwnj;&nbsp;&zwnj;</div><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#F1EEE8"><tr><td align="center" style="padding:24px 10px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:620px;background:#FFFFFF">
    <tr><td style="height:4px;background:#0E191D;font-size:0;line-height:0">&nbsp;</td></tr>
    <tr><td style="padding:25px 38px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td width="72" valign="middle"><img src="${escapeHtml(assets.sealUrl)}" width="62" height="62" alt="Selo Bispo True Coffee" style="display:block;border:0;border-radius:50%"></td><td valign="middle"><img src="${escapeHtml(assets.logoUrl)}" width="168" alt="Bispo True Coffee" style="display:block;border:0;width:168px;max-width:100%;height:auto"></td><td align="right" valign="middle" style="font:9px/15px Arial,sans-serif;letter-spacing:1.5px;text-transform:uppercase;color:#626B69">BBOS<br>Sistema de gestão</td></tr></table></td></tr>
    <tr><td style="padding:43px 42px 38px;background:#0A0A0A;color:#FFFFFF"><div style="font:10px/14px Arial,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#E0EAE9">${eyebrow}</div><h1 style="margin:18px 0 17px;font-family:Georgia,'Times New Roman',serif;font-size:34px;line-height:41px;font-weight:400;color:#FFFFFF">${title}</h1><div style="font:14px/23px Arial,sans-serif;color:#E0EAE9">${lead}</div></td></tr>
    <tr><td style="padding:40px 42px 18px"><table role="presentation" cellspacing="0" cellpadding="0"><tr><td style="background:#0A6ED1;border-radius:4px"><a href="${escapeHtml(payload.url)}" style="display:inline-block;padding:15px 30px;font:700 15px Arial,sans-serif;color:#FFFFFF;text-decoration:none">${button}</a></td></tr></table>
    <div style="margin-top:22px;font:13px/21px Arial,sans-serif;color:#626B69">O link vale por ${validity} e funciona uma única vez. Depois de criar a senha, entre com este e-mail em <a href="${escapeHtml(payload.url.replace(/\/definir-senha.*$/, "/login"))}" style="color:#0A6ED1">bbos.bispocoffees.com.br</a>.</div>
    <div style="margin-top:14px;font:11px/18px Arial,sans-serif;color:#8A9290;word-break:break-all">Se o botão não abrir, copie este endereço no navegador:<br>${escapeHtml(payload.url)}</div></td></tr>
    <tr><td style="padding:14px 42px 32px;font:11px/18px Arial,sans-serif;color:#626B69">${invite ? "Não esperava este convite? Ignore a mensagem: nenhum acesso é liberado sem a criação da senha." : "Não pediu a troca? Ignore a mensagem: sua senha atual continua valendo."} A Bispo nunca pede sua senha por e-mail ou telefone.</td></tr>
    <tr><td style="padding:25px 42px;background:#E0EAE9"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td style="font:500 13px Arial,sans-serif;letter-spacing:2px;color:#0E191D">BISPO</td><td align="right" style="font:9px/15px Arial,sans-serif;letter-spacing:.4px;text-transform:uppercase;color:#52605D">Bispo Coffees · True Coffee<br>Londrina, Paraná</td></tr></table></td></tr>
  </table></td></tr></table></body></html>`;
}

/**
 * Diz se uma NF-e lida do Bling (GET /nfe/{id}) já está autorizada na SEFAZ.
 * Situação 6 (autorizada) ou 7 (DANFE emitido), ou chave de 44 dígitos com protocolo,
 * XML/DANFE ou texto de autorizada — o Bling às vezes demora a trocar o código.
 */
export function blingNoteLooksAuthorized(note: any): boolean {
  const situacao = note?.situacao;
  const code = Number(
    typeof situacao === "object" && situacao !== null
      ? (situacao.id ?? situacao.valor ?? situacao.codigo)
      : situacao,
  );
  if (code === 6 || code === 7) return true;
  if (code === 2 || code === 3 || code === 5 || code === 10 || code === 12) return false;
  const accessKey = String(note?.chaveAcesso ?? note?.chave ?? "").replace(/\D/g, "");
  if (accessKey.length !== 44) return false;
  const protocol = String(
    note?.protocolo ?? note?.protocoloAutorizacao ?? note?.numeroProtocolo ?? "",
  ).trim();
  const files = String(note?.linkXml ?? note?.xml ?? note?.linkDanfe ?? note?.linkPDF ?? "").trim();
  const text = String(situacao?.nome ?? situacao?.descricao ?? "").toLowerCase();
  return Boolean(protocol || files || text.includes("autoriz") || text.includes("danfe"));
}

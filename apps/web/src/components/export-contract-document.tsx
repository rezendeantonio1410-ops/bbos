import { buildContractDocument, SELLER_CITY, type ContractDocumentData } from "@/lib/export-contract-document";

/**
 * Contrato de exportação em inglês e português, lado a lado, no padrão do
 * documento enviado ao cliente. Usado na tela interna e no link do cliente.
 */
export function ExportContractDocument({ data }: { data: ContractDocumentData }) {
  const doc = buildContractDocument(data);
  const buyerLines = [data.buyerAddress?.replace(/\s*\n\s*/g, ", "), !data.buyerAddress ? data.buyerCity : null].filter(Boolean);
  return (
    <article id="export-contract-document" className="ecd">
      <style>{CSS}</style>
      <header className="ecd-head">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/logo/bispo-logo-official-transparent.png" alt="Bispo Coffees" />
        <div className="ecd-ref">
          <b>{data.code}</b>
          <br />Sales Contract · Contrato de Compra e Venda
          <br />{doc.date.en}
        </div>
      </header>

      <h1>Coffee Sales Contract</h1>
      <p className="ecd-sub">Contrato Internacional de Compra e Venda de Café</p>

      <div className="ecd-parties">
        <div className="ecd-party">
          <div className="ecd-lbl">Seller · Vendedor</div>
          <div className="ecd-name">{data.sellerName}</div>
          {data.sellerTaxId && <div>CNPJ {data.sellerTaxId}</div>}
          <div>Brazil · Brasil</div>
        </div>
        <div className="ecd-party">
          <div className="ecd-lbl">Buyer · Comprador</div>
          <div className="ecd-name">{data.buyerName}</div>
          {data.buyerTaxId && <div>{data.buyerTaxId}</div>}
          {buyerLines.map((line) => <div key={line}>{line}</div>)}
          {data.buyerRepresentative && <div>Represented by · Representado por {data.buyerRepresentative}</div>}
        </div>
      </div>

      <table className="ecd-terms">
        <tbody>
          {doc.rows.map((row) => (
            <tr key={row.label.en} className={row.total ? "ecd-total" : undefined}>
              <th>{row.label.en} · {row.label.pt}</th>
              <td>{row.value.en === row.value.pt ? row.value.en : `${row.value.en} · ${row.value.pt}`}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="ecd-lang"><div>English</div><div>Português</div></div>
      {doc.clauses.map((clause, index) => (
        <section key={clause.title.en} className="ecd-clause">
          <div><h3>{index + 1}. {clause.title.en}</h3><p>{clause.body.en}</p></div>
          <div className="ecd-pt"><h3>{index + 1}. {clause.title.pt}</h3><p>{clause.body.pt}</p></div>
        </section>
      ))}
      {doc.notes && (
        <section className="ecd-notes">
          <h3>{doc.clauses.length + 1}. Additional terms · Condições adicionais</h3>
          <p>{doc.notes}</p>
        </section>
      )}

      <p className="ecd-place">{SELLER_CITY.short} — {doc.date.en} · {doc.date.pt}</p>
      <div className="ecd-sign">
        <div className="ecd-line">{data.sellerName}<span>Seller · Vendedor</span></div>
        <div className="ecd-line">{data.buyerName}<span>Buyer · Comprador</span></div>
      </div>
      <footer className="ecd-foot">Bispo Coffees · {data.code}</footer>
    </article>
  );
}

const CSS = `
.ecd{--ink:#1f1a17;--muted:#6b625b;--line:#d9d1c7;--accent:#6b4a2e;--soft:#f6f2ec;max-width:794px;margin:0 auto;background:#fff;color:var(--ink);font-family:Georgia,"Times New Roman",serif;font-size:10.2pt;line-height:1.5;padding:40px 44px}
.ecd *{box-sizing:border-box}
.ecd-head{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:1.5px solid var(--accent);padding-bottom:10px;gap:12px}
.ecd-head img{height:46px;width:auto}
.ecd-ref{text-align:right;font-family:Helvetica,Arial,sans-serif;font-size:8.5pt;color:var(--muted);line-height:1.4}
.ecd-ref b{color:var(--ink);font-size:10pt;letter-spacing:.04em}
.ecd h1{font-weight:normal;font-size:17pt;letter-spacing:.06em;text-align:center;margin:22px 0 2px;text-transform:uppercase}
.ecd .ecd-sub{text-align:center;color:var(--muted);font-style:italic;margin:0 0 20px}
.ecd-parties{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-bottom:16px}
.ecd-party{background:var(--soft);border-radius:4px;padding:10px 12px;font-size:9.3pt}
.ecd-lbl{font-family:Helvetica,Arial,sans-serif;font-size:7.5pt;letter-spacing:.12em;text-transform:uppercase;color:var(--accent);margin-bottom:3px}
.ecd-name{font-size:11pt;font-weight:bold}
.ecd-terms{width:100%;border-collapse:collapse;margin:6px 0 18px;font-family:Helvetica,Arial,sans-serif;font-size:8.8pt;font-variant-numeric:tabular-nums}
.ecd-terms th{text-align:left;font-weight:600;color:var(--muted);width:32%;padding:5px 8px;border-bottom:1px solid var(--line);vertical-align:top}
.ecd-terms td{padding:5px 8px;border-bottom:1px solid var(--line)}
.ecd-terms tr.ecd-total th,.ecd-terms tr.ecd-total td{color:var(--ink);font-weight:700;border-bottom:1.5px solid var(--accent)}
.ecd-lang{display:grid;grid-template-columns:1fr 1fr;gap:18px;font-family:Helvetica,Arial,sans-serif;font-size:7.5pt;letter-spacing:.12em;text-transform:uppercase;color:var(--muted);margin-top:4px}
.ecd-clause{display:grid;grid-template-columns:1fr 1fr;gap:18px;padding:8px 0;border-top:1px solid var(--line);break-inside:avoid}
.ecd h3{margin:0 0 3px;font-size:9.6pt;letter-spacing:.03em}
.ecd p{margin:0;font-size:9.3pt;text-align:justify;hyphens:auto}
.ecd-pt{color:#3d3631}
.ecd-pt h3{color:var(--accent);font-weight:normal;font-style:italic}
.ecd-notes{padding:8px 0;border-top:1px solid var(--line);break-inside:avoid}
.ecd-notes p{white-space:pre-line}
.ecd .ecd-place{margin-top:26px;text-align:center;font-size:9.5pt}
.ecd-sign{display:grid;grid-template-columns:1fr 1fr;gap:40px;margin-top:42px;break-inside:avoid}
.ecd-line{border-top:1px solid var(--ink);padding-top:5px;font-size:9pt}
.ecd-line span{display:block;color:var(--muted);font-size:8.3pt}
.ecd-foot{margin-top:24px;text-align:center;font-family:Helvetica,Arial,sans-serif;font-size:7.5pt;color:var(--muted);letter-spacing:.05em}
@media (max-width:640px){.ecd{padding:24px 16px}.ecd-parties,.ecd-clause,.ecd-lang,.ecd-sign{grid-template-columns:1fr}.ecd-lang{display:none}}
@media print{
  @page{size:A4;margin:16mm 15mm 18mm}
  body *{visibility:hidden!important}
  #export-contract-document,#export-contract-document *{visibility:visible!important}
  #export-contract-document{position:absolute;left:0;top:0;width:100%;max-width:none;padding:0}
  .ecd-parties,.ecd-clause,.ecd-lang,.ecd-sign{grid-template-columns:1fr 1fr!important}
  .ecd-lang{display:grid!important}
}
`;

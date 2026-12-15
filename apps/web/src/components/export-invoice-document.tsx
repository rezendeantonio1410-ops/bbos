import { invoiceView, num, type InvoiceSnapshot } from "@/lib/export-invoice-document";

/**
 * Commercial invoice em inglês com o português ao lado, no mesmo padrão
 * visual do contrato. Usada na tela interna e no link do cliente/despachante.
 */
export function ExportInvoiceDocument({ data, superseded = false }: { data: InvoiceSnapshot; superseded?: boolean }) {
  const v = invoiceView(data);
  const consigneeLines = [data.consignee.taxId, data.consignee.address?.replace(/\s*\n\s*/g, ", "), !data.consignee.address ? data.consignee.city : null, v.country?.en].filter(Boolean);
  const pending = (value: string | null, en = "to be informed") => value || <mark className="eci-mark">{en}</mark>;
  return (
    <article id="export-invoice-document" className="eci">
      <style>{CSS}</style>
      {superseded && <p className="eci-void">Superseded · Substituída por uma invoice mais nova</p>}
      <header className="eci-head">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/logo/bispo-logo-official-transparent.png" alt="Bispo Coffees" />
        <div className="eci-ref">
          <b>{data.code}</b>
          <br />Commercial Invoice · Fatura Comercial
          <br />Contract · Contrato {data.contractCode}
          <br />{v.date.en}
        </div>
      </header>

      <h1>Commercial Invoice</h1>
      <p className="eci-sub">Fatura Comercial</p>

      <div className="eci-parties">
        <div className="eci-party">
          <div className="eci-lbl">Exporter · Exportador</div>
          <div className="eci-name">{data.exporter.name}</div>
          {data.exporter.taxId && <div>CNPJ {data.exporter.taxId}</div>}
          {data.exporter.address && <div className="eci-pre">{data.exporter.address}</div>}
          <div>Brazil · Brasil</div>
        </div>
        <div className="eci-party">
          <div className="eci-lbl">Consignee · Destinatário</div>
          <div className="eci-name">{data.consignee.name}</div>
          {consigneeLines.map((line) => <div key={line}>{line}</div>)}
        </div>
        <div className="eci-party">
          <div className="eci-lbl">Notify party · Notificar</div>
          {data.notifyParty ? <div className="eci-pre">{data.notifyParty}</div> : <><div className="eci-name">Same as consignee</div><div>Igual ao destinatário</div></>}
        </div>
      </div>

      <table className="eci-ship"><tbody>
        <tr>
          <td><span>Country of origin · Origem</span>Brazil · Brasil</td>
          <td><span>Destination · Destino</span>{v.country ? `${v.country.en} · ${v.country.pt}` : "—"}</td>
          <td><span>Incoterm</span>{v.incoterm}</td>
          <td><span>Transport · Transporte</span>{v.mode ? `${v.mode.en} · ${v.mode.pt}` : "—"}</td>
        </tr>
        <tr>
          <td><span>Route · Rota</span>{v.route ?? "—"}</td>
          <td><span>Shipment · Embarque</span>{v.shipment.en}</td>
          <td><span>AWB / B/L · Conhecimento</span>{pending(data.awb)}</td>
          <td><span>Payment · Pagamento</span>{v.payment.en}</td>
        </tr>
      </tbody></table>

      <div className="eci-scroll">
        <table className="eci-items">
          <thead><tr>
            <th>Marks / Lot<br />Lote</th><th>Description · Descrição</th><th>HS code</th>
            <th className="r">Packages<br />Volumes</th><th className="r">Net kg<br />Líquido</th><th className="r">Gross kg<br />Bruto</th>
            <th className="r">Unit price<br />{data.currency}/kg</th><th className="r">Amount<br />{data.currency}</th>
          </tr></thead>
          <tbody><tr>
            <td>{data.item.lot}</td>
            <td>{data.item.product}<small>Coffee · Café — {data.item.hsCode.startsWith("0901.1") ? "not roasted · não torrado" : "roasted, not decaffeinated · torrado, não descafeinado"}</small></td>
            <td>{data.item.hsCode}</td>
            <td className="r">{data.item.packages} {v.packages.en}</td>
            <td className="r">{num(data.item.netKg)}</td>
            <td className="r">{num(data.item.grossKg)}</td>
            <td className="r">{num(data.item.unitPricePerKg, data.item.unitPricePerKg % 1 && String(data.item.unitPricePerKg).split(".")[1]!.length > 2 ? 4 : 2)}</td>
            <td className="r">{num(data.goods)}</td>
          </tr></tbody>
        </table>
      </div>

      <table className="eci-sum"><tbody>
        <tr><td>Goods · Mercadoria</td><td>{v.goods.en}</td></tr>
        {data.freight > 0 && <tr><td>{v.mode ? `${v.mode.en} freight` : "Freight"} and insurance · Frete e seguro</td><td>{v.freight.en}</td></tr>}
        <tr className="eci-total"><td>Total {data.incoterm ?? ""} · Total</td><td>{v.total.en}</td></tr>
      </tbody></table>
      <p className="eci-words">
        {data.totalInWords} {data.currency === "USD" ? "US dollars" : data.currency === "BRL" ? "Brazilian reais" : data.currency}
        {data.exchangeRate ? ` · Exchange rate USD 1 = BRL ${data.exchangeRate.toFixed(4)}${data.exchangeRateDate ? ` (PTAX ${data.exchangeRateDate.split("-").reverse().join("/")})` : ""}` : ""}
        {data.brlEquivalent ? ` · Equivalente a ${new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(data.brlEquivalent)}` : ""}
      </p>

      <div className="eci-two">
        <div className="eci-box">
          <h3>Bank details · <i>Dados bancários</i></h3>
          {data.bankDetails ? <p className="eci-pre">{data.bankDetails}</p> : <p>{pending(null, "to be informed")}</p>}
        </div>
        <div className="eci-box">
          <h3>FDA · <i>Registro FDA</i></h3>
          <p>Food Facility Registration: {pending(data.fdaRegistration)}<br />Prior Notice: filed by the carrier / customs broker<br />Total packages: {data.item.packages} · Total gross weight: {num(data.item.grossKg)} kg</p>
        </div>
      </div>

      <div className="eci-decl">
        <p>We hereby certify that this invoice shows the actual price of the goods described, that all particulars are true and correct, and that the goods are of Brazilian origin.</p>
        <p className="eci-pt">Declaramos que esta fatura mostra o preço real das mercadorias descritas, que todas as informações são verdadeiras e corretas e que as mercadorias são de origem brasileira.</p>
      </div>

      <div className="eci-sign">
        <div className="eci-line">{data.exporter.name}<span>Exporter · Exportador</span></div>
        <div className="eci-line">Londrina, PR, Brazil — {v.date.en}<span>Place and date · Local e data</span></div>
      </div>
      <footer className="eci-foot">Bispo Coffees · {data.code} · ref. {data.contractCode}</footer>
    </article>
  );
}

const CSS = `
.eci{--ink:#1f1a17;--muted:#6b625b;--line:#d9d1c7;--accent:#6b4a2e;--soft:#f6f2ec;max-width:794px;margin:0 auto;background:#fff;color:var(--ink);font-family:Georgia,"Times New Roman",serif;font-size:10pt;line-height:1.45;padding:40px 44px}
.eci *{box-sizing:border-box}
.eci-void{margin:0 0 12px;border:1px solid #c0392b;color:#c0392b;border-radius:4px;padding:6px 10px;text-align:center;font-family:Helvetica,Arial,sans-serif;font-size:9pt;font-weight:700;letter-spacing:.04em}
.eci-head{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:1.5px solid var(--accent);padding-bottom:10px;gap:12px}
.eci-head img{height:46px;width:auto}
.eci-ref{text-align:right;font-family:Helvetica,Arial,sans-serif;font-size:8.5pt;color:var(--muted);line-height:1.45}
.eci-ref b{color:var(--ink);font-size:10pt;letter-spacing:.04em}
.eci h1{font-weight:normal;font-size:17pt;letter-spacing:.06em;text-align:center;margin:20px 0 2px;text-transform:uppercase}
.eci .eci-sub{text-align:center;color:var(--muted);font-style:italic;margin:0 0 16px}
.eci-parties{display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px;margin-bottom:14px}
.eci-party{background:var(--soft);border-radius:4px;padding:9px 11px;font-size:8.8pt}
.eci-lbl{font-family:Helvetica,Arial,sans-serif;font-size:7pt;letter-spacing:.12em;text-transform:uppercase;color:var(--accent);margin-bottom:3px}
.eci-name{font-size:10.2pt;font-weight:bold}
.eci-pre{white-space:pre-line}
.eci-ship{width:100%;border-collapse:collapse;font-family:Helvetica,Arial,sans-serif;font-size:8.5pt;margin-bottom:14px}
.eci-ship td{border:1px solid var(--line);padding:5px 7px;vertical-align:top;width:25%}
.eci-ship span{display:block;font-size:7pt;letter-spacing:.08em;text-transform:uppercase;color:var(--muted)}
.eci-items{width:100%;border-collapse:collapse;font-family:Helvetica,Arial,sans-serif;font-size:8.5pt;font-variant-numeric:tabular-nums}
.eci-items th{background:var(--soft);color:var(--accent);font-weight:600;text-align:left;padding:6px;font-size:7.4pt;letter-spacing:.04em;text-transform:uppercase;border-bottom:1.5px solid var(--accent)}
.eci-items td{padding:7px 6px;border-bottom:1px solid var(--line);vertical-align:top}
.eci-items .r{text-align:right}
.eci-items td small{display:block;color:var(--muted)}
.eci-sum{width:50%;margin:8px 0 0 auto;border-collapse:collapse;font-family:Helvetica,Arial,sans-serif;font-size:8.8pt;font-variant-numeric:tabular-nums}
.eci-sum td{padding:4px 6px;border-bottom:1px solid var(--line)}
.eci-sum td:last-child{text-align:right;white-space:nowrap}
.eci-sum tr.eci-total td{font-weight:700;border-bottom:1.5px solid var(--accent);font-size:9.6pt}
.eci .eci-words{font-family:Helvetica,Arial,sans-serif;font-size:8.3pt;color:var(--muted);margin:6px 0 0;text-align:right}
.eci-two{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-top:16px}
.eci-box{border-top:1px solid var(--line);padding-top:8px;font-size:8.8pt}
.eci-box p{margin:0}
.eci h3{margin:0 0 3px;font-size:9pt;letter-spacing:.03em}
.eci h3 i{color:var(--accent);font-weight:normal}
.eci-decl{margin-top:14px;border-top:1px solid var(--line);padding-top:8px;font-size:8.8pt;display:grid;grid-template-columns:1fr 1fr;gap:14px;break-inside:avoid}
.eci-decl p{margin:0;text-align:justify}
.eci-decl .eci-pt{color:#3d3631;font-style:italic}
.eci-sign{display:grid;grid-template-columns:1fr 1fr;gap:40px;margin-top:34px;break-inside:avoid}
.eci-line{border-top:1px solid var(--ink);padding-top:5px;font-size:8.8pt}
.eci-line span{display:block;color:var(--muted);font-size:8pt}
.eci-foot{margin-top:18px;text-align:center;font-family:Helvetica,Arial,sans-serif;font-size:7.5pt;color:var(--muted);letter-spacing:.05em}
.eci-mark{background:#fff4e5;color:inherit;outline:1px dashed #f0b56f;border-radius:2px;padding:0 2px}
.eci-scroll{overflow-x:auto}
@media (max-width:640px){.eci{padding:22px 14px}.eci-parties,.eci-two,.eci-decl,.eci-sign{grid-template-columns:1fr}.eci-ship td{display:block;width:auto}.eci-sum{width:100%}.eci-items{min-width:620px}}
@media print{
  @page{size:A4;margin:12mm 12mm 14mm}
  html,body{background:#fff!important}
  .eci{max-width:none;width:100%;margin:0;padding:0;font-size:9.4pt}
  .eci-parties{grid-template-columns:1fr 1fr 1fr!important}
  .eci-two,.eci-decl,.eci-sign{grid-template-columns:1fr 1fr!important}
  .eci-ship td{display:table-cell!important;width:25%!important}
  .eci-items{min-width:0!important}
  .eci-mark{outline:none;background:none}
  .eci-head img{height:40px}
}
`;

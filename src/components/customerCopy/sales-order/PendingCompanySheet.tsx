import type { PendingCompanySheet as Sheet } from "@/lib/helpers/dashboard/sales/pendingCompanySheet";
import PendingCompanySheetControls, { type PendingClientOption } from "./PendingCompanySheetControls";

function dateLabel(value: string | null) {
  if (!value) return "-";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat("en-IN", {
    day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata",
  }).format(date);
}

function qtyLabel(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(3).replace(/0+$/, "").replace(/\.$/, "");
}

const th = "border border-black/50 p-1.5 text-left font-semibold";
const td = "border border-black/50 p-1.5 align-top";

export default function PendingCompanySheet({ clients, selectedKey, company, sheet, generatedAt, autoPrint = false }: {
  clients: PendingClientOption[];
  selectedKey: string;
  company: { name: string; location: string; gstin: string | null } | null;
  sheet: Sheet | null;
  generatedAt: string;
  autoPrint?: boolean;
}) {
  const generated = new Intl.DateTimeFormat("en-IN", {
    day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata",
  }).format(new Date(generatedAt));
  const title = company ? `Pending Orders - ${company.name}` : "Pending Orders by Company";

  return (
    <div data-company-pending-sheet className="min-h-screen bg-muted/30 print:bg-white">
      <PendingCompanySheetControls clients={clients} selectedKey={selectedKey} autoPrint={autoPrint} title={title} canPrint={Boolean(sheet)} />

      {!sheet || !company ? (
        <div className="mx-auto max-w-[210mm] rounded-lg border bg-white p-10 text-center text-black print:hidden">
          <h1 className="text-xl font-semibold">Pending orders by company</h1>
          <p className="mt-2 text-sm text-gray-600">
            {clients.length
              ? "Select a company above to see all its pending sales orders and the clubbed material, ready to print."
              : "There are no pending sales orders right now."}
          </p>
        </div>
      ) : (
        <article className="mx-auto mb-8 max-w-[210mm] bg-white p-8 text-[11px] leading-snug text-black shadow-lg print:m-0 print:max-w-none print:p-0 print:shadow-none">
          <header className="mb-4 flex items-start justify-between gap-4 border-b-2 border-black pb-3">
            <div className="min-w-0">
              <p className="text-[10px] uppercase tracking-wide text-gray-600">Explosion Proof Electrical Control</p>
              <h1 className="text-lg font-bold">{company.name}</h1>
              {company.location ? <p>{company.location}</p> : null}
              {company.gstin ? <p>GSTIN: {company.gstin}</p> : null}
            </div>
            <div className="shrink-0 text-right">
              <h2 className="text-base font-bold uppercase">Pending Order Sheet</h2>
              <p>Generated: {generated} IST</p>
              <p>Orders: <b>{sheet.totals.orders}</b> · Lines: <b>{sheet.totals.lines}</b> · Pending Qty: <b>{sheet.totals.pendingQty}</b></p>
            </div>
          </header>

          <section className="mb-5">
            <h3 className="mb-1.5 text-xs font-bold uppercase">A. Pending orders</h3>
            <table className="w-full table-fixed border-collapse">
              <thead>
                <tr className="bg-gray-100">
                  <th className={`${th} w-[5%]`}>#</th>
                  <th className={`${th} w-[47%]`}>Item</th>
                  <th className={`${th} w-[16%]`}>Type No.</th>
                  <th className={`${th} w-[10%] text-right`}>Ordered</th>
                  <th className={`${th} w-[11%] text-right`}>Dispatched</th>
                  <th className={`${th} w-[11%] text-right`}>Pending</th>
                </tr>
              </thead>
              {sheet.orders.map((order) => (
                <tbody key={order.id} className="break-inside-avoid">
                  <tr className="bg-gray-50">
                    <td colSpan={6} className={`${td} font-semibold`}>
                      SO {order.orderLabel}
                      <span className="font-normal">
                        {"  ·  "}PO: {order.poNumber || "-"}{"  ·  "}Order date: {dateLabel(order.orderDate)}{"  ·  "}Delivery: {dateLabel(order.deliveryDate)}{"  ·  "}{order.status.replaceAll("_", " ")}
                      </span>
                      <span className="float-right">Pending: {order.totalPendingQty}</span>
                    </td>
                  </tr>
                  {order.lines.map((line, index) => (
                    <tr key={line.id}>
                      <td className={td}>{index + 1}</td>
                      <td className={td}>{line.label}</td>
                      <td className={td}>{line.typeNumber || "-"}</td>
                      <td className={`${td} text-right`}>{line.orderedQty}</td>
                      <td className={`${td} text-right`}>{line.dispatchedQty}</td>
                      <td className={`${td} text-right font-bold`}>{line.pendingQty} {line.unit}</td>
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
          </section>

          <section className="mb-5">
            <h3 className="mb-1.5 text-xs font-bold uppercase">B. Clubbed material — products to make / dispatch</h3>
            <table className="w-full table-fixed border-collapse">
              <thead>
                <tr className="bg-gray-100">
                  <th className={`${th} w-[5%]`}>#</th>
                  <th className={`${th} w-[39%]`}>Product</th>
                  <th className={`${th} w-[14%]`}>Type No.</th>
                  <th className={`${th} w-[12%] text-right`}>Total Pending</th>
                  <th className={`${th} w-[30%]`}>Order-wise split</th>
                </tr>
              </thead>
              <tbody>
                {sheet.products.map((product, index) => (
                  <tr key={product.key}>
                    <td className={td}>{index + 1}</td>
                    <td className={td}>{product.label}</td>
                    <td className={td}>{product.typeNumber || "-"}</td>
                    <td className={`${td} text-right font-bold`}>{product.pendingQty} {product.unit}</td>
                    <td className={td}>{product.breakdown.map((row) => `${row.orderLabel} × ${row.qty}`).join(", ")}</td>
                  </tr>
                ))}
                <tr className="bg-gray-50 font-bold">
                  <td colSpan={3} className={`${td} text-right`}>Total</td>
                  <td className={`${td} text-right`}>{sheet.totals.pendingQty}</td>
                  <td className={td}>{sheet.totals.products} products</td>
                </tr>
              </tbody>
            </table>
          </section>

          <section className="mb-6">
            <h3 className="mb-1.5 text-xs font-bold uppercase">C. Clubbed raw material &amp; castings (from BOM)</h3>
            {sheet.materials.length ? (
              <table className="w-full table-fixed border-collapse">
                <thead>
                  <tr className="bg-gray-100">
                    <th className={`${th} w-[5%]`}>#</th>
                    <th className={`${th} w-[9%]`}>Type</th>
                    <th className={`${th} w-[27%]`}>Material</th>
                    <th className={`${th} w-[11%] text-right`}>Required</th>
                    <th className={`${th} w-[11%] text-right`}>In Stock</th>
                    <th className={`${th} w-[10%] text-right`}>Short</th>
                    <th className={`${th} w-[27%]`}>Used in</th>
                  </tr>
                </thead>
                <tbody>
                  {sheet.materials.map((material, index) => (
                    <tr key={material.key}>
                      <td className={td}>{index + 1}</td>
                      <td className={td}>{material.componentType === "CASTING" ? "Casting" : "Raw Mat."}</td>
                      <td className={td}>{material.name}{material.code ? <div className="text-[10px] text-gray-600">{material.code}</div> : null}</td>
                      <td className={`${td} text-right font-bold`}>{qtyLabel(material.requiredQty)} {material.unit}</td>
                      <td className={`${td} text-right`}>{qtyLabel(material.availableQty)}</td>
                      <td className={`${td} text-right ${material.shortageQty > 0 ? "font-bold" : ""}`}>{material.shortageQty > 0 ? qtyLabel(material.shortageQty) : "-"}</td>
                      <td className={`${td} text-[10px]`}>{material.usedIn.join(", ")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="rounded border border-dashed border-black/40 p-2">No BOM is set up for these products yet, so raw material could not be clubbed.</p>
            )}
            {sheet.materials.length && sheet.productsWithoutBom.length ? (
              <p className="mt-1.5 text-[10px]">
                <b>Not included (no BOM):</b> {sheet.productsWithoutBom.map((row) => `${row.label} (${row.pendingQty})`).join(", ")}
              </p>
            ) : null}
            {sheet.materials.length ? (
              <p className="mt-1 text-[10px] text-gray-600">In Stock is the current company-wide available stock; it is not reserved for this customer.</p>
            ) : null}
          </section>

          <footer className="mt-10 grid grid-cols-3 gap-6 text-center text-[10px] break-inside-avoid">
            <div className="border-t border-black pt-1">Prepared by</div>
            <div className="border-t border-black pt-1">Checked by (Production)</div>
            <div className="border-t border-black pt-1">Store</div>
          </footer>
        </article>
      )}
    </div>
  );
}

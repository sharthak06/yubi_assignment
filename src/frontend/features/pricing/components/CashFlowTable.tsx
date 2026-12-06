import { num } from "../../../shared/format.ts";
import type { CashFlowRow } from "../pricing.types.ts";

export function CashFlowTable({ rows, currency }: { rows: ReadonlyArray<CashFlowRow<string | number>>; currency: string }) {
  return (
    <section className="sheet" aria-labelledby="flows-title">
      <div className="sheet__head">
        <h2 id="flows-title">Remaining cash flows</h2>
        <p className="sheet__meta">
          {rows.length} {rows.length === 1 ? "payment" : "payments"} after settlement, in {currency}. Present values at the priced yield or curve.
        </p>
      </div>
      <div className="table-wrap" tabIndex={0} role="region" aria-labelledby="flows-title">
        <table>
          <thead>
            <tr>
              <th scope="col">Accrual start</th>
              <th scope="col">Accrual end</th>
              <th scope="col">Payment date</th>
              <th scope="col">Period</th>
              <th scope="col" className="num">Coupon</th>
              <th scope="col" className="num">Principal</th>
              <th scope="col" className="num">Present value</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.paymentDate + row.accrualStart} className={row.stub ? "is-stub" : undefined}>
                <td className="date">{row.accrualStart}</td>
                <td className="date">{row.accrualEnd}</td>
                <th scope="row" className="date">
                  {row.paymentDate}
                </th>
                <td>{row.stub ? <span className="stub-tag">Stub</span> : "Regular"}</td>
                <td className="num" title={String(row.coupon)}>{num(row.coupon, 2)}</td>
                <td className="num" title={String(row.principal)}>{num(row.principal, 2)}</td>
                <td className="num" title={String(row.presentValue)}>{num(row.presentValue, 2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

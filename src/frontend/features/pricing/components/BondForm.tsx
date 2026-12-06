import { useEffect, useRef, useState, type ReactNode } from "react";
import type { FieldErrors } from "../../../shared/api-client.ts";
import {
  BUSINESS_DAY_CONVENTIONS,
  DAY_COUNT_CONVENTIONS,
  STUB_TYPES,
  type Basis,
  type DateMode,
  type PricingForm,
  type ZeroCurve,
} from "../pricing.types.ts";

const FREQUENCY_LABELS: Record<string, string> = { "1": "Annual", "2": "Semi-annual", "4": "Quarterly", "12": "Monthly" };
const BDC_LABELS: Record<string, string> = { UNADJUSTED: "Unadjusted", FOLLOWING: "Following", MODIFIED_FOLLOWING: "Modified following", PRECEDING: "Preceding" };
const STUB_LABELS: Record<string, string> = { SHORT_FRONT: "Short front", LONG_FRONT: "Long front" };

/** Paths of the folded conventions group: an error in one opens it. */
const CONVENTION_PATHS = ["dayCount", "businessDayConvention", "calendarId", "settlementDays", "stubType", "firstCouponDate", "endOfMonth"].map((f) => `termSheet.${f}`);

/** Every API path this form shows beside a field; the rest are listed in the banner. */
export const FIELD_PATHS = new Set([
  ...["id", "currency", "faceValue", "couponRate", "frequency", "issueDate", "maturityDate"].map((f) => `termSheet.${f}`),
  ...CONVENTION_PATHS,
  ...["settlementDate", "tradeDate", "yield", "cleanPrice", "curveId", "spreadBps"].map((f) => `quote.${f}`),
]);

interface FieldProps {
  label: string;
  path: string;
  errors: FieldErrors;
  children: (a11y: { id: string; name: string; "aria-invalid": boolean; "aria-describedby": string | undefined }) => ReactNode;
}

/** A labelled control whose API error (keyed by the request path) sits under it. */
function Field({ label, path, errors, children }: FieldProps) {
  const id = `f-${path}`;
  const error = errors[path];
  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      {children({ id, name: path, "aria-invalid": error !== undefined, "aria-describedby": error ? `${id}-error` : undefined })}
      {error && (
        <span className="field__error" id={`${id}-error`}>
          {error}
        </span>
      )}
    </div>
  );
}

export function Segmented<T extends string>(props: { legend: string; name: string; value: T; options: ReadonlyArray<[T, string]>; onChange: (v: T) => void }) {
  return (
    <fieldset className="segmented">
      <legend className="field__label">{props.legend}</legend>
      <div className="segmented__options">
        {props.options.map(([value, label]) => (
          <label key={value}>
            <input type="radio" name={props.name} value={value} checked={props.value === value} onChange={() => props.onChange(value)} />
            <span>{label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

const numberInput = { type: "text", inputMode: "decimal", autoComplete: "off", spellCheck: false, className: "input input--num" } as const;

interface Props {
  form: PricingForm;
  errors: FieldErrors;
  curves: readonly ZeroCurve[];
  calendars: readonly string[];
  onChange: (form: PricingForm) => void;
  onSubmit: () => void;
}

export function BondForm({ form, errors, curves, calendars, onChange, onSubmit }: Props) {
  const ref = useRef<HTMLFormElement>(null);
  const [showConventions, setShowConventions] = useState(false);
  const t = form.termSheet;
  const set = (patch: Partial<PricingForm>) => onChange({ ...form, ...patch });
  const setTerm = (patch: Partial<PricingForm["termSheet"]>) => onChange({ ...form, termSheet: { ...t, ...patch } });

  // After a failed pricing: open the folded group if it holds an error, then focus the first invalid field.
  useEffect(() => {
    if (Object.keys(errors).length === 0) return;
    if (CONVENTION_PATHS.some((p) => errors[p])) setShowConventions(true);
    requestAnimationFrame(() => ref.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
  }, [errors]);

  const datePath = form.dateMode === "settlement" ? "quote.settlementDate" : "quote.tradeDate";
  const curveOptions = curves.map((c) => (
    <option key={c.id} value={c.id}>
      {c.id} ({c.currency})
    </option>
  ));

  return (
    <form
      id="bond-form"
      ref={ref}
      className="rail"
      aria-label="Bond and quote"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <fieldset className="group">
        <legend className="group__title">Quote</legend>
        <Segmented<DateMode>
          legend="Price as of"
          name="dateMode"
          value={form.dateMode}
          options={[["settlement", "Settlement date"], ["trade", "Trade date"]]}
          onChange={(dateMode) => set({ dateMode })}
        />
        <Field label={form.dateMode === "settlement" ? "Settlement date" : `Trade date (settles T+${t.settlementDays || "n"})`} path={datePath} errors={errors}>
          {(a) => <input {...a} type="date" className="input input--num" required value={form.date} onChange={(e) => set({ date: e.target.value })} />}
        </Field>
        <Segmented<Basis>
          legend="Pricing basis"
          name="basis"
          value={form.basis}
          options={[["yield", "Yield"], ["price", "Clean price"], ["curve", "Curve"]]}
          onChange={(basis) => set({ basis })}
        />
        {form.basis === "yield" && (
          <Field label="Yield (%)" path="quote.yield" errors={errors}>
            {(a) => <input {...a} {...numberInput} required value={form.yieldPct} onChange={(e) => set({ yieldPct: e.target.value })} />}
          </Field>
        )}
        {form.basis === "price" && (
          <div className="pair">
            <Field label="Clean price (per 100)" path="quote.cleanPrice" errors={errors}>
              {(a) => <input {...a} {...numberInput} required value={form.cleanPrice} onChange={(e) => set({ cleanPrice: e.target.value })} />}
            </Field>
            <Field label="Z-spread against" path="quote.curveId" errors={errors}>
              {(a) => (
                <select {...a} className="input" value={form.curveId} onChange={(e) => set({ curveId: e.target.value })}>
                  <option value="">No curve</option>
                  {curveOptions}
                </select>
              )}
            </Field>
          </div>
        )}
        {form.basis === "curve" && (
          <div className="pair">
            <Field label="Curve" path="quote.curveId" errors={errors}>
              {(a) => (
                <select {...a} className="input" required value={form.curveId} onChange={(e) => set({ curveId: e.target.value })}>
                  <option value="" disabled>
                    Choose a curve
                  </option>
                  {curveOptions}
                </select>
              )}
            </Field>
            <Field label="Spread (bp, optional)" path="quote.spreadBps" errors={errors}>
              {(a) => <input {...a} {...numberInput} value={form.spreadBps} onChange={(e) => set({ spreadBps: e.target.value })} />}
            </Field>
          </div>
        )}
      </fieldset>

      <fieldset className="group">
        <legend className="group__title">Bond</legend>
        <div className="pair">
          <Field label="Bond id" path="termSheet.id" errors={errors}>
            {(a) => <input {...a} className="input" autoComplete="off" required value={t.id} onChange={(e) => setTerm({ id: e.target.value })} />}
          </Field>
          <Field label="Currency" path="termSheet.currency" errors={errors}>
            {(a) => <input {...a} className="input" autoComplete="off" maxLength={3} required value={t.currency} onChange={(e) => setTerm({ currency: e.target.value })} />}
          </Field>
        </div>
        <div className="pair">
          <Field label="Face value" path="termSheet.faceValue" errors={errors}>
            {(a) => <input {...a} {...numberInput} required value={t.faceValue} onChange={(e) => setTerm({ faceValue: e.target.value })} />}
          </Field>
          <Field label="Coupon (%)" path="termSheet.couponRate" errors={errors}>
            {(a) => <input {...a} {...numberInput} required value={t.couponPct} onChange={(e) => setTerm({ couponPct: e.target.value })} />}
          </Field>
        </div>
        <Field label="Coupon frequency" path="termSheet.frequency" errors={errors}>
          {(a) => (
            <select {...a} className="input" value={t.frequency} onChange={(e) => setTerm({ frequency: e.target.value })}>
              {Object.entries(FREQUENCY_LABELS).map(([v, label]) => (
                <option key={v} value={v}>
                  {label}
                </option>
              ))}
            </select>
          )}
        </Field>
        <div className="pair">
          <Field label="Issue date" path="termSheet.issueDate" errors={errors}>
            {(a) => <input {...a} type="date" className="input input--num" required value={t.issueDate} onChange={(e) => setTerm({ issueDate: e.target.value })} />}
          </Field>
          <Field label="Maturity date" path="termSheet.maturityDate" errors={errors}>
            {(a) => <input {...a} type="date" className="input input--num" required value={t.maturityDate} onChange={(e) => setTerm({ maturityDate: e.target.value })} />}
          </Field>
        </div>
      </fieldset>

      <details open={showConventions} onToggle={(e) => setShowConventions(e.currentTarget.open)}>
        <summary>Conventions</summary>
        <div className="stack">
          <Field label="Day count" path="termSheet.dayCount" errors={errors}>
            {(a) => (
              <select {...a} className="input" value={t.dayCount} onChange={(e) => setTerm({ dayCount: e.target.value as PricingForm["termSheet"]["dayCount"] })}>
                {DAY_COUNT_CONVENTIONS.map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
            )}
          </Field>
          <Field label="Business day convention" path="termSheet.businessDayConvention" errors={errors}>
            {(a) => (
              <select
                {...a}
                className="input"
                value={t.businessDayConvention}
                onChange={(e) => setTerm({ businessDayConvention: e.target.value as PricingForm["termSheet"]["businessDayConvention"] })}
              >
                {BUSINESS_DAY_CONVENTIONS.map((b) => (
                  <option key={b} value={b}>
                    {BDC_LABELS[b]}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <div className="pair">
            <Field label="Calendar" path="termSheet.calendarId" errors={errors}>
              {(a) => (
                <select {...a} className="input" value={t.calendarId} onChange={(e) => setTerm({ calendarId: e.target.value })}>
                  {calendars.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              )}
            </Field>
            <Field label="Settlement lag (days)" path="termSheet.settlementDays" errors={errors}>
              {(a) => <input {...a} {...numberInput} inputMode="numeric" value={t.settlementDays} onChange={(e) => setTerm({ settlementDays: e.target.value })} />}
            </Field>
          </div>
          <div className="pair">
            <Field label="Stub" path="termSheet.stubType" errors={errors}>
              {(a) => (
                <select {...a} className="input" value={t.stubType} onChange={(e) => setTerm({ stubType: e.target.value as PricingForm["termSheet"]["stubType"] })}>
                  {STUB_TYPES.map((s) => (
                    <option key={s} value={s}>
                      {STUB_LABELS[s]}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label="First coupon (optional)" path="termSheet.firstCouponDate" errors={errors}>
              {(a) => <input {...a} type="date" className="input input--num" value={t.firstCouponDate} onChange={(e) => setTerm({ firstCouponDate: e.target.value })} />}
            </Field>
          </div>
          <label className="check">
            <input type="checkbox" name="termSheet.endOfMonth" checked={t.endOfMonth} onChange={(e) => setTerm({ endOfMonth: e.target.checked })} />
            End-of-month rule
          </label>
          {errors["termSheet.endOfMonth"] && <span className="field__error">{errors["termSheet.endOfMonth"]}</span>}
        </div>
      </details>
    </form>
  );
}

import { Fragment, type ReactNode } from "react";
import { Panel, Tag } from "@/components/ui";
import { type Fact, FIELDS } from "@/lib/facts";
import { label, show } from "@/lib/format";
import { EditButton, EditFact, type Editable } from "./edit-fact";
import { factName, type RunView } from "./findings";
import { SourceButton, SourceRow } from "./refs";

type Props = { id: string; run: RunView; people: Record<string, string>; docs: Record<string, string>; canEdit: boolean };
const LOCATION = ["occupancy", "construction", "year_built", "roof_year", "sqft", "sprinklered", "building", "contents", "business_income", "total"];
const CLAIM = ["line", "cause", "paid", "reserve", "incurred"];
const NUMBERS = ["year_built", "roof_year", "sqft", "building", "contents", "business_income", "total", "paid", "reserve", "incurred"];
const cell = "px-2 py-2";
const Scan = () => <Tag tone="ask">Read from a scan, check it</Tag>;
const editable = (f: Fact, fields: string[]): Editable[] => fields.map((k) => ({ field: k, label: label(k === "value" ? f.key! : k), value: String(f.data[k] ?? "") }));
const Head = ({ names, edit }: { names: string[]; edit: boolean }) => <thead><tr>{names.map((n) => <th key={n} scope="col" className={`${cell} align-bottom text-sm font-semibold text-soft ${NUMBERS.includes(n) ? "text-right" : "text-left"}`}>{n === "number" ? "Location" : label(n)}</th>)}{edit && <td className={cell} />}</tr></thead>;
const Wide = ({ name, children }: { name: string; children: ReactNode }) => <div role="region" aria-label={name} tabIndex={0} className="relative overflow-x-auto [scrollbar-width:thin]"><table className="w-full text-sm">{children}</table></div>;

export function FactsPanel({ id, run, people, docs, canEdit }: Props) {
  const { facts } = run;
  const order = Object.keys(FIELDS);
  const fields = facts.filter((f) => f.kind === "field").sort((a, b) => order.indexOf(a.key!) - order.indexOf(b.key!));
  const of = (kind: Fact["kind"]) => facts.filter((f) => f.kind === kind);
  const locations = of("location").sort((a, b) => Number(a.data.number) - Number(b.data.number)), losses = of("losses"), claims = of("claim");
  const missing = order.filter((k) => !fields.some((f) => f.key === k)).map((k) => label(k).toLowerCase());
  const from = (f: Fact) => `${docs[f.doc_id] ?? "Unknown document"}, ${f.locator}`;
  const changes = (f: Fact) => run.corrections.filter((c) => c.fact_id === f.id);
  const Changes = ({ f }: { f: Fact }) => changes(f).length > 0 && <ul className="text-sm">{changes(f).map((c, i) => { const k = c.field === "value" ? f.key! : c.field; return <li key={i}><b>Corrected.</b> {label(k)} was {show(k, c.old_value)}, now {show(k, c.new_value)}. {people[c.user_id] ?? c.user_id}: “{c.reason}”</li>; })}</ul>;
  const edit = (f: Fact, keys: string[], columns?: number) => canEdit && <EditFact id={id} factId={f.id} name={factName(f, facts)} fields={editable(f, keys)} columns={columns} />;
  const rows = (list: Fact[], first: (f: Fact) => ReactNode, columns: string[], keys: string[], after?: (f: Fact) => ReactNode) => {
    const span = columns.length + 1 + (after ? 1 : 0) + (canEdit ? 1 : 0);
    return <tbody>{list.map((f) => (
      <Fragment key={f.id}>
        <SourceRow factId={f.id}>
          <th scope="row" className={`${cell} min-w-36 text-left`}><SourceButton factId={f.id} title={from(f)}>{first(f)}</SourceButton>{!f.verified && <span className="mt-1 block"><Scan /></span>}</th>
          {columns.map((k) => <td key={k} className={`${cell} ${NUMBERS.includes(k) ? "text-right whitespace-nowrap" : "min-w-28"} ${changes(f).some((c) => c.field === k) ? "font-bold" : ""}`}>{show(k, f.data[k])}</td>)}
          {after && <td className={cell}>{after(f)}</td>}
          {canEdit && <td className={`${cell} text-right`}><EditButton factId={f.id} name={factName(f, facts)} /></td>}
        </SourceRow>
        {changes(f).length > 0 && <tr><td colSpan={span} className="px-2 pb-2"><Changes f={f} /></td></tr>}
        {edit(f, keys, span)}
      </Fragment>
    ))}</tbody>;
  };

  return (
    <Panel title="Facts" aside={<span className="text-sm text-soft">Choose a value to see where it came from.</span>}>
      <div className="space-y-6">
        <section>
          <h3 className="mb-1 font-bold">Insured and coverage</h3>
          <dl className="divide-y divide-line">{fields.map((f) => (
            <div key={f.id} className="py-1.5">
              <div className="grid gap-x-3 sm:grid-cols-[11rem_minmax(0,1fr)_auto]">
                <dt className="text-soft">{label(f.key!)}</dt>
                <dd className="break-words"><SourceButton factId={f.id} title={from(f)}>{show(f.key!, f.data.value)}</SourceButton>{!f.verified && <span className="ml-2"><Scan /></span>}<Changes f={f} /></dd>
                {canEdit && <dd><EditButton factId={f.id} name={factName(f, facts)} /></dd>}
              </div>
              {edit(f, ["value"])}
            </div>
          ))}</dl>
          {missing.length > 0 && <p className="mt-2 text-sm text-soft">Not found in the documents: {missing.join(", ")}.</p>}
        </section>
        <section>
          <h3 className="mb-1 font-bold">Locations</h3>
          {locations.length ? <Wide name="Locations"><Head names={["number", ...LOCATION]} edit={canEdit} />{rows(locations, (f) => <>{String(f.data.number)}. {[f.data.address, f.data.city, [f.data.state, f.data.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ") || "Address not given"}</>, LOCATION, ["address", "city", "state", "zip", ...LOCATION])}</Wide> : <p className="text-soft">No locations were found.</p>}
        </section>
        <section className="space-y-4">
          <h3 className="mb-1 font-bold">Loss history</h3>
          {!losses.length && <p className="text-soft">No loss reports were found.</p>}
          {losses.map((f) => {
            const years = f.data.years as { year: number; premium: number | null }[];
            return (
              <div key={f.id}>
                <p><SourceButton factId={f.id} title={from(f)}>{show("carrier", f.data.carrier)}, valued on {show("valued_on", f.data.valued_on)}</SourceButton>{!f.verified && <span className="ml-2"><Scan /></span>} {canEdit && <EditButton factId={f.id} name={factName(f, facts)} />}</p>
                <Changes f={f} />
                {edit(f, ["carrier", "valued_on"])}
                <table className="mt-2 text-sm"><caption className="text-left font-semibold">Premium by year</caption><thead><tr><th scope="col" className="py-1 pr-8 text-left font-semibold text-soft">Year</th><th scope="col" className="py-1 text-right font-semibold text-soft">Premium</th></tr></thead><tbody>{years.map((y) => <tr key={y.year} className="border-t border-line"><th scope="row" className="py-1 pr-8 text-left font-normal">{y.year}</th><td className="py-1 text-right">{show("expiring_premium", y.premium)}</td></tr>)}</tbody></table>
              </div>
            );
          })}
          {claims.length ? <Wide name="Claims"><caption className="text-left font-semibold">Claims</caption><Head names={["date", ...CLAIM, "Status"]} edit={canEdit} />{rows(claims, (f) => show("date", f.data.date), CLAIM, ["date", "line", "cause", "paid", "reserve"], (f) => (f.data.open ? "Open" : "Closed"))}</Wide> : <p className="text-soft">No claims were found.</p>}
        </section>
      </div>
    </Panel>
  );
}

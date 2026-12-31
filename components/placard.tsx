import { AREAS, type AreaKey, type AreaResults } from "@/lib/areas";
import type { CheckResult } from "@/lib/guide";

/** Each result has its own sign, so colour never carries the meaning alone. Drawn in a box from -8 to 8. */
const SIGN: Record<CheckResult, string> = {
  pass: "M-6 .5-2 5 6-5",
  ask: "M-4.2-3.4a4.2 4.2 0 1 1 6 3.9C.5 1.2 0 1.9 0 3.2M0 7.2v.1",
  refer: "M0 7V-6.5M-5.2-1.5 0-6.5l5.2 5",
  decline: "M-5-5 5 5M5-5-5 5",
};
const FILL: Record<CheckResult, string> = { pass: "fill-pass", ask: "fill-ask-fill", refer: "fill-refer", decline: "fill-decline" };
const RESULT_NAME: Record<CheckResult, string> = { pass: "Pass", ask: "Ask", refer: "Refer", decline: "Decline" };
const CENTRE: Record<AreaKey, [number, number]> = { information: [50, 27], property: [73, 50], losses: [27, 50], operations: [50, 73] };
const part = ([x, y]: [number, number]) => `M${x} ${y - 21}L${x + 21} ${y}L${x} ${y + 21}L${x - 21} ${y}Z`;

export const Sign = ({ result, className = "size-3.5" }: { result: CheckResult; className?: string }) => (
  <svg viewBox="-9 -9 18 18" aria-hidden className={`shrink-0 fill-none stroke-current ${className}`} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round"><path d={SIGN[result]} /></svg>
);

/** One diamond for a submission: information on top, property right, loss history left, operations below. */
export function Placard({ results, className = "size-16", label = true }: { results: AreaResults | null; className?: string; label?: boolean }) {
  return (
    <>
      <svg viewBox="0 0 100 100" aria-hidden className={`shrink-0 ${className}`}>
        <path d="M50 3 97 50 50 97 3 50Z" className={results ? "fill-ink stroke-ink" : "fill-line stroke-line"} strokeWidth={5} strokeLinejoin="round" />
        {AREAS.map(({ key }) => {
          const r = results?.[key], [x, y] = CENTRE[key];
          return (
            <g key={key}>
              <path d={part(CENTRE[key])} className={r ? FILL[r] : "fill-wash"} />
              {r && <path d={SIGN[r]} transform={`translate(${x} ${y}) scale(1.15)`} className={`fill-none ${r === "ask" ? "stroke-ink" : "stroke-white"}`} strokeWidth={2.8} strokeLinecap="round" strokeLinejoin="round" />}
            </g>
          );
        })}
      </svg>
      {label && <span className="sr-only">{results ? AREAS.map((a) => `${a.name}: ${results[a.key] ? RESULT_NAME[results[a.key]!] : "not checked"}`).join(". ") : "Not checked yet"}</span>}
    </>
  );
}

/** The same diamond with one part filled in, to mark which area something belongs to. */
export const AreaMark = ({ area, className = "size-5" }: { area: AreaKey; className?: string }) => (
  <svg viewBox="0 0 100 100" aria-hidden className={`shrink-0 ${className}`}>{AREAS.map(({ key }) => <path key={key} d={part(CENTRE[key])} className={key === area ? "fill-ink" : "fill-line-strong"} />)}</svg>
);

export const PlacardKey = () => (
  <div className="mb-6 flex flex-wrap items-center gap-x-8 gap-y-2 rounded-lg bg-panel px-4 py-2.5 text-sm">
    <ul aria-label="Parts of the diamond" className="flex flex-wrap gap-x-5 gap-y-1.5">{AREAS.map((a) => <li key={a.key} className="flex items-center gap-1.5"><AreaMark area={a.key} /><span className="pt-0.5">{a.name}</span></li>)}</ul>
    <ul aria-label="Colours of the diamond" className="flex flex-wrap gap-x-4 gap-y-1.5 @4xl:ml-auto">{(Object.keys(SIGN) as CheckResult[]).map((r) => <li key={r} className="flex items-center gap-1.5"><span className={`inline-flex size-5 items-center justify-center rounded-sm ${SOLID[r]}`}><Sign result={r} className="size-3" /></span><span className="pt-0.5">{RESULT_NAME[r]}</span></li>)}</ul>
  </div>
);

export const SOLID: Record<CheckResult, string> = { pass: "bg-pass text-white", ask: "bg-ask-fill text-ink", refer: "bg-refer text-white", decline: "bg-decline text-white" };

import { FEW } from "@/lib/overview";

/** The number beside it says the same thing, so screen readers skip the bar. */
export const Bar = ({ value, max }: { value: number; max: number }) => <div aria-hidden className="h-3 w-full min-w-24 rounded-sm bg-page"><div className="h-3 rounded-sm bg-act" style={{ width: `${max ? (value / max) * 100 : 0}%` }} /></div>;

export const FewCases = ({ count, what }: { count: number; what: string }) => (count < FEW ? <p className="mt-3 text-soft">Based on {count} {what}{count === 1 ? "" : "s"}. That is too few to draw conclusions from.</p> : null);

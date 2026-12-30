import type { ComponentProps, ReactNode } from "react";
import { ACTIONS, STATUS } from "@/lib/format";

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

const TONES = { pass: "bg-pass-wash text-pass", ask: "bg-ask-wash text-ask", refer: "bg-refer-wash text-refer", decline: "bg-decline-wash text-decline", neutral: "bg-wash text-soft", act: "bg-act-wash text-act" };
export type Tone = keyof typeof TONES;
export const Tag = ({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) => <span className={cx("inline-flex items-center rounded px-2 py-0.5 text-[13px] font-semibold whitespace-nowrap", TONES[tone])}>{children}</span>;

const ACTION_TONE: Record<string, Tone> = { quote: "pass", ask: "ask", refer: "refer", decline: "decline" };
export const ActionTag = ({ action }: { action: string }) => <Tag tone={ACTION_TONE[action]}>{ACTIONS[action]}</Tag>;
const RESULT: Record<string, string> = { pass: "Pass", ask: "Ask", refer: "Refer", decline: "Decline" };
export const ResultTag = ({ result }: { result: string }) => <Tag tone={result as Tone}>{RESULT[result]}</Tag>;
const STATUS_TONE: Record<string, Tone> = { reading: "act", check: "ask", broker: "neutral", underwriter: "act", referred: "refer", quoted: "pass", declined: "decline" };
export const StatusTag = ({ status }: { status: string }) => <Tag tone={STATUS_TONE[status]}>{STATUS[status]}</Tag>;

type ButtonProps = ComponentProps<"button"> & { look?: "main" | "plain" | "quiet" };
export const buttonClass = (look: ButtonProps["look"] = "plain") => cx("inline-flex min-h-10 items-center justify-center gap-2 rounded-md px-4 py-2 text-[15px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50",
  look === "main" && "bg-act text-white enabled:hover:bg-act-dark", look === "plain" && "border border-line bg-panel text-ink hover:bg-wash", look === "quiet" && "px-2 text-act hover:underline");
export const Button = ({ look, className, type = "button", ...p }: ButtonProps) => <button type={type} className={cx(buttonClass(look), className)} {...p} />;

export const Panel = ({ title, aside, children, className }: { title?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string }) => (
  <section className={cx("rounded-lg border border-line bg-panel", className)}>
    {title && <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3"><h2 className="text-base font-bold">{title}</h2>{aside}</div>}
    <div className="p-4">{children}</div>
  </section>
);
export const Notice = ({ tone = "neutral", title, children }: { tone?: Tone; title?: string; children?: ReactNode }) => (
  <div role={tone === "decline" ? "alert" : "status"} className={cx("rounded-md px-4 py-3", TONES[tone])}>{title && <p className="font-bold">{title}</p>}{children && <div className="text-ink">{children}</div>}</div>
);
export const inputClass = "w-full rounded-md border border-[#8a99a4] bg-panel px-3 py-2 text-ink placeholder:text-soft";
export const Field = ({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) => <label className="block"><span className="block font-semibold">{label}</span>{hint && <span className="block text-sm text-soft">{hint}</span>}<span className="mt-1 block">{children}</span></label>;
export const PageHead = ({ title, children, aside }: { title: string; children?: ReactNode; aside?: ReactNode }) => (
  <div className="mb-5 flex flex-wrap items-end justify-between gap-3"><div><h1 className="text-2xl font-bold tracking-tight text-balance">{title}</h1>{children && <p className="mt-1 max-w-prose text-soft">{children}</p>}</div>{aside}</div>
);

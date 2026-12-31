import type { ComponentProps, ReactNode } from "react";
import { ACTIONS, STATUS } from "@/lib/format";
import type { CheckResult } from "@/lib/guide";
import { Sign, SOLID } from "./placard";

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

const WASH = { pass: "bg-pass-wash text-pass", ask: "bg-ask-wash text-ask", refer: "bg-refer-wash text-refer", decline: "bg-decline-wash text-decline", neutral: "bg-wash text-ink", act: "bg-act-wash text-act" };
export type Tone = keyof typeof WASH;
const tag = "inline-flex items-center gap-1.5 rounded px-2 pt-[3px] pb-px text-[13px] font-bold whitespace-nowrap";
export const Tag = ({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) => <span className={cx(tag, WASH[tone])}>{children}</span>;
const Result = ({ result, children }: { result: CheckResult; children: ReactNode }) => <span className={cx(tag, SOLID[result])}><Sign result={result} className="size-3" />{children}</span>;

const ACTION_RESULT: Record<string, CheckResult> = { quote: "pass", ask: "ask", refer: "refer", decline: "decline" };
export const ActionTag = ({ action }: { action: string }) => <Result result={ACTION_RESULT[action]}>{ACTIONS[action]}</Result>;
const RESULT: Record<string, string> = { pass: "Pass", ask: "Ask", refer: "Refer", decline: "Decline" };
export const ResultTag = ({ result }: { result: string }) => <Result result={result as CheckResult}>{RESULT[result]}</Result>;
const STATUS_RESULT: Record<string, CheckResult> = { referred: "refer", quoted: "pass", declined: "decline" };
export const StatusTag = ({ status }: { status: string }) => STATUS_RESULT[status] ? <Result result={STATUS_RESULT[status]}>{STATUS[status]}</Result> : <Tag tone={status === "broker" ? "neutral" : "act"}>{STATUS[status]}</Tag>;

type ButtonProps = ComponentProps<"button"> & { look?: "main" | "plain" | "quiet" };
export const buttonClass = (look: ButtonProps["look"] = "plain") => cx("inline-flex min-h-10 items-center justify-center gap-2 rounded-md px-4 pt-2.5 pb-1.5 text-[15px] leading-tight font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-50",
  look === "main" && "bg-act text-white enabled:hover:bg-act-dark [a&]:hover:bg-act-dark", look === "plain" && "border border-line-strong bg-panel text-ink hover:border-act hover:text-act disabled:hover:border-line-strong disabled:hover:text-ink", look === "quiet" && "px-2 text-act hover:underline");
export const Button = ({ look, className, type = "button", ...p }: ButtonProps) => <button type={type} className={cx(buttonClass(look), className)} {...p} />;

export const Panel = ({ title, aside, children, className }: { title?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string }) => (
  <section className={cx("min-w-0 rounded-lg bg-panel p-5", className)}>
    {title && <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1"><h2 className="text-lg leading-snug font-extrabold">{title}</h2>{aside}</div>}
    <div>{children}</div>
  </section>
);
export const Notice = ({ tone = "neutral", title, children }: { tone?: Tone; title?: string; children?: ReactNode }) => (
  <div role={tone === "decline" ? "alert" : "status"} className={cx("rounded-md px-4 py-3", WASH[tone])}>{title && <p className="font-bold">{title}</p>}{children && <div className="text-ink">{children}</div>}</div>
);
export const inputClass = "w-full min-h-10 rounded-md border border-field bg-panel px-3 py-2 text-ink placeholder:text-soft hover:border-act";
export const Field = ({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) => <label className="block"><span className="block font-bold">{label}</span>{hint && <span className="block text-sm text-soft">{hint}</span>}<span className="mt-1 block">{children}</span></label>;
export const PageHead = ({ title, children, aside }: { title: string; children?: ReactNode; aside?: ReactNode }) => (
  <div className="mb-5 flex flex-wrap items-end justify-between gap-x-8 gap-y-3"><div className="min-w-0 flex-1 basis-80"><h1 className="text-[1.75rem] leading-tight font-black tracking-tight text-balance">{title}</h1>{children && <p className="mt-1 max-w-prose text-soft">{children}</p>}</div>{aside}</div>
);

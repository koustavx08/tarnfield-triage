import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { json, q } from "../db";
import type { Client } from "./client";

export type Tool<S extends z.ZodType = z.ZodType> = {
  name: string; description: string; schema: S;
  /** `output` goes back to the agent. `summary` is what people see. */
  run: (input: z.infer<S>) => Promise<{ output: string; summary: string; error?: boolean }>;
};
export const tool = <S extends z.ZodType>(t: Tool<S>) => t as unknown as Tool;

export type Usage = { input: number; output: number; cache_read: number; cache_write: number; calls: number };
export type AgentName = "Reader" | "Checker" | "Analyst";

export async function step(runId: string, agent: string, kind: string, summary: string, input?: unknown, output?: string) {
  await q("insert into steps (run_id,agent,kind,summary,input,output) values ($1,$2,$3,$4,$5,$6)", [runId, agent, kind, summary, json(input), output ?? null]);
}

type Options = {
  runId: string; agent: AgentName; client: Client; model: string; system: string; content: Anthropic.ContentBlockParam[]; tools: Tool[];
  effort: "low" | "medium" | "high"; maxTurns?: number;
  /** Returns what is still missing, or null when the work is complete. Code decides this, not the model. */
  unfinished: () => string | null;
};

const PERSONAL = { error: true, summary: "Tried to write down personal details and was refused", output: "Not saved. This mentions a person's age, health, family or beliefs, or says that such details were left out. Send it again without any of that. If nothing else is left, do not send it." };
const PERSON = String.raw`\b(owner|founder|president|principal|partner|director|manager|employee|insured|he|she)(['’]s)?\b[^.]{0,60}`;
const PRIVATE = [
  /\b(divorc\w*|marital|widow(ed|er)?|pregnan\w*|religio(n|us beliefs?)|ethnicity|sexual orientation|(heart|cancer) (surgery|attack|condition|treatment)|(his|her) (age|health|illness|surgery))\b/i,
  /\bpersonal (details|information|circumstances)\b/i,
  new RegExp(PERSON + String.raw`\b(age|aged|illness|disability|(recovering from|had|having|awaiting) [^.]{0,20}surgery|(is|was) \d\d(?=[,.;)]| and\b| years? old))`, "i"),
];
/** Catches the usual wording, not every wording. The instructions ask for the same thing. */
export const isPersonal = (input: unknown) => PRIVATE.some((p) => p.test(JSON.stringify(input) ?? ""));

/** One agent: the model chooses tools, we run them, and it repeats until the work is complete. */
export async function runAgent(o: Options): Promise<Usage> {
  const usage: Usage = { input: 0, output: 0, cache_read: 0, cache_write: 0, calls: 0 };
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: o.content }];
  const tools: Anthropic.Tool[] = o.tools.map((t) => {
    const schema = z.toJSONSchema(t.schema) as Record<string, unknown>;
    delete schema.$schema;
    return { name: t.name, description: t.description, input_schema: schema as Anthropic.Tool.InputSchema };
  });
  let reminders = 0;

  for (let turn = 0; turn < (o.maxTurns ?? 14); turn++) {
    const reply = await o.client.send({ model: o.model, max_tokens: 24000, system: o.system, tools, messages, effort: o.effort });
    usage.calls++;
    usage.input += reply.usage.input_tokens; usage.output += reply.usage.output_tokens;
    usage.cache_read += reply.usage.cache_read_input_tokens ?? 0; usage.cache_write += reply.usage.cache_creation_input_tokens ?? 0;

    const calls = reply.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");
    if (reply.stop_reason === "tool_use" && calls.length) {
      messages.push({ role: "assistant", content: reply.content });
      const results: Anthropic.ToolResultBlockParam[] = [];
      for (const call of calls) {
        const t = o.tools.find((x) => x.name === call.name);
        const input = t?.schema.safeParse(call.input);
        const r = !t ? { output: `There is no tool called ${call.name}.`, summary: "Asked for a tool it does not have", error: true }
          : !input!.success ? { output: `Those inputs were not valid: ${z.prettifyError(input!.error)}`, summary: "Sent invalid inputs and was asked to correct them", error: true }
          : isPersonal(call.input) ? PERSONAL
          : await t.run(input!.data);
        await step(o.runId, o.agent, r.error ? "rejected" : "tool", r.summary, { tool: call.name, input: r === PERSONAL ? "Not kept, because it held personal details" : call.input }, r.output);
        results.push({ type: "tool_result", tool_use_id: call.id, content: r.output, is_error: r.error });
      }
      messages.push({ role: "user", content: results });
      continue;
    }
    if (reply.stop_reason !== "end_turn") throw new Error(`The ${o.agent.toLowerCase()} stopped early (${reply.stop_reason}). Try again.`);
    const left = o.unfinished();
    if (!left) return usage;
    if (++reminders > 2) throw new Error(`The ${o.agent.toLowerCase()} did not finish: ${left}`);
    await step(o.runId, o.agent, "reminder", "Tried to finish early and was sent back", undefined, left);
    messages.push({ role: "assistant", content: reply.content }, { role: "user", content: `The work is not complete. ${left}` });
  }
  const left = o.unfinished();
  if (left) throw new Error(`The ${o.agent.toLowerCase()} ran out of turns: ${left}`);
  return usage;
}

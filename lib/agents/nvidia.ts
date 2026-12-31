import type Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import type { Client, Reply, Request } from "./client";

type Message = OpenAI.ChatCompletionMessageParam;
export const NVIDIA_URL = "https://integrate.api.nvidia.com/v1";
export const OPENROUTER_URL = "https://openrouter.ai/api/v1";

/** Both services speak the OpenAI chat format. This translates our requests to it and the answers back. */
async function chat(api: OpenAI, r: Request, extra: object = {}): Promise<Reply> {
  return fromChat(await api.chat.completions.stream({
    model: r.model, max_tokens: r.max_tokens, stream_options: { include_usage: true }, ...extra,
    messages: [{ role: "system", content: r.system }, ...r.messages.flatMap(toChat)],
    tools: r.tools.map((t) => ({ type: "function" as const, function: { name: t.name, description: t.description, parameters: t.input_schema as Record<string, unknown> } })),
  }).finalChatCompletion());
}

export function nvidia(apiKey: string, baseURL = NVIDIA_URL): Client {
  const api = new OpenAI({ apiKey, baseURL, maxRetries: 0, timeout: 120_000 });
  return { readsPdf: false, scanModel: process.env.SCAN_MODEL ?? "nvidia/nemotron-3.5-super-vl-120b-a12b", send: (r) => whenFree(() => chat(api, r)) };
}

/** Sends submissions with scanned pages to a model on OpenRouter, and everything else to the main service. */
export function scansOnOpenRouter(main: Client, apiKey: string, baseURL = OPENROUTER_URL): Client {
  const api = new OpenAI({ apiKey, baseURL, maxRetries: 3, timeout: 120_000 });
  const scanModel = process.env.SCAN_MODEL ?? "particle-ai/particle-1:free";
  // Free models may keep what they are sent and train on it, which is only acceptable for made-up samples.
  // Any paid model is limited to companies that do not.
  const data_collection = scanModel.endsWith(":free") ? "allow" : "deny";
  return { ...main, scanModel, send: (r) => (r.model === scanModel ? chat(api, r, { provider: { data_collection } }) : main.send(r)) };
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
let line: Promise<unknown> = Promise.resolve();

/**
 * The free service answers one call at a time and refuses a second one that overlaps it. So every agent in this process queues here.
 * Another server may still be using it, so a refusal means waiting and trying again. A dropped connection gets five more tries, and any other fault one.
 */
export function whenFree<T>(call: () => Promise<T>, pause = 6000): Promise<T> {
  const mine = line.then(async () => {
    for (let busy = 0, faults = 0; ;) {
      try { return await call(); } catch (e) {
        const dropped = e instanceof OpenAI.APIConnectionError && !(e instanceof OpenAI.APIConnectionTimeoutError);
        if (e instanceof OpenAI.RateLimitError ? ++busy > 15 : dropped ? ++faults > 5 : ++faults > 1 || !(e instanceof OpenAI.InternalServerError || e instanceof OpenAI.APIConnectionError)) throw e;
        await wait(pause * (1 + Math.random()));
      }
    }
  });
  line = mine.catch(() => {});
  return mine;
}

function toChat(m: Request["messages"][number]): Message[] {
  const blocks = typeof m.content === "string" ? [{ type: "text" as const, text: m.content }] : m.content;
  const text = blocks.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n");
  if (m.role === "assistant") {
    const calls = blocks.flatMap((b) => (b.type === "tool_use" ? [{ id: b.id, type: "function" as const, function: { name: b.name, arguments: typeof b.input === "string" ? "{}" : JSON.stringify(b.input) } }] : []));
    return [{ role: "assistant", content: text || (calls.length ? null : "(no reply)"), ...(calls.length && { tool_calls: calls }) }];
  }
  const results: Message[] = blocks.flatMap((b) => (b.type === "tool_result" ? [{ role: "tool" as const, tool_call_id: b.tool_use_id, content: `${b.is_error ? "Error: " : ""}${b.content}` }] : []));
  if (results.length) return results;
  const parts = blocks.map((b): OpenAI.ChatCompletionContentPart => {
    if (b.type === "text") return { type: "text", text: b.text };
    if (b.type === "image" && b.source.type === "base64") return { type: "image_url", image_url: { url: `data:${b.source.media_type};base64,${b.source.data}` } };
    throw new Error(`This model cannot be sent a ${b.type}.`);
  });
  return [{ role: "user", content: parts.every((p) => p.type === "text") ? text : parts }];
}

function fromChat(done: OpenAI.ChatCompletion): Reply {
  const { message, finish_reason } = done.choices[0];
  const calls = (message.tool_calls ?? []).flatMap((c) => (c.type === "function" ? [c] : []));
  const content: Reply["content"] = [
    ...(message.content ? [{ type: "text", text: message.content } as Anthropic.TextBlock] : []),
    ...calls.map((c) => ({ type: "tool_use", id: c.id, name: c.function.name, input: parse(c.function.arguments) }) as Anthropic.ToolUseBlock),
  ];
  const cached = done.usage?.prompt_tokens_details?.cached_tokens ?? 0;
  return {
    content,
    // A cut-off reply may hold half a tool call, so it never counts as one.
    stop_reason: finish_reason === "length" ? "max_tokens" : calls.length ? "tool_use" : finish_reason === "stop" ? "end_turn" : finish_reason,
    usage: { input_tokens: (done.usage?.prompt_tokens ?? 0) - cached, output_tokens: done.usage?.completion_tokens ?? 0, cache_read_input_tokens: cached, cache_creation_input_tokens: 0 },
  };
}

/** Broken JSON stays as text. It then fails the tool's own input check, and the model is told to correct it. */
function parse(text: string): unknown {
  try { return JSON.parse(text || "{}"); } catch { return text; }
}

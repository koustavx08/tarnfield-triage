import type Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import type { Client, Reply, Request } from "./client";

type Message = OpenAI.ChatCompletionMessageParam;
export const NVIDIA_URL = "https://integrate.api.nvidia.com/v1";

/** NVIDIA's hosted models speak the OpenAI chat format. This translates our requests to it and the answers back. */
export function nvidia(apiKey: string, baseURL = NVIDIA_URL): Client {
  // The free service allows about 40 calls a minute. When it says to slow down, waiting up to a minute or so is enough.
  const api = new OpenAI({ apiKey, baseURL, maxRetries: 12, timeout: 240_000 });
  return {
    readsPdf: false, scanModel: process.env.SCAN_MODEL ?? "nvidia/nemotron-3.5-super-vl-120b-a12b",
    async send(r) {
      const done = await api.chat.completions.stream({
        model: r.model, max_tokens: r.max_tokens, stream_options: { include_usage: true },
        messages: [{ role: "system", content: r.system }, ...r.messages.flatMap(toChat)],
        tools: r.tools.map((t) => ({ type: "function" as const, function: { name: t.name, description: t.description, parameters: t.input_schema as Record<string, unknown> } })),
      }).finalChatCompletion();
      return fromChat(done);
    },
  };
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

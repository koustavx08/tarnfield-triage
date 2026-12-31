import Anthropic from "@anthropic-ai/sdk";
import { getVercelOidcToken } from "@vercel/oidc";
import { nvidia, scansOnOpenRouter } from "./nvidia";

export type Request = { model: string; max_tokens: number; system: string; messages: Anthropic.MessageParam[]; tools: Anthropic.Tool[]; effort: "low" | "medium" | "high" };
export type Reply = { content: Anthropic.ContentBlock[]; stop_reason: string | null; usage: { input_tokens: number; output_tokens: number; cache_read_input_tokens: number | null; cache_creation_input_tokens: number | null } };
/** What the agents need from a model. Each provider below supplies it, so the agents do not know which one they use. */
export type Client = {
  readsPdf: boolean;
  /** Reads documents that contain scanned pages, when the main model cannot see pictures. */
  scanModel?: string;
  send: (r: Request) => Promise<Reply>;
};

const claude = (api: Anthropic): Client => ({
  readsPdf: true,
  send: ({ effort, ...r }) => api.messages.stream({ ...r, cache_control: { type: "ephemeral" }, output_config: { effort } }).finalMessage(),
});

/** Uses NVIDIA's hosted models if there is a key for them, then Claude with an Anthropic key, then Claude through Vercel AI Gateway. With NVIDIA, an OpenRouter key adds a model for scans. */
export async function connect(): Promise<{ client: Client; model: string }> {
  const { AGENT_MODEL, NVIDIA_API_KEY, OPENROUTER_API_KEY, ANTHROPIC_API_KEY, AI_GATEWAY_API_KEY } = process.env;
  const main = NVIDIA_API_KEY && nvidia(NVIDIA_API_KEY);
  if (main) return { client: OPENROUTER_API_KEY ? scansOnOpenRouter(main, OPENROUTER_API_KEY) : main, model: AGENT_MODEL ?? "nvidia/nemotron-3-ultra-550b-a55b" };
  const model = AGENT_MODEL ?? "claude-opus-5-6";
  if (ANTHROPIC_API_KEY) return { client: claude(new Anthropic({ apiKey: ANTHROPIC_API_KEY, maxRetries: 3 })), model };
  const token = AI_GATEWAY_API_KEY ?? (await getVercelOidcToken());
  // The gateway writes versions with a dot: claude-opus-5-6 becomes anthropic/claude-opus-5.6
  return { client: claude(new Anthropic({ apiKey: null, authToken: token, baseURL: "https://ai-gateway.vercel.sh", maxRetries: 3 })), model: `anthropic/${model.replace(/-(\d+)-(\d+)$/, "-$1.$2")}` };
}

export function plainError(e: unknown): string {
  const text = e instanceof Error ? e.message : String(e);
  if (!(e instanceof Error) || !("status" in e)) return text;
  const status = Number(e.status ?? 0);
  if (status === 402 || /credit|customer_verification|billing|quota/i.test(text)) return "The AI service has no credit available. Ask the administrator to top it up, then try again.";
  if (status === 401 || status === 403) return "The AI service refused our sign-in. Ask the administrator to check it.";
  if (status === 429) return "The AI service is busy. Try again in a minute.";
  if (status >= 500) return "The AI service is not working at the moment. Try again later, or handle this submission by hand.";
  if (!status) return "We could not reach the AI service. Try again.";
  return `The AI service returned an error (${status}). Try again.`;
}

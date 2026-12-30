import Anthropic from "@anthropic-ai/sdk";
import { getVercelOidcToken } from "@vercel/oidc";

/** Uses an Anthropic key if there is one. Otherwise goes through Vercel AI Gateway with the deployment's own identity. */
export async function connect(): Promise<{ client: Anthropic; model: string }> {
  const model = process.env.AGENT_MODEL ?? "claude-opus-5-6";
  if (process.env.ANTHROPIC_API_KEY) return { client: new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 3 }), model };
  const token = process.env.AI_GATEWAY_API_KEY ?? (await getVercelOidcToken());
  // The gateway writes versions with a dot: claude-opus-5-6 becomes anthropic/claude-opus-5.6
  return {
    client: new Anthropic({ apiKey: null, authToken: token, baseURL: "https://ai-gateway.vercel.sh", maxRetries: 3 }),
    model: `anthropic/${model.replace(/-(\d+)-(\d+)$/, "-$1.$2")}`,
  };
}

export function plainError(e: unknown): string {
  const text = e instanceof Error ? e.message : String(e);
  if (/credit|customer_verification|billing|quota|402/i.test(text)) return "The AI service has no credit available. Ask the administrator to top it up, then try again.";
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return "The AI service refused our sign-in. Ask the administrator to check it.";
  if (e instanceof Anthropic.RateLimitError) return "The AI service is busy. Try again in a minute.";
  if (e instanceof Anthropic.APIConnectionError) return "We could not reach the AI service. Try again.";
  if (e instanceof Anthropic.APIError) return `The AI service returned an error (${e.status ?? "no status"}). Try again.`;
  return text;
}

import { createServer } from "node:http";
import { readdirSync, readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { expect, test } from "vitest";
import { type Doc, pageImage, readPages } from "@/lib/documents";
import { nvidia } from "@/lib/agents/nvidia";

/** A stand-in for NVIDIA's service that streams back the given pieces and keeps what it was sent. */
async function serve(chunks: object[]) {
  const seen: Record<string, unknown>[] = [];
  const server = createServer(async (req, res) => {
    let body = ""; for await (const c of req) body += c;
    seen.push(JSON.parse(body));
    res.writeHead(200, { "content-type": "text/event-stream" });
    for (const c of chunks) res.write(`data: ${JSON.stringify({ id: "x", object: "chat.completion.chunk", created: 1, model: "m", ...c })}\n\n`);
    res.end("data: [DONE]\n\n");
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  return { seen, client: nvidia("test", `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`), close: () => server.close() };
}
const piece = (delta: object, finish_reason: string | null = null) => ({ choices: [{ index: 0, delta, finish_reason }] });
const call = (args: string) => ({ role: "assistant", tool_calls: [{ index: 0, id: "c1", type: "function", function: { name: "save", arguments: args } }] });
const ask = { model: "m", max_tokens: 100, system: "Be brief", effort: "medium" as const, tools: [{ name: "save", description: "Save", input_schema: { type: "object" as const } }] };

test("sends earlier tool calls, results and pictures, and joins a streamed tool call", async () => {
  const s = await serve([piece(call('{"a"')), piece({ tool_calls: [{ index: 0, function: { arguments: ":1}" } }] }), piece({}, "tool_calls"), { choices: [], usage: { prompt_tokens: 10, completion_tokens: 4, total_tokens: 14 } }]);
  const r = await s.client.send({ ...ask, messages: [
    { role: "user", content: [{ type: "text", text: "Look" }, { type: "image", source: { type: "base64", media_type: "image/jpeg", data: "AAAA" } }] },
    { role: "assistant", content: [{ type: "tool_use", id: "c0", name: "save", input: { a: 0 } }] },
    { role: "user", content: [{ type: "tool_result", tool_use_id: "c0", content: "Bad number", is_error: true }] },
  ] });
  s.close();
  expect(r).toMatchObject({ stop_reason: "tool_use", content: [{ type: "tool_use", id: "c1", name: "save", input: { a: 1 } }], usage: { input_tokens: 10, output_tokens: 4 } });
  expect(s.seen[0].messages).toEqual([
    { role: "system", content: "Be brief" },
    { role: "user", content: [{ type: "text", text: "Look" }, { type: "image_url", image_url: { url: "data:image/jpeg;base64,AAAA" } }] },
    { role: "assistant", content: null, tool_calls: [{ id: "c0", type: "function", function: { name: "save", arguments: '{"a":0}' } }] },
    { role: "tool", tool_call_id: "c0", content: "Error: Bad number" },
  ]);
});

test("a reply that was cut off is never treated as a tool call, and broken JSON is kept for the input check to refuse", async () => {
  const cut = await serve([piece(call('{"a":')), piece({}, "length")]);
  expect((await cut.client.send({ ...ask, messages: [{ role: "user", content: "Go" }] })).stop_reason).toBe("max_tokens");
  cut.close();
  const broken = await serve([piece(call("{oops")), piece({}, "stop")]);
  expect(await broken.client.send({ ...ask, messages: [{ role: "user", content: "Go" }] })).toMatchObject({ stop_reason: "tool_use", content: [{ input: "{oops" }] });
  broken.close();
});

test("turns a scanned page into a picture", async () => {
  const name = "samples/kestrel-auto/" + readdirSync("samples/kestrel-auto").find((f) => /loss.*\.pdf$/i.test(f));
  const bytes = new Uint8Array(readFileSync(name));
  const { kind, pages } = await readPages(name, bytes);
  const jpeg = Buffer.from(await pageImage({ kind, pages, bytes } as Doc, 1), "base64");
  expect([...jpeg.subarray(0, 2)]).toEqual([0xff, 0xd8]);
  expect(jpeg.length).toBeGreaterThan(50_000);
});

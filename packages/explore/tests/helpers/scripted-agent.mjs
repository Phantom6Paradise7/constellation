// A stand-in for a coding agent: calls Constellation's tools in the order given, over the real MCP server, and
// writes what it was told and what each call answered to a transcript.
import { appendFileSync, writeFileSync } from "node:fs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const { MCP_URL, MCP_TOKEN, CALLS, TRANSCRIPT, INSTRUCTION } = process.env;
const record = (entry) => appendFileSync(TRANSCRIPT, `${JSON.stringify(entry)}\n`);

writeFileSync(TRANSCRIPT, "");
record({ instruction: INSTRUCTION });
const transport = new StreamableHTTPClientTransport(new URL(MCP_URL), {
  requestInit: { headers: { Authorization: `Bearer ${MCP_TOKEN}` } },
});
const client = new Client({ name: "scripted-agent", version: "0.0.0" });
await client.connect(transport);
record({ tools: (await client.listTools()).tools.map((tool) => tool.name) });
for (const { tool, args } of JSON.parse(CALLS)) {
  const result = await client.callTool({ name: tool, arguments: args ?? {} });
  record({
    tool,
    args,
    isError: result.isError === true,
    text: result.content.map((part) => part.text).join("\n"),
  });
}
await client.close();
process.stdout.write(`${JSON.stringify({ type: "result", total_cost_usd: 0.25 })}\n`);

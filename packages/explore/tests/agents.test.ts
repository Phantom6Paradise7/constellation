import { describe, expect, it } from "vitest";
import { type AgentAdapter, claude, codex, MAX_COST_USD } from "../src/agents.js";
import { TOOL_NAMES } from "../src/tools.js";

const SERVER = { url: "http://127.0.0.1:4321/mcp", token: "secret" };
const INSTRUCTION = "Explore the app.";

// A reply with `input` tokens in, 20 out and 10 read from the cache, as the event stream reports it.
const reply = (id: string, input: number) =>
  JSON.stringify({
    type: "assistant",
    message: { id, usage: { input_tokens: input, output_tokens: 20, cache_read_input_tokens: 10 } },
  });

function spendOf(agent: AgentAdapter, lines: readonly string[]) {
  const meter = agent.meter();
  for (const line of lines) meter.read(line);
  return meter.spend();
}

const valueAfter = (args: readonly string[], flag: string) => args[args.indexOf(flag) + 1];

describe("claude", () => {
  const command = claude.command(INSTRUCTION, SERVER);
  const fileText = (name: string) =>
    JSON.parse(command.files.find((file) => file.path === name)?.text ?? "{}");

  it("runs once with the instruction, only Constellation's server and a spending limit", () => {
    expect(command.file).toBe("claude");
    expect(valueAfter(command.args, "-p")).toBe(INSTRUCTION);
    expect(command.args).toContain("--strict-mcp-config");
    expect(valueAfter(command.args, "--max-budget-usd")).toBe(String(MAX_COST_USD));
    expect(fileText(valueAfter(command.args, "--mcp-config") ?? "")).toEqual({
      mcpServers: {
        constellation: { type: "http", url: SERVER.url, headers: { Authorization: "Bearer secret" } },
      },
    });
  });

  it("allows Constellation's tools and nothing else: no shell, files or web", () => {
    expect(valueAfter(command.args, "--tools")).toBe("ToolSearch");
    expect(valueAfter(command.args, "--permission-mode")).toBe("dontAsk");
    expect(valueAfter(command.args, "--setting-sources")).toBe("project");
    const { permissions } = fileText(valueAfter(command.args, "--settings") ?? "");
    expect(permissions.allow).toEqual(TOOL_NAMES.map((tool) => `mcp__constellation__${tool}`));
    expect(Object.keys(permissions)).toEqual(["allow"]);
  });

  it("streams its events, and reads the cost from its final result", () => {
    expect(valueAfter(command.args, "--output-format")).toBe("stream-json");
    expect(spendOf(claude, [reply("a", 100), "not json", '{"type":"result","total_cost_usd":1.5}'])).toEqual({
      usd: 1.5,
    });
  });

  it("counts the tokens of each reply once when it is stopped before reporting a cost", () => {
    expect(spendOf(claude, [reply("a", 100), reply("a", 100), reply("b", 50)])).toEqual({ tokens: 130 + 80 });
    expect(spendOf(claude, ["not json"])).toBeUndefined();
  });
});

describe("codex", () => {
  const command = codex.command(INSTRUCTION, SERVER);

  it("adds up the tokens of its turns", () => {
    const turn = (input: number) =>
      JSON.stringify({ type: "turn.completed", usage: { input_tokens: input, output_tokens: 5 } });
    expect(spendOf(codex, [turn(100), "{}", turn(40)])).toEqual({ tokens: 150 });
  });

  it("runs once in a read-only sandbox with its shell, apps, images and web turned off", () => {
    expect(command.args.slice(0, 3)).toEqual(["exec", "--sandbox", "read-only"]);
    const disabled = command.args.flatMap((arg, index) =>
      command.args[index - 1] === "--disable" ? [arg] : [],
    );
    expect(disabled).toEqual(
      expect.arrayContaining([
        "shell_tool",
        "unified_exec",
        "apps",
        "view_image",
        "hooks",
        "code_mode_host",
        "browser_use_external",
      ]),
    );
    expect(command.args).toEqual(
      expect.arrayContaining(["--ignore-user-config", "--ignore-rules", "--json"]),
    );
    expect(command.args).toContain('web_search="disabled"');
    expect(command.args.at(-1)).toBe(INSTRUCTION);
  });

  it("replaces the user's MCP servers with Constellation's, keeping the token out of the arguments", () => {
    expect(command.args).toContain(
      'mcp_servers={constellation={url="http://127.0.0.1:4321/mcp",bearer_token_env_var="CONSTELLATION_MCP_TOKEN",tool_timeout_sec=3600}}',
    );
    expect(command.args.join(" ")).not.toContain("secret");
    expect(command.env).toEqual({ CONSTELLATION_MCP_TOKEN: "secret" });
  });
});

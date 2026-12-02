import { z } from "zod";
import type { ToolServer } from "./server.js";
import { TOOL_NAMES } from "./tools.js";

export const AGENT_NAMES = ["claude", "codex"] as const;
export type AgentName = (typeof AGENT_NAMES)[number];

/** A program, its argument array (never a shell string), and config files to write into its empty folder first. */
export interface AgentCommand {
  file: string;
  args: readonly string[];
  env: Readonly<Record<string, string>>;
  files: readonly { path: string; text: string }[];
}

/** One coding agent, started non-interactively with Constellation's tools and nothing else. */
export interface AgentAdapter {
  readonly name: string;
  /** The program on the PATH that starts it. */
  readonly program: string;
  /** Inherited variables it needs, such as its login: exact names, or prefixes ending in `_`. */
  readonly passEnv: readonly string[];
  command(instruction: string, server: ToolServer): AgentCommand;
  /** Reads what the run spends from the agent's output, one line at a time. */
  meter(): SpendMeter;
}

/** What a run spent: dollars when the agent reports them, else the tokens it used (it was stopped first). */
export type Spend = { usd: number } | { tokens: number };

export interface SpendMeter {
  read(line: string): void;
  spend(): Spend | undefined;
}

/** The most one exploration may spend, for agents that can hold to a limit. */
export const MAX_COST_USD = 5;

// Distinct from any server the user installed, so the run's config never merges into theirs.
const SERVER_NAME = "constellation";
const TOKEN_VARIABLE = "CONSTELLATION_MCP_TOKEN";
/** A tool call waits while the person signs in or answers, so it may take minutes. */
const TOOL_TIMEOUT_SECONDS = 3600;
const CLAUDE_MCP_CONFIG = "constellation-mcp.json";
const CLAUDE_SETTINGS = "constellation-settings.json";
// ToolSearch only finds tools the session already has; without it, the agent may defer the MCP tools.
const CLAUDE_TOOLS = ["ToolSearch"] as const;
const CODEX_FEATURES_OFF = [
  "apps",
  "browser_use",
  "browser_use_external",
  "code_mode_host",
  "computer_use",
  "hooks",
  "image_generation",
  "multi_agent",
  "plugins",
  "shell_tool",
  "unified_exec",
  "view_image",
] as const;

const claudeResultSchema = z.object({ type: z.literal("result"), total_cost_usd: z.number() });
const claudeTurnSchema = z.object({
  type: z.literal("assistant"),
  message: z.object({
    id: z.string(),
    usage: z.object({
      input_tokens: z.number(),
      output_tokens: z.number(),
      cache_read_input_tokens: z.number().optional(),
      cache_creation_input_tokens: z.number().optional(),
    }),
  }),
});
const codexTurnSchema = z.object({
  type: z.literal("turn.completed"),
  usage: z.object({ input_tokens: z.number(), output_tokens: z.number() }),
});

/** `dontAsk` denies whatever this doesn't allow. */
const claudeSettings = () =>
  JSON.stringify({ permissions: { allow: TOOL_NAMES.map((tool) => `mcp__${SERVER_NAME}__${tool}`) } });

/**
 * Print mode with only Constellation's tools in the session; `dontAsk` denies whatever the settings
 * don't allow, and only these settings load, so the user's own allow rules can't add a shell or files.
 */
export const claude: AgentAdapter = {
  name: "claude",
  program: "claude",
  passEnv: ["ANTHROPIC_", "CLAUDE_", "XDG_CONFIG_HOME"],
  command: (instruction, server) => ({
    file: claude.program,
    args: [
      "-p",
      instruction,
      "--mcp-config",
      CLAUDE_MCP_CONFIG,
      "--strict-mcp-config",
      "--tools",
      CLAUDE_TOOLS.join(","),
      "--setting-sources",
      "project",
      "--settings",
      CLAUDE_SETTINGS,
      "--permission-mode",
      "dontAsk",
      "--max-budget-usd",
      String(MAX_COST_USD),
      "--output-format",
      "stream-json",
      "--verbose",
    ],
    env: {},
    files: [
      {
        path: CLAUDE_MCP_CONFIG,
        text: JSON.stringify({
          mcpServers: {
            [SERVER_NAME]: {
              type: "http",
              url: server.url,
              headers: { Authorization: `Bearer ${server.token}` },
            },
          },
        }),
      },
      { path: CLAUDE_SETTINGS, text: claudeSettings() },
    ],
  }),
  meter: () => {
    let usd: number | undefined;
    // A reply arrives in several events that repeat its usage; count each reply once.
    const tokensByReply = new Map<string, number>();
    return {
      read: (line) => {
        const result = parseLine(line, claudeResultSchema);
        if (result !== undefined) usd = result.total_cost_usd;
        const { id, usage } = parseLine(line, claudeTurnSchema)?.message ?? {};
        if (id === undefined || usage === undefined) return;
        const cached = (usage.cache_read_input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0);
        tokensByReply.set(id, usage.input_tokens + usage.output_tokens + cached);
      },
      spend: () => (usd === undefined ? tokensSpent([...tokensByReply.values()]) : { usd }),
    };
  },
};

/**
 * Non-interactive mode in a read-only sandbox, ignoring the user's config and rules, with its shell, apps, hooks,
 * browser, images and web search turned off and Constellation's server the only one. It has no spending limit; the
 * time and action limits hold it.
 */
export const codex: AgentAdapter = {
  name: "codex",
  program: "codex",
  passEnv: ["OPENAI_", "CODEX_"],
  command: (instruction, server) => ({
    file: codex.program,
    args: [
      "exec",
      "--sandbox",
      "read-only",
      "--skip-git-repo-check",
      "--ephemeral",
      "--ignore-user-config",
      "--ignore-rules",
      "--json",
      ...CODEX_FEATURES_OFF.flatMap((feature) => ["--disable", feature]),
      "-c",
      'web_search="disabled"',
      "-c",
      `mcp_servers={${SERVER_NAME}={url=${JSON.stringify(server.url)},bearer_token_env_var=${JSON.stringify(TOKEN_VARIABLE)},tool_timeout_sec=${TOOL_TIMEOUT_SECONDS}}}`,
      instruction,
    ],
    env: { [TOKEN_VARIABLE]: server.token },
    files: [],
  }),
  meter: () => {
    const turns: number[] = [];
    return {
      read: (line) => {
        const usage = parseLine(line, codexTurnSchema)?.usage;
        if (usage !== undefined) turns.push(usage.input_tokens + usage.output_tokens);
      },
      spend: () => tokensSpent(turns),
    };
  },
};

export const AGENTS: Readonly<Record<AgentName, AgentAdapter>> = { claude, codex };

function parseLine<T>(line: string, schema: z.ZodType<T>): T | undefined {
  try {
    const parsed = schema.safeParse(JSON.parse(line));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

function tokensSpent(counts: readonly number[]): Spend | undefined {
  const tokens = counts.reduce((sum, count) => sum + count, 0);
  return tokens === 0 ? undefined : { tokens };
}

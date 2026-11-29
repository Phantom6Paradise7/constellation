import { randomBytes, timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { Exploration } from "./exploration.js";
import { registerTools } from "./tools.js";

const HOST = "127.0.0.1";
const MCP_PATH = "/mcp";
const TOKEN_BYTES = 32;
const SERVER_INFO = { name: "constellation", version: "0.0.0" };

/** Where the agent reaches the tools: a local MCP endpoint and the bearer token it must send. */
export interface ToolServer {
  url: string;
  token: string;
}

export interface ServedTools {
  server: ToolServer;
  close(): Promise<void>;
}

/**
 * Serves the exploration's tools over MCP on a local port, to the holder of a fresh token only. Requests from a
 * browser (an Origin header) or for another host name are refused, so a web page can't reach the tools.
 */
export async function serveTools(exploration: Exploration): Promise<ServedTools> {
  const token = randomBytes(TOKEN_BYTES).toString("base64url");
  const http = createServer((request, response) => {
    const refusal = refusalOf(request, token, portOf(http.address()));
    if (refusal === undefined) void handle(exploration, request, response);
    else response.writeHead(refusal.status).end(refusal.message);
  });
  await new Promise<void>((resolve, reject) => {
    http.once("error", reject);
    http.listen(0, HOST, resolve);
  });
  return {
    server: { url: `http://${HOST}:${portOf(http.address())}${MCP_PATH}`, token },
    close: () =>
      new Promise((resolve) => {
        http.close(() => resolve());
        http.closeAllConnections();
      }),
  };
}

function refusalOf(
  request: IncomingMessage,
  token: string,
  port: number | undefined,
): { status: number; message: string } | undefined {
  if (request.url !== MCP_PATH) return { status: 404, message: "Not found." };
  // Each call is one JSON request and response; no event stream stays open.
  if (request.method !== "POST") return { status: 405, message: "Only POST is supported." };
  if (request.headers.host !== `${HOST}:${port}` || request.headers.origin !== undefined) {
    return { status: 403, message: "Only local agents can use these tools." };
  }
  if (!sameSecret(request.headers.authorization ?? "", `Bearer ${token}`)) {
    return { status: 401, message: "Missing or wrong token." };
  }
  return undefined;
}

const portOf = (address: string | AddressInfo | null) =>
  typeof address === "object" && address !== null ? address.port : undefined;

function sameSecret(given: string, expected: string): boolean {
  const [left, right] = [Buffer.from(given), Buffer.from(expected)];
  return left.length === right.length && timingSafeEqual(left, right);
}

// Each request gets its own server and transport; the exploration they share holds all the state.
async function handle(exploration: Exploration, request: IncomingMessage, response: ServerResponse) {
  const server = new McpServer(SERVER_INFO);
  registerTools(server, exploration);
  const transport = new StreamableHTTPServerTransport({ enableJsonResponse: true });
  response.on("close", () => void Promise.all([transport.close(), server.close()]));
  try {
    await server.connect(transport);
    await transport.handleRequest(request, response);
  } catch (error) {
    if (!response.headersSent) response.writeHead(500);
    response.end(error instanceof Error ? error.message : String(error));
  }
}

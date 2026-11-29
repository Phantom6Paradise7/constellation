import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { request } from "node:http";
import { networkInterfaces, tmpdir } from "node:os";
import path from "node:path";
import { MAP_FILE, serializeMap } from "@codual/constellation-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { homeAndSettings, image } from "../../core/tests/helpers/maps.js";
import { ROUTES } from "../src/routes.js";
import { type MapServer, serveMap } from "../src/serve.js";

/** The listeners the server has on map changes now, counted as each page subscribes and stops. */
const listening = vi.hoisted(() => new Set<() => void>());
vi.mock("../src/map-changes.js", async (importOriginal) => {
  const real = await importOriginal<typeof import("../src/map-changes.js")>();
  return {
    ...real,
    watchMap(mapFile: string) {
      const changes = real.watchMap(mapFile);
      return {
        ...changes,
        subscribe(listener: () => void) {
          listening.add(listener);
          const stop = changes.subscribe(listener);
          return () => {
            listening.delete(listener);
            stop();
          };
        },
      };
    },
  };
});

const PAGE = "<!doctype html><title>Map</title>";
const PICTURE = Buffer.from("RIFF-picture-bytes");

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  await Promise.all(cleanups.splice(0).map((cleanup) => cleanup()));
});

interface Served {
  server: MapServer;
  mapFolder: string;
  /** Next to the map folder, so a path that escapes it can reach this. */
  outside: string;
}

async function served(): Promise<Served> {
  const root = await mkdtemp(path.join(tmpdir(), "constellation-server-test-"));
  const mapFolder = path.join(root, "map");
  const pageFolder = path.join(root, "page");
  const outside = path.join(root, "secret.webp");
  await mkdir(path.join(mapFolder, "images"), { recursive: true });
  await mkdir(path.join(pageFolder, "assets"), { recursive: true });
  await writeFile(path.join(pageFolder, "index.html"), PAGE);
  await writeFile(path.join(pageFolder, "assets", "page.js"), "export {};");
  await writeFile(path.join(mapFolder, image("a")), PICTURE);
  await writeFile(outside, "secret");
  const server = await serveMap({ mapFolder, pageFolder, port: 0 });
  cleanups.push(async () => {
    await server.close();
    await rm(root, { recursive: true, force: true });
  });
  return { server, mapFolder, outside };
}

/** Sends the path exactly as given, without the dot-segment clean-up `fetch` does. */
function rawGet(server: MapServer, rawPath: string, host?: string) {
  const { port } = new URL(server.url);
  return new Promise<{ status: number; body: string }>((resolve, reject) => {
    const outgoing = request(
      { host: "127.0.0.1", port, path: rawPath, headers: host ? { host } : {} },
      (reply) => {
        const chunks: Buffer[] = [];
        reply.on("data", (chunk: Buffer) => chunks.push(chunk));
        reply.on("end", () =>
          resolve({ status: reply.statusCode ?? 0, body: Buffer.concat(chunks).toString("utf8") }),
        );
      },
    );
    outgoing.on("error", reject).end();
  });
}

const get = (server: MapServer, route: string) => fetch(new URL(route, server.url));

/** This machine's address on a network, if it has one, which a server bound to 127.0.0.1 doesn't answer on. */
const otherAddress = () =>
  Object.values(networkInterfaces())
    .flat()
    .find((entry) => entry?.family === "IPv4" && !entry.internal)?.address;

describe("serveMap", () => {
  it("serves the page with a content policy, and its assets", async () => {
    const { server } = await served();
    const page = await get(server, "/");
    expect(await page.text()).toBe(PAGE);
    expect(page.headers.get("content-security-policy")).toContain("default-src 'self'");
    const asset = await get(server, "/assets/page.js");
    expect(asset.headers.get("content-type")).toContain("text/javascript");
  });

  it("listens on 127.0.0.1 only", async () => {
    const { server } = await served();
    expect(new URL(server.url).hostname).toBe("127.0.0.1");
    const address = otherAddress();
    if (address === undefined) return;
    await expect(fetch(`http://${address}:${new URL(server.url).port}/`)).rejects.toThrow();
  });

  it("refuses a request that names another host", async () => {
    const { server } = await served();
    expect((await rawGet(server, "/", "attacker.example:80")).status).toBe(403);
  });

  describe("the map", () => {
    it("answers 404 when there's no map yet", async () => {
      const { server } = await served();
      expect((await get(server, ROUTES.map)).status).toBe(404);
    });

    it("answers with the map when it's valid", async () => {
      const { server, mapFolder } = await served();
      await writeFile(path.join(mapFolder, MAP_FILE), serializeMap(homeAndSettings()));
      const response = await get(server, ROUTES.map);
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual(homeAndSettings());
    });

    it("answers 422 with the problem when the map isn't valid", async () => {
      const { server, mapFolder } = await served();
      const broken = { ...homeAndSettings(), links: [{ from: "home", to: "nowhere" }] };
      await writeFile(path.join(mapFolder, MAP_FILE), JSON.stringify(broken));
      const response = await get(server, ROUTES.map);
      expect(response.status).toBe(422);
      expect(await response.text()).toContain("The map file can't be read.");
    });

    it("answers 404 when the map file is a link out of the map folder", async () => {
      const { server, mapFolder, outside } = await served();
      await writeFile(outside, serializeMap(homeAndSettings()));
      await symlink(outside, path.join(mapFolder, MAP_FILE));
      expect((await get(server, ROUTES.map)).status).toBe(404);
    });

    it("answers 422 when the map isn't JSON", async () => {
      const { server, mapFolder } = await served();
      await writeFile(path.join(mapFolder, MAP_FILE), "{ token-in-the-file");
      const response = await get(server, ROUTES.map);
      expect(response.status).toBe(422);
      expect(await response.text()).not.toContain("token-in-the-file");
    });
  });

  describe("the map's files", () => {
    it("serves an image in the map folder", async () => {
      const { server } = await served();
      const response = await get(server, `${ROUTES.mapFiles}${image("a")}`);
      expect(response.headers.get("content-type")).toBe("image/webp");
      expect(Buffer.from(await response.arrayBuffer())).toEqual(PICTURE);
    });

    it.each([
      ["a parent folder", `${ROUTES.mapFiles}../secret.webp`],
      ["an encoded parent folder", `${ROUTES.mapFiles}..%2Fsecret.webp`],
      ["an encoded backslash", `${ROUTES.mapFiles}..%5Csecret.webp`],
      ["an absolute path", `${ROUTES.mapFiles}%2Fetc%2Fhosts`],
      ["a broken escape", `${ROUTES.mapFiles}%E0%A4%A`],
    ])("refuses %s", async (_name, rawPath) => {
      const { server } = await served();
      const response = await rawGet(server, rawPath);
      expect(response.status).toBe(404);
      expect(response.body).not.toContain("secret");
    });

    it("refuses a symbolic link that leads out of the map folder", async () => {
      const { server, mapFolder, outside } = await served();
      await symlink(outside, path.join(mapFolder, "images", "link.webp"));
      expect((await get(server, `${ROUTES.mapFiles}images/link.webp`)).status).toBe(404);
    });

    it("refuses an SVG, which could carry script", async () => {
      const { server, mapFolder } = await served();
      await writeFile(path.join(mapFolder, "images", "drawing.svg"), "<svg onload='alert(1)'/>");
      expect((await get(server, `${ROUTES.mapFiles}images/drawing.svg`)).status).toBe(404);
    });

    it("refuses the map file and anything else that isn't an image", async () => {
      const { server, mapFolder } = await served();
      await writeFile(path.join(mapFolder, MAP_FILE), serializeMap(homeAndSettings()));
      expect((await get(server, `${ROUTES.mapFiles}${MAP_FILE}`)).status).toBe(404);
    });
  });

  describe("live updates", () => {
    it("sends an event when the map file changes", async () => {
      const { server, mapFolder } = await served();
      const response = await get(server, ROUTES.events);
      expect(response.headers.get("content-type")).toBe("text/event-stream");
      const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
      expect((await reader.read()).value).toBe(": open\n\n");
      await writeFile(path.join(mapFolder, MAP_FILE), serializeMap(homeAndSettings()));
      expect((await reader.read()).value).toBe("data: map\n\n");
      await reader.cancel();
    });

    it("stops listening when a page goes away", async () => {
      const { server } = await served();
      const page = new AbortController();
      const response = await fetch(new URL(ROUTES.events, server.url), { signal: page.signal });
      await response.body!.getReader().read();
      expect(listening.size).toBe(1);
      page.abort();
      await vi.waitFor(() => expect(listening.size).toBe(0));
    });

    it("closes with a page still listening", async () => {
      const { server } = await served();
      const response = await get(server, ROUTES.events);
      const reader = response.body!.getReader();
      await reader.read();
      await server.close();
      await expect(reader.read()).rejects.toThrow("terminated");
    });
  });
});

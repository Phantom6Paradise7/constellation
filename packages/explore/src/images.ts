import { createHash } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { RunningApp } from "@codual/constellation-runner";
import sharp from "sharp";

const IMAGES_FOLDER = "images";
const WEBP_QUALITY = 80;

/** Stores a screenshot in the map's folder as WebP named by its SHA-256; returns its path in the map. */
export async function storeImage(png: Uint8Array, mapFolder: string): Promise<string> {
  const webp = await sharp(png).webp({ quality: WEBP_QUALITY }).toBuffer();
  const name = `${createHash("sha256").update(webp).digest("hex")}.webp`;
  await mkdir(path.join(mapFolder, IMAGES_FOLDER), { recursive: true });
  await writeFile(path.join(mapFolder, IMAGES_FOLDER, name), webp);
  return `${IMAGES_FOLDER}/${name}`;
}

/** Screenshots the app and stores the picture in the map's folder; returns its path in the map. */
export async function captureImage(app: Pick<RunningApp, "screenshot">, mapFolder: string): Promise<string> {
  const file = path.join(mapFolder, `capture-${process.pid}.png`);
  try {
    await app.screenshot(file);
    return await storeImage(await readFile(file), mapFolder);
  } finally {
    await rm(file, { force: true });
  }
}

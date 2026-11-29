import sharp from "sharp";
import type { Exploration, ExploredApp } from "./exploration.js";
import { storeImage, takeScreenshot } from "./images.js";

// Pictures are compared shrunk to this size, in gray, so small changes (the clock, a cursor) don't count.
const COMPARE_WIDTH = 18;
const COMPARE_HEIGHT = 39;
/** How far apart two gray levels (0 to 255) are before the pixel counts as different. */
const PIXEL_DIFFERENCE = 24;
/** The share of pixels that must differ for two pictures to show different screens. */
const SHARE_DIFFERENT = 0.05;
/** A picture whose gray levels spread less than this is blank: the app hadn't drawn anything yet. */
const BLANK_SPREAD = 2;

/** What the picture taken at launch shows: nothing drawn yet, the screen the app settled on, or a screen of its own. */
export type LaunchView = "blank" | "first screen" | "own screen";

/**
 * Records the picture taken as the app launched as its launch screen when it shows a screen of its own. When it shows
 * the first screen, the app opened without one, so a launch screen an earlier run recorded is dropped; when it is
 * blank or couldn't be taken, nothing is known and that one stays. Called after the first look.
 */
export async function recordLaunchScreen(exploration: Exploration, app: ExploredApp, mapFolder: string) {
  if (app.launchScreenshot === undefined) return;
  const view = await launchView(app.launchScreenshot, await takeScreenshot(app, mapFolder));
  if (view === "own screen") exploration.recordLaunch(await storeImage(app.launchScreenshot, mapFolder));
  if (view === "first screen") exploration.forgetLaunch();
}

export async function launchView(launch: Uint8Array, settled: Uint8Array): Promise<LaunchView> {
  const { channels } = await sharp(launch).greyscale().stats();
  if ((channels[0]?.stdev ?? 0) < BLANK_SPREAD) return "blank";
  const [before, after] = await Promise.all([shrunk(launch), shrunk(settled)]);
  let different = 0;
  for (const [index, level] of before.entries()) {
    if (Math.abs(level - (after[index] ?? 0)) > PIXEL_DIFFERENCE) different += 1;
  }
  return different / before.length > SHARE_DIFFERENT ? "own screen" : "first screen";
}

const shrunk = (png: Uint8Array) =>
  sharp(png).greyscale().resize(COMPARE_WIDTH, COMPARE_HEIGHT, { fit: "fill" }).raw().toBuffer();

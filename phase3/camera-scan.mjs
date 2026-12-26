import { chromium } from "playwright-core";
import { createRequire } from "node:module";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
const require = createRequire(import.meta.url);

// Feed the actual rendered QR into an isolated virtual camera. Never request a hardware camera.
export async function cameraScan(png, folder, spki, origin) {
  const width = 640,
    height = 480,
    side = 360;
  const y = Buffer.alloc(width * height, 235),
    chroma = Buffer.alloc((width * height) / 2, 128);
  for (let row = 0; row < side; row++)
    for (let col = 0; col < side; col++) {
      const src =
        (Math.floor((row * png.height) / side) * png.width +
          Math.floor((col * png.width) / side)) *
        4;
      y[(row + 60) * width + col + 140] =
        16 + Math.round((219 * png.data[src]) / 255);
    }
  const file = join(folder, "scan.y4m");
  await writeFile(
    file,
    Buffer.concat([
      Buffer.from("YUV4MPEG2 W640 H480 F10:1 Ip A1:1 C420\nFRAME\n"),
      y,
      chroma,
    ]),
  );
  const camera = await chromium.launch({
    channel: "chrome",
    args: [
      ...(spki ? ["--ignore-certificate-errors-spki-list=" + spki] : []),
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
      "--use-file-for-fake-video-capture=" + file,
    ],
  });
  try {
    const context = await camera.newContext({ permissions: ["camera"] }),
      page = await context.newPage();
    await page.goto(origin + "/viewer");
    await page.evaluate(await readFile(require.resolve("jsqr"), "utf8"));
    return await page.evaluate(async () => {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: false,
      });
      try {
        const video = document.createElement("video");
        video.muted = true;
        video.srcObject = stream;
        await video.play();
        const canvas = document.createElement("canvas");
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        for (let i = 0; i < 24; i++) {
          ctx.drawImage(video, 0, 0);
          const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const match = window.jsQR(frame.data, frame.width, frame.height);
          if (match) return match.data;
          await new Promise((r) => setTimeout(r, 100));
        }
        throw Error("No decoded camera frame");
      } finally {
        stream.getTracks().forEach((t) => t.stop());
      }
    });
  } finally {
    await camera.close();
  }
}

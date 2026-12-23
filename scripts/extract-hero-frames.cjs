/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
// One-off: turns the mobile hero film into WebP frames for the canvas scroll-scrub
// (phones show a play button on <video> and seek unevenly). Uses the installed Chrome.
// Frames are the centre 3:4 strip of the film at full source height: on a portrait screen
// the hero is cover-fitted, so only the centre is ever visible.
//
// Headless Chrome doesn't decode a new picture after a seek, so the film is *played*
// (at half speed) and the first frame shown at or after each 1/fps mark is saved.
//
// Needs playwright-core (not a project dependency):
//   NODE_PATH=<dir with playwright-core> node scripts/extract-hero-frames.cjs [fps=10] [quality=0.7]
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright-core");

const [fps = 10, quality = 0.7] = process.argv.slice(2).map(Number);
const root = path.join(__dirname, "..");
const src = path.join(root, "public/media/kc-journey-m.mp4");
const out = path.join(root, "public/media/hero-m");

(async () => {
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({
    executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
    args: ["--autoplay-policy=no-user-gesture-required"],
  });
  const page = await browser.newPage();
  // Same origin as the page, so the canvas isn't tainted.
  await page.route("http://frames.local/**", (r) =>
    r.request().url().endsWith(".mp4")
      ? r.fulfill({ body: fs.readFileSync(src), contentType: "video/mp4" })
      : r.fulfill({ body: "<!doctype html><body></body>", contentType: "text/html" }),
  );
  let bytes = 0;
  await page.exposeFunction("saveFrame", (i, b64) => {
    const file = Buffer.from(b64, "base64");
    bytes += file.length;
    fs.writeFileSync(path.join(out, `f-${String(i).padStart(3, "0")}.webp`), file);
  });
  await page.goto("http://frames.local/");
  const meta = await page.evaluate(
    async ({ fps, quality }) => {
      const v = document.createElement("video");
      v.muted = true; v.playsInline = true; v.preload = "auto"; v.src = "/film.mp4";
      v.style.cssText = "position:fixed;inset:0;width:320px;height:180px";
      document.body.append(v);
      await new Promise((r, j) => { v.onloadeddata = r; v.onerror = () => j(new Error("video failed")); });
      const height = v.videoHeight;
      const width = Math.round((height * 3) / 4);
      const sx = Math.round((v.videoWidth - width) / 2);
      const count = Math.floor(v.duration * fps);
      const c = document.createElement("canvas"); c.width = width; c.height = height;
      const g = c.getContext("2d");
      const encode = async () => {
        const blob = await new Promise((r) => c.toBlob(r, "image/webp", quality));
        const buf = new Uint8Array(await blob.arrayBuffer());
        let s = ""; for (let k = 0; k < buf.length; k += 0x8000) s += String.fromCharCode(...buf.subarray(k, k + 0x8000));
        return btoa(s);
      };
      let next = 0;
      const pending = [];
      await new Promise((resolve) => {
        const onFrame = (_now, m) => {
          // Several marks can pass between two presented frames: each gets this picture.
          if (m.mediaTime + 1e-3 >= next / fps) {
            g.drawImage(v, sx, 0, width, height, 0, 0, width, height);
            const first = next;
            while (next < count && m.mediaTime + 1e-3 >= next / fps) next++;
            const done = next;
            pending.push(encode().then((b64) => Promise.all(Array.from({ length: done - first }, (_, k) => window.saveFrame(first + k, b64)))));
          }
          if (next >= count || v.ended) return resolve();
          v.requestVideoFrameCallback(onFrame);
        };
        v.onended = resolve;
        v.requestVideoFrameCallback(onFrame);
        v.playbackRate = 0.5;
        v.play();
      });
      await Promise.all(pending);
      return { count, saved: next, width, height, duration: v.duration };
    },
    { fps, quality },
  );
  fs.writeFileSync(path.join(out, "frames.json"), JSON.stringify({ count: meta.saved, fps, width: meta.width, height: meta.height }));
  console.log(`film ${meta.duration.toFixed(2)} s: ${meta.saved}/${meta.count} frames at ${meta.width}x${meta.height}, ${(bytes / 1048576).toFixed(1)} MB in public/media/hero-m`);
  await browser.close();
})();

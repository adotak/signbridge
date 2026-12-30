/**
 * Vite build script for the MV3 extension.
 * Produces `apps/extension/dist/` ready to "Load unpacked" in Chrome/Edge.
 * Keeps `content.js` as a self-contained IIFE and lazy-loads `avatar-loader.js` on demand
 * so initial extension JS stays well below the 1.5 MB budget (Section 14).
 */
import { build } from "vite";
import { cp, mkdir, rm, stat, readdir } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const dist = join(root, "dist");

await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });

// 1. Self-contained content script (IIFE so strict CSP pages never block module loads)
await build({
  root,
  configFile: false,
  build: {
    outDir: dist,
    emptyOutDir: false,
    lib: {
      entry: join(root, "src/content/index.ts"),
      name: "SignBridgeContent",
      formats: ["iife"],
      fileName: () => "content.js",
    },
  },
});

// 2. Lazy-loaded 3D avatar chunk + background + offscreen + popup + options
await build({
  root,
  configFile: false,
  build: {
    outDir: dist,
    emptyOutDir: false,
    rollupOptions: {
      input: {
        "avatar-loader": join(root, "src/content/avatar-loader.ts"),
        background: join(root, "src/background/index.ts"),
        offscreen: join(root, "src/offscreen/index.ts"),
        popup: join(root, "src/popup/index.ts"),
        options: join(root, "src/options/index.ts"),
      },
      output: {
        format: "es",
        entryFileNames: "[name].js",
        chunkFileNames: "chunks/[name]-[hash].js",
      },
    },
  },
});

// 3. Copy static manifest and HTML pages
await cp(join(root, "public/manifest.json"), join(dist, "manifest.json"));
await cp(join(root, "src/offscreen/offscreen.html"), join(dist, "offscreen.html"));
await cp(join(root, "src/popup/popup.html"), join(dist, "popup.html"));
await cp(join(root, "src/options/options.html"), join(dist, "options.html"));

// Recorded signs and the signer's 3D model, loaded only when the avatar is shown
const signs = resolve(root, "../../data/signs");
await mkdir(join(dist, "signs"), { recursive: true });
for (const f of ["psl.index.json", "psl.motion.bin"])
  await cp(join(signs, f), join(dist, "signs", f));
await mkdir(join(dist, "avatars"), { recursive: true });
await cp(resolve(root, "../../data/avatar/bilal.glb"), join(dist, "avatars/bilal.glb"));

// 4. Verify initial bundle size budget (< 1.5 MB excluding lazy avatar/Three chunks)
let initialBytes = 0;
for (const f of await readdir(dist)) {
  if (f === "chunks" || f === "avatar-loader.js") continue;
  const s = await stat(join(dist, f));
  if (s.isFile()) initialBytes += s.size;
}
console.log(`Extension initial bundle: ${(initialBytes / 1024).toFixed(1)} KB`);
if (initialBytes > 1.5 * 1024 * 1024) {
  throw new Error(`Initial extension bundle exceeds 1.5 MB: ${initialBytes} bytes`);
}

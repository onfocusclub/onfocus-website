import { build } from "vite";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

const distPublicDir = path.join(rootDir, "dist", "public");
const distServerDir = path.join(rootDir, "dist", "server");
const configFile = path.join(rootDir, "vite.config.ts");

console.log("[build-ssr] Building client bundle...");
await build({
  configFile,
  root: rootDir,
});

console.log("[build-ssr] Building SSR server bundle...");
fs.mkdirSync(distServerDir, { recursive: true });
await build({
  configFile,
  root: rootDir,
  build: {
    ssr: path.join(rootDir, "src", "entry-server.tsx"),
    outDir: distServerDir,
    emptyOutDir: true,
    rollupOptions: {
      output: {
        entryFileNames: "entry-server.js",
      },
    },
  },
});

const clientIndexHtml = path.join(distPublicDir, "index.html");
const serverTemplateHtml = path.join(distServerDir, "template.html");

if (fs.existsSync(clientIndexHtml)) {
  fs.copyFileSync(clientIndexHtml, serverTemplateHtml);
  fs.unlinkSync(clientIndexHtml);
  console.log("[build-ssr] Moved index.html -> dist/server/template.html for SSR routing.");
} else {
  throw new Error("Expected dist/public/index.html after client build, but it was not found.");
}

console.log("[build-ssr] SSR client and server builds completed successfully.");

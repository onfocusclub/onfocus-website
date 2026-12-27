import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isProd = process.argv.includes("--prod") || process.env.NODE_ENV === "production";
const port = Number(process.env.PORT || 5173);
const host = process.env.HOST || "0.0.0.0";

function loadDotEnv() {
  const envPath = path.join(__dirname, ".env");
  if (!fs.existsSync(envPath)) return;
  const raw = fs.readFileSync(envPath, "utf-8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (key && process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

loadDotEnv();

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
};

function safeSerializeState(state) {
  const json = JSON.stringify(state ?? {})
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
  return `<script>window.__REACT_QUERY_STATE__ = ${json};</script>`;
}

function getRequestOrigin(req) {
  const protoHeader = String(req.headers["x-forwarded-proto"] || "http").split(",")[0].trim();
  const hostHeader = String(
    req.headers["x-forwarded-host"] || req.headers.host || `localhost:${port}`
  )
    .split(",")[0]
    .trim();
  return `${protoHeader}://${hostHeader}`;
}

function tryServeStatic(req, res, publicDir) {
  const reqUrl = new URL(req.url || "/", "http://localhost");
  const decodedPath = decodeURIComponent(reqUrl.pathname);

  // Never serve /robots.txt statically if we generate it dynamically, unless no dynamic handler runs
  if (decodedPath === "/" || decodedPath === "/index.html") {
    return false;
  }

  const safePath = path.normalize(decodedPath).replace(/^(\.\.[\/\\])+/, "");
  const filePath = path.join(publicDir, safePath);

  if (!filePath.startsWith(publicDir)) {
    return false;
  }

  if (!fs.existsSync(filePath)) {
    return false;
  }

  const stat = fs.statSync(filePath);
  if (!stat.isFile()) {
    return false;
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || "application/octet-stream";
  const isImmutableAsset = decodedPath.startsWith("/assets/");

  res.writeHead(200, {
    "Content-Type": contentType,
    "Content-Length": stat.size,
    ...(isImmutableAsset
      ? { "Cache-Control": "public, max-age=31536000, immutable" }
      : { "Cache-Control": "public, max-age=3600" }),
  });

  if (req.method === "HEAD") {
    res.end();
  } else {
    fs.createReadStream(filePath).pipe(res);
  }
  return true;
}

async function startServer() {
  let vite = null;
  const distPublicDir = path.join(__dirname, "dist", "public");
  const distTemplatePath = path.join(__dirname, "dist", "server", "template.html");
  const distServerEntry = path.join(__dirname, "dist", "server", "entry-server.js");

  let prodTemplate = "";
  let prodModule = null;

  if (!isProd) {
    const { createServer } = await import("vite");
    vite = await createServer({
      configFile: path.join(__dirname, "vite.config.ts"),
      server: {
        middlewareMode: true,
        host,
        port,
      },
      appType: "custom",
    });
  } else {
    prodTemplate = fs.readFileSync(distTemplatePath, "utf-8");
    prodModule = await import(pathToFileURL(distServerEntry).href);
  }

  const server = http.createServer(async (req, res) => {
    const reqUrl = req.url || "/";
    const parsed = new URL(reqUrl, "http://localhost");
    const origin = getRequestOrigin(req);
    const apiBase = (process.env.VITE_API_URL || process.env.API_URL || "http://localhost:3000").replace(
      /\/+$/,
      ""
    );

    const handleSsr = async () => {
      try {
        const entry = isProd ? prodModule : await vite.ssrLoadModule("/src/entry-server.tsx");

        if (parsed.pathname === "/favicon.ico") {
          const logoPath = path.join(__dirname, "public", "logo.png");
          if (fs.existsSync(logoPath)) {
            const buf = fs.readFileSync(logoPath);
            res.writeHead(200, {
              "Content-Type": "image/png",
              "Content-Length": buf.length,
              "Cache-Control": "public, max-age=86400",
            });
            res.end(buf);
            return;
          }
        }

        if (parsed.pathname === "/robots.txt") {
          const robotsTxt = [
            "User-agent: *",
            "Allow: /",
            "Disallow: /admin",
            "Disallow: /dashboard",
            "Disallow: /bookings",
            "Disallow: /my-bookings",
            "",
            `Sitemap: ${origin}/sitemap.xml`,
          ].join("\n");
          res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
          res.end(robotsTxt);
          return;
        }

        if (parsed.pathname === "/sitemap.xml") {
          const xml = await entry.buildSitemapXml({ apiBase, origin });
          res.writeHead(200, {
            "Content-Type": "application/xml; charset=utf-8",
            "Cache-Control": "public, max-age=300",
          });
          res.end(xml);
          return;
        }

        if (isProd && tryServeStatic(req, res, distPublicDir)) {
          return;
        }

        let template = isProd
          ? prodTemplate
          : await vite.transformIndexHtml(
              reqUrl,
              fs.readFileSync(path.join(__dirname, "index.html"), "utf-8")
            );

        const { html, headTags, dehydratedState, statusCode } = await entry.render(reqUrl, {
          apiBase,
          origin,
        });

        const finalHtml = template
          .replace("<!--app-head-->", headTags)
          .replace("<!--app-html-->", html)
          .replace("<!--app-state-->", safeSerializeState(dehydratedState));

        res.writeHead(statusCode || 200, {
          "Content-Type": "text/html; charset=utf-8",
          ...(statusCode === 200
            ? { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" }
            : { "Cache-Control": "no-store" }),
        });
        res.end(req.method === "HEAD" ? undefined : finalHtml);
      } catch (err) {
        if (vite && err instanceof Error) {
          vite.ssrFixStacktrace(err);
        }
        console.error("[SSR Server Error]", err);
        res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
        res.end(isProd ? "Internal Server Error" : String(err?.stack || err));
      }
    };

    if (vite) {
      vite.middlewares(req, res, handleSsr);
    } else {
      await handleSsr();
    }
  });

  server.listen(port, host, () => {
    console.log(`[onfocus SSR] ${isProd ? "Production" : "Dev"} server running on http://localhost:${port}`);
  });
}

startServer();

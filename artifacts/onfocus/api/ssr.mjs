import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const templatePath = path.join(rootDir, "dist", "server", "template.html");
const serverEntryPath = path.join(rootDir, "dist", "server", "entry-server.js");

let cachedTemplate = null;
let cachedEntry = null;

function safeSerializeState(state) {
  const json = JSON.stringify(state ?? {})
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
  return `<script>window.__REACT_QUERY_STATE__ = ${json};</script>`;
}

function getOrigin(req) {
  const proto = String(req.headers["x-forwarded-proto"] || "https").split(",")[0].trim();
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "onfocus.club")
    .split(",")[0]
    .trim();
  return `${proto}://${host}`;
}

export default async function handler(req, res) {
  try {
    if (!cachedTemplate) {
      cachedTemplate = fs.readFileSync(templatePath, "utf-8");
    }
    if (!cachedEntry) {
      cachedEntry = await import(pathToFileURL(serverEntryPath).href);
    }

    const reqUrl = req.url || "/";
    const parsed = new URL(reqUrl, "http://localhost");
    const origin = getOrigin(req);
    const apiBase = (process.env.VITE_API_URL || process.env.API_URL || "http://localhost:3000").replace(
      /\/+$/,
      ""
    );

    if (parsed.pathname === "/favicon.ico") {
      res.writeHead(307, { Location: "/logo.png" });
      res.end();
      return;
    }

    if (parsed.pathname === "/robots.txt") {
      res.setHeader("Content-Type", "text/plain; charset=utf-8");
      res.status(200).send(
        [
          "User-agent: *",
          "Allow: /",
          "Disallow: /admin",
          "Disallow: /dashboard",
          "Disallow: /bookings",
          "Disallow: /my-bookings",
          "",
          `Sitemap: ${origin}/sitemap.xml`,
        ].join("\n")
      );
      return;
    }

    if (parsed.pathname === "/sitemap.xml") {
      const xml = await cachedEntry.buildSitemapXml({ apiBase, origin });
      res.setHeader("Content-Type", "application/xml; charset=utf-8");
      res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=600");
      res.status(200).send(xml);
      return;
    }

    const { html, headTags, dehydratedState, statusCode } = await cachedEntry.render(reqUrl, {
      apiBase,
      origin,
    });

    const finalHtml = cachedTemplate
      .replace("<!--app-head-->", headTags)
      .replace("<!--app-html-->", html)
      .replace("<!--app-state-->", safeSerializeState(dehydratedState));

    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader(
      "Cache-Control",
      statusCode === 200 ? "public, s-maxage=60, stale-while-revalidate=300" : "no-store"
    );
    res.status(statusCode || 200).send(finalHtml);
  } catch (err) {
    console.error("[Vercel SSR Error]", err);
    res.status(500).send("Internal Server Error");
  }
}

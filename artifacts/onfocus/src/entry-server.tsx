import { renderToString } from "react-dom/server";
import { dehydrate, type DehydratedState } from "@tanstack/react-query";
import {
  setBaseUrl,
  getPlatformStats,
  getGetPlatformStatsQueryKey,
  getFeaturedListings,
  getGetFeaturedListingsQueryKey,
  listListings,
  getListListingsQueryKey,
  getListing,
  getGetListingQueryKey,
  listCategories,
  getListCategoriesQueryKey,
} from "@workspace/api-client-react";
import App, { createQueryClient } from "./App";
import { getApiBase } from "@/lib/api";
import { getEventById, type EventItem } from "@/lib/eventsData";
import { fetchEventCategoriesList, fetchLiveEventsList } from "@/components/EventsSection";
import { fetchEventByIdForQuery, fetchEventTermsForQuery } from "@/pages/EventDetails";
import { buildPageSeo, renderSeoHeadTags } from "@/lib/seo";

export interface SsrRenderResult {
  html: string;
  headTags: string;
  dehydratedState: DehydratedState;
  statusCode: number;
}

const KNOWN_EXACT_ROUTES = new Set([
  "/",
  "/artists",
  "/vendors",
  "/venues",
  "/explore",
  "/about",
  "/contact",
  "/join",
  "/bookings",
  "/my-bookings",
  "/dashboard",
  "/admin",
]);

function isKnownRoute(pathname: string): boolean {
  if (KNOWN_EXACT_ROUTES.has(pathname)) return true;
  if (/^\/join\/edit\/[^/]+$/.test(pathname)) return true;
  if (/^\/listing\/[^/]+(\/edit)?$/.test(pathname)) return true;
  if (/^\/events?\/[^/]+$/.test(pathname)) return true;
  return false;
}

async function withTimeout<T>(
  promise: Promise<T>,
  ms = 7000
): Promise<{ timedOut: boolean; error: boolean; value: T | null }> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const result = await Promise.race([
      promise.then((value) => ({ timedOut: false, error: false, value })),
      new Promise<{ timedOut: boolean; error: boolean; value: null }>((resolve) => {
        timer = setTimeout(() => resolve({ timedOut: true, error: false, value: null }), ms);
      }),
    ]);
    return result;
  } catch {
    return { timedOut: false, error: true, value: null };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function render(
  url: string,
  options?: { apiBase?: string; origin?: string }
): Promise<SsrRenderResult> {
  const origin = (options?.origin || "https://onfocus.club").replace(/\/+$/, "");
  const resolvedApiBase = (options?.apiBase || getApiBase()).replace(/\/+$/, "");

  // Ensure both @workspace/api-client-react and getApiBase() target the live API server
  setBaseUrl(resolvedApiBase);
  if (typeof process !== "undefined" && process.env && !process.env.VITE_API_URL) {
    process.env.VITE_API_URL = resolvedApiBase;
  }

  const parsedUrl = new URL(url.startsWith("http") ? url : `http://localhost${url.startsWith("/") ? url : `/${url}`}`);
  const pathname = parsedUrl.pathname === "/" ? "/" : parsedUrl.pathname.replace(/\/+$/, "");
  const search = parsedUrl.search ? parsedUrl.search.slice(1) : "";

  const queryClient = createQueryClient();
  let statusCode = isKnownRoute(pathname) ? 200 : 404;
  let seoEvent: EventItem | null = null;
  let seoListing: any = null;

  // Route-aware data prefetching for full HTML + dynamic SEO tags
  if (pathname === "/") {
    await withTimeout(
      Promise.allSettled([
        queryClient.prefetchQuery({
          queryKey: getGetPlatformStatsQueryKey(),
          queryFn: () => getPlatformStats(),
        }),
        queryClient.prefetchQuery({
          queryKey: getGetFeaturedListingsQueryKey(),
          queryFn: () => getFeaturedListings(),
        }),
        queryClient.prefetchQuery({
          queryKey: getListListingsQueryKey({ type: "artist", limit: 6 }),
          queryFn: () => listListings({ type: "artist", limit: 6 }),
        }),
        queryClient.prefetchQuery({
          queryKey: ["event-categories"],
          queryFn: () => fetchEventCategoriesList(),
        }),
        queryClient.prefetchQuery({
          queryKey: ["events", "list", 50],
          queryFn: () => fetchLiveEventsList(50),
        }),
      ]),
      6000
    );
  } else if (pathname === "/artists" || pathname === "/vendors" || pathname === "/venues") {
    const listingType =
      pathname === "/vendors" ? "vendor" : pathname === "/venues" ? "venue" : "artist";
    const listParams = {
      type: listingType as "artist" | "vendor" | "venue",
      search: undefined,
      category: undefined,
      limit: 100,
    };
    await withTimeout(
      queryClient.prefetchQuery({
        queryKey: getListListingsQueryKey(listParams),
        queryFn: () => listListings(listParams),
      }),
      6000
    );
  } else if (pathname === "/explore") {
    await withTimeout(
      queryClient.prefetchQuery({
        queryKey: getListCategoriesQueryKey(),
        queryFn: () => listCategories(),
      }),
      6000
    );
  } else if (/^\/events?\/([^/]+)$/.test(pathname)) {
    const match = pathname.match(/^\/events?\/([^/]+)$/);
    const eventIdParam = match ? decodeURIComponent(match[1]) : "";
    if (eventIdParam) {
      const [eventResult] = await Promise.all([
        withTimeout(
          queryClient.fetchQuery({
            queryKey: ["event", eventIdParam],
            queryFn: () => fetchEventByIdForQuery(eventIdParam),
          }),
          7000
        ),
        withTimeout(
          queryClient.prefetchQuery({
            queryKey: ["event-terms", eventIdParam],
            queryFn: () => fetchEventTermsForQuery(eventIdParam),
          }),
          4000
        ),
      ]);

      const staticMatch = getEventById(eventIdParam) ?? null;
      seoEvent = eventResult.value ?? staticMatch;

      // Only mark 404 when the API cleanly confirmed the event does not exist (value === null without error/timeout)
      if (!seoEvent && !eventResult.timedOut && !eventResult.error) {
        statusCode = 404;
      }
    }
  } else if (/^\/listing\/([^/]+)$/.test(pathname)) {
    const match = pathname.match(/^\/listing\/([^/]+)$/);
    const listingId = match ? Number(match[1]) : NaN;
    if (Number.isInteger(listingId) && listingId > 0) {
      const listingResult = await withTimeout(
        queryClient.fetchQuery({
          queryKey: getGetListingQueryKey(listingId),
          queryFn: () => getListing(listingId),
        }),
        7000
      );
      seoListing = listingResult.value ?? null;
      if (!seoListing && !listingResult.timedOut && !listingResult.error) {
        statusCode = 404;
      }
    } else {
      statusCode = 404;
    }
  }

  const seo = buildPageSeo({
    pathname,
    search,
    origin,
    event: seoEvent,
    listing: seoListing,
    statusCode,
  });

  const headTags = renderSeoHeadTags(seo);
  const dehydratedState = dehydrate(queryClient);

  const html = renderToString(
    <App
      client={queryClient}
      dehydratedState={dehydratedState}
      ssrPath={pathname}
      ssrSearch={search}
    />
  );

  return {
    html,
    headTags,
    dehydratedState,
    statusCode,
  };
}

function escapeXml(str: string): string {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export async function buildSitemapXml(options?: {
  apiBase?: string;
  origin?: string;
}): Promise<string> {
  const origin = (options?.origin || "https://onfocus.club").replace(/\/+$/, "");
  const apiBase = (options?.apiBase || getApiBase()).replace(/\/+$/, "");

  const urls: Array<{ loc: string; priority: string; changefreq: string; lastmod?: string }> = [
    { loc: `${origin}/`, priority: "1.0", changefreq: "daily" },
    { loc: `${origin}/artists`, priority: "0.9", changefreq: "daily" },
    { loc: `${origin}/vendors`, priority: "0.8", changefreq: "daily" },
    { loc: `${origin}/venues`, priority: "0.8", changefreq: "daily" },
    { loc: `${origin}/explore`, priority: "0.8", changefreq: "weekly" },
    { loc: `${origin}/about`, priority: "0.6", changefreq: "monthly" },
    { loc: `${origin}/contact`, priority: "0.6", changefreq: "monthly" },
    { loc: `${origin}/join`, priority: "0.7", changefreq: "monthly" },
  ];

  const [eventsWrap, listingsWrap] = await Promise.all([
    withTimeout(fetch(`${apiBase}/api/events?limit=200`).then((r) => (r.ok ? r.json() : null)), 5000),
    withTimeout(fetch(`${apiBase}/api/listings?limit=500`).then((r) => (r.ok ? r.json() : null)), 5000),
  ]);
  const eventsRes = eventsWrap.value;
  const listingsRes = listingsWrap.value;

  const eventsList = Array.isArray(eventsRes?.events)
    ? eventsRes.events
    : Array.isArray(eventsRes)
      ? eventsRes
      : [];
  for (const ev of eventsList) {
    const slugOrId = ev?.slug || ev?.id;
    if (!slugOrId) continue;
    urls.push({
      loc: `${origin}/event/${encodeURIComponent(String(slugOrId))}`,
      priority: "0.9",
      changefreq: "daily",
      ...(ev.updatedAt ? { lastmod: new Date(ev.updatedAt).toISOString().split("T")[0] } : {}),
    });
  }

  const listings = Array.isArray(listingsRes?.listings) ? listingsRes.listings : [];
  for (const item of listings) {
    if (!item?.id) continue;
    urls.push({
      loc: `${origin}/listing/${item.id}`,
      priority: "0.7",
      changefreq: "weekly",
    });
  }

  const body = urls
    .map(
      (u) =>
        `  <url>\n    <loc>${escapeXml(u.loc)}</loc>\n    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>${u.lastmod ? `\n    <lastmod>${u.lastmod}</lastmod>` : ""}\n  </url>`
    )
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>`;
}

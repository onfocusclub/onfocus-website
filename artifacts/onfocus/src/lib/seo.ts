import type { EventItem } from "./eventsData";

export interface SeoMetadata {
  title: string;
  description: string;
  canonical: string;
  ogType: "website" | "article" | "profile" | "event";
  ogImage: string;
  robots: string;
  jsonLd?: Array<Record<string, unknown>>;
}

interface ListingLike {
  id: number;
  type?: string;
  name: string;
  category?: string | null;
  city?: string | null;
  bio?: string | null;
  rating?: number | null;
  reviewCount?: number | null;
  coverImage?: string | null;
  profileImage?: string | null;
  priceRange?: string | null;
  tags?: string[] | null;
}

const DEFAULT_ORIGIN = "https://onfocus.club";
const DEFAULT_OG_IMAGE = "/opengraph.jpg";

function cleanText(text: unknown, maxLen = 160): string {
  const cleaned = String(text || "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "";
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen - 1).trimEnd()}…`;
}

function resolveAbsoluteUrl(urlOrPath: string | null | undefined, origin: string): string {
  const cleanOrigin = origin.replace(/\/+$/, "");
  const val = String(urlOrPath || "").trim();
  if (!val) return `${cleanOrigin}${DEFAULT_OG_IMAGE}`;
  if (/^https?:\/\//i.test(val)) return val;
  return `${cleanOrigin}${val.startsWith("/") ? val : `/${val}`}`;
}

export function escapeHtmlAttr(value: string): string {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function escapeHtmlText(value: string): string {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function safeJsonForScript(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}

export function buildPageSeo({
  pathname,
  search = "",
  origin = DEFAULT_ORIGIN,
  event = null,
  listing = null,
  statusCode = 200,
}: {
  pathname: string;
  search?: string;
  origin?: string;
  event?: EventItem | null;
  listing?: ListingLike | null;
  statusCode?: number;
}): SeoMetadata {
  const cleanOrigin = origin.replace(/\/+$/, "");
  const path = pathname === "/" ? "/" : pathname.replace(/\/+$/, "");
  const queryParams = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const canonical = `${cleanOrigin}${path === "/" ? "" : path}`;

  // Non-indexable private / edit / error routes
  if (
    statusCode === 404 ||
    path === "/admin" ||
    path === "/dashboard" ||
    path === "/bookings" ||
    path === "/my-bookings" ||
    path.endsWith("/edit")
  ) {
    const title =
      statusCode === 404
        ? "Page Not Found | OnFocus"
        : path === "/admin"
          ? "Admin Panel | OnFocus"
          : path === "/bookings" || path === "/my-bookings"
            ? "My Bookings | OnFocus"
            : "Dashboard | OnFocus";
    return {
      title,
      description: "OnFocus live events, artist discovery, and event ticketing platform.",
      canonical,
      ogType: "website",
      ogImage: resolveAbsoluteUrl(DEFAULT_OG_IMAGE, cleanOrigin),
      robots: "noindex, nofollow",
    };
  }

  // Event Detail Page (/event/:id or /events/:id)
  if (path.startsWith("/event/") || path.startsWith("/events/")) {
    if (!event) {
      if (statusCode === 404) {
        return {
          title: "Event Not Found | OnFocus",
          description: "The event you are looking for is unavailable or has ended on OnFocus.",
          canonical,
          ogType: "website",
          ogImage: resolveAbsoluteUrl(DEFAULT_OG_IMAGE, cleanOrigin),
          robots: "noindex, nofollow",
        };
      }
      return {
        title: "Live Event | OnFocus",
        description: "Discover and book Performer & Audience passes for curated live events on OnFocus.",
        canonical,
        ogType: "website",
        ogImage: resolveAbsoluteUrl(DEFAULT_OG_IMAGE, cleanOrigin),
        robots: "index, follow",
      };
    }

    const displayDate = event.displayDate || event.date || "";
    const locationPart = [event.venue, event.city].filter(Boolean).join(", ");
    const fallbackDesc = `${event.title}${displayDate ? ` on ${displayDate}` : ""}${locationPart ? ` at ${locationPart}` : ""}. Book Performer & Audience tickets on OnFocus.`;
    const description = cleanText(event.subtitle || event.about || fallbackDesc, 160) || fallbackDesc;
    const ogImage = resolveAbsoluteUrl(event.bannerImage || event.image || DEFAULT_OG_IMAGE, cleanOrigin);

    const offers: Array<Record<string, unknown>> = [];
    if (typeof event.performerPrice === "number") {
      offers.push({
        "@type": "Offer",
        name: "Performer Pass",
        price: event.performerPrice,
        priceCurrency: "INR",
        availability: "https://schema.org/InStock",
        url: canonical,
      });
    }
    if (typeof event.audiencePrice === "number") {
      offers.push({
        "@type": "Offer",
        name: "Audience Ticket",
        price: event.audiencePrice,
        priceCurrency: "INR",
        availability: "https://schema.org/InStock",
        url: canonical,
      });
    }

    const eventSchema: Record<string, unknown> = {
      "@context": "https://schema.org",
      "@type": "Event",
      name: event.title,
      description,
      image: [ogImage],
      url: canonical,
      eventStatus: "https://schema.org/EventScheduled",
      eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
      ...(event.date && !String(event.displayDate || "").toLowerCase().includes("announced")
        ? { startDate: event.date }
        : {}),
      location: {
        "@type": "Place",
        name: event.venue || "Event Venue",
        address: {
          "@type": "PostalAddress",
          streetAddress: event.address || event.venue || "",
          addressLocality: event.city || "",
          addressCountry: "IN",
        },
      },
      organizer: {
        "@type": "Organization",
        name: "OnFocus",
        url: cleanOrigin,
      },
      ...(offers.length > 0 ? { offers } : {}),
      ...(Array.isArray(event.artistLineupDetails) && event.artistLineupDetails.length > 0
        ? {
            performer: event.artistLineupDetails.map((a) => ({
              "@type": "Person",
              name: a.name,
            })),
          }
        : {}),
    };

    return {
      title: `${event.title} — ${event.city} | OnFocus Events`,
      description,
      canonical,
      ogType: "event",
      ogImage,
      robots: "index, follow",
      jsonLd: [eventSchema],
    };
  }

  // Listing Profile Page (/listing/:id)
  if (path.startsWith("/listing/")) {
    if (!listing) {
      return {
        title: "Profile Not Found | OnFocus",
        description: "Explore verified artists, vendors, and venues across India on OnFocus.",
        canonical,
        ogType: "website",
        ogImage: resolveAbsoluteUrl(DEFAULT_OG_IMAGE, cleanOrigin),
        robots: "noindex, nofollow",
      };
    }

    const roleLabel = listing.category || (listing.type === "venue" ? "Event Venue" : listing.type === "vendor" ? "Event Vendor" : "Live Artist");
    const cityLabel = listing.city ? ` in ${listing.city}` : "";
    const description =
      cleanText(
        listing.bio || `Book ${listing.name}, verified ${roleLabel}${cityLabel} on OnFocus.`,
        160
      ) || `Book ${listing.name} on OnFocus.`;
    const ogImage = resolveAbsoluteUrl(listing.coverImage || listing.profileImage || DEFAULT_OG_IMAGE, cleanOrigin);

    const schemaType =
      listing.type === "venue" || listing.type === "vendor" ? "LocalBusiness" : "Person";
    const listingSchema: Record<string, unknown> = {
      "@context": "https://schema.org",
      "@type": schemaType,
      name: listing.name,
      description,
      image: ogImage,
      url: canonical,
      ...(listing.city ? { address: { "@type": "PostalAddress", addressLocality: listing.city, addressCountry: "IN" } } : {}),
      ...(listing.rating && listing.reviewCount
        ? {
            aggregateRating: {
              "@type": "AggregateRating",
              ratingValue: listing.rating,
              reviewCount: listing.reviewCount,
            },
          }
        : {}),
    };

    return {
      title: `${listing.name} — ${roleLabel}${cityLabel} | OnFocus`,
      description,
      canonical,
      ogType: schemaType === "Person" ? "profile" : "website",
      ogImage,
      robots: "index, follow",
      jsonLd: [listingSchema],
    };
  }

  // Category / Directory / Static SEO routes
  const catParam = queryParams.get("category");
  const cityParam = queryParams.get("city");
  const filterSuffix = [catParam, cityParam ? `in ${cityParam}` : ""].filter(Boolean).join(" ");

  if (path === "/artists") {
    return {
      title: filterSuffix
        ? `Book Verified ${filterSuffix} | OnFocus Artists`
        : "Book Verified Artists, Singers, DJs & Live Performers | OnFocus",
      description:
        "Discover and book verified singers, DJs, live bands, anchors, dancers, and acoustic performers across India on OnFocus.",
      canonical,
      ogType: "website",
      ogImage: resolveAbsoluteUrl(DEFAULT_OG_IMAGE, cleanOrigin),
      robots: "index, follow",
    };
  }

  if (path === "/vendors") {
    return {
      title: filterSuffix
        ? `Book Event ${filterSuffix} | OnFocus Vendors`
        : "Book Event Vendors, Photographers, Decor & Catering | OnFocus",
      description:
        "Find trusted event production teams, wedding and concert photographers, decor artists, makeup artists, and caterers on OnFocus.",
      canonical,
      ogType: "website",
      ogImage: resolveAbsoluteUrl(DEFAULT_OG_IMAGE, cleanOrigin),
      robots: "index, follow",
    };
  }

  if (path === "/venues") {
    return {
      title: filterSuffix
        ? `Book ${filterSuffix} | OnFocus Venues`
        : "Book Banquet Halls, Rooftops, Clubs & Event Venues | OnFocus",
      description:
        "Explore and book curated banquet halls, rooftop lounges, open lawns, and live performance venues across India on OnFocus.",
      canonical,
      ogType: "website",
      ogImage: resolveAbsoluteUrl(DEFAULT_OG_IMAGE, cleanOrigin),
      robots: "index, follow",
    };
  }

  if (path === "/explore") {
    return {
      title: "Explore Event Talent, Venues & Live Shows | OnFocus",
      description:
        "Browse every category of artists, event vendors, venues, and upcoming live shows on OnFocus.",
      canonical,
      ogType: "website",
      ogImage: resolveAbsoluteUrl(DEFAULT_OG_IMAGE, cleanOrigin),
      robots: "index, follow",
    };
  }

  if (path === "/about") {
    return {
      title: "About OnFocus — India's Live Events & Talent Ecosystem",
      description:
        "Learn about OnFocus, our mission to connect live performers, creators, event venues, and audiences through curated experiences.",
      canonical,
      ogType: "website",
      ogImage: resolveAbsoluteUrl(DEFAULT_OG_IMAGE, cleanOrigin),
      robots: "index, follow",
    };
  }

  if (path === "/contact") {
    return {
      title: "Contact OnFocus — Event Bookings & Partnership Support",
      description:
        "Get in touch with the OnFocus team for live event partnerships, artist bookings, ticket support, and collaborations.",
      canonical,
      ogType: "website",
      ogImage: resolveAbsoluteUrl(DEFAULT_OG_IMAGE, cleanOrigin),
      robots: "index, follow",
    };
  }

  if (path === "/join") {
    return {
      title: "Become a Partner on OnFocus — List Your Talent, Service or Venue",
      description:
        "Join OnFocus as a verified artist, event vendor, or venue partner to reach live event organizers and audiences across India.",
      canonical,
      ogType: "website",
      ogImage: resolveAbsoluteUrl(DEFAULT_OG_IMAGE, cleanOrigin),
      robots: "index, follow",
    };
  }

  // Default: Home (/)
  const homeOrgSchema = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "OnFocus",
    url: cleanOrigin,
    logo: resolveAbsoluteUrl("/logo.png", cleanOrigin),
  };

  const homeWebsiteSchema = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "OnFocus",
    url: cleanOrigin,
    potentialAction: {
      "@type": "SearchAction",
      target: `${cleanOrigin}/explore?query={search_term_string}`,
      "query-input": "required name=search_term_string",
    },
  };

  return {
    title: "OnFocus — Book Verified Artists, Vendors, Venues & Live Events",
    description:
      "Discover and book verified singers, DJs, live performers, event vendors, venues, and live cultural events across India on OnFocus.",
    canonical: cleanOrigin,
    ogType: "website",
    ogImage: resolveAbsoluteUrl(DEFAULT_OG_IMAGE, cleanOrigin),
    robots: "index, follow",
    jsonLd: [homeOrgSchema, homeWebsiteSchema],
  };
}

export function renderSeoHeadTags(seo: SeoMetadata): string {
  const lines = [
    `<title>${escapeHtmlText(seo.title)}</title>`,
    `<meta name="description" content="${escapeHtmlAttr(seo.description)}" />`,
    `<meta name="robots" content="${escapeHtmlAttr(seo.robots)}" />`,
    `<link rel="canonical" href="${escapeHtmlAttr(seo.canonical)}" />`,
    `<meta property="og:site_name" content="OnFocus" />`,
    `<meta property="og:title" content="${escapeHtmlAttr(seo.title)}" />`,
    `<meta property="og:description" content="${escapeHtmlAttr(seo.description)}" />`,
    `<meta property="og:type" content="${escapeHtmlAttr(seo.ogType)}" />`,
    `<meta property="og:url" content="${escapeHtmlAttr(seo.canonical)}" />`,
    `<meta property="og:image" content="${escapeHtmlAttr(seo.ogImage)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeHtmlAttr(seo.title)}" />`,
    `<meta name="twitter:description" content="${escapeHtmlAttr(seo.description)}" />`,
    `<meta name="twitter:image" content="${escapeHtmlAttr(seo.ogImage)}" />`,
  ];

  if (Array.isArray(seo.jsonLd)) {
    for (const schema of seo.jsonLd) {
      lines.push(`<script type="application/ld+json">${safeJsonForScript(schema)}</script>`);
    }
  }

  return lines.join("\n    ");
}

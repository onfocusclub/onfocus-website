import { useEffect, useState } from "react";
import { Switch, Route, Router as WouterRouter, useLocation, useSearch } from "wouter";
import {
  QueryClient,
  QueryClientProvider,
  HydrationBoundary,
  useQueryClient,
  type DehydratedState,
} from "@tanstack/react-query";
import { getGetListingQueryKey } from "@workspace/api-client-react";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/not-found";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { AuthProvider } from "@/context/AuthContext";
import { AuthModal } from "@/components/AuthModal";
import { EditListing } from "@/pages/EditListing";
import { buildPageSeo } from "@/lib/seo";
import type { EventItem } from "@/lib/eventsData";

// Pages
import { Home } from "@/pages/Home";
import { Artists } from "@/pages/Artists";
import { Vendors } from "@/pages/Vendors";
import { Venues } from "@/pages/Venues";
import { Explore } from "@/pages/Explore";
import { About } from "@/pages/About";
import { Contact } from "@/pages/Contact";
import { Join } from "@/pages/Join";
import { ListingProfile } from "@/pages/ListingProfile";
import { Dashboard } from "@/pages/Dashboard";
import AdminPanel from "@/pages/AdminPanel";
import { EventDetails } from "@/pages/EventDetails";
import { MyBookings } from "@/pages/MyBookings";

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        refetchOnWindowFocus: false,
      },
    },
  });
}

function ClientSeoUpdater() {
  const [location] = useLocation();
  const search = useSearch();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (typeof document === "undefined" || typeof window === "undefined") return;

    let eventData: EventItem | null = null;
    let listingData: any = null;

    if (location.startsWith("/event/") || location.startsWith("/events/")) {
      const idOrSlug = location.split("/")[2];
      if (idOrSlug) {
        eventData = queryClient.getQueryData<EventItem | null>(["event", idOrSlug]) ?? null;
      }
    } else if (location.startsWith("/listing/")) {
      const idNum = Number(location.split("/")[2]);
      if (Number.isFinite(idNum) && idNum > 0) {
        listingData = queryClient.getQueryData(getGetListingQueryKey(idNum)) ?? null;
      }
    }

    const seo = buildPageSeo({
      pathname: location,
      search,
      origin: window.location.origin,
      event: eventData,
      listing: listingData,
    });

    document.title = seo.title;
    const descMeta = document.querySelector('meta[name="description"]');
    if (descMeta) descMeta.setAttribute("content", seo.description);
    const robotsMeta = document.querySelector('meta[name="robots"]');
    if (robotsMeta) robotsMeta.setAttribute("content", seo.robots);
  }, [location, search, queryClient]);

  return null;
}

function Router() {
  const [location] = useLocation();
  const isAdmin = location === "/admin";

  return (
    <div className="flex min-h-[100dvh] flex-col">
      <ClientSeoUpdater />
      {!isAdmin && <Navbar />}
      <main className="flex-1">
        <Switch>
          <Route path="/" component={Home} />
          <Route path="/artists" component={Artists} />
          <Route path="/vendors" component={Vendors} />
          <Route path="/venues" component={Venues} />
          <Route path="/explore" component={Explore} />
          <Route path="/about" component={About} />
          <Route path="/contact" component={Contact} />
          <Route path="/join" component={Join} />
          <Route path="/join/edit/:id" component={Join} />
          <Route path="/listing/:id" component={ListingProfile} />
          <Route path="/listing/:id/edit" component={EditListing} />
          <Route path="/event/:id" component={EventDetails} />
          <Route path="/events/:id" component={EventDetails} />
          <Route path="/bookings" component={MyBookings} />
          <Route path="/my-bookings" component={MyBookings} />
          <Route path="/dashboard" component={Dashboard} />
          <Route path="/admin" component={AdminPanel} />
          <Route component={NotFound} />
        </Switch>
      </main>
      {!isAdmin && <Footer />}
      <AuthModal />
    </div>
  );
}

export interface AppProps {
  client?: QueryClient;
  dehydratedState?: DehydratedState;
  ssrPath?: string;
  ssrSearch?: string;
}

function App({ client, dehydratedState, ssrPath, ssrSearch }: AppProps = {}) {
  const [queryClient] = useState(() => client ?? createQueryClient());
  const base = import.meta.env.BASE_URL?.replace(/\/$/, "") || "";

  return (
    <QueryClientProvider client={queryClient}>
      <HydrationBoundary state={dehydratedState}>
        <TooltipProvider>
          <AuthProvider>
            <WouterRouter
              base={base}
              {...(ssrPath !== undefined
                ? { ssrPath, ssrSearch: ssrSearch ?? "" }
                : {})}
            >
              <Router />
            </WouterRouter>
          </AuthProvider>
          <Toaster />
        </TooltipProvider>
      </HydrationBoundary>
    </QueryClientProvider>
  );
}

export default App;

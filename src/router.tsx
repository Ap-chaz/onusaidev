import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";

export const getRouter = () => {
  // One client per request: a module-level QueryClient leaks cached data between SSR requests.
  const queryClient = new QueryClient();

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: false,
    // Lets Query own freshness; set caching defaults on the QueryClient, not the router.
    defaultPreloadStaleTime: 0,
  });

  if (typeof window !== "undefined") {
    window.history.scrollRestoration = "manual";
    const positions = new Map<string, number>();
    let isPopState = false;

    window.addEventListener("popstate", () => {
      isPopState = true;
    });

    const getKey = (loc: { state: { __TSR_key?: string }; href: string }) =>
      loc.state.__TSR_key || loc.href;

    router.subscribe("onBeforeLoad", (event) => {
      if (event.fromLocation) {
        positions.set(getKey(event.fromLocation), window.scrollY);
      }
    });

    router.subscribe("onRendered", (event) => {
      const pop = isPopState;
      isPopState = false;
      const toKey = getKey(event.toLocation);

      if (pop) {
        const saved = positions.get(toKey);
        if (saved !== undefined) {
          window.scrollTo({ top: saved, left: 0, behavior: "instant" });
          requestAnimationFrame(() => {
            if (Math.abs(window.scrollY - saved) > 2) {
              window.scrollTo({ top: saved, left: 0, behavior: "instant" });
            }
          });
        }
        return;
      }

      if (event.fromLocation && event.fromLocation.pathname === event.toLocation.pathname) {
        return;
      }

      if (event.toLocation.hash) {
        document.getElementById(event.toLocation.hash)?.scrollIntoView();
        return;
      }

      window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    });
  }

  return router;
};

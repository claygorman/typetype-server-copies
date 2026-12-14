import { useSyncExternalStore } from "react";

import { BASE } from "./api";

// A few pages only, so a tiny router: the path after /server-copies plus its query string, kept in the URL so
// Back and reload work.

const subscribe = (onChange: () => void) => {
  window.addEventListener("popstate", onChange);

  return () => window.removeEventListener("popstate", onChange);
};

const snapshot = () => window.location.pathname + window.location.search;

export const useLocation = () => {
  const href = useSyncExternalStore(subscribe, snapshot);
  const url = new URL(href, window.location.origin);
  const path = url.pathname.startsWith(BASE)
    ? url.pathname.slice(BASE.length) || "/"
    : "/";

  return { path: path.replace(/\/+$/, "") || "/", query: url.searchParams };
};

export const navigate = (to: string, { replace = false } = {}) => {
  const href = `${BASE}${to}`;

  if (replace) window.history.replaceState(null, "", href);
  else window.history.pushState(null, "", href);

  window.dispatchEvent(new PopStateEvent("popstate"));
};

/** Changes some query parameters of the current page; null removes one. */
export const setQuery = (
  changes: Record<string, string | number | null>,
  { replace = true } = {},
) => {
  const url = new URL(window.location.href);

  for (const [k, v] of Object.entries(changes)) {
    if (v === null || v === "") url.searchParams.delete(k);
    else url.searchParams.set(k, String(v));
  }

  const path = url.pathname.slice(BASE.length) || "/";

  navigate(`${path}${url.search}`, { replace });
};

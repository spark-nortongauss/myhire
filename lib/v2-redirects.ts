// Maps classic MyHire page routes to their v2 (Vue, served at /v2) equivalents.
// API (/api/*) and auth (/auth/*) routes are never redirected.

function matches(pathname: string, prefix: string) {
  return pathname === prefix || pathname.startsWith(prefix + "/");
}

/** Returns the /v2 path for a classic page route, or null if the path is not a classic page. */
export function classicToV2(pathname: string): string | null {
  if (pathname === "/") return "/v2";
  if (pathname === "/login") return "/v2/login";
  if (matches(pathname, "/dashboard")) return "/v2";
  if (matches(pathname, "/jobs")) {
    const id = pathname.split("/")[2];
    return id ? `/v2/opportunities/${id}` : "/v2/opportunities";
  }
  if (matches(pathname, "/job-finder")) return "/v2/discover";
  if (matches(pathname, "/files")) return "/v2/documents";
  if (matches(pathname, "/settings")) return "/v2/settings";
  if (
    matches(pathname, "/preparation") ||
    matches(pathname, "/interview-prep") ||
    matches(pathname, "/cover-letter-generator")
  )
    return "/v2/opportunities";
  return null;
}

/**
 * Converts a `next` value into the form the v2 login expects: a path relative to the
 * v2 router base (e.g. "/opportunities/123"). Classic paths are mapped to their v2
 * equivalent; "/v2/..." paths have the base stripped. Anything else is dropped.
 */
export function v2LoginNext(next: string | null): string | null {
  if (!next || !next.startsWith("/") || next.startsWith("//") || /[\\\r\n]/.test(next)) return null;
  let path: string;
  let rest = "";
  try {
    const url = new URL(next, "http://local");
    path = url.pathname;
    rest = url.search;
  } catch {
    return null;
  }
  if (path === "/v2" || path.startsWith("/v2/")) return path.slice(3) + rest || "/";
  const mapped = classicToV2(path);
  if (!mapped || mapped === "/v2/login") return null;
  // Classic query strings don't carry over to v2 pages.
  return mapped.slice(3) || "/";
}

/** Builds the redirect target (path + search) for a classic page request, or null to pass through. */
export function classicRedirectTarget(pathname: string, search: URLSearchParams): string | null {
  // Magic links can fall back to the Site URL with ?code= / ?error=; app/page.tsx forwards those.
  if (pathname === "/" && (search.has("code") || search.has("error"))) return null;
  const target = classicToV2(pathname);
  if (!target) return null;
  if (target !== "/v2/login") return target;
  const params = new URLSearchParams(search);
  const next = v2LoginNext(search.get("next"));
  if (next && next !== "/") params.set("next", next);
  else params.delete("next");
  const qs = params.toString();
  return qs ? `${target}?${qs}` : target;
}

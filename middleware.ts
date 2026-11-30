import { NextResponse, type NextRequest } from "next/server";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { classicRedirectTarget } from "@/lib/v2-redirects";

const protectedRoutes = ["/dashboard", "/jobs", "/settings", "/files", "/preparation", "/interview-prep", "/job-finder", "/cover-letter-generator"];

export async function middleware(request: NextRequest) {
  // v2 is the default experience: classic page routes redirect permanently to their v2 equivalents.
  const v2Target = classicRedirectTarget(request.nextUrl.pathname, request.nextUrl.searchParams);
  if (v2Target) {
    const response = NextResponse.redirect(new URL(v2Target, request.nextUrl.origin), 308);
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  }

  let response = NextResponse.next({
    request: {
      headers: request.headers
    }
  });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
          cookiesToSet.forEach(({ name, value }) => {
            request.cookies.set(name, value);
          });

          response = NextResponse.next({
            request: {
              headers: request.headers
            }
          });

          cookiesToSet.forEach(({ name, value, options }) => {
            response.cookies.set(name, value, options);
          });
        }
      }
    }
  );

  const {
    data: { user }
  } = await supabase.auth.getUser();

  const pathname = request.nextUrl.pathname;
  const isV2 = pathname === "/v2" || pathname.startsWith("/v2/");
  const isV2Login = pathname === "/v2/login";
  const isProtected = (isV2 && !isV2Login) || protectedRoutes.some((route) => pathname.startsWith(route));

  if (!user && isProtected) {
    const url = request.nextUrl.clone();
    if (isV2) {
      url.pathname = "/v2/login";
      url.search = "";
      url.searchParams.set("next", pathname.replace(/^\/v2/, "") + request.nextUrl.search || "/");
      return NextResponse.redirect(url);
    }
    url.pathname = "/login";
    url.search = "";
    url.searchParams.set("next", pathname + request.nextUrl.search);
    return NextResponse.redirect(url);
  }

  if (user && isV2Login) {
    const url = request.nextUrl.clone();
    url.pathname = "/v2";
    url.search = "";
    return NextResponse.redirect(url);
  }

  if (user && pathname === "/login") {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    return NextResponse.redirect(url);
  }

  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const config = {
  matcher: ["/", "/v2", "/v2/((?!assets/).*)", "/dashboard/:path*", "/jobs/:path*", "/settings/:path*", "/files/:path*", "/preparation/:path*", "/interview-prep/:path*", "/job-finder/:path*", "/cover-letter-generator/:path*", "/login"]
};

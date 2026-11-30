import { describe, it, expect } from "vitest";
import { classicRedirectTarget, v2LoginNext } from "@/lib/v2-redirects";
import { safeNext } from "@/lib/auth-navigation";

const target = (path: string) => {
  const url = new URL(path, "https://myhire.test");
  return classicRedirectTarget(url.pathname, url.searchParams);
};

describe("classic → v2 redirects", () => {
  it.each([
    ["/", "/v2"],
    ["/dashboard", "/v2"],
    ["/jobs", "/v2/opportunities"],
    ["/jobs/abc-123", "/v2/opportunities/abc-123"],
    ["/jobs/abc-123?tab=preparation", "/v2/opportunities/abc-123"],
    ["/job-finder", "/v2/discover"],
    ["/job-finder/results/s1", "/v2/discover"],
    ["/files", "/v2/documents"],
    ["/settings", "/v2/settings"],
    ["/preparation", "/v2/opportunities"],
    ["/interview-prep", "/v2/opportunities"],
    ["/interview-prep/p1", "/v2/opportunities"],
    ["/cover-letter-generator", "/v2/opportunities"],
    ["/login", "/v2/login"],
  ])("%s → %s", (from, to) => expect(target(from)).toBe(to));

  it("never redirects API, auth, v2 or look-alike paths", () => {
    for (const p of ["/api/workspace", "/auth/callback?code=x", "/v2", "/v2/login", "/jobsx", "/dashboardevil"])
      expect(target(p)).toBeNull();
  });

  it("lets magic-link fallbacks on / reach app/page.tsx", () => {
    expect(target("/?code=abc")).toBeNull();
    expect(target("/?error=access_denied")).toBeNull();
  });

  it("translates ?next= on /login into a v2-router path and keeps other params", () => {
    expect(target("/login?next=%2Fjobs%2F42%3Ftab%3Dprep")).toBe("/v2/login?next=%2Fopportunities%2F42");
    expect(target("/login?next=%2Fv2%2Fnetworking%3Fx%3D1")).toBe("/v2/login?next=%2Fnetworking%3Fx%3D1");
    expect(target("/login?error=link&next=%2Ffiles")).toBe("/v2/login?error=link&next=%2Fdocuments");
    expect(target("/login?next=%2Fdashboard")).toBe("/v2/login");
    expect(target("/login?next=https%3A%2F%2Fevil.test")).toBe("/v2/login");
  });

  it("rejects unsafe next values", () => {
    for (const v of ["//evil.test", "/\\evil.test", "https://evil.test", "/api/x", null]) expect(v2LoginNext(v)).toBeNull();
  });
});

describe("auth callback default", () => {
  it("falls back to /v2 when next is missing or invalid", () => {
    expect(safeNext(null, "/v2")).toBe("/v2");
    expect(safeNext("//evil.test", "/v2")).toBe("/v2");
    expect(safeNext("/v2/opportunities", "/v2")).toBe("/v2/opportunities");
  });
});

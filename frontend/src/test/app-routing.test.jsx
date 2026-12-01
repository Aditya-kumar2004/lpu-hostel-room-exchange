import { QueryClient } from "@tanstack/react-query";
import { createRouter, rootRouteId } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";

import { routeTree } from "@/routeTree.gen";

// Match routes without running loaders or rendering: loaders may need a server or
// network the test run lacks, and jsdom never loads the stylesheets React waits on.
describe("App routing", () => {
  it("matches a page for / instead of falling back to not found", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

    const matches = router.matchRoutes("/");

    expect(matches.at(-1)?.routeId).not.toBe(rootRouteId);
  });

  it("matches a page for /register", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

    const matches = router.matchRoutes("/register");

    expect(matches.at(-1)?.routeId).toBe("/register");
  });

  it("matches a page for /forgot-password", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

    const matches = router.matchRoutes("/forgot-password");

    expect(matches.at(-1)?.routeId).toBe("/forgot-password");
  });

  it("matches a page for /policies", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

    const matches = router.matchRoutes("/policies");

    expect(matches.at(-1)?.routeId).toBe("/policies");
  });

  it("matches live Phase 3 student exchange routes", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

    expect(router.matchRoutes("/my-room").at(-1)?.routeId).toBe("/my-room");
    expect(router.matchRoutes("/create-request").at(-1)?.routeId).toBe("/create-request");
    expect(router.matchRoutes("/student-requests").at(-1)?.routeId).toBe("/student-requests");
    expect(router.matchRoutes("/matches").at(-1)?.routeId).toBe("/matches");
    expect(router.matchRoutes("/proposals").at(-1)?.routeId).toBe("/proposals");
    expect(router.matchRoutes("/approvals").at(-1)?.routeId).toBe("/approvals");
    expect(router.matchRoutes("/approval-history").at(-1)?.routeId).toBe("/approval-history");
    expect(router.matchRoutes("/cross-hostel").at(-1)?.routeId).toBe("/cross-hostel");
    expect(router.matchRoutes("/transfer-records").at(-1)?.routeId).toBe("/transfer-records");
    expect(router.matchRoutes("/exchange-history").at(-1)?.routeId).toBe("/exchange-history");
  });

  it("matches live Phase 7 staff analytics and admin management routes", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

    expect(router.matchRoutes("/occupancy").at(-1)?.routeId).toBe("/occupancy");
    expect(router.matchRoutes("/warden-activity").at(-1)?.routeId).toBe("/warden-activity");
    expect(router.matchRoutes("/analytics").at(-1)?.routeId).toBe("/analytics");
    expect(router.matchRoutes("/admin-hostels").at(-1)?.routeId).toBe("/admin-hostels");
    expect(router.matchRoutes("/admin-rooms").at(-1)?.routeId).toBe("/admin-rooms");
    expect(router.matchRoutes("/admin-users").at(-1)?.routeId).toBe("/admin-users");
    expect(router.matchRoutes("/admin-settings").at(-1)?.routeId).toBe("/admin-settings");
    expect(router.matchRoutes("/settings").at(-1)?.routeId).toBe("/settings");
  });
});

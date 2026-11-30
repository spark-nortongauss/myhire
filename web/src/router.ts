import { createRouter, createWebHistory, type RouteRecordRaw } from "vue-router";
import { supabase } from "./lib/supabase";

const routes: RouteRecordRaw[] = [
  { path: "/login", component: () => import("./pages/Login.vue"), meta: { bare: true, public: true, title: "Sign in" } },
  { path: "/", component: () => import("./pages/Dashboard.vue"), meta: { title: "Command Center" } },
  { path: "/opportunities", component: () => import("./pages/Jobs.vue"), meta: { title: "Opportunities" } },
  { path: "/opportunities/:id", component: () => import("./pages/JobDetail.vue"), meta: { title: "Opportunity" } },
  { path: "/discover", component: () => import("./pages/Discover.vue"), meta: { title: "Discover" } },
  { path: "/documents", component: () => import("./pages/Documents.vue"), meta: { title: "Documents" } },
  { path: "/settings", component: () => import("./pages/Settings.vue"), meta: { title: "Settings" } },
  { path: "/networking", component: () => import("./pages/networking/Overview.vue"), meta: { title: "Networking" } },
  { path: "/networking/pipeline", component: () => import("./pages/networking/Pipeline.vue"), meta: { title: "Pipeline" } },
  { path: "/networking/contacts", component: () => import("./pages/networking/Contacts.vue"), meta: { title: "Contacts" } },
  { path: "/networking/contacts/:id", component: () => import("./pages/networking/ContactDetail.vue"), meta: { title: "Contact" } },
  { path: "/networking/organizations", component: () => import("./pages/networking/Organizations.vue"), meta: { title: "Organizations" } },
  { path: "/networking/organizations/:id", component: () => import("./pages/networking/OrganizationDetail.vue"), meta: { title: "Organization" } },
  { path: "/networking/activities", component: () => import("./pages/networking/Activities.vue"), meta: { title: "Activities" } },
  { path: "/networking/follow-ups", component: () => import("./pages/networking/FollowUps.vue"), meta: { title: "Follow-ups" } },
  { path: "/networking/meetings", component: () => import("./pages/networking/Meetings.vue"), meta: { title: "Meetings" } },
  { path: "/networking/meetings/:id", component: () => import("./pages/networking/MeetingDetail.vue"), meta: { title: "Meeting" } },
  { path: "/networking/introductions", component: () => import("./pages/networking/Introductions.vue"), meta: { title: "Introductions" } },
  { path: "/networking/map", component: () => import("./pages/networking/NetworkMap.vue"), meta: { title: "Network map" } },
  { path: "/networking/studio", component: () => import("./pages/networking/MessageStudio.vue"), meta: { title: "Message Studio" } },
  { path: "/networking/analytics", component: () => import("./pages/networking/Analytics.vue"), meta: { title: "Networking analytics" } },
  { path: "/:pathMatch(.*)*", redirect: "/" },
];

export const router = createRouter({
  history: createWebHistory("/v2/"),
  routes,
  scrollBehavior: () => ({ top: 0 }),
});

router.beforeEach(async (to) => {
  document.title = `${(to.meta.title as string) ?? "MyHire"} · MyHire`;
  if (to.meta.public) return true;
  const { data } = await supabase.auth.getSession();
  if (!data.session) return { path: "/login", query: { next: to.fullPath } };
  return true;
});

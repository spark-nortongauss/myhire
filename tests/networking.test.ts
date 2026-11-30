import { describe, expect, it } from "vitest";
import { scoreFit } from "@/lib/networking/fit";
import { addDays, planFollowups, reconcile, type EngineContact } from "@/lib/networking/followups";

const base: EngineContact = { id: "c1", display_name: "Claire Morel", stage: "connected", stage_changed_at: "2026-11-12T09:00:00Z", connected_at: "2026-11-12T09:00:00Z", last_interaction_at: null, archived: false, do_not_contact: false, status_flags: [], priority: 1 };
const now = new Date("2026-11-27T12:00:00Z");

describe("strategic fit", () => {
  it("scores a fully known HEC EMBA operations director highly with an explainable breakdown", () => {
    const r = scoreFit({ functional_area: "Operations", seniority: "Director", industry: "Data centers", city: "Paris", country: "France", hec_affiliation: "emba_alumni", background: { international_transition: true } });
    expect(r.score).toBeGreaterThanOrEqual(90);
    expect(r.label).toBe("Highly strategic");
    expect(r.confidence).toBe("High");
    expect(r.breakdown).toHaveLength(6);
  });
  it("reports unknown data as Unknown instead of zero and lowers confidence", () => {
    const r = scoreFit({ functional_area: "Operations", seniority: "VP" });
    expect(r.missing).toContain("HEC EMBA affiliation");
    expect(r.breakdown.find((b) => b.key === "international")?.points).toBeNull();
    expect(r.confidence).toBe("Low");
  });
  it("does not give commercial-only profiles maximum functional points and separates other HEC programs", () => {
    const r = scoreFit({ functional_area: "Sales", hec_affiliation: "exec_education" });
    expect(r.breakdown.find((b) => b.key === "functional")?.points).toBeLessThan(25);
    expect(r.breakdown.find((b) => b.key === "hec_emba")?.points).toBe(6);
  });
});

describe("follow-up engine", () => {
  it("counts business days across a weekend", () => {
    expect(addDays("2026-11-27T09:00:00Z", 2, true).slice(0, 10)).toBe("2026-12-01"); // Fri + 2 business days = Tue
  });
  it("suggests a first conversation within 2 business days of a connection", () => {
    const plan = planFollowups(base, [], [], [], {}, now);
    expect(plan.map((p) => p.rule_key)).toEqual(["connection_accepted"]);
  });
  it("asks for a reply when the last message is inbound", () => {
    const plan = planFollowups({ ...base, stage: "conversation" }, [
      { type: "linkedin_message_sent", direction: "outbound", is_draft: false, occurred_at: "2026-11-24T10:00:00Z" },
      { type: "linkedin_message_received", direction: "inbound", is_draft: false, occurred_at: "2026-11-26T18:00:00Z" },
    ], [], [], {}, now);
    expect(plan[0].rule_key).toBe("reply_needed");
  });
  it("stops after the maximum attempts and asks for a manual review", () => {
    const sent = (d: string) => ({ type: "linkedin_message_sent", direction: "outbound", is_draft: false, occurred_at: d });
    const plan = planFollowups(base, [sent("2026-10-01T09:00:00Z"), sent("2026-10-08T09:00:00Z"), sent("2026-10-20T09:00:00Z")], [], [], { max_attempts: 2 }, now);
    expect(plan.map((p) => p.rule_key)).toEqual(["paused_review"]);
  });
  it("ignores drafts and never plans tasks for do-not-contact or archived contacts", () => {
    expect(planFollowups({ ...base, do_not_contact: true }, [], [], [], {}, now)).toEqual([]);
    const plan = planFollowups(base, [{ type: "linkedin_message_sent", direction: "outbound", is_draft: true, occurred_at: "2026-11-20T09:00:00Z" }], [], [], {}, now);
    expect(plan[0].rule_key).toBe("connection_accepted");
  });
  it("keeps manual tasks and does not duplicate open automatic tasks", () => {
    const diff = reconcile(
      [{ id: "m", rule_key: null, is_manual: true }, { id: "a", rule_key: "connection_accepted", is_manual: false }, { id: "b", rule_key: "invitation_pending", is_manual: false }],
      planFollowups(base, [], [], [], {}, now),
    );
    expect(diff.cancel).toEqual(["b"]);
    expect(diff.create).toEqual([]);
  });
});

describe("imported contacts awaiting review", () => {
  it("plans nothing until the contact is reviewed", () => {
    const c = { id: "c1", display_name: "Ana Lima", stage: "connected" as const, stage_changed_at: "2026-11-02T09:00:00Z", connected_at: "2026-11-02T09:00:00Z", last_interaction_at: null, archived: false, do_not_contact: false, status_flags: ["unreviewed"], priority: 2 };
    expect(planFollowups(c, [], [], [], {}, new Date("2026-11-10T09:00:00Z"))).toEqual([]);
    expect(planFollowups({ ...c, status_flags: [] }, [], [], [], {}, new Date("2026-11-10T09:00:00Z")).map((t) => t.rule_key)).toEqual(["connection_accepted"]);
  });
});

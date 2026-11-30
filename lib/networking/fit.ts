/**
 * Strategic Fit: an explainable 0–100 relevance score for the user's current networking goals.
 * It never judges a person. Unknown data is reported as Unknown and excluded from the score;
 * confidence reflects how much of the weighted evidence is actually known.
 */
export type FitKey = "functional" | "international" | "industry" | "seniority" | "hec_emba" | "geography";
export type FitWeights = Record<FitKey, number>;
export const DEFAULT_WEIGHTS: FitWeights = { functional: 25, international: 20, industry: 15, seniority: 15, hec_emba: 15, geography: 10 };
export const FIT_LABELS: Record<FitKey, string> = {
  functional: "Functional alignment", international: "International career transition", industry: "Industry alignment",
  seniority: "Executive seniority", hec_emba: "HEC EMBA affiliation", geography: "Geographic relevance",
};

export interface FitInput {
  functional_area?: string | null;
  seniority?: string | null;
  industry?: string | null;
  country?: string | null;
  city?: string | null;
  hec_affiliation?: string | null;
  background?: {
    international_transition?: boolean | null;
    countries_worked?: string[] | null;
    initial_education_country?: string | null;
    hec_none?: boolean | null;
  } | null;
}
export interface FitGoals { sectors?: string[]; homeCountry?: string; homeRegion?: string; europeOk?: boolean }
export interface FitLine { key: FitKey; label: string; max: number; points: number | null; reason: string }
export interface FitResult { score: number; label: string; confidence: "High" | "Medium" | "Low"; knownShare: number; breakdown: FitLine[]; missing: string[] }

const norm = (v?: string | null) => (v ?? "").trim().toLowerCase();
const CORE = ["operations", "engineering", "infrastructure", "general management", "service delivery", "executive leadership", "transformation"];
const NEAR = ["technology", "strategy", "finance", "executive search"];
const COMMERCIAL = ["sales", "business development", "marketing"];
const DEFAULT_SECTORS = ["data centers", "ai infrastructure", "cloud", "cloud computing", "digital infrastructure", "telecommunications", "telecom", "technology", "critical infrastructure", "enterprise technology services"];
const EUROPE = ["france", "united kingdom", "uk", "germany", "spain", "portugal", "italy", "netherlands", "belgium", "luxembourg", "switzerland", "ireland", "sweden", "denmark", "norway", "finland", "poland", "austria"];
const PARIS = ["paris", "île-de-france", "ile-de-france", "la défense", "la defense", "rueil-malmaison", "marcoussis", "saint-denis", "boulogne-billancourt", "issy-les-moulineaux", "jouy-en-josas"];

function functional(v?: string | null): [number | null, string] {
  const a = norm(v);
  if (!a) return [null, "Functional area unknown"];
  if (CORE.some((c) => a.includes(c))) return [1, `${v} — core operations track`];
  if (COMMERCIAL.some((c) => a.includes(c))) return [0.3, `${v} — relevant, but commercial roles are not prioritised automatically`];
  if (NEAR.some((c) => a.includes(c))) return [0.6, `${v} — adjacent to operations`];
  return [0.3, `${v} — outside your target functions`];
}
function international(b: FitInput["background"], country?: string | null): [number | null, string] {
  if (!b) return [null, "International background unknown"];
  if (b.international_transition === true) return [1, "Built a career in a new market (verified)"];
  const worked = (b.countries_worked ?? []).filter(Boolean);
  if (worked.length >= 2) return [0.8, `Worked in ${worked.length} countries`];
  if (b.initial_education_country && country && norm(b.initial_education_country) !== norm(country)) return [0.7, `Educated in ${b.initial_education_country}, now in ${country}`];
  if (b.international_transition === false) return [0, "No international transition (verified)"];
  return [null, "International background unknown"];
}
function industry(v: string | null | undefined, goals: FitGoals): [number | null, string] {
  const a = norm(v);
  if (!a) return [null, "Industry unknown"];
  const sectors = (goals.sectors?.length ? goals.sectors : DEFAULT_SECTORS).map(norm);
  if (sectors.some((s) => a.includes(s) || s.includes(a))) return [1, `${v} — a priority sector`];
  if (/(tech|telecom|energy|industrial|consult)/.test(a)) return [0.5, `${v} — adjacent sector`];
  return [0.2, `${v} — outside priority sectors`];
}
function seniority(v?: string | null): [number | null, string] {
  const a = norm(v);
  if (!a) return [null, "Seniority unknown"];
  if (/(c-level|chief|ceo|coo|cto|cfo|board|president|managing director|general manager|country director)/.test(a)) return [1, `${v} — executive leadership`];
  if (/\bvp\b|vice president|svp|evp/.test(a)) return [0.9, `${v}`];
  if (/director|head/.test(a)) return [0.75, `${v} — director level`];
  if (/senior manager/.test(a)) return [0.45, `${v}`];
  return [0.25, `${v}`];
}
function hec(v: string | null | undefined, b: FitInput["background"]): [number | null, string] {
  if (v === "emba_alumni" || v === "emba_current" || v === "emba_cohort") return [1, "HEC Paris Executive MBA — same program as yours"];
  if (v) return [0.4, "Other HEC Paris program — recognised separately from the EMBA"];
  if (b?.hec_none) return [0, "No HEC affiliation (verified)"];
  return [null, "HEC affiliation unknown"];
}
function geography(country: string | null | undefined, city: string | null | undefined, goals: FitGoals): [number | null, string] {
  const c = norm(country), ci = norm(city);
  if (!c && !ci) return [null, "Location unknown"];
  const home = norm(goals.homeCountry ?? "France");
  if (PARIS.some((p) => ci.includes(p))) return [1, `${city} — Paris region`];
  if (c === home) return [0.7, `${country}`];
  if (EUROPE.includes(c) && goals.europeOk !== false) return [0.5, `${country} — Europe`];
  return [0.2, `${country || city}`];
}

export function fitLabel(score: number) {
  return score >= 85 ? "Highly strategic" : score >= 70 ? "High relevance" : score >= 50 ? "Medium relevance" : "Low relevance";
}

export function scoreFit(input: FitInput, weights: Partial<FitWeights> = {}, goals: FitGoals = {}): FitResult {
  const w = { ...DEFAULT_WEIGHTS, ...weights };
  const parts: [FitKey, [number | null, string]][] = [
    ["functional", functional(input.functional_area)],
    ["international", international(input.background ?? null, input.country)],
    ["industry", industry(input.industry, goals)],
    ["seniority", seniority(input.seniority)],
    ["hec_emba", hec(input.hec_affiliation, input.background ?? null)],
    ["geography", geography(input.country, input.city, goals)],
  ];
  const total = Object.values(w).reduce((a, b) => a + b, 0) || 1;
  let known = 0, points = 0;
  const breakdown: FitLine[] = parts.map(([key, [f, reason]]) => {
    const max = w[key];
    if (f == null) return { key, label: FIT_LABELS[key], max, points: null, reason };
    known += max; const p = Math.round(f * max); points += p;
    return { key, label: FIT_LABELS[key], max, points: p, reason };
  });
  const knownShare = known / total;
  const score = known ? Math.round((points / known) * 100) : 0;
  return {
    score, label: known ? fitLabel(score) : "Not enough information",
    confidence: knownShare >= 0.8 ? "High" : knownShare >= 0.5 ? "Medium" : "Low",
    knownShare, breakdown, missing: breakdown.filter((b) => b.points == null).map((b) => b.label),
  };
}

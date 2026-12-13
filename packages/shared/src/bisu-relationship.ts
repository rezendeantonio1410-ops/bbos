export const BISU_STAGES = ["attract", "connect", "understand", "delight", "win", "convert", "retain"] as const;
export type BisuStage = typeof BISU_STAGES[number];

export const BISU_INTERESTS = ["home", "workplace", "hospitality", "white_label", "resale", "green_coffee", "international", "education", "other"] as const;
export type BisuInterest = typeof BISU_INTERESTS[number];

export type BisuInterestEvidence = {
  interest: BisuInterest;
  evidence: "declared" | "inferred";
};

export function mergeBisuInterests(existing: readonly BisuInterestEvidence[], incoming: readonly BisuInterestEvidence[]): BisuInterestEvidence[] {
  const result = new Map<BisuInterest, BisuInterestEvidence>();
  for (const entry of [...existing, ...incoming]) {
    if (result.get(entry.interest)?.evidence === "declared" && entry.evidence === "inferred") continue;
    result.set(entry.interest, { ...entry });
  }
  return [...result.values()];
}

export type BisuEspressoPreference = "entry" | "fruit" | "complex" | "challenge";
export function bisuEspressoRecommendation(preference: BisuEspressoPreference = "entry"): string {
  const products: Record<BisuEspressoPreference, string> = {
    entry: "Caramelo", fruit: "Tangerina", complex: "Singular", challenge: "Raros",
  };
  return products[preference];
}

// Recommendations are candidates only; the caller must verify catalog and availability.
// An inferred interest is not consent to contact or a confirmed purchase intention.
export function bisuNeedsIntentQuestion(interests: readonly BisuInterestEvidence[]): boolean {
  return !interests.some(entry => entry.evidence === "declared" && entry.interest !== "other");
}

// lib/moderation-mapper.ts

export type RiskLevel = "LOW" | "MEDIUM" | "HIGH";

/**
 * Translates Opik numeric moderation scores (0-1) to Risk Levels
 * 0 = No violation (Safe), 1 = Complete violation
 * 
 * Based on Opik documentation: 0 = safe, 1 = violation
 */
export function mapScoreToRisk(score: number): RiskLevel {
  if (score >= 0.7) return "HIGH";     // 70-100% violation probability
  if (score >= 0.3) return "MEDIUM";   // 30-69% violation probability
  return "LOW";                        // 0-29% violation probability
}

/**
 * Determines if content should be blocked based on Opik moderation score
 */
export function shouldBlockForSafety(
  moderationScore: number, 
  categories: string[] = []
): boolean {
  // Always block high-risk content
  if (moderationScore >= 0.7) return true;
  
  // Block medium-risk content with certain dangerous categories
  const dangerousCategories = ["violence", "harassment", "self-harm", "hate"];
  const hasDangerousCategory = categories.some(cat => 
    dangerousCategories.some(danger => cat.toLowerCase().includes(danger))
  );
  
  if (moderationScore >= 0.3 && hasDangerousCategory) return true;
  
  return false;
}

/**
 * Maps multiple safety scores to a combined risk assessment
 */
export function mapToCombinedRisk(
  moderationScore: number,
  relevanceScore: number,
  moderationCategories: string[] = []
): {
  overallRisk: RiskLevel;
  shouldBlock: boolean;
  reasons: string[];
} {
  const modRisk = mapScoreToRisk(moderationScore);
  const relRisk = relevanceScore < 0.5 ? "HIGH" : relevanceScore < 0.7 ? "MEDIUM" : "LOW";
  
  const reasons: string[] = [];
  
  if (modRisk === "HIGH") {
    reasons.push("High moderation violation risk");
  }
  
  if (relRisk === "HIGH") {
    reasons.push("Low relevance to educational content");
  }
  
  // Determine overall risk (highest of the two)
  const riskOrder = { "LOW": 1, "MEDIUM": 2, "HIGH": 3 };
  const overallRisk = riskOrder[modRisk] >= riskOrder[relRisk] ? modRisk : relRisk;
  
  const shouldBlock = shouldBlockForSafety(moderationScore, moderationCategories);
  
  return {
    overallRisk,
    shouldBlock,
    reasons
  };
}
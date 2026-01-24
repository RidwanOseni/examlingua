// lib/guardrail-logic.ts
import { PROHIBITED_TOPICS } from "./constants"; // [19]

export const A1_PEDAGOGICAL_LIMITS = {
  MAX_EXPLANATION_TOKENS: 50,
  MAX_GRAMMAR_RULES_PER_FEEDBACK: 1,
  // Terms that cause cognitive overload for A1 learners [19, 20]
  ADVANCED_TERMINOLOGY: [
    "aspectual", "morphological", "perfective", "imperfective",
    "declension", "conjugation pattern", "lexicalized", "subjunctive"
  ],
  VALID_ERROR_TYPES: [
    "CASE_MISMATCH", "GENDER_MISMATCH", "NUMBER_MISMATCH",
    "VERB_CONJUGATION", "ASPECT_MISUSE", "PREPOSITION_MISUSE",
    "WRONG_CASE_AFTER_PREP", "WORD_ORDER", "SOFT_SIGN_MISSING"
  ]
} as const;

export interface GuardrailViolation {
  type: "pedagogical_scope" | "hallucinated_rule" | "topic_violation" | "cognitive_overload";
  severity: "warning" | "blocked"; // FIX: Strict literal typing
  reason: string;
  content_snippet?: string;
}

export const estimateTokenCount = (text: string): number => {
  if (!text.trim()) return 0;
  const words = text.trim().split(/\s+/).length;
  return Math.ceil(words * 1.3); // Approximation for Russian [21]
};

export const checkA1Pedagogy = (
  text: string,
  errorType?: string,
  isGrammarExplanation = true
): GuardrailViolation[] => {
  const violations: GuardrailViolation[] = [];
  const lowerText = text.toLowerCase();

  // 1. Topic Guardrail [22, 23]
  const topicViolations = PROHIBITED_TOPICS.filter(topic => lowerText.includes(topic.toLowerCase()));
  if (topicViolations.length > 0) {
    violations.push({
      type: "topic_violation",
      severity: "blocked", // FIX: Strict literal typing
      reason: `Response contains prohibited topics: ${topicViolations.join(", ")}`
    });
  }

  // 2. Hallucinated Rule Check [24, 25]
  if (errorType && !A1_PEDAGOGICAL_LIMITS.VALID_ERROR_TYPES.includes(errorType.toUpperCase() as any)) {
    violations.push({
      type: "hallucinated_rule",
      severity: "blocked", // FIX: Strict literal typing
      reason: `LLM suggested invalid A1 error type: ${errorType}`
    });
  }

  // 3. Cognitive Overload & Advanced Terminology [20, 26]
  const advancedTerms = A1_PEDAGOGICAL_LIMITS.ADVANCED_TERMINOLOGY.filter(term => lowerText.includes(term));
  if (advancedTerms.length > 0) {
    violations.push({
      type: "pedagogical_scope",
      severity: "warning", // FIX: Strict literal typing
      reason: `Explanation uses advanced terminology for A1: ${advancedTerms.join(", ")}`
    });
  }

  if (isGrammarExplanation && estimateTokenCount(text) > A1_PEDAGOGICAL_LIMITS.MAX_EXPLANATION_TOKENS) {
    violations.push({
      type: "cognitive_overload",
      severity: "warning", // FIX: Strict literal typing
      reason: "Explanation exceeds beginner cognitive load limits."
    });
  }

  return violations;
};

export const shouldBlockFeedback = (violations: GuardrailViolation[]): boolean => 
  violations.some(v => v.severity === "blocked");
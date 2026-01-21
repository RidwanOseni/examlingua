// domain/evaluation/severity-logic.ts
import { ERROR_TAXONOMY, SEVERITY_LEVELS } from "@/lib/constants";
import { ErrorTaxonomyType, Severity } from "./error.types";

// Mapping from ruleset_config_layer.txt and TORFL A1 standards
export const ERROR_SEVERITY_MAP: Record<ErrorTaxonomyType, Severity> = {
  // HIGH - Prevents Meaning (from ruleset_config_layer.txt)
  "CASE_MISMATCH": "HIGH",
  "VERB_CONJUGATION": "HIGH",
  "ASPECT_MISUSE": "HIGH",
  "PREPOSITION_MISUSE": "HIGH",  // Can change meaning
  "WRONG_CASE_AFTER_PREP": "HIGH", // Can block understanding
  
  // MEDIUM - Hinders Clarity
  // From ruleset_config_layer.txt: "Inappropriate tense formation", "Subject-possessive adjective mismatch"
  // Note: These are covered by other error types
  
  // LOW - Minor / Communicatively Insignificant
  "GENDER_MISMATCH": "LOW",      // From ruleset_config_layer.txt example
  "NUMBER_MISMATCH": "LOW",      // From ruleset_config_layer.txt example
  "WORD_ORDER": "LOW",           // Unnatural but grammatically possible
  "SOFT_SIGN_MISSING": "LOW",    // From ruleset_config_layer.txt example
  "VOICING_ASSIMILATION": "LOW", // Spelling error
};

export const DETECTION_TOOLS_MAPPING = {
  morphology: {
    checks: ["case endings", "verb conjugations", "gender agreement", "number agreement", "adjective-noun agreement"],
    error_types: ["CASE_MISMATCH", "GENDER_MISMATCH", "NUMBER_MISMATCH", "VERB_CONJUGATION"]
  },
  syntax: {
    checks: ["word order", "sentence structure", "clause relationships", "government patterns"],
    error_types: ["WORD_ORDER"]
  },
  semantic: {
    checks: ["word choice appropriateness", "collocation errors", "meaning distortion"],
    error_types: ["ASPECT_MISUSE", "PREPOSITION_MISUSE"]
  },
  spell_check: {
    checks: ["orthographic errors", "typos", "non-word errors"],
    error_types: ["SOFT_SIGN_MISSING", "VOICING_ASSIMILATION"]
  }
} as const;

// Processing pipeline from ruleset_config_layer.txt
export const PROCESSING_PIPELINE = [
  { step: 1, name: "spell_check", description: "filter obvious typos" },
  { step: 2, name: "morphology", description: "detect agreement/case/conjugation errors" },
  { step: 3, name: "syntax_parsing", description: "detect structural issues" },
  { step: 4, name: "semantic_llm_check", description: "evaluate meaning impact and final severity" }
] as const;

export function determineSeverity(
  errorType: ErrorTaxonomyType, 
  context: string, 
  frequency: number = 1
): Severity {
  const baseSeverity = ERROR_SEVERITY_MAP[errorType] || "LOW";
  
  // Apply frequency-based escalation from ruleset_config_layer.txt
  // "Many 'low' severity errors can collectively 'hinder clarity' (medium)."
  if (baseSeverity === "LOW" && frequency >= 3) {
    return "MEDIUM";
  }
  
  return baseSeverity;
}
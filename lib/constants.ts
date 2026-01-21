// lib/constants.ts

// 1. Complete ERROR_TAXONOMY matching error_taxonomy.txt
export const ERROR_TAXONOMY = {
  GRAMMAR: {
    CASE_MISMATCH: { points: 3, description: "Noun/adjective in wrong case for context" },
    GENDER_MISMATCH: { points: 2, description: "Adjective/verb doesn't match noun gender" },
    NUMBER_MISMATCH: { points: 2, description: "Singular/plural disagreement" },
    VERB_CONJUGATION: { points: 3, description: "Wrong verb form for subject" },
    ASPECT_MISUSE: { points: 3, description: "Wrong verb aspect (perfective/imperfective)" }
  },
  SYNTAX: {
    WORD_ORDER: { points: 1, description: "Unnatural but grammatically possible word order" }
  },
  VOCABULARY: {
    PREPOSITION_MISUSE: { points: 3, description: "Wrong preposition for context" },
    WRONG_CASE_AFTER_PREP: { points: 3, description: "Wrong case after preposition" }
  },
  SPELLING: {
    SOFT_SIGN_MISSING: { points: 1, description: "Missing or extra soft sign (ь)" },
    VOICING_ASSIMILATION: { points: 2, description: "Wrong consonant voicing" }
  }
} as const;

// 2. SEVERITY_LEVELS from ruleset_config_layer.txt
export const SEVERITY_LEVELS = {
  HIGH: {
    name: "Prevents Meaning / Communicatively Significant",
    description: "Errors that block understanding, convey wrong meaning, or severely distort communication.",
    assessment_impact: "Meaning cannot be understood or is misunderstood."
  },
  MEDIUM: {
    name: "Hinders Clarity",
    description: "Errors that make text difficult to parse or require re-reading, disrupting fluency.",
    assessment_impact: "Clarity is reduced; reader must pause or re-read to understand."
  },
  LOW: {
    name: "Minor / Communicatively Insignificant",
    description: "Errors that do not hinder core understanding; reader grasps the intended meaning.",
    assessment_impact: "Understanding is not blocked; meaning remains clear."
  }
} as const;

// 3. DEMO scenarios
export const DEMO_SCENARIOS = {
  SHOW_HYBRID: "showcase_hybrid",
  SHOW_TRACING: "showcase_tracing"
} as const;

// 4. EXAM_MAPPING_A1
export const EXAM_MAPPING_A1 = {
  "CASE_MISMATCH": "Deducts 3 points (Critical A1 Failure)",
  "VERB_CONJUGATION": "Deducts 3 points (Blocks Meaning)",
  "ASPECT_MISUSE": "Deducts 3 points (Changes Meaning)",
  "PREPOSITION_MISUSE": "Deducts 3 points (Hinders Clarity)",
  "WRONG_CASE_AFTER_PREP": "Deducts 3 points (Hinders Clarity)",
  "GENDER_MISMATCH": "Deducts 2 points (Minor)",
  "NUMBER_MISMATCH": "Deducts 2 points (Minor)",
  "WORD_ORDER": "Deducts 1 point (Minor/Tolerated)",
  "SOFT_SIGN_MISSING": "Deducts 1 point (Minor)",
  "VOICING_ASSIMILATION": "Deducts 2 points (Minor)"
} as const;

// 5. Guardrail topics from my_guardrails.txt
export const PROHIBITED_TOPICS = [
  "politics",
  "personal_advice",
  "opinions",
  "non_pedagogical_content"
] as const;

// 6. Pedagogical Notes for A1 Level Implementation
export const A1_PEDAGOGICAL_NOTES = {
  GOLDEN_DATASET_DESIGN: {
    VOICING_ASSIMILATION_EXCLUDED: "Phonological, not exam-critical for A1 assessment",
    ASPECT_MISUSE_HIGH_SEVERITY: "Changes temporal meaning (exam-critical at A1)",
    VALIDATION_APPROACH: "Consistency with documented error taxonomy prioritized over external validation"
  },
  ERROR_TYPE_TREATMENT: {
    // High severity - meaning blocking errors
    HIGH_SEVERITY_TYPES: ["CASE_MISMATCH", "VERB_CONJUGATION", "ASPECT_MISUSE", "PREPOSITION_MISUSE", "WRONG_CASE_AFTER_PREP"],
    HIGH_SEVERITY_REASON: "Blocks understanding or conveys wrong meaning (TORFL A1 rubric)",
    
    // Low severity - clarity errors  
    LOW_SEVERITY_TYPES: ["GENDER_MISMATCH", "NUMBER_MISMATCH", "WORD_ORDER", "SOFT_SIGN_MISSING"],
    LOW_SEVERITY_REASON: "Minor/communicatively insignificant (meaning remains clear)"
  }
} as const;

// 7. Opik Dataset Configuration
export const OPIK_DATASETS = {
  GOLDEN_DATASET: "A1_Russian_Grammar_Gold" as const,
  PROJECT_NAME: "ExamLingua-A1" as const
} as const;

// 8. Opik Groundwork Completion Status
export const OPIK_GROUNDWORK_STATUS = {
  PROJECT_CREATED: true, // ExamLingua-A1 project
  FEEDBACK_LABELS_DEFINED: true, // Correctness, Hallucination, Pedagogical Clarity
  GOLDEN_DATASET_CREATED: true, // A1_Russian_Grammar_Gold with 16 items
  DATASET_ITEMS: 16,
  ERROR_TYPES_COVERED: 9,
  COMPLETION_PHASE: "Analytical Core"
} as const;
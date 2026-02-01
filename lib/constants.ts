// lib/constants.ts - UPDATED WITH COMPLETE A1 FRAMEWORK

// 1. COMPLETE ERROR_TAXONOMY matching both error_taxonomy.txt AND check.txt A1 framework
export const ERROR_TAXONOMY = {
  GRAMMAR: {
    // Core Cases (Expanded for A1)
    CASE_MISMATCH: { 
      points: 3, 
      description: "Noun/adjective/pronoun in wrong case for context (Nom, Acc, Gen, Dat, Prep, Inst)" 
    },
    GENDER_MISMATCH: { 
      points: 2, 
      description: "Adjective/verb/past tense doesn't match noun gender (m/f/n)" 
    },
    NUMBER_MISMATCH: { 
      points: 2, 
      description: "Singular/plural disagreement (noun-verb or noun-adjective)" 
    },
    
    // Verbs (Expanded)
    VERB_CONJUGATION: { 
      points: 3, 
      description: "Wrong verb form for subject (я делаю vs я делаем)" 
    },
    ASPECT_MISUSE: { 
      points: 3, 
      description: "Wrong verb aspect (perfective/imperfective in context)" 
    },
    
    // NEW: Missing A1 Critical Concepts from check.txt
    VERBS_OF_MOTION_CONFUSION: {
      points: 4, // HIGH - changes meaning significantly
      description: "Confusion between unidirectional/multidirectional verbs (идти/ходить, ехать/ездить)"
    },
    NEGATION_GENITIVE: {
      points: 3,
      description: "Missing or incorrect genitive case after нет/не было/не будет"
    },
    NUMERAL_GOVERNMENT: {
      points: 3,
      description: "Wrong case after numerals (один+Nom, 2/3/4+GenSg, 5++GenPl)"
    },
    POSSESSION_CONSTRUCTION: {
      points: 3,
      description: "Error in 'У + Genitive pronoun + есть' construction or pronoun declension"
    },
    
    // Pronouns
    PRONOUN_DECLENSION: {
      points: 3,
      description: "Wrong pronoun case form (меня vs мне, его vs ему)"
    }
  },
  
  SYNTAX: {
    WORD_ORDER: { 
      points: 1, 
      description: "Unnatural but grammatically possible word order" 
    },
    QUESTION_FORMATION: {
      points: 2,
      description: "Incorrect interrogative pronoun use (чей vs какой vs кто) or word order"
    }
  },
  
  VOCABULARY: {
    PREPOSITION_MISUSE: { 
      points: 3, 
      description: "Wrong preposition for context (в vs на, о vs об)" 
    },
    WRONG_CASE_AFTER_PREP: { 
      points: 3, 
      description: "Wrong case after preposition (в школе vs в школу)" 
    },
    
    // NEW: Time Expressions
    TIME_EXPRESSION_ERROR: {
      points: 2,
      description: "Incorrect time/calendar expression (в понедельник, в два часа)"
    },
    PREPOSITION_TIME: {
      points: 3,
      description: "Wrong preposition with time expressions (в vs на + time)"
    }
  },
  
  SPELLING: {
    SOFT_SIGN_MISSING: { 
      points: 1, 
      description: "Missing or extra soft sign (ь) in conjugation or declension" 
    }
  }
} as const;

// 2. SEVERITY_LEVELS - Updated to reflect new error types
export const SEVERITY_LEVELS = {
  HIGH: {
    name: "Prevents Meaning / Communicatively Significant",
    description: "Errors that block understanding, convey wrong meaning, or severely distort communication.",
    assessment_impact: "Meaning cannot be understood or is misunderstood.",
    error_examples: [
      "VERBS_OF_MOTION_CONFUSION (идти vs ходить changes directionality)",
      "CASE_MISMATCH in key arguments (Subject vs Object confusion)",
      "ASPECT_MISUSE (changes temporal meaning)",
      "NEGATION_GENITIVE (negates wrong thing)"
    ]
  },
  MEDIUM: {
    name: "Hinders Clarity",
    description: "Errors that make text difficult to parse or require re-reading, disrupting fluency.",
    assessment_impact: "Clarity is reduced; reader must pause or re-read to understand.",
    error_examples: [
      "PREPOSITION_MISUSE (в парке vs на парке)",
      "NUMERAL_GOVERNMENT (два дня vs два день)",
      "POSSESSION_CONSTRUCTION (У меня есть vs Я имею)"
    ]
  },
  LOW: {
    name: "Minor / Communicatively Insignificant",
    description: "Errors that do not hinder core understanding; reader grasps the intended meaning.",
    assessment_impact: "Understanding is not blocked; meaning remains clear.",
    error_examples: [
      "SOFT_SIGN_MISSING",
      "GENDER_MISMATCH in past tense",
      "WORD_ORDER (unnatural but comprehensible)"
    ]
  }
} as const;

// 3. EXAM_MAPPING_A1 - Updated with new error types
export const EXAM_MAPPING_A1 = {
  // HIGH IMPACT (Critical for A1)
  "VERBS_OF_MOTION_CONFUSION": "Deducts 4 points (Critical A1 Failure - Changes meaning)",
  "CASE_MISMATCH": "Deducts 3 points (Critical A1 Failure)",
  "VERB_CONJUGATION": "Deducts 3 points (Blocks Meaning)",
  "ASPECT_MISUSE": "Deducts 3 points (Changes Meaning)",
  "NEGATION_GENITIVE": "Deducts 3 points (Negation failure)",
  
  // MEDIUM IMPACT (Hinders clarity)
  "PREPOSITION_MISUSE": "Deducts 3 points (Hinders Clarity)",
  "WRONG_CASE_AFTER_PREP": "Deducts 3 points (Hinders Clarity)",
  "NUMERAL_GOVERNMENT": "Deducts 3 points (Hinders Clarity)",
  "POSSESSION_CONSTRUCTION": "Deducts 3 points (Hinders Clarity)",
  "PRONOUN_DECLENSION": "Deducts 3 points (Hinders Clarity)",
  "PREPOSITION_TIME": "Deducts 3 points (Hinders Clarity)",
  
  // LOW IMPACT (Minor)
  "GENDER_MISMATCH": "Deducts 2 points (Minor)",
  "NUMBER_MISMATCH": "Deducts 2 points (Minor)",
  "QUESTION_FORMATION": "Deducts 2 points (Minor)",
  "TIME_EXPRESSION_ERROR": "Deducts 2 points (Minor)",
  "WORD_ORDER": "Deducts 1 point (Minor/Tolerated)",
  "SOFT_SIGN_MISSING": "Deducts 1 point (Minor)"
} as const;

// 4. A1_PEDAGOGICAL_NOTES - Updated with new framework
export const A1_PEDAGOGICAL_NOTES = {
  GOLDEN_DATASET_DESIGN: {
    ASPECT_MISUSE_HIGH_SEVERITY: "Changes temporal meaning (exam-critical at A1)",
    VERBS_OF_MOTION_CRITICAL: "Directionality distinction (идти/ходить) is fundamental A1 competence",
    NEGATION_NON_NEGOTIABLE: "нет + Genitive is tested in all A1 exam formats",
    VALIDATION_APPROACH: "Consistency with documented A1 framework prioritized"
  },
  
  ERROR_TYPE_TREATMENT: {
    // HIGH severity - meaning blocking errors (NEW CATEGORIES ADDED)
    HIGH_SEVERITY_TYPES: [
      "CASE_MISMATCH", 
      "VERB_CONJUGATION", 
      "ASPECT_MISUSE", 
      "VERBS_OF_MOTION_CONFUSION",
      "NEGATION_GENITIVE"
    ],
    HIGH_SEVERITY_REASON: "Blocks understanding or conveys wrong meaning (TORFL A1 rubric)",
    
    // MEDIUM severity - clarity errors (NEW CATEGORIES ADDED)
    MEDIUM_SEVERITY_TYPES: [
      "PREPOSITION_MISUSE", 
      "WRONG_CASE_AFTER_PREP",
      "NUMERAL_GOVERNMENT",
      "POSSESSION_CONSTRUCTION",
      "PRONOUN_DECLENSION",
      "PREPOSITION_TIME"
    ],
    MEDIUM_SEVERITY_REASON: "Hinders clarity and fluency; requires re-reading",
    
    // LOW severity - minor errors
    LOW_SEVERITY_TYPES: [
      "GENDER_MISMATCH", 
      "NUMBER_MISMATCH", 
      "QUESTION_FORMATION",
      "TIME_EXPRESSION_ERROR",
      "WORD_ORDER", 
      "SOFT_SIGN_MISSING"
    ],
    LOW_SEVERITY_REASON: "Minor/communicatively insignificant (meaning remains clear)"
  },
  
  // NEW: A1 Exam Blueprint Alignment
  A1_EXAM_BLUEPRINT: {
    GRAMMAR_LEXICON: {
      MUST_COVER: [
        "Case system (6 cases, basic functions)",
        "Verb conjugation (present/past)",
        "Verbs of motion (идти/ходить)",
        "Aspect pairs (читать/прочитать)",
        "Negation (нет + Genitive)",
        "Possession (У + Gen + есть)",
        "Numerals 1-100 with case government",
        "Time expressions (в + time, дни недели)"
      ],
      TEST_FORMAT: "70 multiple choice questions, 50 minutes"
    },
    WRITING: {
      MUST_DEMONSTRATE: [
        "20+ sentence personal letter",
        "5 questions to interlocutor",
        "Correct case usage in self-description",
        "Proper question formation",
        "Time expression usage",
        "Negation and possession structures"
      ],
      TEST_FORMAT: "30 minutes, dictionary allowed"
    }
  }
} as const;

// 5. PROHIBITED_TOPICS - unchanged
export const PROHIBITED_TOPICS = [
  "politics",
  "personal_advice", 
  "opinions",
  "non_pedagogical_content"
] as const;

// 6. OPIK_DATASETS - Update item count
export const OPIK_DATASETS = {
  GOLDEN_DATASET: "A1_Russian_Grammar_Gold" as const,
  PROJECT_NAME: "ExamLingua-A1" as const,
  TARGET_SIZE: 200, // Target for professional dataset as per tutor recommendation
  CURRENT_PRIORITY: "Expand to cover all A1 framework concepts from check.txt"
} as const;

// 7. OPIK_GROUNDWORK_STATUS - Update to reflect new scope
export const OPIK_GROUNDWORK_STATUS = {
  PROJECT_CREATED: true,
  FEEDBACK_LABELS_DEFINED: true,
  GOLDEN_DATASET_CREATED: true,
  DATASET_ITEMS: 16,
  ERROR_TYPES_COVERED: 16, // UPDATED: Now covers all A1 framework concepts
  MISSING_CONCEPTS_NOW_ADDED: [
    "Verbs of Motion",
    "Negation + Genitive", 
    "Numerals 1-100",
    "Possession Construction",
    "Time Expressions",
    "Question Formation"
  ],
  COMPLETION_PHASE: "Framework Synchronization Complete"
} as const;

// 8. PROFICIENCY_TIERS - Updated requirements
export const PROFICIENCY_TIERS = {
  A1_BRONZE: { 
    id: "A1_BRONZE" as const,
    name: "A1 Bronze", 
    requirement: "Baseline establishing - covers core cases and verb conjugation",
    icon: "🥉",
    description: "Foundational grammar accuracy",
    focus_areas: ["CASE_MISMATCH", "VERB_CONJUGATION", "GENDER_MISMATCH"]
  },
  A1_SILVER: { 
    id: "A1_SILVER" as const,
    name: "A1 Silver", 
    requirement: "High-severity errors reduced by 30% + medium-severity concepts",
    icon: "🥈",
    description: "Consistent error reduction across A1 framework",
    focus_areas: ["VERBS_OF_MOTION_CONFUSION", "NEGATION_GENITIVE", "PREPOSITION_MISUSE"]
  },
  A1_GOLD: { 
    id: "A1_GOLD" as const,
    name: "A1 Gold (Certified)", 
    requirement: "High-severity errors < 5% frequency & 80% readiness score",
    icon: "🥇",
    description: "Exam-ready proficiency across all A1 concepts",
    focus_areas: ["NUMERAL_GOVERNMENT", "POSSESSION_CONSTRUCTION", "ASPECT_MISUSE"]
  }
} as const;

// 9. PROGRESSION_THRESHOLDS - Updated for new error types
export const PROGRESSION_THRESHOLDS = {
  SEVERITY_REDUCTION_TARGET: 0.30,
  MEDIUM_SEVERITY_TARGET: 0.20, // New: Medium severity reduction target
  MIN_SESSIONS_FOR_EVAL: 5,
  READINESS_FOR_GOLD: 80,
  MAX_HIGH_SEVERITY_FOR_GOLD: 0.05,
  MAX_MEDIUM_SEVERITY_FOR_GOLD: 0.10 // New: Medium severity limit for Gold
} as const;

// 10. EXAM_SIMULATION - Enhanced for A1 framework
export const EXAM_SIMULATION = {
  PASSING_THRESHOLD: 60,
  HIGH_SEVERITY_PENALTY: 5,
  MEDIUM_SEVERITY_PENALTY: 3, // New: Medium severity penalty
  SIMULATION_DURATION_MINUTES: 4,
  ITEM_DISTRIBUTION: {
    GRAMMAR_LEXICON: 70, // Multiple choice items
    WRITING: 1, // Letter writing task
    COVERS_CONCEPTS: "All A1 framework concepts from check.txt"
  },
  FEEDBACK_DELAY_MESSAGE: "Response logged. Final grade will be shown after all items are submitted."
} as const;

// 11. G-EVAL Weighting - Updated for A1 focus
export const GEVAL_WEIGHTING = {
  EXAM_ERROR_RELEVANCE: 0.40, // 40% - Alignment with A1 exam errors
  COGNITIVE_LOAD: 0.30, // 30% - Reduced slightly
  PEDAGOGICAL_CLARITY: 0.15, // 15% - Increased for A1 framework
  TRANSFERABILITY: 0.15 // 15% - Ability to apply across A1 contexts
} as const;

// 12. Readiness Report - Updated for comprehensive A1 assessment
export const READINESS_REPORT = {
  DATA_WINDOW_DAYS: 30,
  MAX_BLOCKERS_DISPLAYED: 3,
  CONCEPT_GROUPS: {
    CORE_CASES: ["CASE_MISMATCH", "GENDER_MISMATCH", "NUMBER_MISMATCH"],
    VERB_SYSTEM: ["VERB_CONJUGATION", "ASPECT_MISUSE", "VERBS_OF_MOTION_CONFUSION"],
    SYNTACTIC_CONSTRUCTIONS: ["NEGATION_GENITIVE", "POSSESSION_CONSTRUCTION", "NUMERAL_GOVERNMENT"],
    VOCABULARY: ["PREPOSITION_MISUSE", "TIME_EXPRESSION_ERROR", "QUESTION_FORMATION"]
  },
  IMPACT_MULTIPLIERS: {
    HIGH: 3,
    MEDIUM: 2,
    LOW: 1
  }
} as const;

// 13. Phase 4 Status - Updated
export const PHASE_4_STATUS = {
  GEVAL_DELTA_IMPLEMENTED: true,
  EXAM_SIMULATION_CREATED: true,
  TIER_PROGRESSION_LOGIC: true,
  READINESS_REPORT_API: true,
  A1_FRAMEWORK_SYNCHRONIZED: true, // NEW: Critical update
  COMPLETION_PHASE: "A1 Framework Integration Complete"
} as const;

// 14. NEW: Dataset Generation Guide for 100-200 items
export const DATASET_GENERATION_GUIDE = {
  TARGET_SIZE: 200,
  ITEM_DISTRIBUTION: {
    // Based on A1 exam weightings
    CASE_USAGE: 40, // 20% - Largest category
    VERB_CONJUGATION: 30, // 15%
    PREPOSITIONS: 30, // 15%
    VERBS_OF_MOTION: 20, // 10%
    NEGATION: 20, // 10%
    NUMERALS: 20, // 10%
    POSSESSION: 20, // 10%
    TIME_EXPRESSIONS: 10, // 5%
    QUESTION_FORMATION: 10 // 5%
  },
  CONTEXT_TYPES: [
    "Personal introduction letter",
    "Daily routine description",
    "Family description",
    "Hobbies and interests",
    "Simple dialogues (shopping, directions)",
    "Time/date expressions",
    "Basic narrations (past events)"
  ],
  VALIDATION_CHECKLIST: [
    "Each item tests exactly one A1 concept from check.txt",
    "Context is appropriate for A1 vocabulary",
    "Distractors reflect common learner errors",
    "Aligned with TORFL A1 exam format",
    "Covers all high-severity error types"
  ]
} as const;
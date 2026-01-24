// domain/evaluation/error.types.ts
import { ERROR_TAXONOMY, SEVERITY_LEVELS } from "@/lib/constants";

export type Severity = keyof typeof SEVERITY_LEVELS;

export interface TraceMetadata {
  user_id: string;
  session_id: string;
  exam_level: "A1";
  target_grammar_concept: string;
  thread_id: string;
  user_input?: string;
  prompt_version?: string;
  user_frustration_level?: number; // Entity 5: Learner Experience (1-5)
  user_name?: string;
  user_email?: string;
  demo_purpose?: "showcase_hybrid" | "showcase_tracing";
  needs_immediate_review?: boolean; // Entity 7: Needs Immediate Review
}

export type ErrorTaxonomyType =
  | keyof typeof ERROR_TAXONOMY.GRAMMAR
  | keyof typeof ERROR_TAXONOMY.SYNTAX
  | keyof typeof ERROR_TAXONOMY.VOCABULARY
  | keyof typeof ERROR_TAXONOMY.SPELLING;

export interface GrammarError {
  type: ErrorTaxonomyType;
  description: string;
  incorrect_text: string;
  suggested_correction: string;
  rule_explanation: string;
  severity: Severity;
  position?: {
    start: number;
    end: number;
  };
  points_deducted: number;
}

export interface MorphologicalAnalysis {
  word: string;
  normal_form: string;
  tag: string;
  pos: string | null;
  gender: string | null;
  number: string | null;
  case: string | null;
  animacy: string | null;
  aspect: string | null;
  tense: string | null;
  person: string | null;
}

export interface Pymorphy3Detection {
  type: ErrorTaxonomyType;
  word: string;
  expected: string;
  actual: string;
  position: number;
  confidence: number;
}

export interface HybridAnalysis {
  pymorphy3_flags: string[];
  llm_flags: string[];
  combined_score: number;
  pipeline_step: "pymorphy_only" | "llm_enhanced";
  morphological_facts_used: number;
}

export interface ExecutionPatterns {
  rule_engine_latency_ms: number;
  llm_latency_ms: number;
  total_pipeline_latency_ms: number;
  pipeline_efficiency: "optimal" | "llm_heavy";
  bottleneck: "llm" | "morphology";
}

export interface LearnerExperience {
  clarity_score: number;
  is_beginner_friendly: boolean;
  frustration_risk: "low" | "medium" | "high";
  explanation_quality: number;
}

// Custom G-Eval Metric for Exam Alignment (from my_metrics.txt)
export interface GEvalReadinessScore {
  exam_error_relevance: number; // 1-5
  pedagogical_clarity: number; // 1-5
  cognitive_load: number; // 1-5 (A1 level)
  transferability: number; // 1-5
  overall_score: number; // 1-5
  justification: string;
}

export interface GrammarAnalysisOutput {
  score: number;
  is_grammatically_correct: boolean;
  errors: GrammarError[];
  breakdown: {
    grammar_score: number;
    vocabulary_score: number;
    syntax_score: number;
    spelling_score: number;
  };
  feedback_summary: string;
  confidence: number;
  needs_human_review: boolean;
  hybrid_analysis: HybridAnalysis;
  
  // ADD THIS LINE to resolve Error 6 [4, 5] - G-Eval "Secret Weapon" integration
  g_eval_readiness?: GEvalReadinessScore;

  trace_metadata: {
    trace_id: string;
    thread_id: string;
    spans_logged: number;
    execution_patterns: ExecutionPatterns;
    learner_experience: LearnerExperience;
  };
}
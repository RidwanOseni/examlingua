// agents/agent.types.ts
import { Severity, GrammarError, HybridAnalysis, TraceMetadata } from "@/domain/evaluation/error.types";

export type { TraceMetadata };
/**
 * Custom G-Eval Metric for Exam Alignment
 * Defines the rubric for the TORFL A1 "Secret Weapon" judge 
 */
export interface GEvalReadinessScore {
  exam_error_relevance: number; // 1-5
  pedagogical_clarity: number; // 1-5
  cognitive_load: number; // 1-5 (A1 level appropriate)
  transferability: number; // 1-5
  overall_score: number; // 1-5
  justification: string;
}

// Execution Performance Patterns
export interface ExecutionPatterns {
  rule_engine_latency_ms: number;
  llm_latency_ms: number;
  total_pipeline_latency_ms: number;
  pipeline_efficiency: "optimal" | "llm_heavy" | "rule_heavy";
  bottleneck: "morphology" | "llm" | "severity" | "feedback";
}

// Learner Experience Metrics
export interface LearnerExperience {
  clarity_score: number; // 1-5 (higher is clearer)
  is_beginner_friendly: boolean;
  frustration_risk: "low" | "medium" | "high";
  explanation_quality: number; // 1-5
}

/**
 * Main Pipeline Output
 * FIX: Moved this higher so ReviewItem can find the name [2]
 */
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
  // RECOMMENDED FIX: Add the G-Eval field here to support Phase 2 completion [3]
  g_eval_readiness?: GEvalReadinessScore;
  trace_metadata: {
    trace_id: string;
    thread_id: string;
    spans_logged: number;
    execution_patterns: ExecutionPatterns;
    learner_experience: LearnerExperience;
  };
}

export interface TraceContext {
  trace_id: string;
  span_hierarchy: ["grammar_error_detection", "severity_assignment", "feedback_generation"];
  thread_id: string;
}

/**
 * Human Review Item (Phase 5.1)
 * This now correctly references GrammarAnalysisOutput [1, 6]
 */
export interface ReviewItem {
  id: string;
  sentence: string;
  ai_output: GrammarAnalysisOutput; // Error resolved
  confidence: number;
  target_concept: string;
  status: "pending" | "approved" | "rejected";
  reviewer_note?: string;
  created_at: string;
  user_id: string;
}

// Exam-Critical Error Coverage Metric (from my_metrics.txt)
export interface ExamCriticalErrorCoverage {
  total_errors: number;
  exam_critical_errors: number; // CASE_MISMATCH, VERB_CONJUGATION, ASPECT_MISUSE
  coverage_percentage: number;
  improvement_since_last: number;
}

// Structured Output Compliance Metric (from my_metrics.txt)
export interface StructuredOutputCompliance {
  is_valid_json: boolean;
  has_required_fields: boolean;
  error_types_valid: boolean;
  severity_assigned: boolean;
  overall_compliance: number; // 0-1
}

// Pedagogical Guardrail Violation Types
export type GuardrailViolationType = 
  | "pedagogical_scope"      // Feedback too complex for A1
  | "hallucinated_rule"      // Invented grammar rule
  | "low_confidence"         // AI confidence < 0.75
  | "topic_violation"        // Non-pedagogical content
  | "none";                  // No violations
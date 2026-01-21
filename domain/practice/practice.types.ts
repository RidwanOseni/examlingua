// domain/practice/practice.types.ts
import { ERROR_TAXONOMY } from "@/lib/constants";
import { Severity, GrammarError } from "@/domain/evaluation/error.types";

// Phase 3.1: Adaptive Practice Generator
export interface DailyFocus {
  today_focus: string; // e.g., "Accusative case after transitive verbs"
  reason: string; // Why this focus gives highest improvement
  category: keyof typeof ERROR_TAXONOMY.GRAMMAR;
  priority: "HIGH" | "MEDIUM" | "LOW";
  estimated_improvement: number; // Percentage points
}

export interface ErrorHistoryEntry {
  id: string;
  userId: string;
  errorType: string;
  severity: Severity;
  timestamp: string;
  isResolved: boolean; // Used to track "Severity Reduction"
  context?: string; // The sentence where error occurred
  correction?: string; // How it was corrected
}

// Phase 3.1: Practice Generator Input (from practice_generator_prompt.txt)
export interface PracticeGeneratorInput {
  exam_name: string; // e.g., "TORFL A1"
  level: string; // e.g., "A1"
  error_type: string; // e.g., "CASE_MISMATCH"
  focus_rule: string; // e.g., "Accusative case after transitive verbs"
  user_id?: string; // For personalization
}

export interface DailyFocusSelectorInput {
  recent_errors: {
    type: string;
    severity: Severity;
    count: number;
    last_occurrence: string;
  }[];
  user_strengths?: string[]; // Known strengths to avoid over-practicing
  days_since_last_practice?: number;
}

// Phase 3.1: Practice Items
export interface PracticeItem {
  prompt: string;
  original?: string;
  corrected?: string;
  hint?: string; // Optional hint for fill-in-the-blank
  options?: string[]; // For multiple choice
  correct_option_index?: number;
}

export interface PracticeSessionOutput {
  practice_type: "sentence_correction" | "fill_blank" | "rewrite" | "multiple_choice";
  instructions: string;
  items: PracticeItem[];
  target_error_type: string;
  estimated_time_minutes: number;
  difficulty: "EASY" | "MEDIUM" | "HARD";
}

// Phase 3.2: Pedagogical Guardrails (from my_guardrails.txt)
export interface GuardrailViolation {
  type: "pedagogical_scope" | "hallucinated_rule" | "topic_violation" | "cognitive_overload";
  blocked_feedback: string;
  reason: string;
  severity: "warning" | "blocked";
  rule_violated: string;
  suggested_alternative?: string;
}

export interface GuardrailCheckResult {
  passed: boolean;
  violations: GuardrailViolation[];
  allowed_to_proceed: boolean;
  confidence_score: number;
}

// Phase 3.3: Content Safety
export interface ContentSafetyCheck {
  is_safe: boolean;
  flagged_categories: string[];
  moderation_score: number; // 0-1, where 1 is completely safe
  needs_intervention: boolean;
  safe_alternative?: string;
  risk_level: "LOW" | "MEDIUM" | "HIGH";
}

// Phase 4.1: Exam Simulation
export interface ExamSimulationResult {
  simulated_score: number; // e.g., 62
  would_pass: boolean;
  critical_errors: GrammarError[]; // What would fail them
  minor_errors: GrammarError[]; // What would lose marks
  passing_threshold: number; // e.g., 70
  time_taken_seconds: number;
  exam_conditions: {
    strict_timing: boolean;
    no_feedback: boolean;
    limited_attempts: boolean;
  };
}

// Phase 4.2: G-Eval Readiness Metric (from my_metrics.txt)
export interface GEvalScore {
  exam_error_relevance: number; // 1-5
  pedagogical_clarity: number; // 1-5
  cognitive_load: number; // 1-5 (A1 level appropriate)
  transferability: number; // 1-5
  overall_score: number; // 1-5
  justification: string;
  improvement_suggestions?: string[];
}

// Phase 4.3: Progression Logic
export interface SeverityReduction {
  error_type: string; // e.g., "CASE_MISMATCH"
  from: Severity; // Started as "HIGH"
  to: Severity; // Improved to "LOW"
  sessions_to_reduce: number; // Quantitative mastery metric
  first_occurrence: string;
  last_occurrence: string;
  practice_items_completed: number;
}

export interface ProficiencyTier {
  id: string;
  name: string; // e.g., "Novice", "Intermediate", "Advanced"
  description: string;
  required_achievements: {
    high_severity_errors_max: number;
    overall_accuracy_min: number;
    exam_simulation_score_min: number;
  };
  unlocked_features: string[]; // e.g., ["Exam Mode", "Advanced Grammar", "Expert Review"]
}

export interface ExamReadinessReport {
  overall_readiness: number; // Percentage
  readiness_delta: number; // Progress since last session
  main_blockers: {
    error_type: string;
    severity: Severity;
    frequency: number;
    trend: "INCREASING" | "DECREASING" | "STABLE";
  }[];
  strengths: string[];
  status: "FAIL" | "PASS" | "EXPERT_VERIFIED" | "NEEDS_REVIEW";
  next_recommended_actions: {
    action: string;
    priority: "HIGH" | "MEDIUM" | "LOW";
    estimated_time: number; // minutes
  }[];
}

// Phase 5: Human-in-the-Loop
export interface ReviewQueueItem {
  id: string;
  userId: string;
  sentence: string;
  ai_output: any; // Original AI analysis
  confidence: number; // From Phase 5.1
  target_concept: string;
  status: "pending" | "approved" | "rejected" | "in_review";
  reviewer_note?: string;
  reviewer_id?: string;
  reviewed_at?: string;
  created_at: string;
  flags: string[]; // Why it was escalated
}

export interface ExpertVerification {
  is_verified: boolean;
  verified_by: string;
  verified_at: string;
  verification_note: string;
  confidence_boost: number; // How much verification increases confidence
}

// Metrics tracking (from my_metrics.txt)
export interface ExamCriticalErrorCoverage {
  total_errors: number;
  exam_critical_errors: number; // CASE_MISMATCH, VERB_CONJUGATION, ASPECT_MISUSE
  coverage_percentage: number;
  improvement_since_last: number;
  target_coverage: number;
}

export interface StructuredOutputCompliance {
  is_valid_json: boolean;
  has_required_fields: boolean;
  error_types_valid: boolean;
  severity_assigned: boolean;
  overall_compliance: number; // 0-1
  validation_errors?: string[];
}

export interface AnswerRelevanceScore {
  is_relevant: boolean;
  relevance_score: number; // 0-1
  off_topic_aspects?: string[];
  exam_alignment_score: number; // 0-1
}

export interface HallucinationDetection {
  has_hallucinations: boolean;
  hallucinated_content: string[];
  confidence_score: number; // 0-1
  correction_suggestions: string[];
}

// User progression tracking
export interface UserProgression {
  current_tier: string;
  high_severity_errors_remaining: number;
  exam_simulation_best_score: number;
  days_streak: number;
  total_practice_items: number;
  accuracy_rate: number; // 0-100
  last_assessment_date: string;
  next_assessment_recommended: string;
}

// Practice session analytics
export interface PracticeSessionAnalytics {
  session_id: string;
  user_id: string;
  start_time: string;
  end_time: string;
  practice_type: string;
  items_attempted: number;
  items_correct: number;
  accuracy_percentage: number;
  time_spent_seconds: number;
  errors_made: GrammarError[];
  guardrail_violations: GuardrailViolation[];
  gemini_calls: number;
  confidence_scores: number[];
  recommended_follow_up?: DailyFocus;
}

export type PracticeType = PracticeSessionOutput["practice_type"];
export type GuardrailType = GuardrailViolation["type"];
export type ReviewStatus = ReviewQueueItem["status"];
export type ProficiencyStatus = ExamReadinessReport["status"];
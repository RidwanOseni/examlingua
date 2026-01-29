// domain/practice/practice.types.ts
import { Severity } from "@/domain/evaluation/error.types";

// Phase 3.1: Adaptive Practice Generator
export interface DailyFocus {
  id?: string;
  today_focus: string;
  reason: string;
  error_type: string;
  priority: "HIGH" | "MEDIUM" | "LOW";
  estimated_improvement: number;
}

export interface PracticeGeneratorInput {
  exam_name: string;
  level: string;
  error_type: string;
  focus_rule: string;
  user_id?: string;
}

export interface PracticeItem {
  prompt: string;
  hint?: string;
  options?: string[];
  correct_answer?: string;
}

export interface PracticeSessionOutput {
  practice_type: "sentence_correction" | "fill_blank" | "rewrite" | "multiple_choice";
  instructions: string;
  items: PracticeItem[];
  target_error_type: string;
  estimated_time_minutes: number;
  difficulty: "EASY" | "MEDIUM" | "HARD";
}

export interface DailyFocusSelectorInput {
  recent_errors: {
    type: string;
    severity: Severity;
    count: number;
    last_occurrence: string;
  }[];
  user_strengths?: string[];
  days_since_last_practice?: number;
}

export interface PracticeGenerationTrace {
  trace_id: string;
  user_id: string;
  daily_focus: DailyFocus;
  practice_session: PracticeSessionOutput;
  generation_latency_ms: number;
  confidence_score: number;
  timestamp: string;
}
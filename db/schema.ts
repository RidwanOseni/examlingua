// db/schema.ts
import Database from "better-sqlite3";
import { ENV } from "@/config/env";

const db = new Database(ENV.DATABASE_URL);

/**
 * Initializes the database with all tables required for:
 * 1. User Profiles & Personalization
 * 2. Mastery Tracking & Exam Readiness
 * 3. Outcome-Based Gamification (Severity Reduction)
 * 4. Human-in-the-Loop Review Queue
 * 5. G-Eval Metrics Tracking (Phase 4 reporting)
 * 6. Prompt Version Management
 * 7. Daily Focus Table (Phase 3.1: Adaptive Practice)
 * 8. Session Logs Table (Observability)
 * 9. Guardrail Violations Table (Phase 3.2: Pedagogical Guardrails)
 */
export function initDB() {
  // 1. User Profile Table (Phase 1: Personalization)
  db.prepare(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      fullName TEXT NOT NULL,
      role TEXT DEFAULT 'learner',
      exam_level TEXT DEFAULT 'A1',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      last_login TEXT,
      preferences TEXT DEFAULT '{}'
    )
  `).run();

  // 2. Mastery Tracking Table (Phase 1: Mastery Tracking)
  db.prepare(`
    CREATE TABLE IF NOT EXISTS user_stats (
      user_id TEXT PRIMARY KEY,
      daily_streak INTEGER DEFAULT 0,
      total_sessions INTEGER DEFAULT 0,
      total_questions_answered INTEGER DEFAULT 0,
      total_errors_detected INTEGER DEFAULT 0,
      current_readiness_score REAL DEFAULT 0.0,
      last_readiness_update TEXT,
      high_severity_errors_count INTEGER DEFAULT 0,
      medium_severity_errors_count INTEGER DEFAULT 0,
      low_severity_errors_count INTEGER DEFAULT 0,
      last_session_date TEXT,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `).run();

  // 3. Error History Table (Phase 1: Severity Reduction Tracking)
  db.prepare(`
    CREATE TABLE IF NOT EXISTS error_history (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      trace_id TEXT NOT NULL,
      error_type TEXT NOT NULL,
      error_category TEXT NOT NULL, -- GRAMMAR, SYNTAX, VOCABULARY, SPELLING
      severity TEXT NOT NULL, -- HIGH, MEDIUM, LOW
      sentence TEXT NOT NULL,
      corrected_sentence TEXT,
      points_deducted INTEGER DEFAULT 0,
      timestamp TEXT DEFAULT CURRENT_TIMESTAMP,
      is_resolved INTEGER DEFAULT 0,
      resolved_at TEXT,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `).run();

  // 4. Human Review Queue Table (Phase 5.1: Confidence-Driven Escalation)
  db.prepare(`
    CREATE TABLE IF NOT EXISTS review_items (
      id TEXT PRIMARY KEY,
      trace_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      error_history_id TEXT,
      sentence TEXT NOT NULL,
      ai_output TEXT NOT NULL, -- Full GrammarAnalysisOutput JSON
      confidence REAL NOT NULL,
      target_concept TEXT,
      status TEXT DEFAULT 'pending', -- pending, approved, rejected, expert_verified
      reviewer_note TEXT,
      reviewed_by TEXT,
      reviewed_at TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY(error_history_id) REFERENCES error_history(id) ON DELETE SET NULL
    )
  `).run();

  // 5. Evaluation Metrics Table (Phase 4: G-Eval Reporting)
  db.prepare(`
    CREATE TABLE IF NOT EXISTS evaluation_metrics (
      id TEXT PRIMARY KEY,
      trace_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      metric_type TEXT NOT NULL, -- G-EVAL-A1, STRUCTURED_OUTPUT, etc.
      exam_error_relevance INTEGER CHECK(exam_error_relevance BETWEEN 1 AND 5),
      pedagogical_clarity INTEGER CHECK(pedagogical_clarity BETWEEN 1 AND 5),
      cognitive_load INTEGER CHECK(cognitive_load BETWEEN 1 AND 5),
      transferability INTEGER CHECK(transferability BETWEEN 1 AND 5),
      overall_score INTEGER CHECK(overall_score BETWEEN 1 AND 5),
      justification TEXT NOT NULL,
      prompt_version TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `).run();

  // 6. Prompt Versions Table (Entity 1: Prompt Library Versioning)
  db.prepare(`
    CREATE TABLE IF NOT EXISTS prompt_versions (
      id TEXT PRIMARY KEY,
      prompt_name TEXT NOT NULL, -- grammar-expert-a1, geval-judge-a1, etc.
      prompt_content TEXT NOT NULL,
      version TEXT NOT NULL, -- v1.0, v1.1, etc.
      description TEXT,
      metadata TEXT DEFAULT '{}',
      is_active INTEGER DEFAULT 1,
      created_by TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `).run();

  // 7. Daily Focus Table (Phase 3.1: Adaptive Practice)
  db.prepare(`
    CREATE TABLE IF NOT EXISTS daily_focus (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      focus_date TEXT NOT NULL,
      grammar_concept TEXT NOT NULL,
      error_type TEXT NOT NULL,
      reason TEXT,
      practice_items TEXT, -- JSON array of practice items
      completed INTEGER DEFAULT 0,
      performance_score REAL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
      UNIQUE(user_id, focus_date)
    )
  `).run();

  // 8. Session Logs Table (Observability)
  db.prepare(`
    CREATE TABLE IF NOT EXISTS session_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      session_id TEXT NOT NULL,
      trace_id TEXT NOT NULL,
      start_time TEXT DEFAULT CURRENT_TIMESTAMP,
      end_time TEXT,
      duration_seconds INTEGER,
      errors_detected INTEGER DEFAULT 0,
      score REAL,
      confidence REAL,
      needs_review INTEGER DEFAULT 0,
      metadata TEXT DEFAULT '{}',
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `).run();

  // 9. Guardrail Violations Table (Phase 3.2: Pedagogical Guardrails)
  db.prepare(`
    CREATE TABLE IF NOT EXISTS guardrail_violations (
      id TEXT PRIMARY KEY,
      trace_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      violation_type TEXT NOT NULL, -- pedagogical_scope, hallucinated_rule, etc.
      severity TEXT NOT NULL,       -- warning, blocked
      content_snippet TEXT,
      reason TEXT NOT NULL,
      timestamp TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `).run();

  // 10. Performance Optimization Indexes
  db.prepare(`
    CREATE INDEX IF NOT EXISTS idx_error_history_user_date
    ON error_history(user_id, timestamp DESC)
  `).run();

  db.prepare(`
    CREATE INDEX IF NOT EXISTS idx_error_history_severity
    ON error_history(severity, error_type)
  `).run();

  db.prepare(`
    CREATE INDEX IF NOT EXISTS idx_review_items_status
    ON review_items(status, confidence, created_at DESC)
  `).run();

  db.prepare(`
    CREATE INDEX IF NOT EXISTS idx_evaluation_metrics_user_score
    ON evaluation_metrics(user_id, overall_score DESC, created_at DESC)
  `).run();

  db.prepare(`
    CREATE INDEX IF NOT EXISTS idx_user_stats_readiness
    ON user_stats(current_readiness_score DESC, last_session_date)
  `).run();

  db.prepare(`
    CREATE INDEX IF NOT EXISTS idx_daily_focus_user_date
    ON daily_focus(user_id, focus_date DESC)
  `).run();

  db.prepare(`
    CREATE INDEX IF NOT EXISTS idx_session_logs_trace
    ON session_logs(trace_id, session_id)
  `).run();

  db.prepare(`
    CREATE INDEX IF NOT EXISTS idx_prompt_versions_active
    ON prompt_versions(prompt_name, is_active, version DESC)
  `).run();

  // 11. Guardrail Violations Index
  db.prepare(`
    CREATE INDEX IF NOT EXISTS idx_guardrail_trace ON guardrail_violations(trace_id)
  `).run();

  console.log("✅ Database schema initialized with all competition tables including guardrail_violations");
}

// Execute the initialization
initDB();

export default db;
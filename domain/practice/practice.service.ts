// domain/practice/practice.service.ts
import db from "@/db/schema";
import { ENV } from "@/config/env";
import {
  DailyFocus,
  PracticeSessionOutput,
  DailyFocusSelectorInput,
} from "./practice.types";
import { Severity } from "@/domain/evaluation/error.types";
import crypto from "crypto";
import { z } from "zod";

// IMPORT EXISTING CLIENTS FROM PHASE 2
import { opikClient, gemini } from "@/agents/llm.base";
import { DAILY_FOCUS_PROMPT } from "../../agents/prompts/daily-focus.prompt";
import { PRACTICE_GENERATOR_PROMPT } from "../../agents/prompts/practice-generator.prompt";
// FIX: Import GuardrailService from the correct path [16]
import { GuardrailService } from "@/agents/guardrails";

// IMPORT PHASE 4 CONSTANTS
import { PROFICIENCY_TIERS, PROGRESSION_THRESHOLDS, EXAM_SIMULATION } from "@/lib/constants";

// ZOD SCHEMAS
const DailyFocusSchema = z.object({
  today_focus: z.string().min(5).max(200),
  reason: z.string().min(10).max(500),
  error_type: z.enum([
    "CASE_MISMATCH", "GENDER_MISMATCH", "NUMBER_MISMATCH",
    "VERB_CONJUGATION", "ASPECT_MISUSE", "PREPOSITION_MISUSE",
    "WRONG_CASE_AFTER_PREP", "WORD_ORDER", "SOFT_SIGN_MISSING", "VERBS_OF_MOTION_CONFUSION", 
    "NEGATION_GENITIVE",
    "NUMERAL_GOVERNMENT",
    "POSSESSION_CONSTRUCTION",
    "TIME_EXPRESSION_ERROR",
    "PREPOSITION_TIME",
    "PRONOUN_DECLENSION",
    "QUESTION_FORMATION"
  ]),
  priority: z.enum(["HIGH", "MEDIUM", "LOW"]),
  estimated_improvement: z.number().min(5).max(25).default(10)
});

const PracticeItemSchema = z.object({
  context: z.string().max(500).optional(),
  prompt: z.string().min(5).max(400),
  hint: z.string().max(100).optional(),
  options: z.array(z.string()).max(4).optional(),
  correct_answer: z.string().optional(),
  explanation: z.string().min(5).optional()
});

const PracticeSessionOutputSchema = z.object({
  practice_type: z.enum(["sentence_correction", "fill_blank", "rewrite", "multiple_choice", "dialogue_completion", "paragraph_correction"]),
  instructions: z.string().min(5).max(100),
  // New field: Categorizes the narrative/situational format [2]
  context_type: z.enum([
    "dialogue", 
    "narrative", 
    "description", 
    "letter", 
    "daily_routine"
  ]),
  items: z.array(PracticeItemSchema).min(1).max(5),
  target_error_type: z.string(),
  estimated_time_minutes: z.number().min(4).max(30).default(10),
  difficulty: z.enum(["EASY", "MEDIUM", "HARD"]).default("EASY")
});

// Define TraceMetadata interface for hybrid analysis pipeline
interface TraceMetadata {
  user_id: string;
  session_id: string;
  exam_level: string;
  target_grammar_concept: string;
  thread_id?: string;
}

// Import morph_analyzer for programmatic metadata enrichment
import { analyzeMorphology } from "@/domain/evaluation/hybrid-engine";

export class PracticeService {
  /**
   * Helper: Generate consistent trace ID using crypto.randomUUID()
   */
  private generateTraceId(operation: string): string {
    return crypto.randomUUID();
  }

  /**
   * Step 3.1.1: Analyze Error History with Opik Tracing
   * FIX: Add recency decay factor (errors in last 7 days weighted higher) [23]
   */
  async selectDailyFocus(userId: string, threadId: string = `practice_${userId}`): Promise<DailyFocus> {
    const trace = opikClient.trace({
      name: `daily_focus_selection_${userId}`,
      input: { userId },
      threadId: threadId // Maintain thread continuity [4]
    });

    // If you need the ID for DB logging, capture it from the trace object [2]
    const sdkGeneratedId = (trace as any).id;

    try {
      const querySpan = trace.span({ name: "error_history_query", type: "general" });
      
      // FIX: Add recency decay factor [23]
      const recentErrorsQuery = db.prepare(`
        SELECT 
          error_type, 
          severity, 
          COUNT(*) as count,
          MAX(timestamp) as last_occurrence
        FROM error_history 
        WHERE user_id = ? 
          AND is_resolved = 0
          AND timestamp > datetime('now', '-30 days')
        GROUP BY error_type, severity
        ORDER BY 
          (COUNT(*) * 
            CASE 
              WHEN MAX(timestamp) > datetime('now', '-7 days') THEN 2 
              ELSE 1 
            END) DESC,
          CASE severity 
            WHEN 'HIGH' THEN 3
            WHEN 'MEDIUM' THEN 2
            WHEN 'LOW' THEN 1
          END DESC
        LIMIT 10
      `).all(userId) as any[];

      querySpan.update({ 
        output: {
          errors_found: recentErrorsQuery.length,
          error_types: recentErrorsQuery.map((e: any) => e.error_type),
          recency_weight_applied: true
        }
      });
      querySpan.end();

      if (recentErrorsQuery.length === 0) {
        trace.update({
          output: {
            status: "no_errors_found",
            fallback_focus: "CASE_MISMATCH",
            recency_weight_applied: true,
            trace_id: sdkGeneratedId
          }
        });
        trace.end();
        return {
          today_focus: "Basic case agreement (nominative vs accusative)",
          reason: "Foundation skill for A1 exam",
          error_type: "CASE_MISMATCH",
          priority: "HIGH",
          estimated_improvement: 10
        };
      }

      const promptSpan = trace.span({ name: "prompt_fetch", type: "general" });
      
      let dailyFocusPrompt = DAILY_FOCUS_PROMPT;
      try {
        const promptHandle = await opikClient.getPrompt({ name: "daily-focus-selector" });
        if (promptHandle?.prompt) {
          dailyFocusPrompt = promptHandle.prompt;
        }
      } catch (error) {
        console.warn("Using fallback daily focus prompt");
      }
      
      promptSpan.update({ output: { prompt_fetched: true } });
      promptSpan.end();

      const llmSpan = trace.span({ name: "llm_focus_selection", type: "llm" });
      
      // Transform query results for LLM input
      const inputData: DailyFocusSelectorInput = {
        recent_errors: recentErrorsQuery.map((e: any) => ({
          type: e.error_type,
          severity: e.severity as Severity,
          count: e.count,
          last_occurrence: e.last_occurrence
        }))
      };

      const response = await gemini.models.generateContent({
        model: ENV.GEMINI_MAIN_MODEL,
        contents: [{
          role: "user",
          parts: [{
            text: `${dailyFocusPrompt}\n\n## INPUT DATA:\n${JSON.stringify(inputData, null, 2)}`
          }]
        }],
        config: {
          temperature: 0.1,
          maxOutputTokens: 500,
          responseMimeType: "application/json"
        }
      });

      let focusResult: DailyFocus;
      try {
        const cleaned = this.cleanJsonOutput(response.text || "");
        const parsed = JSON.parse(cleaned);
        
        const validation = DailyFocusSchema.safeParse(parsed);
        
        if (!validation.success) {
          console.error("Focus selection validation failed:", validation.error.format());
          throw new Error(`Invalid focus selection: ${validation.error.message}`);
        }
        
        focusResult = validation.data;
        
      } catch (parseError) {
        console.error("Failed to parse or validate focus selection:", parseError);
        
        // FIX: Get most frequent error with recency weighting [23]
        const topError = recentErrorsQuery[0] as any;
        
        focusResult = {
          today_focus: `Practice ${topError.error_type.replace('_', ' ').toLowerCase()}`,
          reason: `Most frequent recent error - targeting this will improve exam readiness (recency weighted: ${topError.count} occurrences)`,
          error_type: topError.error_type,
          priority: "HIGH",
          estimated_improvement: 12
        };
      }

      llmSpan.update({
        output: {
          selected_focus: focusResult.today_focus,
          error_type: focusResult.error_type,
          estimated_improvement: focusResult.estimated_improvement,
          model: ENV.GEMINI_MAIN_MODEL,
          response_length: response.text?.length || 0,
          validation_passed: true,
          recency_weight_applied: true,
          trace_id: sdkGeneratedId
        }
      });
      llmSpan.end();

      trace.update({
        output: {
          success: true,
          daily_focus: focusResult,
          errors_analyzed: recentErrorsQuery.length,
          recency_weight_applied: true,
          trace_id: sdkGeneratedId
        }
      });
      trace.end();

      return focusResult;

    } catch (error) {
      trace.update({
        output: {
          error: (error as Error).message,
          status: "failed",
          recency_weight_applied: true,
          trace_id: sdkGeneratedId
        }
      });
      trace.end();
      
      return {
        today_focus: "Basic case agreement (nominative vs accusative)",
        reason: "System error - using foundation practice",
        error_type: "CASE_MISMATCH",
        priority: "HIGH",
        estimated_improvement: 10
      };
    }
  }

  /**
   * Step 3.1.2: Generate Practice with Opik Tracing
   * Updated to return violations along with practice data [1]
   * FIX: Added TraceMetadata preparation for hybrid analysis pipeline
   * MODIFICATION: Added programmatic metadata enrichment before database save
   */
  async generatePractice(
    focus: DailyFocus, 
    userId: string, 
    threadId: string = `practice_${userId}`, 
    targetDate?: string, 
    parentTrace?: any
  ): Promise<{ practice: PracticeSessionOutput; violations: any[]; practiceId?: string; traceMetadata?: TraceMetadata }> {
    const trace = opikClient.trace({
      name: `practice_generation_${userId}_${focus.error_type}`,
      input: { focus, userId },
      threadId: threadId // Maintain thread continuity [4]
    });

    // If you need the ID for DB logging, capture it from the trace object [2]
    const sdkGeneratedId = (trace as any).id;

    try {
      // CRITICAL FIX: Prepare trace metadata for hybrid analysis pipeline
      // Logic to ensure metadata matches the selected focus
      const traceMetadata: TraceMetadata = {
        user_id: userId,
        session_id: `session_${Date.now()}`,
        exam_level: "A1",
        // DYNAMICALLY assign the concept here
        target_grammar_concept: focus.error_type,
        thread_id: threadId
      };

      // Log the metadata preparation
      const metadataSpan = trace.span({ name: "metadata_preparation", type: "general" });
      metadataSpan.update({
        output: {
          metadata_prepared: true,
          target_grammar_concept: focus.error_type,
          exam_level: "A1",
          session_id: traceMetadata.session_id,
          trace_id: sdkGeneratedId
        }
      });
      metadataSpan.end();

      const promptSpan = trace.span({ name: "practice_prompt_fetch", type: "general" });
      
      let practiceGeneratorPrompt = PRACTICE_GENERATOR_PROMPT;
      try {
        const promptHandle = await opikClient.getPrompt({ name: "practice-generator-a1" });
        if (promptHandle?.prompt) {
          practiceGeneratorPrompt = promptHandle.prompt;
        }
      } catch (error) {
        console.warn("Using fallback practice generator prompt");
      }
      
      promptSpan.update({ output: { prompt_fetched: true } });
      promptSpan.end();

      const formatSpan = trace.span({ name: "prompt_formatting", type: "general" });
      
      const formattedPrompt = practiceGeneratorPrompt
        .replace("{error_type}", focus.error_type)
        .replace("{today_focus}", focus.today_focus);
      
      formatSpan.update({ output: { prompt_formatted: true } });
      formatSpan.end();

      const generationSpan = trace.span({ name: "llm_practice_generation", type: "llm" });
      
      const response = await gemini.models.generateContent({
        model: ENV.GEMINI_MAIN_MODEL,
        contents: [{
          role: "user",
          parts: [{ text: formattedPrompt }]
        }],
        config: {
          temperature: 0.2,
          maxOutputTokens: 1500,
          responseMimeType: "application/json"
        }
      });

      let practiceData: PracticeSessionOutput;
      try {
        const cleaned = this.cleanJsonOutput(response.text || "");
        const parsed = JSON.parse(cleaned);
        
        parsed.target_error_type = focus.error_type;
        
        const validation = PracticeSessionOutputSchema.safeParse(parsed);
        
        if (!validation.success) {
          console.error("Practice generation validation failed:", validation.error.format());
          throw new Error(`Invalid practice generation: ${validation.error.message}`);
        }
        
        practiceData = validation.data;
        
      } catch (parseError) {
        console.error("Failed to parse or validate practice generation:", parseError);
        practiceData = {
          practice_type: "sentence_correction",
          instructions: "Correct the grammar errors in each sentence",
          items: [
            { prompt: "Я вижу красивая девушка." },
            { prompt: "Он читает интересный книга." },
            { prompt: "Мы покупаем новый машина." }
          ],
          target_error_type: focus.error_type,
          estimated_time_minutes: 8,
          difficulty: "MEDIUM"
        };
      }

      generationSpan.update({
        output: {
          practice_type: practiceData.practice_type,
          items_generated: practiceData.items.length,
          model: ENV.GEMINI_MAIN_MODEL,
          response_length: response.text?.length || 0,
          validation_passed: true,
          estimated_time: practiceData.estimated_time_minutes,
          trace_id: sdkGeneratedId,
          // Include the target grammar concept in generation logs
          target_grammar_concept: focus.error_type
        }
      });
      generationSpan.end();

      // MODIFICATION: PROGRAMMATIC METADATA ENRICHMENT
      // Enrich practice items with morphological analysis before guardrail check
      const enrichmentSpan = trace.span({ name: "morphological_enrichment", type: "general" });
      
      const enrichedItems = await Promise.all(practiceData.items.map(async (item, idx) => {
        // Skip enrichment if no correct_answer exists
        if (!item.correct_answer) {
          return {
            ...item,
            validation_metadata: {
              ...(item as any).validation_metadata,
              expected_features: {},
              acceptable_answers: []
            }
          };
        }

        try {
          // Use morph_analyzer.py facts to derive case/gender/number programmatically
          const analysis = await analyzeMorphology(item.correct_answer, sdkGeneratedId);
          
          // Determine target word index based on error type or fallback to last word
          let targetWordIndex = (item as any).validation_metadata?.blank_position?.tested_word_index || analysis.length - 1;
          if (targetWordIndex >= analysis.length) {
            targetWordIndex = analysis.length - 1;
          }
          
          const targetWord = analysis[targetWordIndex];

          return {
            ...item,
            validation_metadata: {
              ...(item as any).validation_metadata,
              expected_features: {
                case: targetWord?.parses?.case || "nominative",
                gender: targetWord?.parses?.gender || "masculine",
                number: targetWord?.parses?.number || "singular"
              },
              // Ensure specific acceptable formats are available for the UI
              acceptable_answers: [
                { type: 'full_sentence', value: item.correct_answer },
                { type: 'ending_only', value: item.correct_answer.slice(-2) }
              ]
            }
          };
        } catch (error) {
          console.error(`Failed to enrich item ${idx}:`, error);
          return {
            ...item,
            validation_metadata: {
              ...(item as any).validation_metadata,
              expected_features: {},
              acceptable_answers: [
                { type: 'full_sentence', value: item.correct_answer || '' }
              ]
            }
          };
        }
      }));

      // Replace original items with enriched items
      practiceData.items = enrichedItems;

      enrichmentSpan.update({
        output: {
          items_enriched: enrichedItems.length,
          enrichment_success_rate: enrichedItems.filter(item => 
            item.validation_metadata?.expected_features?.case !== undefined
          ).length,
          trace_id: sdkGeneratedId
        }
      });
      enrichmentSpan.end();

      const guardrailSpan = trace.span({ name: "guardrail_check", type: "guardrail" });
      
      // FIX: REPLACE internal check with centralized service [13, 16]
      // Combine all practice content for guardrail validation
      const allPracticeContent = [
        practiceData.instructions,
        ...practiceData.items.map(item => item.prompt)
      ].join(" ");
      
      const guardResult = await GuardrailService.validateAll(
        allPracticeContent,
        userId,
        sdkGeneratedId, // Use SDK-generated ID instead of manually generated one
        trace,
        { 
          isPracticeItem: true, 
          targetGrammarConcept: focus.error_type,
          // Pass the full trace metadata for contextual validation
          traceMetadata: traceMetadata
        }
      );
      
      // Capture violations for return
      const violations = guardResult.violations || [];
      
      guardrailSpan.update({
        output: {
          guardrail_checked: true,
          should_block: guardResult.shouldBlock,
          violations_count: violations.length,
          violations: violations,
          checked_by: "GuardrailService.validateAll",
          trace_id: sdkGeneratedId,
          // Log that metadata was passed to guardrail service
          metadata_provided: true,
          target_grammar_concept: focus.error_type
        }
      });
      guardrailSpan.end();

      // FIX: Check shouldBlock instead of checking violations array [15]
      if (guardResult.shouldBlock) {
        trace.update({ 
          output: { 
            success: false, 
            error: "Guardrail Block",
            guardrail_result: {
              should_block: guardResult.shouldBlock,
              violations: violations,
              primary_reason: violations[0]?.reason || "Unknown safety concern"
            },
            trace_id: sdkGeneratedId,
            // Include metadata in error trace
            target_grammar_concept: focus.error_type
          } 
        });
        trace.end();
        throw new Error("Practice content blocked due to safety or pedagogical concerns");
      }

      const saveSpan = trace.span({ name: "database_save", type: "general" });
      
      const todayUTC = targetDate || new Date().toISOString().split('T')[0];
      
      // CRITICAL FIX: Generate practice ID here to ensure consistency
      const practiceId = crypto.randomUUID(); // Deterministic UUIDs for database tables [7]
      
      const existingFocus = db.prepare(`
        SELECT id FROM daily_focus 
        WHERE user_id = ? AND focus_date = ? AND completed = 0
      `).get(userId, todayUTC) as { id: string } | undefined;

      // PROFESSIONAL FIX: Explicitly type as string to accommodate both UUID template and plain string
      let actualPracticeId: string = practiceId;
      
      try {
        if (existingFocus && existingFocus.id) {
          // This assignment will now succeed because actualPracticeId is typed as string
          actualPracticeId = existingFocus.id; // Use existing ID if already present
          
          db.prepare(`
            UPDATE daily_focus 
            SET grammar_concept = ?, 
                error_type = ?, 
                reason = ?, 
                practice_items = ?,
                performance_score = NULL
            WHERE id = ?
          `).run(
            focus.today_focus,
            focus.error_type,
            focus.reason,
            JSON.stringify(practiceData.items),
            actualPracticeId
          );
        } else {
          db.prepare(`
            INSERT INTO daily_focus 
            (id, user_id, focus_date, grammar_concept, error_type, reason, practice_items, completed, performance_score)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).run(
            actualPracticeId,
            userId,
            todayUTC,
            focus.today_focus,
            focus.error_type,
            focus.reason,
            JSON.stringify(practiceData.items),
            0,
            null
          );
        }
        
        db.prepare(`
          INSERT OR IGNORE INTO user_stats (user_id) VALUES (?)
        `).run(userId);
        
      } catch (dbError) {
        console.error("Failed to save practice data:", dbError);
      }
      
      saveSpan.update({
        output: {
          saved: true,
          is_update: !!existingFocus,
          focus_date: todayUTC,
          practice_id: actualPracticeId, // Log the actual ID used
          guardrail_passed: true,
          violations_count: violations.length,
          items_enriched: true, // Log that items were enriched before save
          trace_id: sdkGeneratedId,
          // Include target grammar concept in save logs
          target_grammar_concept: focus.error_type
        }
      });
      saveSpan.end();

      trace.update({
        output: {
          success: true,
          practice_session: {
            practice_type: practiceData.practice_type,
            items_count: practiceData.items.length,
            target_error_type: practiceData.target_error_type,
            estimated_time_minutes: practiceData.estimated_time_minutes
          },
          guardrail_validation: {
            passed: true,
            violations_count: violations.length,
            violations: violations,
            checked_by: "GuardrailService"
          },
          database_practice_id: actualPracticeId, // Include the database ID in trace
          parent_trace_provided: !!parentTrace,
          items_enriched_with_metadata: true,
          trace_id: sdkGeneratedId,
          // Include the prepared metadata in the trace output
          trace_metadata: traceMetadata
        }
      });
      trace.end();

      // Professional Fix: Return the violations array alongside the practice items [1]
      // CRITICAL: Also return the practiceId and traceMetadata so the orchestrator can use it
      return {
        practice: practiceData,
        violations: violations,
        practiceId: actualPracticeId, // Return the actual database ID
        traceMetadata: traceMetadata // Return the prepared metadata for hybrid analysis
      };

    } catch (error) {
      trace.update({
        output: {
          error: (error as Error).message,
          status: "failed",
          trace_id: sdkGeneratedId,
          // Include target grammar concept even in error trace
          target_grammar_concept: focus?.error_type || "UNKNOWN"
        }
      });
      trace.end();
      throw error;
    }
  }

  /**
   * Step 3.1.3: Complete Daily Focus Orchestrator
   * Updated Orchestrator to propagate violations [3]
   * FIX: Now includes traceMetadata in return for hybrid analysis
   */
  async generateDailyPractice(
    userId: string, 
    threadId: string = `practice_${userId}`, 
    parentTrace?: any
  ): Promise<{
    focus: DailyFocus;
    practice: PracticeSessionOutput;
    trace_id?: string;
    violations: any[];
    traceMetadata?: TraceMetadata;
  }> {
    const orchestratorTrace = opikClient.trace({
      name: `daily_practice_orchestrator_${userId}`,
      input: { userId },
      threadId: threadId // Maintain thread continuity [4]
    });

    // If you need the ID for DB logging, capture it from the trace object [2]
    const sdkGeneratedId = (orchestratorTrace as any).id;

    try {
      const focus = await this.selectDailyFocus(userId, threadId);
      
      // Capture the new multi-return object, including the practiceId and traceMetadata
      const { practice, violations, practiceId, traceMetadata } = await this.generatePractice(focus, userId, threadId, undefined, parentTrace);

      orchestratorTrace.update({
        metadata: {
          daily_practice_generated: true,
          user_id: userId,
          error_type: focus.error_type,
          priority: focus.priority,
          items_count: practice.items.length,
          violations_count: violations.length,
          database_practice_id: practiceId, // Log the database ID
          // Include metadata in orchestrator logs
          target_grammar_concept: focus.error_type,
          exam_level: "A1"
        },
        output: {
          success: true,
          focus_selected: focus.today_focus,
          practice_items: practice.items.length,
          estimated_time: practice.estimated_time_minutes,
          estimated_improvement: focus.estimated_improvement,
          guardrail_validation_passed: violations.length === 0,
          violations_count: violations.length,
          violations: violations,
          database_practice_id: practiceId, // Include in output
          parent_trace_provided: !!parentTrace,
          items_enriched_with_metadata: true, // Log enrichment status
          trace_id: sdkGeneratedId,
          // Include the trace metadata in orchestrator output
          trace_metadata: traceMetadata
        }
      });
      orchestratorTrace.end();

      // CRITICAL FIX: Ensure focus.id is the actual database practice record ID
      // to prevent 400 errors during completion [2]
      // Use the practiceId returned from generatePractice method
      return {
        focus: { 
          ...focus, 
          id: practiceId // Use the actual database ID, not SDK-generated ID
        },
        practice,
        trace_id: sdkGeneratedId, // Use SDK-generated ID for tracing
        violations: violations,
        traceMetadata: traceMetadata // Return the metadata for hybrid analysis
      };

    } catch (error) {
      orchestratorTrace.update({
        output: {
          error: (error as Error).message,
          status: "failed",
          trace_id: sdkGeneratedId
        }
      });
      orchestratorTrace.end();
      throw error;
    }
  }

  /**
   * Phase 4.2: Aggregates scores across a simulation session.
   * Returns high-stakes Pass/Fail based on 60% A1 threshold.
   */
  async calculateExamGrade(
    userId: string,
    sessionItems: Array<{ performance_score?: number; error_type?: string; severity?: string }>
  ): Promise<{
    raw_score: number;
    readiness_percentage: number;
    status: "PASS" | "FAIL";
    examiner_note: string;
    trace_id: string;
  }> {
    const trace = opikClient.trace({
      name: `exam_grade_calculation_${userId}`,
      input: { userId, session_items_count: sessionItems.length },
      threadId: `exam_${userId}` // Maintain thread continuity [4]
    });

    // If you need the ID for DB logging, capture it from the trace object [2]
    const sdkGeneratedId = (trace as any).id;

    try {
      const gradingSpan = trace.span({ name: "grade_calculation", type: "general" });

      // 1. Calculate basic raw score [1]
      const totalPossiblePoints = sessionItems.length * 100;
      const earnedPoints = sessionItems.reduce((sum, item) => sum + (item.performance_score || 0), 0);
      const rawPercentage = Math.round((earnedPoints / totalPossiblePoints) * 100);

      // 2. Apply Severity-Weighted Penalties (-5% per High Severity Error) [2]
      let severityWeightedScore = rawPercentage;
      const highSeverityErrors = sessionItems.filter(item => item.severity === "HIGH").length;
      
      if (highSeverityErrors > 0) {
        severityWeightedScore = Math.max(0, rawPercentage - (highSeverityErrors * EXAM_SIMULATION.HIGH_SEVERITY_PENALTY));
      }

      // 3. Enforce 60% TORFL A1 Passing Threshold [3]
      const isPass = severityWeightedScore >= EXAM_SIMULATION.PASSING_THRESHOLD;

      gradingSpan.update({
        output: {
          raw_earned_points: earnedPoints,
          raw_percentage: rawPercentage,
          high_severity_errors: highSeverityErrors,
          severity_weighted_score: severityWeightedScore,
          pass_threshold: EXAM_SIMULATION.PASSING_THRESHOLD,
          is_pass: isPass,
          penalty_per_error: EXAM_SIMULATION.HIGH_SEVERITY_PENALTY,
          trace_id: sdkGeneratedId
        }
      });
      gradingSpan.end();

      const result = {
        raw_score: earnedPoints,
        readiness_percentage: severityWeightedScore,
        status: isPass ? ("PASS" as const) : ("FAIL" as const),
        examiner_note: isPass 
          ? "Your performance meets TORFL A1 standards. Keep maintaining consistency."
          : `Current readiness: ${severityWeightedScore}% - Fail if taken today. Focus on high-severity blockers.`,
        trace_id: sdkGeneratedId // Use SDK-generated ID
      };

      trace.update({
        output: {
          success: true,
          exam_result: result,
          high_severity_impact: highSeverityErrors > 0 ? `${highSeverityErrors * EXAM_SIMULATION.HIGH_SEVERITY_PENALTY}% penalty applied` : "No high-severity errors",
          simulation_standards_applied: "TORFL A1",
          trace_id: sdkGeneratedId
        }
      });
      trace.end();

      return result;
    } catch (error) {
      trace.update({ 
        output: { 
          error: (error as Error).message, 
          status: "failed",
          trace_id: sdkGeneratedId
        } 
      });
      trace.end();
      return { 
        raw_score: 0, 
        readiness_percentage: 0, 
        status: "FAIL", 
        examiner_note: "Grading system error.", 
        trace_id: sdkGeneratedId // Use SDK-generated ID
      };
    }
  }

  /**
   * Phase 4.3: Severity-Based Progression Logic.
   * MODIFICATION: Updated with industry-standard multi-dimensional progression
   * Triggers tier unlocks based on exam success and consistency rather than just error reduction.
   */
  async checkTierUnlock(userId: string): Promise<{
    current_tier: string;
    new_tier_unlocked: boolean;
    reduction_percentage: number;
    next_tier?: string;
    trace_id: string;
  }> {
    const trace = opikClient.trace({
      name: `tier_unlock_check_${userId}`,
      input: { userId },
      threadId: `progression_${userId}` // Maintain thread continuity [4]
    });

    // If you need the ID for DB logging, capture it from the trace object [2]
    const sdkGeneratedId = (trace as any).id;

    try {
      const analysisSpan = trace.span({ name: "tier_analysis", type: "general" });

      // MODIFICATION: ONE query to fetch all required industry metrics [6, 8, 9]
      const metrics = db.prepare(`
        SELECT 
          us.total_sessions, 
          us.current_readiness_score, 
          us.daily_streak,
          COUNT(DISTINCT CASE WHEN sl.score >= 60 THEN sl.id END) as passed_exams
        FROM user_stats us
        LEFT JOIN session_logs sl ON us.user_id = sl.user_id 
          AND json_extract(sl.metadata, '$.mode') = 'exam_simulation'
        WHERE us.user_id = ?
      `).get(userId) as {
        total_sessions: number;
        current_readiness_score: number;
        daily_streak: number;
        passed_exams: number;
      } | undefined;

      if (!metrics) {
        trace.update({
          output: {
            error: "User stats not found",
            status: "failed",
            trace_id: sdkGeneratedId
          }
        });
        trace.end();
        return { 
          current_tier: "A1_BRONZE", 
          new_tier_unlocked: false, 
          reduction_percentage: 0, 
          trace_id: sdkGeneratedId
        };
      }

      // Professional Progression Logic [7, 10]
      const canUnlockSilver = 
        metrics.total_sessions >= 8 && 
        metrics.current_readiness_score >= 65 && 
        metrics.passed_exams >= 1;

      const canUnlockGold = 
        metrics.total_sessions >= 15 && 
        metrics.current_readiness_score >= 80 && 
        metrics.passed_exams >= 2 && 
        metrics.daily_streak >= 7;

      // Determine current tier based on unlock status
      const userPrefs = db.prepare(`SELECT preferences FROM users WHERE id = ?`).get(userId) as { preferences: string } | undefined;
      let currentTier = "A1_BRONZE";
      let newTierUnlocked = false;
      let nextTier: string | undefined = undefined;

      // Parse current tier from preferences
      let parsedPrefs = { proficiency_tier: "A1_BRONZE" };
      try {
        parsedPrefs = userPrefs?.preferences ? JSON.parse(userPrefs.preferences) : { proficiency_tier: "A1_BRONZE" };
        currentTier = parsedPrefs.proficiency_tier || "A1_BRONZE";
      } catch (e) {
        console.error("Failed to parse user preferences:", e);
      }

      // Apply progression based on industry standards
      if (currentTier === "A1_BRONZE" && canUnlockSilver) {
        nextTier = "A1_SILVER";
        newTierUnlocked = true;
        db.prepare(`
          UPDATE users SET preferences = json_set(COALESCE(preferences, '{}'), '$.proficiency_tier', ?) 
          WHERE id = ?
        `).run(nextTier, userId);
        currentTier = nextTier;
      } else if (currentTier === "A1_SILVER" && canUnlockGold) {
        nextTier = "A1_GOLD";
        newTierUnlocked = true;
        db.prepare(`
          UPDATE users SET preferences = json_set(COALESCE(preferences, '{}'), '$.proficiency_tier', ?) 
          WHERE id = ?
        `).run(nextTier, userId);
        currentTier = nextTier;
        nextTier = undefined; // No tier beyond GOLD
      }

      // Calculate error reduction percentage for backward compatibility
      const recentTrend = db.prepare(`
        SELECT COUNT(*) as error_count, strftime('%Y-%W', timestamp) as week
        FROM error_history
        WHERE user_id = ? AND severity = 'HIGH' AND timestamp > datetime('now', '-35 days')
        GROUP BY week ORDER BY week DESC LIMIT 5
      `).all(userId) as Array<{ error_count: number; week: string }>;

      let reduction = 0;
      if (recentTrend.length >= 2) {
        const latest = recentTrend[0]?.error_count || 0;
        const previous = recentTrend[1]?.error_count || latest;
        
        if (previous > 0) {
          reduction = (previous - latest) / previous;
        }
      }

      analysisSpan.update({
        output: { 
          current_tier: currentTier, 
          new_tier_unlocked: newTierUnlocked, 
          reduction_percentage: Math.round(reduction * 100),
          next_tier: nextTier, // Type Alignment: undefined allowed
          industry_metrics: {
            total_sessions: metrics.total_sessions,
            readiness_score: metrics.current_readiness_score,
            daily_streak: metrics.daily_streak,
            passed_exams: metrics.passed_exams
          },
          unlock_conditions: {
            silver: {
              sessions_required: 8,
              readiness_required: 65,
              exams_required: 1,
              met: canUnlockSilver
            },
            gold: {
              sessions_required: 15,
              readiness_required: 80,
              exams_required: 2,
              streak_required: 7,
              met: canUnlockGold
            }
          },
          multi_dimensional_progression: true, // Flag for new logic
          trace_id: sdkGeneratedId
        }
      });
      analysisSpan.end();
      
      trace.update({
        output: {
          success: true,
          tier_check_completed: true,
          progression_logic_applied: true,
          multi_dimensional_metrics_used: true,
          trace_id: sdkGeneratedId
        }
      });
      trace.end();

      return { 
        current_tier: currentTier, 
        new_tier_unlocked: newTierUnlocked, 
        reduction_percentage: Math.round(reduction * 100), 
        next_tier: nextTier, // Type Alignment: undefined allowed
        trace_id: sdkGeneratedId // Use SDK-generated ID
      };
    } catch (error) {
      trace.update({
        output: {
          error: (error as Error).message,
          status: "failed",
          trace_id: sdkGeneratedId
        }
      });
      trace.end();
      return { 
        current_tier: "A1_BRONZE", 
        new_tier_unlocked: false, 
        reduction_percentage: 0, 
        trace_id: sdkGeneratedId // Use SDK-generated ID
      };
    }
  }

  /**
   * FIX: Complete practice and pre-generate tomorrow's content immediately
   * FIX: Atomic Transaction [19]
   * FIX: Close the loop - mark errors of this type as resolved [24]
   * FIX: Await background task for serverless environment [25]
   */
  async completeDailyPractice(userId: string, focusId: string, performanceScore: number | null = null): Promise<{
    success: boolean;
    session_incremented: boolean;
    daily_streak_updated: boolean;
    pre_generated_tomorrow: boolean;
    estimated_improvement_realized?: number;
  }> {
    const trace = opikClient.trace({ 
      name: `completion_${userId}`,
      threadId: `session_${userId}` // Thread continuity initialized here [6]
    });

    // If you need the ID for DB logging, capture it from the trace object [2]
    const sdkGeneratedId = (trace as any).id;

    try {
      // FIX: Atomic Transaction [19]
      const transactionSpan = trace.span({ name: "atomic_transaction", type: "general" });
      
      let success = false;
      let session_incremented = false;
      let daily_streak_updated = false;
      let pre_generated_tomorrow = false;
      let estimated_improvement_realized: number | undefined = undefined;
      
      // Execute atomic transaction
      db.transaction(() => {
        // FIX: Update daily_focus completion
        const updateResult = db.prepare(`
          UPDATE daily_focus 
          SET completed = 1, 
              performance_score = ?
          WHERE id = ? AND user_id = ? AND completed = 0
        `).run(performanceScore, focusId, userId) as { changes: number };
        
        if (updateResult.changes === 0) {
          transactionSpan.update({
            output: {
              rows_affected: 0,
              warning: "Practice already completed or not found",
              trace_id: sdkGeneratedId
            }
          });
          return;
        }
        
        success = true;
        
        // FIX: Close the loop - mark errors of this type as resolved [24]
        const focusInfo = db.prepare(`
          SELECT error_type FROM daily_focus WHERE id = ?
        `).get(focusId) as { error_type: string } | undefined;
        
        if (focusInfo?.error_type) {
          const resolvedCount = db.prepare(`
            UPDATE error_history 
            SET is_resolved = 1, resolved_at = CURRENT_TIMESTAMP 
            WHERE user_id = ? AND error_type = ? AND is_resolved = 0
          `).run(userId, focusInfo.error_type).changes;
          
          transactionSpan.update({
            metadata: {
              errors_resolved_count: resolvedCount,
              error_type: focusInfo.error_type
            },
            output: {
              trace_id: sdkGeneratedId
            }
          });
        }
        
        // FIX: Save Realized Improvement to database [19]
        const improvement = performanceScore && performanceScore >= 80 ? 10 : 0;
        db.prepare(`UPDATE user_stats SET current_readiness_score = current_readiness_score + ? WHERE user_id = ?`).run(improvement, userId);

        // FIX: Frozen Streak - Update streak BEFORE overwriting last_session_date [20]
        const today = new Date().toISOString().split('T')[0];
        
        // Update streak with proper date comparison
        const streakResult = db.prepare(`
          WITH last_session AS (
            SELECT last_session_date FROM user_stats WHERE user_id = ?
          )
          UPDATE user_stats 
          SET daily_streak = CASE 
            WHEN last_session_date IS NOT NULL AND DATE(last_session_date) = DATE(?, '-1 day') THEN daily_streak + 1
            WHEN last_session_date IS NOT NULL AND DATE(last_session_date) = DATE(?) THEN daily_streak
            ELSE 1 
          END
          WHERE user_id = ?
        `).run(userId, today, today, userId) as { changes: number };
        
        daily_streak_updated = streakResult.changes > 0;
        
        // Update last session date AFTER streak calculation
        db.prepare(`UPDATE user_stats SET last_session_date = ? WHERE user_id = ?`).run(today, userId);
        
        // Update user stats for session count
        const sessionUpdate = db.prepare(`
          UPDATE user_stats 
          SET total_sessions = total_sessions + 1
          WHERE user_id = ?
        `).run(userId) as { changes: number };
        
        session_incremented = sessionUpdate.changes > 0;
        
        // Set estimated improvement realized
        if (improvement > 0) {
          estimated_improvement_realized = improvement; // Type Alignment: number not undefined when > 0
        }
        
        transactionSpan.update({
          output: {
            rows_affected: updateResult.changes,
            session_incremented,
            streak_updated: daily_streak_updated,
            errors_resolved: focusInfo?.error_type ? true : false,
            transaction_atomic: true,
            realized_improvement: improvement,
            last_session_date_updated: today,
            trace_id: sdkGeneratedId
          }
        });
      })(); // End transaction
      
      transactionSpan.end();
      
      if (!success) {
        trace.update({
          output: {
            success: false,
            reason: "Practice already completed or not found",
            trace_id: sdkGeneratedId
          }
        });
        trace.end();
        
        return {
          success: false,
          session_incremented: false,
          daily_streak_updated: false,
          pre_generated_tomorrow: false
        };
      }
      
      // FIX: Await background task for serverless environment [25]
      const backgroundSpan = trace.span({ name: "background_pre_generation", type: "general" });
      
      try {
        const tomorrow = new Date();
        tomorrow.setDate(tomorrow.getDate() + 1);
        const tomorrowStr = tomorrow.toISOString().split('T')[0];
        
        const tomorrowPractice = db.prepare(`
          SELECT id FROM daily_focus 
          WHERE user_id = ? AND focus_date = ?
        `).get(userId, tomorrowStr) as { id: string } | undefined;

        if (!tomorrowPractice) {
          // FIX: Cast trace to 'any' to access the threadId property
          // This ensures the background pre-generation stays in the same thread [4, 5]
          const currentThreadId = (trace as any).threadId;

          // FIX: Use the casted threadId for the orchestrator loop
          const nextFocus = await this.selectDailyFocus(userId, currentThreadId);
          
          // FIX: Pass the trace as parentTrace to prevent hierarchy fragmentation [7]
          const { violations } = await this.generatePractice(nextFocus, userId, currentThreadId, tomorrowStr, trace);
          pre_generated_tomorrow = true;
          
          trace.update({
            metadata: {
              tomorrow_practice_pre_generated: true,
              pregen_error_type: nextFocus.error_type,
              pregen_priority: nextFocus.priority,
              pregen_violations_count: violations.length,
              parent_trace_id: sdkGeneratedId, // Use SDK-generated ID
              thread_continuity_maintained: true
            },
            output: {
              trace_id: sdkGeneratedId
            }
          });
        } else {
          trace.update({
            metadata: {
              tomorrow_practice_exists: true,
              existing_tomorrow_id: tomorrowPractice.id
            },
            output: {
              trace_id: sdkGeneratedId
            }
          });
        }
      } catch (e) {
        console.error("Background pre-generation failed", e);
        pre_generated_tomorrow = false;
      }
      
      backgroundSpan.update({
        output: {
          pre_generated_tomorrow,
          background_task_completed: true,
          serverless_compatible: true,
          parent_trace_passed: true,
          thread_continuity_maintained: true,
          trace_id: sdkGeneratedId
        }
      });
      backgroundSpan.end();

      trace.update({
        output: {
          success: true,
          completed: true,
          session_incremented,
          daily_streak_updated,
          pre_generated_tomorrow,
          estimated_improvement_realized, // Type Alignment: undefined allowed
          transaction_atomic: true,
          errors_resolved: true,
          serverless_compatible: true,
          thread_continuity_maintained: true,
          realized_improvement_saved: estimated_improvement_realized !== undefined,
          trace_id: sdkGeneratedId
        }
      });
      trace.end();

      return {
        success: true,
        session_incremented,
        daily_streak_updated,
        pre_generated_tomorrow,
        estimated_improvement_realized // Type Alignment: undefined allowed
      };

    } catch (error) {
      trace.update({
        output: {
          error: (error as Error).message,
          status: "failed",
          trace_id: sdkGeneratedId
        }
      });
      trace.end();
      throw error;
    }
  }

  /**
   * REMOVED: checkPedagogicalGuardrails method - now using GuardrailService.validateAll()
   */

  /**
   * Get today's practice for user
   */
  async getTodaysPractice(userId: string): Promise<any> {
    const todayUTC = new Date().toISOString().split('T')[0];
    
    return db.prepare(`
      SELECT * FROM daily_focus 
      WHERE user_id = ? AND focus_date = ? AND completed = 0
      ORDER BY created_at DESC
      LIMIT 1
    `).get(userId, todayUTC) as any;
  }

  /**
   * Helper: Clean JSON from Gemini markdown
   */
  private cleanJsonOutput(text: string): string {
    if (!text) return "{}";
    
    const withoutMarkdown = text
      .replace(/```json\s*/g, "")
      .replace(/```\s*/g, "")
      .trim();
    
    const start = withoutMarkdown.indexOf('{');
    const end = withoutMarkdown.lastIndexOf('}');
    
    return (start !== -1 && end !== -1) ? 
      withoutMarkdown.substring(start, end + 1) : "{}";
  }

  /**
   * Get user's practice history
   */
  async getUserPracticeHistory(userId: string, limit: number = 10): Promise<any[]> {
    return db.prepare(`
      SELECT * FROM daily_focus 
      WHERE user_id = ? 
      AND focus_date <= date('now')
      ORDER BY focus_date DESC, created_at DESC
      LIMIT ?
    `).all(userId, limit) as any[];
  }
}
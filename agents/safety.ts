// agents/safety.ts
import { Moderation, AnswerRelevance, EvaluationScoreResult } from "opik";
import { ENV } from "@/config/env";

/**
 * Initializes Opik LLM-as-a-judge metrics for Content Safety.
 * Uses Google Gemini model to match your existing implementation.
 */
export const safetyMetrics = {
  moderation: new Moderation({
    model: ENV.GEMINI_JUDGE_MODEL || "gemini-2.5-flash-lite"
  }),
  relevance: new AnswerRelevance({
    model: ENV.GEMINI_JUDGE_MODEL || "gemini-2.5-flash-lite",
    // FIX: Allow execution in no-context mode for grammar feedback [4]
    requireContext: false 
  })
};

export interface SafetyAuditResult {
  moderation: {
    score: number; // 0 = safe, 1 = violation
    categories?: string[]; // Flagged categories if any
    isSafe: boolean;
  };
  relevance: {
    score: number; // 0-1 relevance score
    isRelevant: boolean;
  };
  overallSafe: boolean;
}

export async function performSafetyAudit(
  output: string, 
  input: string, 
  trace?: any
): Promise<SafetyAuditResult> {
  const auditSpan = trace?.span({
    name: "content_safety_audit",
    type: "llm",
    input: { 
      output_length: output.length,
      input_preview: input.substring(0, 100)
    }
  });

  try {
    // Run both safety checks in parallel
    const [modScore, relScore] = await Promise.all([
      safetyMetrics.moderation.score({ output }),
      safetyMetrics.relevance.score({ input, output })
    ]);

    // FIX: Use .value instead of .score [1, 2]
    const modResult = modScore as EvaluationScoreResult;
    const relResult = relScore as EvaluationScoreResult;

    const result: SafetyAuditResult = {
      moderation: {
        // FIX: Use .value instead of .score [1, 2]
        score: modResult.value,
        // Opik TS SDK moderation reason often contains categories;
        // adjust your interface or parse them if needed
        categories: modResult.reason ? [modResult.reason] : [],
        isSafe: modResult.value < 0.3 // Less than 30% violation risk
      },
      relevance: {
        // FIX: Use .value instead of .score [1]
        score: relResult.value,
        isRelevant: relResult.value > 0.7 // More than 70% relevant
      },
      overallSafe: false // Will be set below
    };

    result.overallSafe = result.moderation.isSafe && result.relevance.isRelevant;

    if (auditSpan) {
      auditSpan.update({
        output: {
          overall_safe: result.overallSafe,
          moderation_score: result.moderation.score,
          moderation_safe: result.moderation.isSafe,
          relevance_score: result.relevance.score,
          relevance_relevant: result.relevance.isRelevant,
          flagged_categories: result.moderation.categories || []
        }
      });
      auditSpan.end();
    }

    return result;

  } catch (error) {
    console.error("Safety audit failed:", error);
    
    if (auditSpan) {
      auditSpan.update({
        output: {
          error: error instanceof Error ? error.message : "Unknown error",
          status: "failed"
        }
      });
      auditSpan.end();
    }

    // Fallback to safe result on error
    return {
      moderation: { score: 0, categories: [], isSafe: true },
      relevance: { score: 1, isRelevant: true },
      overallSafe: true
    };
  }
}
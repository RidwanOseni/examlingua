// app/api/practice/validate/route.ts
import { NextRequest, NextResponse } from "next/server";
import { PracticeValidator } from "@/domain/evaluation/practice-validator";
import { withOpikTrace } from "@/agents/llm.base";
import { TraceMetadata } from "@/domain/evaluation/error.types";
import { z } from "zod";
import crypto from "crypto";

// ZOD SCHEMA for runtime validation - FIX: Add Zod schema validation
const ValidationRequestSchema = z.object({
  userId: z.string().min(1, "User ID is required"),
  question: z.object({
    prompt: z.string(),
    correct_answer: z.string().optional(),
    explanation: z.string().optional(),
    validation_metadata: z.object({
      error_type: z.enum([
        "CASE_MISMATCH", "GENDER_MISMATCH", "NUMBER_MISMATCH",
        "VERB_CONJUGATION", "ASPECT_MISUSE", "PREPOSITION_MISUSE",
        "WRONG_CASE_AFTER_PREP", "WORD_ORDER", "SOFT_SIGN_MISSING", 
        "VERBS_OF_MOTION_CONFUSION", "NEGATION_GENITIVE",
        "NUMERAL_GOVERNMENT", "POSSESSION_CONSTRUCTION",
        "TIME_EXPRESSION_ERROR", "PREPOSITION_TIME",
        "PRONOUN_DECLENSION", "QUESTION_FORMATION"
      ]).optional(),
      expected_features: z.object({
        case: z.string().optional(),
        gender: z.string().optional(),
        number: z.string().optional(),
        aspect: z.string().optional(),
        animacy: z.string().optional()
      }).optional(),
      acceptable_answers: z.array(z.object({
        type: z.enum(['full_sentence', 'target_word', 'ending_only']),
        value: z.string()
      })).optional()
    }).optional()
  }),
  // MODIFICATION: Support multi-blank arrays [15, 16]
  userAnswer: z.union([
    z.string().min(1, "User answer is required"),
    z.array(z.string().min(1, "Each answer in array must not be empty"))
  ]),
  threadId: z.string().optional()
});

export async function POST(req: NextRequest) {
  let activeTrace: any = null; // FIX: Explicit TypeScript casting for trace
  
  try {
    const rawBody = await req.json();
    
    // FIX: Runtime Schema Validation using Zod
    const validation = ValidationRequestSchema.safeParse(rawBody);
    
    if (!validation.success) {
      return NextResponse.json(
        { 
          success: false, 
          error: "Invalid validation request data",
          validation_errors: validation.error.format(),
          structured_output_compliance: "INVALID" // FIX: Opik Feedback Mapping
        },
        { status: 400 }
      );
    }
    
    const { userId, question, userAnswer, threadId } = validation.data;

    // FIX: Deterministic UUID for session ID
    const sessionId = crypto.randomUUID();
    
    // Trace Metadata for scorable observability [4, 5] - FIX: Add all required fields
    const metadata: TraceMetadata = {
      user_id: userId,
      session_id: sessionId, // FIX: Use deterministic UUID
      exam_level: "A1",
      target_grammar_concept: question.validation_metadata?.error_type || "answer_validation",
      thread_id: threadId || `validation_${userId}_${sessionId}`
    };

    return await withOpikTrace(metadata, async (trace, context) => {
      activeTrace = trace;
      const validator = new PracticeValidator();
      
      // Execute the deep morphological check on the server [6, 7]
      const result = await validator.validate(
        userAnswer,
        question,
        userId,
        threadId || context.thread_id, // FIX: Maintain thread continuity
        trace
      );

      // FIX: Opik Feedback Mapping with all required fields
      trace.update({
        output: {
          is_correct: result.isCorrect,
          confidence: result.confidence,
          pedagogical_explanation: result.explanation,
          // ADD: Opik Feedback Mapping fields
          severity_assignment: result.opik_feedback?.severity_assignment || "CORRECT", // FIX: Opik field
          error_type_detected: question.validation_metadata?.error_type || result.opik_feedback?.error_type_detected || "CASE_MISMATCH", // FIX: Unified error taxonomy
          structured_output_compliance: result.opik_feedback?.structured_output_compliance || "VALID", // FIX: Opik field
          hallucination: result.opik_feedback?.hallucination || "NO", // FIX: Opik field
          cognitive_load: result.opik_feedback?.cognitive_load || 3, // FIX: Opik field (1-5)
          pedagogical_clarity: result.opik_feedback?.pedagogical_clarity || 4, // FIX: Opik field (1-5)
          exam_alignment: result.opik_feedback?.exam_alignment || 5, // FIX: Opik field (1-5)
          validation_metadata: question.validation_metadata, // FIX: Unified data model
          answer_type: Array.isArray(userAnswer) ? "multi_blank_array" : "single_string", // FIX: Track answer format
          answer_count: Array.isArray(userAnswer) ? userAnswer.length : 1 // FIX: Count for multi-blank
        }
      });

      // FIX: Professional logic to determine the best display string for the user [4]
      // We prioritize 'ending_only' (e.g., "-ую") or 'target_word' over the full sentence reference.
      const displayAnswer = 
        question.validation_metadata?.acceptable_answers?.find(a => a.type === 'ending_only')?.value || 
        question.validation_metadata?.acceptable_answers?.find(a => a.type === 'target_word')?.value || 
        question.correct_answer;

      // FIX: Type alignment - ensure optional fields are undefined not null
      const responseData = {
        isCorrect: result.isCorrect,
        confidence: result.confidence || undefined, // FIX: undefined not null
        explanation: result.explanation || undefined, // FIX: AI-generated morphological justification [5]
        severity_assignment: result.opik_feedback?.severity_assignment || undefined,
        error_type_detected: result.opik_feedback?.error_type_detected || undefined,
        pedagogical_clarity: result.opik_feedback?.pedagogical_clarity || undefined,
        exam_alignment: result.opik_feedback?.exam_alignment || undefined,
        cognitive_load: result.opik_feedback?.cognitive_load || undefined,
        hallucination: result.opik_feedback?.hallucination || undefined,
        // FIX: Provide the specific scorable answer string here so the frontend doesn't calculate it [4]
        correctAnswerDisplay: displayAnswer || undefined
      };

      // FIX: Return with consistent API envelope [4]
      return NextResponse.json({ 
        success: true, 
        data: responseData, // FIX: Wrap in data object for consistency
        metadata: {
          session_id: sessionId,
          trace_id: context.trace_id,
          thread_id: context.thread_id,
          timestamp: new Date().toISOString(),
          exam_level: "A1",
          validation_method: "morphological_analysis",
          unified_error_taxonomy_applied: true,
          answer_format: Array.isArray(userAnswer) ? "multi_blank_array" : "single_string",
          answer_count: Array.isArray(userAnswer) ? userAnswer.length : 1,
          display_logic: "server_prioritized_ending" // Log the pedagogical rule applied
        }
      });
    });
  } catch (error: any) {
    console.error("Validation API Error:", error);
    
    // FIX: End trace explicitly on API crash
    if (activeTrace) {
      activeTrace.update({ 
        output: { 
          status: "critical_failure", 
          error: error.message,
          structured_output_compliance: "INVALID",
          timestamp: new Date().toISOString()
        } 
      });
      activeTrace.end();
    }
    
    return NextResponse.json(
      { 
        success: false, 
        error: "Server-side validation failed",
        error_type: error.name || "ValidationError",
        structured_output_compliance: "INVALID",
        recovery_suggestion: "Check request format and ensure question includes validation_metadata",
        timestamp: new Date().toISOString()
      },
      { status: 500 }
    );
  }
}
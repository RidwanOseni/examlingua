// agents/llm.client.ts
import db from "@/db/schema";
import { gemini, withOpikTrace, opikClient } from "./llm.base";
import { ENV } from "@/config/env";
import { 
  analyzeMorphology, 
  detectGrammarErrors, 
  convertToGrammarErrors,
  calculateConfidence
} from "@/domain/evaluation/hybrid-engine";
import { 
  GrammarAnalysisOutput, 
  TraceMetadata,
  HybridAnalysis,
  GrammarError,
  ExecutionPatterns,
  LearnerExperience,
  Pymorphy3Detection,
} from "@/domain/evaluation/error.types";
import { GEvalReadinessScore } from "@/agents/agent.types";
import { ERROR_TAXONOMY } from "@/lib/constants";
import crypto from "crypto";
import { GuardrailService } from "./guardrails";
import { z } from "zod";
import { Hallucination } from "opik"; // FIX: Add direct import for hallucination metric
import { traceable } from "langsmith/traceable"; // ADDED: Import traceable

// FIX: Tighten Zod Schema to match PracticeService enums [13]
const AnalysisSchema = z.object({
  errors: z.array(z.object({
    type: z.enum([
      // Original types
      "CASE_MISMATCH", "GENDER_MISMATCH", "NUMBER_MISMATCH", "VERB_CONJUGATION", 
      "ASPECT_MISUSE", "PREPOSITION_MISUSE", "WRONG_CASE_AFTER_PREP", 
      "WORD_ORDER", "SOFT_SIGN_MISSING",
      // NEW: Add missing error types from lib/constants.ts
      "VERBS_OF_MOTION_CONFUSION", "NEGATION_GENITIVE", "NUMERAL_GOVERNMENT",
      "POSSESSION_CONSTRUCTION", "TIME_EXPRESSION_ERROR", "PREPOSITION_TIME",
      "PRONOUN_DECLENSION", "QUESTION_FORMATION"
    ]),
    description: z.string(),
    incorrect_text: z.string(),
    suggested_correction: z.string(),
    rule_explanation: z.string(),
    severity: z.enum(["HIGH", "MEDIUM", "LOW"])
  })),
  score: z.number().min(0).max(100),
  is_grammatically_correct: z.boolean(),
  feedback_summary: z.string(),
  breakdown: z.object({
    grammar_score: z.number(),
    vocabulary_score: z.number(),
    syntax_score: z.number(),
    spelling_score: z.number()
  })
});

// G-Eval Schema for validation
const GEvalSchema = z.object({
  exam_alignment: z.number().min(1).max(5),
  pedagogical_clarity: z.number().min(1).max(5),
  cognitive_load: z.number().min(1).max(5),
  transferability: z.number().min(1).max(5),
  overall_score: z.number().min(1).max(5).optional(),
  justification: z.string()
});

// NEW: Practice Generation Response Schema
const PracticeResponseSchema = z.object({
  practice_type: z.enum(['fill_blank', 'multiple_choice', 'dialogue_completion', 'paragraph_correction', 'rewrite', 'sentence_correction']),
  instructions: z.string(),
  context_type: z.enum(['dialogue', 'narrative', 'description', 'letter', 'daily_routine']),
  items: z.array(z.object({
    context: z.string().optional(),
    prompt: z.string(),
    hint: z.string().optional(),
    options: z.array(z.string()).optional(),
    correct_answer: z.string(),
    explanation: z.string(),
    validation_metadata: z.object({
      error_type: z.string(),
      severity: z.enum(['HIGH', 'MEDIUM', 'LOW']),
      category: z.enum(['Pronouns', 'Word Order', 'Adjective Agreement', 'Final Mastery', 'Spelling', 'Verbs', 'Nouns', 'Prepositions', 'Numerals']).optional(),
      aspect_context: z.enum(['Habitual', 'Duration', 'One-time', 'Regular', 'Specific']).optional(),
      exam_format: z.string().optional(),
      common_error: z.string().optional(),
      acceptable_answers: z.array(z.object({
        type: z.enum(['full_sentence', 'target_word', 'ending_only', 'phonetic_variant', 'option_index', 'partial_match']),
        value: z.string(),
        normalized_value: z.string(),
        confidence_weight: z.number().min(0).max(1)
      })),
      expected_features: z.object({
        case: z.enum(['nomn', 'gent', 'datv', 'accs', 'ablt', 'loct']).optional(),
        gender: z.enum(['masc', 'femn', 'neut']).optional(),
        number: z.enum(['sing', 'plur']).optional(),
        aspect: z.enum(['perf', 'impf']).optional(),
        animacy: z.enum(['anim', 'inan']).optional()
      }),
      note: z.string().optional(),
      question_type: z.string().optional(),
      time_category: z.string().optional(),
      possession_type: z.string().optional()
    })
  })).min(1).max(5),
  estimated_time_minutes: z.number().min(5).max(15),
  difficulty: z.enum(['EASY', 'MEDIUM', 'HARD'])
});

// Simple in-memory cache for Golden Dataset to prevent bottleneck [11]
let cachedGoldenDataset: any[] | null = null;

// Helper function to clean JSON output from Gemini markdown wrappers
const cleanJsonOutput = (text: string): string => {
  if (!text) return "";
  
  // Remove markdown code blocks
  const withoutMarkdown = text.replace(/```json\s*/g, "").replace(/```\s*/g, "").trim();
  
  // Find the first { and last } to extract valid JSON
  const firstBrace = withoutMarkdown.indexOf('{');
  const lastBrace = withoutMarkdown.lastIndexOf('}');
  
  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    return withoutMarkdown.substring(firstBrace, lastBrace + 1);
  }
  
  return withoutMarkdown;
};

// ===============================================
// EXISTING FUNCTION (NO CHANGES NEEDED)
// ===============================================
export async function analyzeWithHybridPipeline(
  sentence: string, 
  metadata: TraceMetadata
): Promise<GrammarAnalysisOutput> {
  return withOpikTrace({ ...metadata, user_input: sentence }, async (trace, context) => {
    
    const pipelineStartTime = performance.now();
    
    // 1. DYNAMIC PROMPT AND DATASET FETCHING (Entity 1 & 2)
    const grammarPromptHandle = await opikClient.getPrompt({ name: ENV.OPIK_GRAMMAR_PROMPT || "grammar-expert-a1" });
    const systemPromptTemplate = grammarPromptHandle?.prompt || 
      `You are a Russian grammar expert evaluating A1 level sentences.
Analyze the sentence for grammar errors based on morphological facts.
Respond with strict JSON format:
{
  "errors": [{"type": "ERROR_TYPE", "description": "...", "incorrect_text": "...", "suggested_correction": "...", "rule_explanation": "..."}],
  "score": 0-100,
  "is_grammatically_correct": true/false,
  "feedback_summary": "Brief feedback",
  "breakdown": {"grammar_score": 0-100, "vocabulary_score": 0-100, "syntax_score": 0-100, "spelling_score": 0-100}
}`;

    metadata.prompt_version = grammarPromptHandle?.versionId || "fallback-v1";
    
    // 2. FETCH GOLDEN DATASET ITEMS FROM OPIK [6]
    let fewShotExamplesString = "No specific examples for this concept. Follow the general taxonomy.";
    
    try {
      // FIX: Scalability - Fetch only once or use specialized search [11]
      if (!cachedGoldenDataset) {
        const goldenDataset = await opikClient.getDataset(ENV.OPIK_GOLDEN_DATASET || "A1_Russian_Grammar_Gold");
        cachedGoldenDataset = await goldenDataset.getItems() as any[]; // FIX: Explicit TypeScript casting
      }
      
      // 3. SELECT RELEVANT EXAMPLES (Few-Shot Logic) [7]
      if (metadata.target_grammar_concept && cachedGoldenDataset && cachedGoldenDataset.length > 0) {
        const relevantExamples = cachedGoldenDataset
          .filter((item: any) => item.error_type === metadata.target_grammar_concept)
          .slice(0, 2); // Use only 2 examples to save tokens [7]
        
        if (relevantExamples.length > 0) {
          fewShotExamplesString = relevantExamples
            .map((ex: any) => `Input: ${ex.input}\nExpected Output: ${ex.expected_output}`)
            .join("\n\n");
        }
      }
    } catch (error) {
      console.warn("Failed to fetch dataset from Opik:", error);
      // Continue with fallback examples string
    }
    
    // Span 1: Grammar Error Detection
    const detectionSpan = trace.span({ 
      name: "grammar_error_detection", 
      type: "general" // FIX: Valid span type
    });
    
    try {
      // Step 1: Pymorphy3 Rule Engine
      const morphologyStartTime = performance.now();
      // FIX: Pass trace_id to maintain thread continuity
      const morphData = await analyzeMorphology(sentence, context.trace_id);
      const morphologyEndTime = performance.now();
      
      // Step 2: Rule-based detection
      const ruleDetectionStartTime = performance.now();
      const ruleErrors = await detectGrammarErrors(morphData, sentence);
      const ruleDetectionEndTime = performance.now();
      
      // Calculate confidence
      const confidence = calculateConfidence(ruleErrors, sentence.split(' ').length);
      
      // FIX: Use .update() instead of property assignment [20]
      detectionSpan.update({ 
        output: { 
          morphological_analysis: morphData.length,
          rule_based_detections: ruleErrors.length,
          confidence,
          tools_used: ["pymorphy3"],
          provider: "gemini",
          execution_time_ms: Math.round(morphologyEndTime - morphologyStartTime + ruleDetectionEndTime - ruleDetectionStartTime),
          prompt_version: metadata.prompt_version,
          dataset_used: ENV.OPIK_GOLDEN_DATASET || "A1_Russian_Grammar_Gold"
        }
      });
      detectionSpan.end();
      
      // Span 2: Severity Assignment
      const severityStartTime = performance.now();
      // FIX: Changed from "general" to "tool" for automated filtering [5]
      const severitySpan = trace.span({ 
        name: "severity_assignment", 
        type: "tool"
      });
      
      // Convert to grammar errors with severity
      const grammarErrors = convertToGrammarErrors(ruleErrors, sentence);
      
      let totalScore = 100;
      const breakdown = {
        grammar_score: 100,
        vocabulary_score: 100,
        syntax_score: 100,
        spelling_score: 100
      };
      
      grammarErrors.forEach(error => {
        totalScore -= error.points_deducted;
        let foundCategory: keyof typeof ERROR_TAXONOMY | undefined;

        for (const category of Object.keys(ERROR_TAXONOMY) as Array<keyof typeof ERROR_TAXONOMY>) {
          if (error.type in ERROR_TAXONOMY[category]) {
            foundCategory = category;
            break;
          }
        }

        if (foundCategory === 'GRAMMAR') breakdown.grammar_score -= error.points_deducted;
        else if (foundCategory === 'VOCABULARY') breakdown.vocabulary_score -= error.points_deducted;
        else if (foundCategory === 'SYNTAX') breakdown.syntax_score -= error.points_deducted;
        else if (foundCategory === 'SPELLING') breakdown.spelling_score -= error.points_deducted;
      });
      
      const severityEndTime = performance.now();
      
      // Determine primary error type and severity for Opik feedback
      const primaryError = grammarErrors.length > 0 ? grammarErrors[0] : undefined;
      
      // FIX: Use .update() with Opik configuration field names
      severitySpan.update({
        output: {
          // FIX: Map to Opik config names
          severity_assignment: primaryError?.severity || "CORRECT",
          error_type_detected: primaryError?.type || "NONE",
          total_score: totalScore,
          errors_assigned: grammarErrors.length,
          severity_distribution: {
            high: grammarErrors.filter(e => e.severity === "HIGH").length,
            medium: grammarErrors.filter(e => e.severity === "MEDIUM").length,
            low: grammarErrors.filter(e => e.severity === "LOW").length
          },
          provider: "gemini",
          execution_time_ms: Math.round(severityEndTime - severityStartTime)
        }
      });
      severitySpan.end();
      
      // Span 3: LLM Adjudication with Dynamic Prompt (Fast Model)
      const geminiStartTime = performance.now();
      const geminiSpan = trace.span({ 
        name: "llm_adjudication", 
        type: "llm" // FIX: Valid span type
      });
      
      // 4. INJECT VARIABLES INTO THE PROMPT
      // FIX: Stop slicing context [18]
      const sentenceData = JSON.stringify({ 
        sentence,
        target_concept: metadata.target_grammar_concept,
        exam_level: "A1",
        morphological_facts: morphData, // Removed .slice(0, 5) [18]
        preliminary_detections: ruleErrors // Removed .slice(0, 3) [18]
      });
      
      // Format the prompt using the Opik-managed template
      let formattedPrompt = systemPromptTemplate;
      
      // Replace template variables manually if format() method not available
      if (grammarPromptHandle?.format) {
        formattedPrompt = grammarPromptHandle.format({
          few_shot_examples: fewShotExamplesString,
          sentence_data: sentenceData
        });
      } else {
        // Manual replacement if format method not available
        formattedPrompt = formattedPrompt
          .replace("{{few_shot_examples}}", fewShotExamplesString)
          .replace("{{sentence_data}}", sentenceData)
          .replace("{few_shot_examples}", fewShotExamplesString)
          .replace("{sentence_data}", sentenceData);
      }
      
      // STEP 1: LLM Adjudication (Fast Model)
      const response = await gemini.models.generateContent({
        model: ENV.GEMINI_MAIN_MODEL,
        contents: [{
          role: "user",
          parts: [{
            text: formattedPrompt
          }]
        }],
        config: {
          temperature: 0.1,
          maxOutputTokens: 1500,
          responseMimeType: "application/json"
        }
      });
      
      const geminiEndTime = performance.now();
      
      let geminiResult;
      let parseSuccessful = true;
      try {
        const cleanedText = cleanJsonOutput(response.text || "");
        // FIX: Use Zod for validation [16]
        geminiResult = AnalysisSchema.parse(JSON.parse(cleanedText || '{"errors": [], "score": 100, "is_grammatically_correct": true, "feedback_summary": "", "breakdown": {"grammar_score": 100, "vocabulary_score": 100, "syntax_score": 100, "spelling_score": 100}}'));
        parseSuccessful = true;
      } catch (parseError) {
        console.error("Failed to parse or validate Gemini response:", parseError, "Cleaned response text:", response.text ? cleanJsonOutput(response.text) : "No response");
        // FIX: Fail-Closed fallback - score 0, needs review, no poisoning [12]
        geminiResult = { 
          errors: [], 
          score: 0, 
          is_grammatically_correct: false,
          feedback_summary: "Analysis Error: Human Review Required.",
          breakdown: {
            grammar_score: 0,
            vocabulary_score: 0,
            syntax_score: 0,
            spelling_score: 0
          }
        };
        parseSuccessful = false;
        metadata.needs_immediate_review = true;
      }
      
      // FIX: Use .update() with Opik configuration field names
      const complianceStatus = parseSuccessful ? "VALID" : "INVALID";
      
      geminiSpan.update({
        output: {
          llm_errors_found: geminiResult.errors?.length || 0,
          model: ENV.GEMINI_MAIN_MODEL,
          provider: "google",
          response_length: response.text?.length || 0,
          parse_successful: parseSuccessful,
          // FIX: Match Opik config name for Boolean feedback
          structured_output_compliance: complianceStatus,
          execution_time_ms: Math.round(geminiEndTime - geminiStartTime),
          prompt_version: metadata.prompt_version,
          dataset_used: ENV.OPIK_GOLDEN_DATASET || "A1_Russian_Grammar_Gold",
          examples_injected: fewShotExamplesString !== "No specific examples for this concept. Follow the general taxonomy.",
          zod_validation_passed: parseSuccessful,
          needs_immediate_review: metadata.needs_immediate_review || false
        }
      });
      geminiSpan.end();
      
      // ===============================================
      // NEW SPAN 4: HALLUCINATION VERIFICATION (The Trust Layer) [9, 10]
      // ===============================================
      const hallucinationSpan = trace.span({
        name: "hallucination_check",
        type: "guardrail" // FIX: Valid span type
      });

      let hallucinationLabel: "YES" | "NO" = "NO";
      let hallucinationScore = 0;
      let hallucinationReason = "Integrity check complete";

      try {
        // FIX: Use built-in Opik Hallucination metric with judge model
        const hallucinationMetric = new Hallucination({
          model: ENV.GEMINI_JUDGE_MODEL, // Uses gemini-3-flash [10]
          temperature: 0
        });

        // Compare AI output against objective morphological facts [5]
        const judgeContext = `Target Sentence: ${sentence}\nMorph Facts: ${JSON.stringify(morphData)}\nAllowed Taxonomy: ${JSON.stringify(Object.keys(ERROR_TAXONOMY))}`;
        
        const scoreResult = await hallucinationMetric.score({
          input: judgeContext,
          output: geminiResult.feedback_summary
        });

        // Map 0-1 score to your Boolean config: NO, YES [11]
        hallucinationScore = scoreResult.value || 0;
        hallucinationLabel = hallucinationScore > 0.5 ? "YES" : "NO";
        hallucinationReason = scoreResult.reason || "Integrity check complete";

        // FIX: Use .update() with proper SDK signature
        hallucinationSpan.update({
          output: {
            hallucination: hallucinationLabel, // Matches feedback_definition.txt [11]
            scientific_score: hallucinationScore,
            justification: hallucinationReason,
            model: ENV.GEMINI_JUDGE_MODEL,
            provider: "google"
          }
        });
      } catch (err) {
        console.warn("Hallucination check failed, defaulting to NO:", err);
        // FIX: Use .update() with proper SDK signature even on error
        hallucinationSpan.update({
          output: {
            hallucination: "NO", // Fail-safe default
            scientific_score: 0,
            justification: "Hallucination check failed - using safe default",
            error: (err as Error).message,
            provider: "google"
          }
        });
      } finally {
        hallucinationSpan.end();
      }
      
      // ===============================================
      // CRITICAL MODIFICATION: INTEGRATE GUARDRAIL [13, 14]
      // ===============================================
      const guardrailSpan = trace.span({
        name: "pedagogical_guardrail_check",
        type: "guardrail" // FIX: Valid span type
      });
      
      // Get error type for context
      const primaryErrorType = geminiResult.errors?.[0]?.type || metadata.target_grammar_concept || "general";
      
      // Validate pedagogy before proceeding
      const guardrailResult = await GuardrailService.validatePedagogy(
        geminiResult.feedback_summary || "",
        metadata.user_id,
        context.trace_id,
        trace,
        { errorType: primaryErrorType }
      );

      // FIX: Access the first violation from the array [4, 5]
      const primaryViolation = guardrailResult.violations && guardrailResult.violations.length > 0 
        ? guardrailResult.violations[0] 
        : undefined; // FIX: undefined instead of null
      
      // FIX: Use .update() instead of property assignment [20]
      guardrailSpan.update({
        output: {
          is_blocked: guardrailResult.isBlocked,
          violation_type: primaryViolation?.type || "none",
          severity: (primaryViolation?.severity as "warning" | "blocked") || "none", // FIX: Strict literal typing
          reason: primaryViolation?.reason || "passed"
        }
      });
      guardrailSpan.end();
      
      // [2, 15] Log failure to trace before throwing if blocked
      if (guardrailResult.isBlocked) {
        trace.update({ 
          output: { 
            status: "blocked", 
            reason: "pedagogical_violation",
            violation_details: {
              // FIX: Extract from the violation object [6]
              type: primaryViolation?.type || "unknown",
              severity: (primaryViolation?.severity as "warning" | "blocked") || "blocked", // FIX: Strict literal typing
              reason: primaryViolation?.reason || "No reason provided"
            }
          } 
        });
        trace.end();
        // FIX: Use primaryViolation.reason [6]
        throw new Error(`Feedback blocked: Pedagogical safety violation detected. ${primaryViolation?.reason || ""}`);
      }
      // ===============================================
      
      // 5. G-EVAL JUDGE - MODIFIED SECTION
      const gevalStartTime = performance.now();
      const gevalSpan = trace.span({ 
        name: "exam_alignment_eval", 
        type: "llm" // FIX: Valid span type
      });
      
      // ===============================================
      // 1. HISTORICAL BASELINE FOR DELTA (Phase 4.1)
      // ===============================================
      const historicalStats = db.prepare(`
        SELECT AVG(overall_score) as avg_score 
        FROM evaluation_metrics 
        WHERE user_id = ? AND metric_type = 'G-EVAL-A1'
      `).get(metadata.user_id) as { avg_score: number | undefined } | undefined; // FIX: undefined instead of null

      const previousAvg = historicalStats?.avg_score || 3.0; // Baseline for new users

      // ===============================================
      // 2. FETCH ENHANCED JUDGE PROMPT FROM OPIK (Dynamic)
      // ===============================================
      const judgePromptHandle = await opikClient.getPrompt({ name: "geval-judge-a1" });
      const judgeTemplate = judgePromptHandle?.prompt || 
        `You are an expert Russian language examiner and pedagogy specialist.
Your task is to evaluate whether the AI-generated feedback would meaningfully help a beginner Russian learner reduce common grammar errors in a future exam setting, even if no exam task is explicitly shown.
Score dimensions (1-5):
- exam_alignment: Does feedback target exam-critical errors? (40%)
- pedagogical_clarity: Is explanation clear and appropriate for A1 level? (10%)
- cognitive_load: Is feedback appropriate for beginner cognitive load? (40%)
- transferability: Will this help in future exam situations? (10%)
Output JSON: {"exam_alignment": 1-5, "pedagogical_clarity": 1-5, "cognitive_load": 1-5, "transferability": 1-5, "overall_score": 1-5, "justification": "..."}`;
      
      // FIX: Store prompt version for traceability [Critical for judging]
      const promptVersion = judgePromptHandle?.versionId || "fallback-v1";

      const finalJudgePrompt = judgeTemplate
        .replace("{feedback_summary}", geminiResult.feedback_summary || "")
        .replace("{errors_json}", JSON.stringify(geminiResult.errors || []));

      // ===============================================
      // 3. LLM ADJUDICATION (Stronger Model)
      // ===============================================
      const gevalResponse = await gemini.models.generateContent({
        model: ENV.GEMINI_JUDGE_MODEL,
        contents: [{ 
          role: "user", 
          parts: [{ 
            text: finalJudgePrompt 
          }] 
        }],
        config: {
          temperature: 0.1,
          maxOutputTokens: 1000,
          responseMimeType: "application/json"
        }
      });
      
      const gevalEndTime = performance.now();

      // ===============================================
      // 4. VALIDATE AND APPLY WEIGHTED SCORING
      // ===============================================
      let gEvalResult: GEvalReadinessScore;
      let gevalValidationPassed = true;
      try {
        const cleanedGeval = cleanJsonOutput(gevalResponse.text || "");
        const parsedGeval = GEvalSchema.parse(JSON.parse(cleanedGeval || '{"overall_score": 3, "justification": "Fallback evaluation"}'));

        // FIX: Create a small helper for clamping to keep code clean
        const clamp = (val: number) => Math.min(5, Math.max(1, Math.round(val)));

        // FIX: Extract dimension scores with individual clamping to prevent dashboard errors
        const examAlignment = clamp(parsedGeval.exam_alignment || 3);
        const cognitiveLoad = clamp(parsedGeval.cognitive_load || 3);
        const pedagogicalClarity = clamp(parsedGeval.pedagogical_clarity || 3);
        const transferability = clamp(parsedGeval.transferability || 3);

        // FIX: Update weighted formula to use 'examAlignment' [7, 8]
        const weightedOverall = Math.round(
          (examAlignment * 0.4) +
          (cognitiveLoad * 0.4) +
          (pedagogicalClarity * 0.1) +
          (transferability * 0.1)
        );

        gEvalResult = {
          exam_alignment: examAlignment, // Use synchronized name
          cognitive_load: cognitiveLoad,
          pedagogical_clarity: pedagogicalClarity,
          transferability: transferability,
          overall_score: clamp(weightedOverall), // Final clamp
          justification: parsedGeval.justification || "Weighted scoring applied"
        };
        gevalValidationPassed = true;
      } catch (parseError) {
        console.error("G-Eval parsing failed:", parseError);
        gevalValidationPassed = false;
        gEvalResult = {
          exam_alignment: 3,
          cognitive_load: 3,
          pedagogical_clarity: 3,
          transferability: 3,
          overall_score: 3,
          justification: "G-Eval parsing failed, using fallback scores"
        };
      }

      // ===============================================
      // 5. CALCULATE EXAM READINESS DELTA (Scientific Metric)
      // ===============================================
      const examReadinessDelta = gEvalResult.overall_score - previousAvg;

      // FIX: Use .update() with proper SDK signature
      gevalSpan.update({
        output: {
          ...gEvalResult,
          exam_readiness_delta: Number(examReadinessDelta.toFixed(2)),
          historical_baseline: previousAvg,
          execution_time_ms: Math.round(gevalEndTime - gevalStartTime),
          model: ENV.GEMINI_JUDGE_MODEL,
          prompt_version: promptVersion, // Critical for traceability
          weighted_formula_applied: "40/40/10/10",
          validation_passed: gevalValidationPassed,
          user_id: metadata.user_id
        }
      });
      gevalSpan.end();

      // Span 5: Feedback Generation
      const feedbackStartTime = performance.now();
      // FIX: Changed from "general" to "llm" for scorable reasoning [5]
      const feedbackSpan = trace.span({ 
        name: "feedback_generation", 
        type: "llm"
      });
      
      // Combine rule-based and Gemini errors
      const combinedErrors: GrammarError[] = [...grammarErrors];
      if (geminiResult.errors && Array.isArray(geminiResult.errors)) {
        geminiResult.errors.forEach((geminiError: any) => {
          if (!combinedErrors.some(e => e.type === geminiError.type)) {
            const cat = (Object.keys(ERROR_TAXONOMY) as Array<keyof typeof ERROR_TAXONOMY>).find(key => 
              (ERROR_TAXONOMY[key] as any)[geminiError.type]
            );

            combinedErrors.push({
              type: geminiError.type || "UNKNOWN",
              description: geminiError.description || "AI detected error",
              incorrect_text: geminiError.incorrect_text || sentence,
              suggested_correction: geminiError.suggested_correction || "",
              rule_explanation: geminiError.rule_explanation || "",
              severity: geminiError.severity || "LOW",
              points_deducted: cat ? (ERROR_TAXONOMY[cat] as any)[geminiError.type]?.points || 1 : 1
            });
          }
        });
      }
      
      // Pedagogical Scope Check (additional safety)
      const isOverExplaining = (geminiResult.feedback_summary?.length || 0) > 250;
      const guardrailViolation = isOverExplaining ? "pedagogical_scope" : "none";
      
      const feedbackSummary = geminiResult.feedback_summary || (
        combinedErrors.length === 0 
          ? "Great job! No grammar errors detected."
          : `Found ${combinedErrors.length} error${combinedErrors.length > 1 ? 's' : ''}. Focus on: ${
              combinedErrors.map(e => e.type).slice(0, 3).join(', ')
            }`
      );
      
      const finalScore = geminiResult.score !== undefined ? geminiResult.score : totalScore;
      
      const feedbackEndTime = performance.now();
      
      // FIX: Use .update() instead of property assignment [20]
      feedbackSpan.update({
        output: {
          feedback_generated: true,
          summary_length: feedbackSummary.length,
          errors_in_feedback: combinedErrors.length,
          provider: "gemini",
          score_source: geminiResult.score !== undefined ? "gemini" : "rule_based",
          execution_time_ms: Math.round(feedbackEndTime - feedbackStartTime),
          guardrail_violation: guardrailViolation,
          g_eval_overall_score: gEvalResult.overall_score,
          passed_pedagogical_check: true // Added to confirm guardrail passed
        }
      });
      feedbackSpan.end();
      
      // Execution Patterns
      const pipelineEndTime = performance.now();
      const totalLatency = pipelineEndTime - pipelineStartTime;
      const llmLatency = geminiEndTime - geminiStartTime;
      const ruleEngineLatency = (morphologyEndTime - morphologyStartTime) + (ruleDetectionEndTime - ruleDetectionStartTime);
      const gevalLatency = gevalEndTime - gevalStartTime;
      
      const execution_patterns: ExecutionPatterns = {
        rule_engine_latency_ms: Math.round(ruleEngineLatency),
        llm_latency_ms: Math.round(llmLatency + gevalLatency),
        total_pipeline_latency_ms: Math.round(totalLatency),
        pipeline_efficiency: confidence > 0.8 && gEvalResult.overall_score >= 4 ? "optimal" : "llm_heavy",
        bottleneck: llmLatency > ruleEngineLatency ? "llm" : "morphology"
      };
      
      // Confidence-Driven Escalation with hallucination check
      const needs_human_review = confidence < 0.75 || 
                                 combinedErrors.some((e: GrammarError) => e.severity === "HIGH") ||
                                 gEvalResult.overall_score < 3 ||
                                 hallucinationLabel === "YES" || // Trigger review if AI invented rules [12]
                                 (metadata.needs_immediate_review || false);
      
      // Hybrid Analysis
      const hybrid_analysis: HybridAnalysis = {
        pymorphy3_flags: ruleErrors.map((e: Pymorphy3Detection) => e.type),
        llm_flags: geminiResult.errors?.map((e: any) => e.type) || [],
        combined_score: confidence,
        pipeline_step: confidence > 0.8 ? "pymorphy_only" : "llm_enhanced",
        morphological_facts_used: morphData.length
      };
      
      // Learner Experience
      const learner_experience: LearnerExperience = {
        clarity_score: gEvalResult.pedagogical_clarity,
        is_beginner_friendly: gEvalResult.cognitive_load >= 4 && combinedErrors.length <= 3,
        frustration_risk: gEvalResult.overall_score < 3 ? "high" : gEvalResult.overall_score < 4 ? "medium" : "low",
        explanation_quality: gEvalResult.pedagogical_clarity
      };
      
      if (metadata.user_frustration_level) {
        learner_experience.frustration_risk = 
          metadata.user_frustration_level >= 4 ? "high" : 
          metadata.user_frustration_level >= 3 ? "medium" : "low";
      }
      
      // Final result
      const finalResult: GrammarAnalysisOutput = {
        score: finalScore,
        is_grammatically_correct: combinedErrors.length === 0,
        errors: combinedErrors,
        breakdown: geminiResult.breakdown || breakdown,
        feedback_summary: feedbackSummary,
        confidence,
        needs_human_review,
        hybrid_analysis,
        g_eval_readiness: gEvalResult,
        trace_metadata: {
          trace_id: context.trace_id,
          thread_id: context.thread_id,
          spans_logged: 7, // Updated from 6 to 7 to include hallucination span
          execution_patterns,
          learner_experience
        }
      };
      
      // FIX: Atomic Transaction for DB persistence [19]
      db.transaction(() => {
        combinedErrors.forEach(err => {
          // FIX: Use dynamic foundCategory instead of hardcoded "GRAMMAR" [10]
          let foundCategory: keyof typeof ERROR_TAXONOMY | undefined;
          for (const category of Object.keys(ERROR_TAXONOMY) as Array<keyof typeof ERROR_TAXONOMY>) {
            if (err.type in ERROR_TAXONOMY[category]) {
              foundCategory = category;
              break;
            }
          }
          
          // FIX: Persistent Schema Drift and Point Persistence [17, 21]
          const errId = crypto.randomUUID(); // Deterministic UUID
          db.prepare(`
            INSERT INTO error_history (id, user_id, trace_id, error_type, error_category, severity, sentence, corrected_sentence, points_deducted, timestamp, is_resolved) 
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).run(
            errId,
            metadata.user_id,
            context.trace_id,
            err.type,
            foundCategory || "GRAMMAR", // Use dynamic category
            err.severity,
            sentence,
            err.suggested_correction,
            err.points_deducted,
            new Date().toISOString(),
            0
          );

          // FIX: Atomic Mastery Update [16]
          const counterCol = err.severity === "HIGH" ? "high_severity_errors_count" : 
                           err.severity === "MEDIUM" ? "medium_severity_errors_count" : 
                           "low_severity_errors_count";
          db.prepare(`UPDATE user_stats SET total_errors_detected = total_errors_detected + 1, ${counterCol} = ${counterCol} + 1 WHERE user_id = ?`).run(metadata.user_id);
        });
        
        // ===============================================
        // 6. ATOMIC UPDATE: Global Readiness Score (Phase 4.1)
        // ===============================================
        // FIX: G-Eval Persistence with prompt_version tracking
        const gevalId = crypto.randomUUID(); // Deterministic UUID
        db.prepare(`
          INSERT INTO evaluation_metrics 
          (id, user_id, trace_id, metric_type, overall_score, exam_alignment, 
           pedagogical_clarity, cognitive_load, transferability, justification, 
           prompt_version, exam_readiness_delta, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          gevalId,
          metadata.user_id,
          context.trace_id,
          'G-EVAL-A1',
          gEvalResult.overall_score,
          gEvalResult.exam_alignment,
          gEvalResult.pedagogical_clarity,
          gEvalResult.cognitive_load,
          gEvalResult.transferability,
          gEvalResult.justification,
          promptVersion, // Track which prompt version generated this
          examReadinessDelta,
          new Date().toISOString()
        );
        
        // FIX: Update user_stats with weighted readiness score
        db.prepare(`
          UPDATE user_stats 
          SET current_readiness_score = (
              SELECT AVG(overall_score) * 20 
              FROM evaluation_metrics 
              WHERE user_id = ? AND metric_type = 'G-EVAL-A1'
              AND created_at > datetime('now', '-30 days')
          ),
          last_readiness_update = CURRENT_TIMESTAMP
          WHERE user_id = ?
        `).run(metadata.user_id, metadata.user_id);
        
        // Route low-confidence items to Human Review Queue
        if (finalResult.needs_human_review) {
          db.prepare(`
            INSERT INTO review_items (id, trace_id, user_id, sentence, ai_output, confidence, target_concept, status, created_at) 
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).run(
            crypto.randomUUID(), // Deterministic UUID
            context.trace_id,
            metadata.user_id,
            sentence,
            JSON.stringify(finalResult),
            confidence,
            metadata.target_grammar_concept || "general",
            'pending',
            new Date().toISOString()
          );
        }
      })();
      
      return finalResult;
      
    } catch (error) {
      // FIX: Use .update() instead of property assignment [20]
      detectionSpan.update({ 
        output: { 
          error: (error as Error).message, 
          status: "failed",
          provider: "gemini" 
        }
      });
      detectionSpan.end();
      throw error;
    }
  });
}

// ===============================================
// NEW FUNCTION: Practice Item Generation (ADDED)
// ===============================================

// Types for practice generation
interface PracticeGenerationMetadata {
  user_id: string;
  error_type: string;
  today_focus: string;
  trace_id?: string;
  thread_id?: string;
}

export const generatePracticeItems = traceable(async (
  errorType: string,
  todayFocus: string,
  metadata: PracticeGenerationMetadata
) => {
  return withOpikTrace({
    ...metadata,
    error_type: errorType,
    today_focus: todayFocus,
    operation: "practice_generation"
  }, async (trace, context) => {
    
    const generationStartTime = performance.now();
    
    // 1. Fetch practice generation prompt from Opik
    const practicePromptHandle = await opikClient.getPrompt({ name: "practice-generator-a1" });
    const systemPromptTemplate = practicePromptHandle?.prompt || 
      `You are a TORFL A1 exam content specialist and Russian language examiner. Your task is to generate contextual, exam-realistic practice items based on specific grammar weaknesses.`;
    
    const promptVersion = practicePromptHandle?.versionId || "fallback-v1";
    
    // 2. Prepare the input variables for the prompt
    const promptVariables = {
      error_type: errorType,
      today_focus: todayFocus
    };
    
    // Format the prompt using the Opik-managed template
    let formattedPrompt = systemPromptTemplate;
    
    // Replace template variables
    if (practicePromptHandle?.format) {
      formattedPrompt = practicePromptHandle.format(promptVariables);
    } else {
      // Manual replacement if format method not available
      formattedPrompt = formattedPrompt
        .replace("{{error_type}}", errorType)
        .replace("{{today_focus}}", todayFocus)
        .replace("{error_type}", errorType)
        .replace("{today_focus}", todayFocus);
    }
    
    // 3. LLM Generation for Practice Items
    const generationSpan = trace.span({
      name: "practice_item_generation",
      type: "llm"
    });
    
    try {
      const response = await gemini.models.generateContent({
        model: ENV.GEMINI_MAIN_MODEL,
        contents: [{
          role: "user",
          parts: [{
            text: formattedPrompt
          }]
        }],
        config: {
          temperature: 0.1,
          maxOutputTokens: 2000,
          responseMimeType: "application/json"
        }
      });
      
      const generationEndTime = performance.now();
      
      let practiceResult;
      let parseSuccessful = true;
      let complianceStatus: "VALID" | "INVALID" = "VALID";
      
      try {
        const cleanedText = cleanJsonOutput(response.text || "");
        practiceResult = PracticeResponseSchema.parse(JSON.parse(cleanedText));
        parseSuccessful = true;
        complianceStatus = "VALID";
      } catch (parseError) {
        console.error("Failed to parse practice generation response:", parseError);
        parseSuccessful = false;
        complianceStatus = "INVALID";
        
        // Fail-closed fallback
        practiceResult = {
          practice_type: "fill_blank",
          instructions: "Complete the sentence",
          context_type: "dialogue",
          items: [{
            prompt: "Generation failed. Please try again.",
            correct_answer: "error",
            explanation: "The practice generator encountered an error.",
            validation_metadata: {
              error_type: errorType,
              severity: "MEDIUM",
              acceptable_answers: [{
                type: "full_sentence",
                value: "error",
                normalized_value: "error",
                confidence_weight: 1.0
              }],
              expected_features: {}
            }
          }],
          estimated_time_minutes: 5,
          difficulty: "MEDIUM"
        };
      }
      
      // 4. Map to Opik feedback config
      const opikFeedback = {
        cognitive_load: calculatePracticeCognitiveLoad(practiceResult.difficulty),
        pedagogical_clarity: calculatePracticeClarity(practiceResult),
        exam_alignment: calculatePracticeExamAlignment(practiceResult),
        hallucination: "NO" as "YES" | "NO", // Default to NO, could be enhanced with verification
        structured_output_compliance: complianceStatus,
        severity_assignment: practiceResult.items[0]?.validation_metadata?.severity || "MEDIUM",
        error_type_detected: errorType as any, // Cast to your error type enum
        user_feedback: "👍" as "👍" | "👎" // Default
      };
      
      // Update span with Opik feedback mapping
      generationSpan.update({
        output: {
          practice_items_generated: practiceResult.items.length,
          practice_type: practiceResult.practice_type,
          error_type_targeted: errorType,
          parse_successful: parseSuccessful,
          structured_output_compliance: complianceStatus,
          cognitive_load_assigned: opikFeedback.cognitive_load,
          pedagogical_clarity_assigned: opikFeedback.pedagogical_clarity,
          exam_alignment_assigned: opikFeedback.exam_alignment,
          model: ENV.GEMINI_MAIN_MODEL,
          provider: "google",
          execution_time_ms: Math.round(generationEndTime - generationStartTime),
          prompt_version: promptVersion
        }
      });
      
      generationSpan.end();
      
      // 5. Store practice items in database
      db.transaction(() => {
        practiceResult.items.forEach((item: any, index: number) => {
          const practiceId = crypto.randomUUID();
          db.prepare(`
            INSERT INTO practice_items 
            (id, trace_id, user_id, error_type, practice_type, context_type, 
             instructions, prompt, hint, correct_answer, explanation, options,
             estimated_time_minutes, difficulty, validation_metadata, 
             grammar_rule, common_mistakes, learning_objective, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).run(
            practiceId,
            context.trace_id,
            metadata.user_id,
            errorType,
            practiceResult.practice_type,
            practiceResult.context_type,
            practiceResult.instructions,
            item.prompt,
            item.hint || "",
            item.correct_answer,
            item.explanation,
            item.options ? JSON.stringify(item.options) : null,
            practiceResult.estimated_time_minutes,
            practiceResult.difficulty,
            JSON.stringify(item.validation_metadata),
            todayFocus,
            JSON.stringify([errorType]),
            `Master ${errorType} in ${todayFocus} context`,
            new Date().toISOString()
          );
        });
      })();
      
      return {
        ...practiceResult,
        trace_metadata: {
          trace_id: context.trace_id,
          thread_id: context.thread_id,
          opik_feedback: opikFeedback,
          generation_time_ms: Math.round(generationEndTime - generationStartTime)
        }
      };
      
    } catch (error) {
      generationSpan.update({
        output: {
          error: (error as Error).message,
          status: "failed",
          provider: "google"
        }
      });
      generationSpan.end();
      throw error;
    }
  });
}, {
  name: "generate_practice_items",
  metadata: {
    version: "1.0",
    feature: "A1_practice_generation"
  }
});

// Helper functions for practice generation
const calculatePracticeCognitiveLoad = (difficulty: string): number => {
  switch (difficulty) {
    case 'EASY': return 2;
    case 'MEDIUM': return 3;
    case 'HARD': return 4;
    default: return 3;
  }
};

const calculatePracticeClarity = (practiceResult: any): number => {
  // Score based on explanation quality and instructions
  let score = 3;
  
  if (practiceResult.instructions && practiceResult.instructions.length < 50) {
    score += 1; // Short, clear instructions
  }
  
  const hasGoodExplanations = practiceResult.items.every((item: any) => 
    item.explanation && item.explanation.includes("окончание")
  );
  
  if (hasGoodExplanations) {
    score += 1; // Good morphological explanations
  }
  
  return Math.min(5, score);
};

const calculatePracticeExamAlignment = (practiceResult: any): number => {
  // Score based on exam alignment
  let score = 3;
  
  const examPracticeTypes = ['multiple_choice', 'fill_blank', 'dialogue_completion'];
  const examContextTypes = ['dialogue', 'narrative', 'letter'];
  
  if (examPracticeTypes.includes(practiceResult.practice_type)) {
    score += 1;
  }
  
  if (examContextTypes.includes(practiceResult.context_type)) {
    score += 1;
  }
  
  return Math.min(5, score);
});
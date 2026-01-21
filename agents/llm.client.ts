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

export async function analyzeWithHybridPipeline(
  sentence: string, 
  metadata: TraceMetadata
): Promise<GrammarAnalysisOutput> {
  return withOpikTrace(metadata, async (trace, context) => {
    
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
      const goldenDataset = await opikClient.getDataset(ENV.OPIK_GOLDEN_DATASET || "A1_Russian_Grammar_Gold");
      const allItems = await goldenDataset.getItems(); // [6]
      
      // 3. SELECT RELEVANT EXAMPLES (Few-Shot Logic) [7]
      if (metadata.target_grammar_concept && allItems && allItems.length > 0) {
        const relevantExamples = allItems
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
      type: "general"
    });
    
    try {
      // Step 1: Pymorphy3 Rule Engine
      const morphologyStartTime = performance.now();
      const morphData = await analyzeMorphology(sentence);
      const morphologyEndTime = performance.now();
      
      // Step 2: Rule-based detection
      const ruleDetectionStartTime = performance.now();
      const ruleErrors = await detectGrammarErrors(morphData, sentence);
      const ruleDetectionEndTime = performance.now();
      
      // Calculate confidence
      const confidence = calculateConfidence(ruleErrors, sentence.split(' ').length);
      
      detectionSpan.output = {
        morphological_analysis: morphData.length,
        rule_based_detections: ruleErrors.length,
        confidence,
        tools_used: ["pymorphy3"],
        provider: "gemini",
        execution_time_ms: Math.round(morphologyEndTime - morphologyStartTime + ruleDetectionEndTime - ruleDetectionStartTime),
        prompt_version: metadata.prompt_version,
        dataset_used: ENV.OPIK_GOLDEN_DATASET || "A1_Russian_Grammar_Gold"
      };
      detectionSpan.end();
      
      // Span 2: Severity Assignment
      const severityStartTime = performance.now();
      const severitySpan = trace.span({ 
        name: "severity_assignment", 
        type: "general"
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
      
      severitySpan.output = {
        errors_assigned: grammarErrors.length,
        total_score: totalScore,
        severity_distribution: {
          high: grammarErrors.filter(e => e.severity === "HIGH").length,
          medium: grammarErrors.filter(e => e.severity === "MEDIUM").length,
          low: grammarErrors.filter(e => e.severity === "LOW").length
        },
        provider: "gemini",
        execution_time_ms: Math.round(severityEndTime - severityStartTime)
      };
      severitySpan.end();
      
      // Span 3: LLM Adjudication with Dynamic Prompt (Fast Model)
      const geminiStartTime = performance.now();
      const geminiSpan = trace.span({ 
        name: "llm_adjudication", 
        type: "llm"
      });
      
      // 4. INJECT VARIABLES INTO THE PROMPT [8]
      const sentenceData = JSON.stringify({ 
        sentence,
        target_concept: metadata.target_grammar_concept,
        exam_level: "A1",
        morphological_facts: morphData.slice(0, 5), // Dynamically set [9]
        preliminary_detections: ruleErrors.slice(0, 3) // Dynamically set [9]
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
        geminiResult = JSON.parse(cleanedText || '{"errors": [], "score": 100, "is_grammatically_correct": true}');
      } catch (parseError) {
        console.error("Failed to parse Gemini response:", parseError, "Cleaned response text:", response.text ? cleanJsonOutput(response.text) : "No response");
        geminiResult = { 
          errors: [], 
          score: 100, 
          is_grammatically_correct: true,
          feedback_summary: "Error parsing AI response"
        };
        parseSuccessful = false;
      }
      
      // Update Adjudication Span Metadata
      geminiSpan.output = {
        llm_errors_found: geminiResult.errors?.length || 0,
        model: ENV.GEMINI_MAIN_MODEL,
        provider: "google",
        response_length: response.text?.length || 0,
        parse_successful: parseSuccessful,
        execution_time_ms: Math.round(geminiEndTime - geminiStartTime),
        prompt_version: metadata.prompt_version,
        dataset_used: ENV.OPIK_GOLDEN_DATASET || "A1_Russian_Grammar_Gold",
        examples_injected: fewShotExamplesString !== "No specific examples for this concept. Follow the general taxonomy."
      };
      geminiSpan.end();
      
      // 5. G-EVAL JUDGE
      const gevalStartTime = performance.now();
      const gevalSpan = trace.span({ 
        name: "exam_alignment_eval", 
        type: "llm" 
      });
      
      // Fetch G-Eval judge prompt from Opik Prompt Library
      const judgePromptHandle = await opikClient.getPrompt({ name: "geval-judge-a1" });
      const judgeTemplate = judgePromptHandle?.prompt || 
        `You are an expert Russian language examiner and pedagogy specialist.
Your task is to evaluate whether the AI-generated feedback would meaningfully help a beginner Russian learner reduce common grammar errors in a future exam setting, even if no exam task is explicitly shown.
Score dimensions (1-5):
- exam_error_relevance: Does feedback target exam-critical errors?
- pedagogical_clarity: Is explanation clear and appropriate for A1 level?
- cognitive_load: Is feedback appropriate for beginner cognitive load?
- transferability: Will this help in future exam situations?
Output JSON: {"exam_error_relevance": 1-5, "pedagogical_clarity": 1-5, "cognitive_load": 1-5, "transferability": 1-5, "overall_score": 1-5, "justification": "..."}`;
      
      const finalJudgePrompt = judgeTemplate
        .replace("{feedback_summary}", geminiResult.feedback_summary || "")
        .replace("{errors_json}", JSON.stringify(geminiResult.errors || []));
      
      // STEP 2: G-EVAL JUDGE (Stronger Model)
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
      
      let gEvalResult: GEvalReadinessScore;
      try {
        const cleanedGeval = cleanJsonOutput(gevalResponse.text || "");
        gEvalResult = JSON.parse(cleanedGeval || '{"overall_score": 3, "justification": "Fallback evaluation"}');
        gEvalResult = {
          exam_error_relevance: gEvalResult.exam_error_relevance || 3,
          pedagogical_clarity: gEvalResult.pedagogical_clarity || 3,
          cognitive_load: gEvalResult.cognitive_load || 3,
          transferability: gEvalResult.transferability || 3,
          overall_score: gEvalResult.overall_score || 3,
          justification: gEvalResult.justification || "Default evaluation"
        };
      } catch (parseError) {
        console.error("Failed to parse G-Eval response:", parseError, "Cleaned G-Eval text:", gevalResponse.text ? cleanJsonOutput(gevalResponse.text) : "No response");
        gEvalResult = {
          exam_error_relevance: 3,
          pedagogical_clarity: 3,
          cognitive_load: 3,
          transferability: 3,
          overall_score: 3,
          justification: "G-Eval parsing failed, using default scores"
        };
      }
      
      gevalSpan.output = {
        ...gEvalResult,
        execution_time_ms: Math.round(gevalEndTime - gevalStartTime),
        model: ENV.GEMINI_JUDGE_MODEL,
        prompt_version: judgePromptHandle?.versionId || "fallback-v1"
      };
      gevalSpan.end();
      
      // Span 4: Feedback Generation
      const feedbackStartTime = performance.now();
      const feedbackSpan = trace.span({ 
        name: "feedback_generation", 
        type: "general"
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
      
      // Pedagogical Scope Check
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
      
      feedbackSpan.output = {
        feedback_generated: true,
        summary_length: feedbackSummary.length,
        errors_in_feedback: combinedErrors.length,
        provider: "gemini",
        score_source: geminiResult.score !== undefined ? "gemini" : "rule_based",
        execution_time_ms: Math.round(feedbackEndTime - feedbackStartTime),
        guardrail_violation: guardrailViolation,
        g_eval_overall_score: gEvalResult.overall_score
      };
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
      
      // Confidence-Driven Escalation
      const needs_human_review = confidence < 0.75 || 
                                 combinedErrors.some((e: GrammarError) => e.severity === "HIGH") ||
                                 gEvalResult.overall_score < 3;
      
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
          spans_logged: 5,
          execution_patterns,
          learner_experience
        }
      };
      
      // DATABASE PERSISTENCE
      const errorHistorySchema = db.prepare(`PRAGMA table_info(error_history)`).all();
      const hasTraceIdColumn = errorHistorySchema.some((col: any) => col.name === 'trace_id');
      const hasErrorCategoryColumn = errorHistorySchema.some((col: any) => col.name === 'error_category');
      const hasSentenceColumn = errorHistorySchema.some((col: any) => col.name === 'sentence');
      const hasCorrectedSentenceColumn = errorHistorySchema.some((col: any) => col.name === 'corrected_sentence');
      
      combinedErrors.forEach(err => {
        let errorCategory: string = "GRAMMAR";
        for (const category of Object.keys(ERROR_TAXONOMY) as Array<keyof typeof ERROR_TAXONOMY>) {
          if (err.type in ERROR_TAXONOMY[category]) {
            errorCategory = category;
            break;
          }
        }
        
        if (hasTraceIdColumn && hasErrorCategoryColumn && hasSentenceColumn && hasCorrectedSentenceColumn) {
          db.prepare(`
            INSERT INTO error_history (id, user_id, trace_id, error_type, error_category, severity, sentence, corrected_sentence, timestamp, is_resolved) 
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).run(
            crypto.randomUUID(),
            metadata.user_id,
            context.trace_id,
            err.type,
            errorCategory,
            err.severity,
            sentence,
            err.suggested_correction,
            new Date().toISOString(),
            0
          );
        } else {
          db.prepare(`
            CREATE TABLE IF NOT EXISTS error_history (
              id TEXT PRIMARY KEY,
              user_id TEXT,
              trace_id TEXT NOT NULL,
              error_type TEXT,
              error_category TEXT,
              severity TEXT,
              sentence TEXT,
              corrected_sentence TEXT,
              timestamp TEXT,
              is_resolved INTEGER DEFAULT 0,
              FOREIGN KEY(user_id) REFERENCES users(id)
            )
          `).run();
          
          db.prepare(`
            INSERT INTO error_history (id, user_id, trace_id, error_type, error_category, severity, sentence, corrected_sentence, timestamp, is_resolved) 
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).run(
            crypto.randomUUID(),
            metadata.user_id,
            context.trace_id,
            err.type,
            errorCategory,
            err.severity,
            sentence,
            err.suggested_correction,
            new Date().toISOString(),
            0
          );
        }
      });
      
      // Save G-Eval results
      try {
        db.prepare(`
          CREATE TABLE IF NOT EXISTS evaluation_metrics (
            id TEXT PRIMARY KEY,
            user_id TEXT,
            trace_id TEXT NOT NULL,
            metric_type TEXT,
            overall_score REAL,
            exam_error_relevance REAL,
            pedagogical_clarity REAL,
            cognitive_load REAL,
            transferability REAL,
            justification TEXT,
            timestamp TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(user_id) REFERENCES users(id)
          )
        `).run();
        
        db.prepare(`
          INSERT INTO evaluation_metrics (id, user_id, trace_id, metric_type, overall_score, exam_error_relevance, pedagogical_clarity, cognitive_load, transferability, justification)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          crypto.randomUUID(),
          metadata.user_id,
          context.trace_id,
          "G-EVAL-A1",
          gEvalResult.overall_score,
          gEvalResult.exam_error_relevance,
          gEvalResult.pedagogical_clarity,
          gEvalResult.cognitive_load,
          gEvalResult.transferability,
          gEvalResult.justification
        );
      } catch (error) {
        console.error("Failed to save G-Eval metrics:", error);
      }
      
      // Route low-confidence items to Human Review Queue
      if (finalResult.needs_human_review) {
        try {
          db.prepare(`
            CREATE TABLE IF NOT EXISTS review_items (
              id TEXT PRIMARY KEY,
              trace_id TEXT NOT NULL,
              user_id TEXT,
              sentence TEXT NOT NULL,
              ai_output TEXT NOT NULL,
              confidence REAL,
              target_concept TEXT,
              status TEXT DEFAULT 'pending',
              reviewer_note TEXT,
              created_at TEXT DEFAULT CURRENT_TIMESTAMP,
              FOREIGN KEY(user_id) REFERENCES users(id)
            )
          `).run();
          
          db.prepare(`
            INSERT INTO review_items (id, trace_id, user_id, sentence, ai_output, confidence, target_concept, status, created_at) 
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).run(
            crypto.randomUUID(),
            context.trace_id,
            metadata.user_id,
            sentence,
            JSON.stringify(finalResult),
            confidence,
            metadata.target_grammar_concept || "general",
            'pending',
            new Date().toISOString()
          );
        } catch (error) {
          console.error("Failed to save to review queue:", error);
        }
      }
      
      return finalResult;
      
    } catch (error) {
      detectionSpan.output = { 
        error: (error as Error).message, 
        status: "failed",
        provider: "gemini" 
      };
      detectionSpan.end();
      throw error;
    }
  });
}
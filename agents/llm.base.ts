// agents/llm.base.ts
import { Opik } from "opik";
import { GoogleGenAI } from "@google/genai";
import { trackGemini } from "opik-gemini";
import { ENV } from "@/config/env";
import { TraceMetadata, TraceContext } from "@/agents/agent.types";

// Initialize Opik client
export const opikClient = new Opik({
  apiKey: ENV.OPIK_API_KEY,
  projectName: ENV.OPIK_PROJECT_NAME,
  workspaceName: ENV.OPIK_WORKSPACE,
  ...(ENV.OPIK_URL_OVERRIDE && { apiUrl: ENV.OPIK_URL_OVERRIDE }),
  batchDelayMs: 300,
  holdUntilFlush: false,
});

// Initialize Google Gemini client
const baseGemini = new GoogleGenAI({
  apiKey: ENV.GOOGLE_API_KEY,
});

// Wrap Gemini client with Opik tracking
export const gemini = trackGemini(baseGemini);

// Create trace context matching Phase 2.3 span hierarchy
export const createTraceContext = (metadata: TraceMetadata): TraceContext => ({
  trace_id: `trace_${Date.now()}_${metadata.user_id.slice(0, 8)}`,
  span_hierarchy: ["grammar_error_detection", "severity_assignment", "feedback_generation"] as const,
  thread_id: metadata.thread_id || `thread_${metadata.user_id}`,
});

// Trace wrapper function
export async function withOpikTrace<T>(
  metadata: TraceMetadata,
  operation: (trace: any, context: TraceContext) => Promise<T>
): Promise<T> {
  const context = createTraceContext(metadata);
  
  const trace = opikClient.trace({
    name: `grammar_analysis_${metadata.user_id}`,
    input: {
      sentence: metadata.target_grammar_concept,
      user_id: metadata.user_id,
      exam_level: metadata.exam_level,
      model_provider: "google_gemini"
    },
    metadata: {
      ...metadata,
      phase: "phase_2",
      pipeline: "hybrid_analysis",
      llm_provider: "gemini"
    },
    threadId: context.thread_id,
    tags: ["A1", "grammar_analysis", "hybrid_pipeline", "gemini"]
  });

  try {
    const result = await operation(trace, context);

    trace.update({
      output: {
        result: "analysis_complete",
        trace_id: context.trace_id,
        spans: context.span_hierarchy.length,
        provider: "gemini"
      }
    });
    
    trace.end();
    return result;

  } catch (error) {
    trace.update({
      output: {
        error: error instanceof Error ? error.message : "Unknown error",
        trace_id: context.trace_id,
        status: "failed",
        provider: "gemini"
      },
      tags: ["error"]
    });

    trace.end();
    console.error(`❌ Trace ${context.trace_id} failed:`, error);
    throw error;
  }
}
// agents/test-gemini.ts
import { Opik, evaluate } from "opik";
import { analyzeWithHybridPipeline } from "./llm.client";
import { TraceMetadata } from "@/domain/evaluation/error.types";
import { OPIK_DATASETS } from "@/lib/constants";
import crypto from "crypto";

const phase2Task = async (datasetItem: any) => {
  // PROFESSIONAL FIX: Increased to 25s to account for 2 LLM calls per item 
  // (Adjudication + G-Eval) under the 5 RPM free tier limit.
  console.log(`⏳ Throttling for rate limits: "${datasetItem.input.slice(0, 20)}..."`);
  await new Promise(resolve => setTimeout(resolve, 25000)); 

  const testUserId = "gold_test_user_001";
  
  const metadata: TraceMetadata = {
    user_id: testUserId,
    session_id: `test_session_${Date.now()}`,
    exam_level: "A1",
    target_grammar_concept: datasetItem.error_type || "general_A1_check",
    thread_id: `gold_test_thread_${crypto.randomUUID().slice(0, 8)}`,
    demo_purpose: "showcase_hybrid"
  };

  const result = await analyzeWithHybridPipeline(datasetItem.input, metadata);

  // Return these fields so they populate the "Experiment Items" table in Opik
  return {
    output: result.feedback_summary,
    score: result.score,
    detected_errors: result.errors,
    // Verifies your "Secret Weapon" G-Eval alignment in the UI
    g_eval_alignment: result.g_eval_readiness?.overall_score,
    justification: result.g_eval_readiness?.justification
  };
};

async function runPhase2GoldTest() {
  const client = new Opik();

  // 1. Fetch your Golden Dataset [5, 6]
  const datasetName = OPIK_DATASETS.GOLDEN_DATASET; // "A1_Russian_Grammar_Gold"
  const dataset = await client.getDataset(datasetName);

  if (!dataset) {
    console.error(`❌ Dataset "${datasetName}" not found. Please create it in the Opik UI first.`);
    return;
  }

  console.log(`🚀 Starting Phase 2 Gold Test on dataset: ${datasetName}...`);
  console.log(`ℹ️ Using rate limiting: 25 seconds delay between requests`);

  // 2. Run the Experiment [15, 16]
  try {
    const experiment = await evaluate({
      experimentName: `Phase 2 Core - ${new Date().toISOString().slice(0, 10)}`,
      dataset: dataset,
      task: phase2Task,
      // Project name is set via environment or constants [19]
      projectName: OPIK_DATASETS.PROJECT_NAME 
    });

    console.log("✅ Experiment completed successfully!");
    console.log(`📊 View results at: https://www.comet.com/opik/`);
    console.log(`Experiment ID: ${experiment.experimentId}`);
  } catch (error) {
    console.error("❌ Experiment failed:", error);
  }
}

runPhase2GoldTest();
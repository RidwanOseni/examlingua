// app/api/practice/generate/history/route.ts

import { NextRequest, NextResponse } from "next/server";
import { PracticeService } from "@/domain/practice/practice.service";
import { withOpikTrace } from "@/agents/llm.base"; // Maintain trace integrity [1]
import { TraceMetadata } from "@/domain/evaluation/error.types";
import db from "@/db/schema"; // Use centralized DB source [2]

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const userId = searchParams.get("userId");

  // Guard against "undefined" string from frontend [3]
  if (!userId || userId === "undefined") {
    return NextResponse.json(
      { 
        success: false, 
        error: "Valid User ID required",
        validation_error: "Missing or invalid userId parameter"
      }, 
      { status: 400 }
    );
  }

  const traceMetadata: TraceMetadata = {
    user_id: userId,
    session_id: `history_sync_${Date.now()}`,
    exam_level: "A1",
    target_grammar_concept: "history_metadata_sync",
    thread_id: `practice_${userId}`, // Maintain thread continuity [1]
  };

  try {
    // Wrap in withOpikTrace to log metadata as a Trace/Span [4]
    const result = await withOpikTrace(traceMetadata, async (trace, context) => {
      const service = new PracticeService();
      
      // Explicit TypeScript Casting: Cast database result
      const stats = db.prepare('SELECT * FROM user_stats WHERE user_id = ?').get(userId) as any;
      
      // FETCH HISTORY: Uncommented for complete data availability [5]
      const history = await service.getUserPracticeHistory(userId);

      const metadata = {
        daily_streak: stats?.daily_streak || 0,
        average_performance_score: Math.round(stats?.current_readiness_score || 0),
        completion_rate: stats?.total_sessions > 0
          ? Math.round((stats.total_sessions / (stats.total_sessions + 2)) * 100) : 0,
        total_practices: stats?.total_sessions || 0,
        outcome_based_metrics: {
          high_severity_reduction: (stats?.high_severity_errors_count || 0) < 5 ? "Improving" : "Stable"
        },
        recent_sessions_count: history.length
      };

      // Log the statistics as trace output for Opik observability [6]
      trace.update({ output: metadata });

      return {
        success: true,
        metadata,
        trace_id: context.trace_id,
        thread_id: context.thread_id,
        timestamp: new Date().toISOString(),
        history // Optional: Return history data for potential future use
      };
    });

    return NextResponse.json(result);

  } catch (error: any) {
    console.error("Dashboard history API error:", error);
    
    return NextResponse.json({ 
      success: false, 
      error: "Failed to fetch dashboard history",
      error_type: error.name || "HistoryError",
      error_details: error.message || "Unknown error",
      recovery_suggestion: "Check database connection and try again",
      timestamp: new Date().toISOString()
    }, { status: 500 });
  }
}
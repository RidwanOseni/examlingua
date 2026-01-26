// app/api/practice/generate/route.ts
import { NextRequest, NextResponse } from "next/server";
import { PracticeService } from "@/domain/practice/practice.service";
import { withOpikTrace } from "@/agents/llm.base";
import { TraceMetadata } from "@/domain/evaluation/error.types";
import { z } from "zod";

// ZOD SCHEMAS FOR API VALIDATION
const GeneratePracticeRequestSchema = z.object({
  userId: z.string().min(1, "User ID is required"),
  sessionId: z.string().optional(),
  userName: z.string().optional(),
  userEmail: z.string().email().optional(),
  threadId: z.string().optional()
});

const CompletePracticeRequestSchema = z.object({
  userId: z.string().min(1, "User ID is required"),
  focusId: z.string().min(1, "Focus ID is required"),
  performanceScore: z.number().min(0).max(100).nullable().optional()
});

export async function POST(req: NextRequest) {
  let activeTrace: any = null; // FIX: Capture for catch block [26]
  try {
    const rawBody = await req.json();
    
    // VALIDATE REQUEST BODY
    const validation = GeneratePracticeRequestSchema.safeParse(rawBody);
    
    if (!validation.success) {
      return NextResponse.json(
        { 
          success: false, 
          error: "Invalid request data",
          validation_errors: validation.error.format()
        },
        { status: 400 }
      );
    }
    
    const { userId, sessionId, userName, userEmail, threadId } = validation.data;

    // Create trace metadata matching Phase 2 structure
    const traceMetadata: TraceMetadata = {
      user_id: userId,
      session_id: sessionId || `session_${Date.now()}`,
      exam_level: "A1",
      target_grammar_concept: "adaptive_practice",
      thread_id: threadId || `practice_${userId}`,
      user_name: userName,
      user_email: userEmail
    };

    // Use Phase 2's withOpikTrace wrapper for consistency
    const result = await withOpikTrace(traceMetadata, async (trace, context) => {
      activeTrace = trace; // Capture for catch block [26]
      const service = new PracticeService();
      
      // Check if user already has today's practice
      const existingPractice = await service.getTodaysPractice(userId);
      if (existingPractice) {
        return {
          success: true,
          data: {
            focus: {
              today_focus: existingPractice.grammar_concept,
              reason: existingPractice.reason,
              error_type: existingPractice.error_type,
              priority: "HIGH",
              estimated_improvement: 10
            },
            practice: {
              practice_type: "sentence_correction",
              instructions: "Complete your daily practice",
              items: JSON.parse(existingPractice.practice_items || "[]"),
              target_error_type: existingPractice.error_type,
              estimated_time_minutes: 10,
              difficulty: "MEDIUM"
            }
          },
          trace_id: context.trace_id,
          thread_id: context.thread_id,
          timestamp: new Date().toISOString(),
          is_existing: true,
          metadata: {
            validation_strict: true,
            guardrail_checked: false,
            violations: [] // No violations for existing practice
          }
        };
      }
      
      // Generate new daily practice with thread continuity
      const practiceResult = await service.generateDailyPractice(
        userId, 
        context.thread_id
      );
      
      return {
        success: true,
        data: {
          focus: practiceResult.focus,
          practice: practiceResult.practice
        },
        trace_id: context.trace_id,
        thread_id: context.thread_id,
        timestamp: new Date().toISOString(),
        is_existing: false,
        metadata: {
          validation_strict: true,
          guardrail_checked: true,
          estimated_improvement: practiceResult.focus.estimated_improvement,
          items_count: practiceResult.practice.items.length,
          estimated_time: practiceResult.practice.estimated_time_minutes,
          // Professional Fix: Surface violations to the frontend UI [6, 7]
          violations: practiceResult.violations || []
        }
      };
    });

    return NextResponse.json(result);

  } catch (error: any) {
    console.error("Practice generation API error:", error);
    
    // FIX: End trace explicitly on API crash [26]
    if (activeTrace) {
       activeTrace.update({ output: { status: "critical_failure", error: error.message } });
       activeTrace.end();
    }
    
    // Enhanced error response
    const errorResponse = {
      success: false,
      error: "Failed to generate practice session",
      error_type: error.name || "UnknownError",
      error_details: error.message || "Unknown error occurred",
      timestamp: new Date().toISOString(),
      recovery_suggestion: "Try again in a few moments or contact support if the issue persists"
    };
    
    return NextResponse.json(
      errorResponse,
      { status: 500 }
    );
  }
}

// GET endpoint to fetch practice history
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const userId = searchParams.get("userId");
    const limit = parseInt(searchParams.get("limit") || "10");
    
    if (!userId) {
      return NextResponse.json(
        { 
          success: false, 
          error: "User ID is required",
          validation_error: "Missing required parameter: userId"
        },
        { status: 400 }
      );
    }

    const service = new PracticeService();
    const history = await service.getUserPracticeHistory(userId, limit) as any[];
    
    // Calculate completion rate and estimated improvement from history
    const completed = history.filter((item: any) => item.completed === 1);
    const total = history.length;
    const completionRate = total > 0 ? Math.round((completed.length / total) * 100) : 0;
    
    // Calculate average performance score
    const completedWithScore = completed.filter((item: any) => item.performance_score !== null);
    const averageScore = completedWithScore.length > 0 
      ? Math.round(completedWithScore.reduce((sum: number, item: any) => sum + item.performance_score, 0) / completedWithScore.length)
      : null;
    
    return NextResponse.json({
      success: true,
      data: history,
      metadata: {
        total_practices: total,
        completed_practices: completed.length,
        completion_rate: completionRate,
        average_performance_score: averageScore,
        estimated_improvement_range: "5-25% per focused practice",
        outcome_based_metrics: {
          high_severity_reduction: completed.length > 0 ? "Tracking enabled" : "No data yet",
          exam_readiness_delta: completionRate > 50 ? "Positive trend" : "Baseline establishing"
        }
      },
      count: history.length
    });

  } catch (error: any) {
    console.error("Practice history API error:", error);
    
    return NextResponse.json(
      { 
        success: false, 
        error: "Failed to fetch practice history",
        error_type: error.name || "DatabaseError",
        recovery_suggestion: "Check database connection and user permissions"
      },
      { status: 500 }
    );
  }
}

// PUT endpoint to mark practice as completed
export async function PUT(req: NextRequest) {
  try {
    const rawBody = await req.json();
    
    // VALIDATE REQUEST BODY
    const validation = CompletePracticeRequestSchema.safeParse(rawBody);
    
    if (!validation.success) {
      return NextResponse.json(
        { 
          success: false, 
          error: "Invalid completion data",
          validation_errors: validation.error.format()
        },
        { status: 400 }
      );
    }
    
    const { userId, focusId, performanceScore } = validation.data;

    const service = new PracticeService();
    const result = await service.completeDailyPractice(userId, focusId, performanceScore);
    
    const response = {
      success: result.success,
      data: {
        completed: result.success,
        focusId,
        session_incremented: result.session_incremented,
        daily_streak_updated: result.daily_streak_updated,
        outcome_message: result.success ? 
          "Practice completed successfully. Your learning progress has been recorded." :
          "Practice could not be completed. It may already be marked as complete."
      },
      metadata: {
        validation_strict: true,
        performance_score_provided: performanceScore !== null && performanceScore !== undefined,
        estimated_improvement_realized: result.estimated_improvement_realized || undefined, // Type Alignment: Return undefined rather than null
        gamification_impact: result.session_incremented ? "Session count increased" : "No change"
      }
    };
    
    // Add educational outcome message for UI display
    if (result.success && result.estimated_improvement_realized) {
      response.data.outcome_message += ` Estimated exam readiness improvement: ${result.estimated_improvement_realized}%.`;
    }
    
    return NextResponse.json(response);

  } catch (error: any) {
    console.error("Practice completion API error:", error);
    
    return NextResponse.json(
      { 
        success: false, 
        error: "Failed to mark practice as completed",
        error_type: error.name || "CompletionError",
        error_details: error.message || "Unknown error",
        recovery_suggestion: "Verify the practice ID and try again. If issue persists, generate a new practice session."
      },
      { status: 500 }
    );
  }
}

// GET endpoint to get today's practice
export async function GET_TODAY(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const userId = searchParams.get("userId");
    
    if (!userId) {
      return NextResponse.json(
        { 
          success: false, 
          error: "User ID is required",
          validation_error: "Missing required parameter: userId"
        },
        { status: 400 }
      );
    }

    const service = new PracticeService();
    const todaysPractice = await service.getTodaysPractice(userId) as any;
    
    if (!todaysPractice) {
      return NextResponse.json({
        success: true,
        data: null,
        message: "No practice scheduled for today. Generate a new practice session.",
        metadata: {
          action_required: "generate_practice",
          outcome_based_suggestion: "Generate personalized practice to maintain your learning streak",
          estimated_time_commitment: "8-15 minutes"
        }
      });
    }
    
    // Parse practice items safely
    let practiceItems: any[] = [];
    try {
      practiceItems = JSON.parse(todaysPractice.practice_items || "[]");
    } catch {
      practiceItems = [];
    }
    
    return NextResponse.json({
      success: true,
      data: todaysPractice,
      parsed_practice: {
        items_count: practiceItems.length,
        items_preview: practiceItems.slice(0, 2).map((item: any) => item.prompt || "Practice item")
      },
      metadata: {
        is_completed: todaysPractice.completed === 1,
        has_performance_score: todaysPractice.performance_score !== null,
        grammar_concept: todaysPractice.grammar_concept,
        error_type: todaysPractice.error_type,
        estimated_improvement: "Targeted improvement for this practice session",
        outcome_based_gamification: {
          completion_bonus: "Session completion increases learning streak",
          performance_impact: "Scores above 80% indicate strong mastery"
        }
      }
    });

  } catch (error: any) {
    console.error("Today's practice API error:", error);
    
    return NextResponse.json(
      { 
        success: false, 
        error: "Failed to fetch today's practice",
        error_type: error.name || "QueryError",
        recovery_suggestion: "Check database connection and user session"
      },
      { status: 500 }
    );
  }
}
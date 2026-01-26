// app/api/user/readiness-report/route.ts
import { NextRequest, NextResponse } from "next/server";
import db from "@/db/schema";
import { PROFICIENCY_TIERS } from "@/lib/constants";

export async function GET(req: NextRequest) {
  try {
    const userId = req.nextUrl.searchParams.get("userId");
    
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

    // ===============================================
    // Blocker Analysis Query (Main Blockers)
    // ===============================================
    const mainBlockers = db.prepare(`
      SELECT 
        error_type, 
        COUNT(*) as count,
        SUM(CASE WHEN severity = 'HIGH' THEN 1 ELSE 0 END) as high_severity_count,
        SUM(CASE WHEN severity = 'MEDIUM' THEN 1 ELSE 0 END) as medium_severity_count,
        SUM(CASE WHEN severity = 'LOW' THEN 1 ELSE 0 END) as low_severity_count
      FROM error_history 
      WHERE user_id = ? AND is_resolved = 0
      AND timestamp > datetime('now', '-30 days')
      GROUP BY error_type 
      ORDER BY high_severity_count DESC, count DESC
      LIMIT 3
    `).all(userId) as any[];

    // ===============================================
    // User Stats and Readiness Score
    // ===============================================
    const stats = db.prepare(`
      SELECT 
        current_readiness_score,
        high_severity_errors_count,
        medium_severity_errors_count,
        low_severity_errors_count,
        total_sessions,
        daily_streak,
        total_errors_detected
      FROM user_stats WHERE user_id = ?
    `).get(userId) as { 
      current_readiness_score: number;
      high_severity_errors_count: number;
      medium_severity_errors_count: number;
      low_severity_errors_count: number;
      total_sessions: number;
      daily_streak: number;
      total_errors_detected: number;
    } | undefined;

    // ===============================================
    // Tier and Proficiency Level
    // ===============================================
    const userProfile = db.prepare(`
      SELECT preferences FROM users WHERE id = ?
    `).get(userId) as { preferences: string } | undefined;
    
    let proficiencyTier = "A1_BRONZE";
    if (userProfile?.preferences) {
      try {
        const prefs = JSON.parse(userProfile.preferences);
        proficiencyTier = prefs.proficiency_tier || "A1_BRONZE";
      } catch {
        proficiencyTier = "A1_BRONZE";
      }
    }

    // ===============================================
    // Recent G-Eval Trends
    // ===============================================
    const recentEvaluations = db.prepare(`
      SELECT overall_score, exam_error_relevance, cognitive_load, created_at
      FROM evaluation_metrics 
      WHERE user_id = ? AND metric_type = 'G-EVAL-A1'
      ORDER BY created_at DESC
      LIMIT 5
    `).all(userId) as any[];

    const averageRecentScore = recentEvaluations.length > 0 
      ? recentEvaluations.reduce((sum: number, item: any) => sum + (item.overall_score || 0), 0) / recentEvaluations.length
      : 0;

    // ===============================================
    // Calculate Exam Readiness Metrics
    // ===============================================
    const readinessPercentage = stats ? Math.round(stats.current_readiness_score) : 0;
    const isExamReady = readinessPercentage >= 60;
    
    // Calculate blocker impact score
    const blockerImpact = mainBlockers.reduce((impact, blocker) => {
      // High severity blockers have more impact
      const severityMultiplier = blocker.high_severity_count > 0 ? 3 : 
                                blocker.medium_severity_count > 0 ? 2 : 1;
      return impact + (blocker.count * severityMultiplier);
    }, 0);

    // Calculate estimated improvement if blockers resolved
    const estimatedImprovement = Math.min(30, Math.round(blockerImpact / 10) * 5);

    return NextResponse.json({
      success: true,
      data: {
        readiness_percentage: readinessPercentage,
        status_label: isExamReady ? "Exam Ready" : "Fail if taken today",
        status_icon: isExamReady ? "✅" : "⚠️",
        main_blockers: mainBlockers.map(blocker => ({
          error_type: blocker.error_type,
          readable_type: blocker.error_type.replace(/_/g, ' ').toLowerCase(),
          total_count: blocker.count,
          high_severity: blocker.high_severity_count,
          medium_severity: blocker.medium_severity_count,
          low_severity: blocker.low_severity_count,
          impact_level: blocker.high_severity_count > 0 ? "HIGH" : 
                       blocker.medium_severity_count > 0 ? "MEDIUM" : "LOW"
        })),
        proficiency_tier: {
          id: proficiencyTier,
          name: PROFICIENCY_TIERS[proficiencyTier as keyof typeof PROFICIENCY_TIERS]?.name || "A1 Bronze",
          requirement: PROFICIENCY_TIERS[proficiencyTier as keyof typeof PROFICIENCY_TIERS]?.requirement || "Baseline establishing"
        },
        statistics: {
          total_sessions: stats?.total_sessions || 0,
          daily_streak: stats?.daily_streak || 0,
          total_errors: stats?.total_errors_detected || 0,
          high_severity_remaining: stats?.high_severity_errors_count || 0,
          recent_g_eval_average: Math.round(averageRecentScore * 20), // Convert 1-5 to 0-100 scale
          blocker_impact_score: blockerImpact
        },
        recommendations: {
          immediate_focus: mainBlockers[0]?.error_type ? 
            `Focus on ${mainBlockers[0].error_type.replace(/_/g, ' ').toLowerCase()} - your #1 exam blocker` :
            "All major blockers resolved! Maintain consistency.",
          estimated_improvement: estimatedImprovement > 0 ? 
            `${estimatedImprovement}% potential score increase by resolving main blockers` :
            "Excellent error control - focus on consistency",
          next_tier_requirement: proficiencyTier === "A1_BRONZE" ? 
            "Reduce high-severity errors by 30% to reach A1 Silver" :
            proficiencyTier === "A1_SILVER" ? 
            "Achieve 80% readiness score for A1 Gold certification" :
            "You've reached the highest A1 tier!"
        }
      },
      metadata: {
        report_generated: new Date().toISOString(),
        data_window: "Last 30 days",
        scoring_methodology: "Severity-weighted readiness calculation",
        exam_standard: "TORFL A1 (60% passing threshold)",
        professional_use_of_opik: "All metrics derived from Opik-traced learning sessions"
      }
    });

  } catch (error: any) {
    console.error("Readiness report API error:", error);
    
    return NextResponse.json(
      { 
        success: false, 
        error: "Failed to generate readiness report",
        error_type: error.name || "ReportError",
        recovery_suggestion: "Ensure user has completed at least one learning session"
      },
      { status: 500 }
    );
  }
}
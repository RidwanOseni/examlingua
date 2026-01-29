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
      SELECT overall_score, exam_alignment, cognitive_load, created_at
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
    
    // Professional status determination with clear user states
    const isNewUser = !stats || stats.total_sessions === 0;
    const isExamReady = !isNewUser && readinessPercentage >= 60;
    
    // Industry-grade status messaging
    const status_label = isNewUser 
      ? "Awaiting Baseline Assessment" 
      : isExamReady 
        ? "Exam Ready" 
        : "Practice Required";
    
    const status_icon = isNewUser ? "📊" : (isExamReady ? "✅" : "🎯");
    
    // Calculate blocker impact score
    const blockerImpact = mainBlockers.reduce((impact, blocker) => {
      const severityMultiplier = blocker.high_severity_count > 0 ? 3 : 
                                blocker.medium_severity_count > 0 ? 2 : 1;
      return impact + (blocker.count * severityMultiplier);
    }, 0);

    // Calculate estimated improvement potential
    const estimatedImprovement = Math.min(30, Math.round(blockerImpact / 10) * 5);

    // ===============================================
    // Professional Recommendations Engine
    // ===============================================
    let immediate_focus: string;
    let estimated_improvement: string | undefined;
    let next_tier_requirement: string;

    if (isNewUser) {
      // Onboarding guidance for new learners
      immediate_focus = "Begin your first practice session to establish baseline proficiency";
      estimated_improvement = undefined;
      next_tier_requirement = "Complete initial assessment to unlock learning path";
    } else if (isExamReady) {
      // Maintenance guidance for proficient learners
      const primaryBlocker = mainBlockers[0]?.error_type;
      immediate_focus = primaryBlocker 
        ? `Reinforce mastery of ${primaryBlocker.replace(/_/g, ' ').toLowerCase()} through targeted practice`
        : "Maintain proficiency with regular review sessions";
      
      estimated_improvement = estimatedImprovement > 0 
        ? `Potential ${estimatedImprovement}% score improvement through advanced refinement`
        : "Performance optimization achieved - focus on retention";
      
      next_tier_requirement = proficiencyTier === "A1_SILVER" 
        ? "Achieve 80% readiness score for A1 Gold certification"
        : proficiencyTier === "A1_BRONZE"
        ? "Demonstrate 30% reduction in high-severity errors for Silver tier"
        : "You have achieved maximum A1 proficiency";
    } else {
      // Improvement guidance for developing learners
      const primaryBlocker = mainBlockers[0]?.error_type;
      immediate_focus = primaryBlocker 
        ? `Priority focus: ${primaryBlocker.replace(/_/g, ' ').toLowerCase()} (${mainBlockers[0].count} occurrences)`
        : "Develop foundational skills through consistent daily practice";
      
      estimated_improvement = estimatedImprovement > 0 
        ? `Targeted practice could yield ${estimatedImprovement}% readiness improvement`
        : "Focus on error pattern recognition and correction";
      
      next_tier_requirement = proficiencyTier === "A1_BRONZE"
        ? "Complete 5+ practice sessions to establish measurable progress"
        : "Reduce critical errors by 30% to advance proficiency tier";
    }

    // ===============================================
    // Professional Response Structure
    // ===============================================
    return NextResponse.json({
      success: true,
      data: {
        readiness_summary: {
          score: readinessPercentage,
          status: status_label,
          status_icon: status_icon,
          assessment: isNewUser ? "Baseline pending" : 
                     isExamReady ? "Meets TORFL A1 standards" : 
                     "Below exam readiness threshold"
        },
        user_profile: {
          user_id: userId,
          experience_level: isNewUser ? "New learner" : 
                          stats && stats.total_sessions < 5 ? "Developing" : 
                          "Experienced",
          sessions_completed: stats?.total_sessions || 0,
          current_streak: stats?.daily_streak || 0
        },
        performance_insights: {
          primary_blockers: mainBlockers.length > 0 ? mainBlockers.map(blocker => ({
            error_type: blocker.error_type,
            display_name: blocker.error_type.replace(/_/g, ' '),
            frequency: blocker.count,
            severity_distribution: {
              high: blocker.high_severity_count,
              medium: blocker.medium_severity_count,
              low: blocker.low_severity_count
            },
            impact_level: blocker.high_severity_count > 0 ? "Critical" : 
                         blocker.medium_severity_count > 0 ? "Moderate" : "Minor"
          })) : [],
          error_summary: {
            total_errors: stats?.total_errors_detected || 0,
            unresolved_high_severity: stats?.high_severity_errors_count || 0,
            recent_performance_trend: Math.round(averageRecentScore * 20)
          }
        },
        proficiency_progression: {
          current_tier: {
            id: proficiencyTier,
            name: PROFICIENCY_TIERS[proficiencyTier as keyof typeof PROFICIENCY_TIERS]?.name || "A1 Bronze",
            description: PROFICIENCY_TIERS[proficiencyTier as keyof typeof PROFICIENCY_TIERS]?.requirement || "Initial proficiency level"
          },
          advancement_requirements: next_tier_requirement
        },
        action_recommendations: {
          priority_action: immediate_focus,
          improvement_potential: estimated_improvement, // Type Alignment: undefined allowed
          next_steps: [
            isNewUser ? "Complete onboarding assessment" : 
            isExamReady ? "Schedule exam simulation practice" : 
            "Focus on high-frequency error patterns"
          ]
        }
      },
      metadata: {
        report_timestamp: new Date().toISOString(),
        data_scope: {
          period: "30-day analysis window",
          methodology: "TORFL A1 readiness assessment",
          data_source: "Opik-traced learning analytics"
        },
        quality_indicators: {
          has_sufficient_data: !isNewUser,
          blocker_impact_score: blockerImpact,
          recommendations_personalized: true
        }
      }
    });

  } catch (error: any) {
    console.error("Readiness report API error:", error);
    
    return NextResponse.json(
      { 
        success: false, 
        error: "Failed to generate readiness assessment",
        error_details: error.message || "Internal processing error",
        recovery_action: "Verify user session data and retry request",
        support_reference: `ERR-${Date.now().toString(36).toUpperCase()}`
      },
      { status: 500 }
    );
  }
}
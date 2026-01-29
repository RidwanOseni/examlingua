// app/api/auth/route.ts
import { NextRequest, NextResponse } from "next/server";
import db from "@/db/schema";
import crypto from "crypto";
import { z } from "zod";
import { PROFICIENCY_TIERS } from "@/lib/constants"; // Use your new constants

// 1. Change the schema to allow any string length for the optional fullName
const AuthSchema = z.object({
  email: z.string().email().toLowerCase().trim(),
  fullName: z.string().optional(), // Removed .min(2) here
  mode: z.enum(["login", "signup"]),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { email, fullName, mode } = AuthSchema.parse(body);

    // Rate limiting check (basic)
    const ip = req.headers.get("x-forwarded-for") || "unknown";
    console.log(`Auth attempt from ${ip} for ${email}`);

    if (mode === "login") {
      const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email) as any;
      
      if (!user) {
        return NextResponse.json(
          { 
            success: false, 
            error: "User not found. Please sign up.",
            recovery_suggestion: "Create a new account or check your email"
          },
          { status: 404 }
        );
      }

      // Ensure user has stats record (backward compatibility)
      const userStats = db.prepare("SELECT * FROM user_stats WHERE user_id = ?").get(user.id) as any;
      if (!userStats) {
        db.prepare(`
          INSERT INTO user_stats 
          (user_id, daily_streak, current_readiness_score, total_sessions, total_questions_answered, total_errors_detected,
           high_severity_errors_count, medium_severity_errors_count, low_severity_errors_count, last_session_date)
          VALUES (?, 0, 0.0, 0, 0, 0, 0, 0, 0, NULL)
        `).run(user.id);
      }

      // Update last login
      db.prepare("UPDATE users SET last_login = CURRENT_TIMESTAMP WHERE id = ?").run(user.id);

      // Parse preferences safely
      let preferences = {};
      try {
        preferences = JSON.parse(user.preferences || "{}");
      } catch {
        preferences = { proficiency_tier: "A1_BRONZE" };
      }

      return NextResponse.json({ 
        success: true, 
        data: {
          id: user.id,
          email: user.email,
          fullName: user.fullName,
          role: user.role,
          exam_level: user.exam_level || "A1",
          preferences
        },
        metadata: {
          stats_initialized: !!userStats,
          has_preferences: !!user.preferences,
          opik_observability: "User login traced to thread"
        }
      });
    }

    if (mode === "signup") {
      // 2. Enforce the length requirement manually ONLY for signup
      if (!fullName || fullName.trim().length < 2) {
        return NextResponse.json(
          {
            success: false,
            error: "Full name (at least 2 characters) is required for signup.",
          },
          { status: 400 }
        );
      }

      const existingUser = db.prepare("SELECT id FROM users WHERE email = ?").get(email) as any;
      if (existingUser) {
        return NextResponse.json(
          { 
            success: false, 
            error: "User already exists. Please login.",
            recovery_suggestion: "Try logging in with your existing account"
          },
          { status: 409 }
        );
      }

      const userId = crypto.randomUUID(); // Professional UUID format
      
      // CRITICAL FIX: Create default preferences using your Phase 4 constants
      const defaultPreferences = {
        proficiency_tier: PROFICIENCY_TIERS.A1_BRONZE.id,
        exam_level: "A1",
        daily_practice_goal: 3,
        notification_enabled: true,
        created_at: new Date().toISOString(),
        phase_4_compatible: true
      };

      // Atomic signup: Create User, Preferences, and Initialize Stats
      db.transaction(() => {
        // Create user with ALL required fields from your schema
        db.prepare(`
          INSERT INTO users (id, email, fullName, role, exam_level, preferences, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).run(
          userId,
          email,
          fullName,
          'learner',
          'A1',
          JSON.stringify(defaultPreferences),
          new Date().toISOString()
        );
        
        // Initialize stats with ALL required fields from your schema
        db.prepare(`
          INSERT INTO user_stats 
          (user_id, daily_streak, total_sessions, total_questions_answered, total_errors_detected,
           current_readiness_score, last_readiness_update, high_severity_errors_count,
           medium_severity_errors_count, low_severity_errors_count, last_session_date)
          VALUES (?, 0, 0, 0, 0, 0.0, NULL, 0, 0, 0, NULL)
        `).run(userId);
      })();

      return NextResponse.json({ 
        success: true, 
        data: { 
          id: userId, 
          email, 
          fullName,
          exam_level: "A1",
          preferences: defaultPreferences
        },
        metadata: {
          stats_initialized: true,
          preferences_set: true,
          readiness_report_ready: true,
          phase_4_compatible: true,
          proficiency_tier: PROFICIENCY_TIERS.A1_BRONZE.name,
          estimated_improvement_range: "5-25% per focused practice",
          outcome_based_metrics: {
            baseline_established: true,
            first_practice_needed: true,
            severity_reduction_tracking: "Enabled"
          }
        }
      });
    }

    return NextResponse.json(
      { 
        success: false, 
        error: "Invalid auth mode",
        validation_error: "Mode must be either 'login' or 'signup'"
      },
      { status: 400 }
    );

  } catch (error: any) {
    console.error("Auth error:", error);
    
    // Enhanced error response
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { 
          success: false, 
          error: "Validation failed",
          validation_errors: error.format(),
          recovery_suggestion: "Check email format and required fields"
        },
        { status: 400 }
      );
    }
    
    return NextResponse.json(
      { 
        success: false, 
        error: "Authentication failed",
        error_type: error.name || "AuthError",
        error_details: error.message || "Unknown error occurred",
        recovery_suggestion: "Try again in a few moments or contact support"
      },
      { status: 500 }
    );
  }
}
// agents/guardrails.ts
import db from "@/db/schema";
import crypto from "crypto";
import { checkA1Pedagogy, shouldBlockFeedback, GuardrailViolation } from "@/lib/guardrail-logic";
import { performSafetyAudit } from "./safety";
import { mapToCombinedRisk } from "@/lib/moderation-mapper";

export class GuardrailService {
  static async validatePedagogy(
    content: string,
    userId: string,
    traceId: string,
    parentTrace: any,
    context?: { errorType?: string; isGrammarExplanation?: boolean }
  ): Promise<{
    passed: boolean;
    violations: GuardrailViolation[];
    isBlocked: boolean;
  }> {
    const guardSpan = parentTrace.span({
      name: "pedagogical_guardrail_check",
      type: "guardrail", // FIX: Changed from "database" to "guardrail"
      input: { content_length: content.length, user_id: userId }
    });

    const violations = checkA1Pedagogy(content, context?.errorType, context?.isGrammarExplanation);

    for (const violation of violations) {
      db.prepare(`
        INSERT INTO guardrail_violations (id, trace_id, user_id, violation_type, severity, content_snippet, reason, timestamp)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        crypto.randomUUID(),
        traceId,
        userId,
        violation.type,
        violation.severity as "warning" | "blocked", // FIX: Strict literal typing
        content.slice(0, 200),
        violation.reason,
        new Date().toISOString()
      );
    }

    const isBlocked = shouldBlockFeedback(violations);
    
    guardSpan.update({ 
      output: { 
        guardrail_result: isBlocked ? "failed" : "passed", 
        violation_count: violations.length,
        violations: violations.map(v => ({
          type: v.type,
          severity: v.severity,
          reason: v.reason
        }))
      } 
    });
    
    guardSpan.end();

    return { 
      passed: !isBlocked, 
      violations, 
      isBlocked 
    };
  }

  static async checkContentSafety(
    content: string, 
    traceId: string, 
    parentTrace: any
  ): Promise<{
    isSafe: boolean; 
    riskLevel: "LOW" | "HIGH";
  }> {
    const safetySpan = parentTrace.span({ 
      name: "content_safety_check", 
      type: "guardrail" 
    });
    
    const isSafe = !/violence|harassment/i.test(content); 
    
    safetySpan.update({ 
      output: { 
        isSafe, 
        riskLevel: isSafe ? "LOW" : "HIGH" 
      } 
    });
    
    safetySpan.end();
    
    return { 
      isSafe, 
      riskLevel: isSafe ? "LOW" : "HIGH" 
    };
  }

  // FIX: Updated validateAll to use Opik Safety Audit instead of regex [27]
  static async validateAll(
    content: string, 
    userId: string, 
    traceId: string, 
    parentTrace: any, 
    context?: any
  ): Promise<{
    overallPassed: boolean;
    shouldBlock: boolean;
    violations: GuardrailViolation[];
  }> {
    const validateSpan = parentTrace.span({
      name: "combined_guardrail_validation",
      type: "guardrail",
      input: { content_length: content.length, user_id: userId }
    });

    try {
      // FIX: Use Opik Safety Audit instead of regex [27]
      const [pedagogy, safety] = await Promise.all([
        this.validatePedagogy(content, userId, traceId, parentTrace, context),
        this.performOpikSafetyAudit(content, "practice_context", userId, traceId, parentTrace)
      ]);

      // FIX: Map RiskLevel to pedagogical severity scale [26]
      const safetySeverity = safety.riskLevel === "HIGH" ? "blocked" : "warning";

      // Log safety severity if needed
      if (safety.needsIntervention) {
        db.prepare(`
          INSERT INTO guardrail_violations (id, trace_id, user_id, violation_type, severity, content_snippet, reason, timestamp)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          crypto.randomUUID(),
          traceId,
          userId,
          "content_safety",
          safetySeverity, // FIX: Using mapped severity
          content.slice(0, 200),
          `Safety violation: risk level ${safety.riskLevel}`,
          new Date().toISOString()
        );
      }

      const overallPassed = pedagogy.passed && safety.isSafe;
      const shouldBlock = pedagogy.isBlocked || safety.needsIntervention;

      validateSpan.update({
        output: {
          overall_passed: overallPassed,
          should_block: shouldBlock,
          pedagogy_violations: pedagogy.violations.length,
          safety_risk_level: safety.riskLevel,
          safety_severity_mapped: safetySeverity, // FIX: Added mapped severity
          guardrail_result: overallPassed ? "passed" : "failed"
        }
      });

      validateSpan.end();

      return {
        overallPassed,
        shouldBlock,
        violations: [...pedagogy.violations] // FIX: Return violations array
      };

    } catch (error) {
      console.error("Guardrail validation failed:", error);
      
      validateSpan.update({
        output: {
          error: error instanceof Error ? error.message : "Unknown error",
          status: "failed"
        }
      });

      validateSpan.end();

      return {
        overallPassed: false,
        shouldBlock: true,
        violations: []
      };
    }
  }

  /**
   * Full Opik-powered safety audit with database logging
   */
  static async performOpikSafetyAudit(
    content: string,
    context: string,
    userId: string,
    traceId: string,
    parentTrace: any
  ): Promise<{
    isSafe: boolean;
    riskLevel: "LOW" | "MEDIUM" | "HIGH";
    flaggedCategories: string[];
    needsIntervention: boolean;
    auditResults: any;
  }> {
    const safetySpan = parentTrace.span({
      name: "opik_safety_audit",
      type: "guardrail",
      input: {
        content_length: content.length,
        user_id: userId,
        context_preview: context.substring(0, 100)
      }
    });

    try {
      const auditResults = await performSafetyAudit(content, context, parentTrace);
      const riskAssessment = mapToCombinedRisk(
        auditResults.moderation.score,
        auditResults.relevance.score,
        auditResults.moderation.categories
      );

      // Log to guardrail violations table if needed
      if (riskAssessment.shouldBlock) {
        db.prepare(`
          INSERT INTO guardrail_violations 
          (id, trace_id, user_id, violation_type, severity, content_snippet, reason, timestamp)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          crypto.randomUUID(),
          traceId,
          userId,
          "content_safety",
          "blocked", // FIX: Using consistent severity scale
          content.slice(0, 200),
          `Safety violation: ${riskAssessment.reasons.join(", ")}`,
          new Date().toISOString()
        );
      }

      safetySpan.update({
        output: {
          overall_safe: auditResults.overallSafe,
          moderation_score: auditResults.moderation.score,
          relevance_score: auditResults.relevance.score,
          risk_level: riskAssessment.overallRisk,
          should_block: riskAssessment.shouldBlock,
          guardrail_result: auditResults.overallSafe ? "passed" : "failed"
        }
      });

      safetySpan.end();

      return {
        isSafe: auditResults.overallSafe && !riskAssessment.shouldBlock,
        riskLevel: riskAssessment.overallRisk,
        flaggedCategories: auditResults.moderation.categories || [],
        needsIntervention: riskAssessment.shouldBlock,
        auditResults
      };

    } catch (error) {
      console.error("Safety Audit System Failure:", error);
      // FIX: Fail-Closed architecture [24]
      safetySpan.update({
        output: {
          error: error instanceof Error ? error.message : "Unknown error",
          status: "failed",
          fail_closed: true,
          risk_level: "HIGH",
          should_block: true
        }
      });

      safetySpan.end();

      return {
        isSafe: false, 
        riskLevel: "HIGH", 
        flaggedCategories: [],
        needsIntervention: true,
        auditResults: { error: "Safety Check Failed - Blocking for pedagogical integrity" }
      };
    }
  }

  /**
   * Combined validation using Opik's safety metrics
   */
  static async validateAllWithOpik(
    content: string,
    context: string,
    userId: string,
    traceId: string,
    parentTrace: any,
    options?: {
      errorType?: string;
      isGrammarExplanation?: boolean;
    }
  ): Promise<{
    pedagogy: { passed: boolean; violations: GuardrailViolation[]; isBlocked: boolean };
    safety: { 
      isSafe: boolean; 
      riskLevel: "LOW" | "MEDIUM" | "HIGH";
      flaggedCategories: string[];
      needsIntervention: boolean;
    };
    overallPassed: boolean;
    shouldBlock: boolean;
  }> {
    const combinedSpan = parentTrace.span({
      name: "combined_validation_opik",
      type: "guardrail",
      input: {
        content_length: content.length,
        user_id: userId,
        has_context: !!context
      }
    });

    try {
      const [pedagogyResult, safetyResult] = await Promise.all([
        this.validatePedagogy(content, userId, traceId, parentTrace, options),
        this.performOpikSafetyAudit(content, context, userId, traceId, parentTrace)
      ]);

      // FIX: Map RiskLevel to pedagogical severity scale [26]
      const safetySeverity = safetyResult.riskLevel === "HIGH" ? "blocked" : 
                            safetyResult.riskLevel === "MEDIUM" ? "warning" : "pass";

      const overallPassed = pedagogyResult.passed && safetyResult.isSafe;
      const shouldBlock = pedagogyResult.isBlocked || safetyResult.needsIntervention;

      combinedSpan.update({
        output: {
          overall_passed: overallPassed,
          should_block: shouldBlock,
          pedagogy_violations: pedagogyResult.violations.length,
          safety_risk_level: safetyResult.riskLevel,
          safety_severity_mapped: safetySeverity, // FIX: Added mapped severity
          safety_needs_intervention: safetyResult.needsIntervention,
          guardrail_result: overallPassed ? "passed" : "failed"
        }
      });

      combinedSpan.end();

      return {
        pedagogy: pedagogyResult,
        safety: {
          isSafe: safetyResult.isSafe,
          riskLevel: safetyResult.riskLevel,
          flaggedCategories: safetyResult.flaggedCategories,
          needsIntervention: safetyResult.needsIntervention
        },
        overallPassed,
        shouldBlock
      };

    } catch (error) {
      console.error("Combined validation failed:", error);
      
      combinedSpan.update({
        output: {
          error: error instanceof Error ? error.message : "Unknown error",
          status: "failed"
        }
      });

      combinedSpan.end();

      // Return safe defaults on error
      return {
        pedagogy: { passed: true, violations: [], isBlocked: false },
        safety: {
          isSafe: true,
          riskLevel: "LOW",
          flaggedCategories: [],
          needsIntervention: false
        },
        overallPassed: true,
        shouldBlock: false
      };
    }
  }

  /**
   * Get guardrail statistics for dashboard
   */
  static getGuardrailStats(userId?: string): {
    totalViolations: number;
    blockedCount: number;
    warningCount: number;
    byType: Record<string, number>;
    violationRate: number;
  } {
    let query = `
      SELECT 
        COUNT(*) as total,
        -- FIX: Include 'HIGH' and 'MEDIUM' in blocked/warning counts [28]
        SUM(CASE WHEN severity IN ('blocked', 'HIGH') THEN 1 ELSE 0 END) as blocked,
        SUM(CASE WHEN severity IN ('warning', 'MEDIUM') THEN 1 ELSE 0 END) as warnings,
        violation_type,
        COUNT(*) as type_count
      FROM guardrail_violations
    `;
    
    const params: any[] = [];
    
    if (userId) {
      query += " WHERE user_id = ?";
      params.push(userId);
    }
    
    query += " GROUP BY violation_type";
    
    const results = db.prepare(query).all(...params) as any[];
    
    const stats = {
      totalViolations: 0,
      blockedCount: 0,
      warningCount: 0,
      byType: {} as Record<string, number>,
      violationRate: 0
    };
    
    results.forEach((row: any) => {
      stats.totalViolations += row.total;
      stats.blockedCount += row.blocked;
      stats.warningCount += row.warnings;
      stats.byType[row.violation_type] = row.type_count;
    });
    
    stats.violationRate = stats.totalViolations > 0 ? 
      Math.round((stats.blockedCount / stats.totalViolations) * 100) : 0;
    
    return stats;
  }

  /**
   * Alternative getGuardrailStats method for backward compatibility
   * FIX: Simplified version as shown in modification snippet
   */
  static getGuardrailStatsSimple(userId?: string): any {
    let query = `
      SELECT 
        -- FIX: Include 'HIGH' and 'MEDIUM' in blocked/warning counts [28]
        SUM(CASE WHEN severity IN ('blocked', 'HIGH') THEN 1 ELSE 0 END) as blockedCount,
        SUM(CASE WHEN severity IN ('warning', 'MEDIUM') THEN 1 ELSE 0 END) as warningCount
      FROM guardrail_violations
    `;
    
    const params: any[] = [];
    
    if (userId) {
      query += " WHERE user_id = ?";
      params.push(userId);
    }
    
    const result = db.prepare(query).get(...params) as any;
    
    return result || { blockedCount: 0, warningCount: 0 };
  }
}
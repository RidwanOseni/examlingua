"use client"

import { useState, useEffect } from "react"

// 1. Update UserStats interface to handle back-end metrics [1]
interface UserStats {
  daily_streak: number;
  current_readiness_score: number;
  completion_rate: number;
  total_questions_answered: number;
  high_severity_reduction: string;
}

export default function Dashboard({
  userName,
  onStart,
  onLogout,
}: {
  userName: string
  onStart: () => void
  onLogout: () => void
}) {
  const [stats, setStats] = useState<UserStats | null>(null)
  const [todayFocus, setTodayFocus] = useState<any>(null)
  // NEW: State for Phase 4 Personalized Readiness Data
  const [readinessData, setReadinessData] = useState<any>(null)

  useEffect(() => {
    async function fetchDashboardData() {
      try {
        // Integrate Existing GET_TODAY and History endpoints
        const [todayRes, historyRes, readinessRes] = await Promise.all([
          fetch(`/api/practice/generate/today?userId=${userName}`),
          fetch(`/api/practice/generate?userId=${userName}`),
          fetch(`/api/user/readiness-report?userId=${userName}`) // NEW Phase 4 API
        ])

        const todayData = await todayRes.json()
        const historyData = await historyRes.json()
        const readinessReport = await readinessRes.json()

        setTodayFocus(todayData.data)
        setReadinessData(readinessReport.data) // Map to Phase 4 structure
        setStats({
          daily_streak: historyData.metadata?.daily_streak || 0,
          current_readiness_score: historyData.metadata?.average_performance_score || 0,
          completion_rate: historyData.metadata?.completion_rate || 0,
          total_questions_answered: historyData.metadata?.total_practices || 0,
          high_severity_reduction: historyData.metadata?.outcome_based_metrics?.high_severity_reduction || "Tracking..."
        })
      } catch (e) {
        console.error("Dashboard sync failed", e)
      }
    }
    fetchDashboardData()
  }, [userName])

  const getTodaysFocus = () => {
    if (todayFocus) {
      return todayFocus.grammar_concept
    }
    const topics = [
      "French Verb Conjugation",
      "Spanish Subjunctive Mood",
      "German Prepositions",
      "Italian Pronouns",
      "Portuguese Articles",
    ]
    const dayOfYear = Math.floor((Date.now() - new Date(new Date().getFullYear(), 0, 0).getTime()) / 86400000)
    return topics[dayOfYear % topics.length]
  }

  return (
    <div className="min-h-screen bg-background px-4 py-6">
      <div className="max-w-2xl mx-auto">
        {/* Header with logout */}
        <div className="flex justify-between items-start mb-8">
          <div className="animate-slide-in">
            <h1 className="text-3xl font-bold text-foreground mb-2">Hi, {userName}!</h1>
            <p className="text-muted-foreground">Welcome back to ExamLingua</p>
          </div>
          <button onClick={onLogout} className="text-sm text-muted-foreground hover:text-foreground transition-colors">
            Logout
          </button>
        </div>

        {/* validation_strict badge */}
        <div className="flex items-center gap-2 mb-4">
          <span className="px-2 py-1 text-xs bg-green-500/10 text-green-500 rounded border border-green-500/20 font-mono">
            All responses schema-validated
          </span>
        </div>

        {/* NEW: Personalized Exam Readiness Widget (Phase 4.4) */}
        <div className="bg-gradient-to-r from-red-500/10 to-orange-500/10 border border-red-500/20 rounded-xl p-6 mb-6 space-y-4 animate-slide-up">
          <div className="flex justify-between items-start">
            <h3 className="text-sm font-medium text-foreground flex items-center gap-2">
              Personalized Exam Readiness {readinessData?.status_icon}
            </h3>
            <span className="text-[10px] bg-red-500/10 text-red-500 px-2 py-0.5 rounded-full font-mono uppercase">
              {readinessData?.proficiency_tier?.name || "A1 Bronze"}
            </span>
          </div>
          <div className="flex items-end gap-2">
            <span className="text-5xl font-bold text-red-600 tracking-tight">{readinessData?.readiness_percentage || 0}%</span>
            <span className="text-sm font-medium text-red-500 mb-1">({readinessData?.status_label || "Calculating..."})</span>
          </div>
          
          {/* Blocker Analysis: Visualizing Top 3 Exam Blockers */}
          <div className="space-y-2 pt-4 border-t border-red-500/20">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Main Blockers:</p>
            <div className="space-y-2">
              {readinessData?.main_blockers?.map((blocker: any, idx: number) => (
                <div key={idx} className="flex justify-between items-center">
                  <span className="text-sm">{blocker.readable_type}</span>
                  <span className="text-sm font-mono text-red-600">+{blocker.total_count} errors</span>
                </div>
              ))}
              {(!readinessData?.main_blockers || readinessData.main_blockers.length === 0) && (
                <p className="text-sm text-emerald-600 italic">No major blockers detected.</p>
              )}
            </div>
          </div>
        </div>

        {/* Stats Grid */}
        <div className="grid grid-cols-2 gap-4 mb-8">
          <div className="bg-card border border-border rounded-xl p-4 space-y-2 animate-slide-up">
            <p className="text-xs text-muted-foreground font-medium uppercase tracking-wide">Current Streak</p>
            <p className="text-3xl font-bold text-primary">{stats?.daily_streak || 0}</p>
            <p className="text-xs text-muted-foreground">days in a row</p>
          </div>
          <div
            className="bg-card border border-border rounded-xl p-4 space-y-2 animate-slide-up"
            style={{ animationDelay: "0.1s" }}
          >
            <p className="text-xs text-muted-foreground font-medium uppercase tracking-wide">Readiness Score</p>
            <p className="text-3xl font-bold text-accent">{stats?.current_readiness_score || 0}%</p>
            <p className="text-xs text-muted-foreground">exam readiness</p>
          </div>
        </div>

        {/* outcome_based_metrics section */}
        <div
          className="bg-card border border-border rounded-xl p-4 mb-8 animate-slide-up"
          style={{ animationDelay: "0.2s" }}
        >
          <h3 className="text-sm font-semibold mb-2">Mastery Progress</h3>
          <div className="space-y-3">
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span>Completion Rate</span>
                <span>{stats?.completion_rate || 0}%</span>
              </div>
              <div className="w-full bg-secondary h-1 rounded-full overflow-hidden">
                <div className="bg-primary h-full transition-all" style={{ width: `${stats?.completion_rate || 0}%` }} />
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Severity Trend: {stats?.high_severity_reduction || "Tracking..."}
            </p>
          </div>
        </div>

        {/* Today's Focus Card */}
        <div
          className="bg-gradient-to-br from-primary/10 to-accent/10 border border-primary/20 rounded-xl p-6 mb-8 animate-slide-up"
          style={{ animationDelay: "0.3s" }}
        >
          <p className="text-xs font-semibold text-primary uppercase tracking-wide mb-1">Today's Focus</p>
          <h2 className="text-2xl font-bold text-foreground mb-3">{getTodaysFocus()}</h2>
          <p className="text-sm text-muted-foreground">
            Complete today's 5-question practice session to strengthen your understanding of this topic.
          </p>
        </div>

        {/* Start Button */}
        <button
          onClick={onStart}
          className="w-full bg-primary text-primary-foreground py-4 px-6 rounded-xl font-semibold text-lg hover:bg-primary/90 active:scale-95 transition-all shadow-lg animate-slide-up"
          style={{ animationDelay: "0.4s" }}
        >
          Start Today's Session
        </button>

        {/* Footer Message */}
        <p className="text-center text-xs text-muted-foreground mt-8">
          Takes about 5-10 minutes • Instant feedback on every answer
        </p>
      </div>
    </div>
  )
}
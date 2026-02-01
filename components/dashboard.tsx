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

// 2. Add an interface for the history items returned by your backend [10]
interface PracticeHistoryItem {
  id: string;
  grammar_concept: string;
  focus_date: string;
  performance_score: number | null;
  completed: number;
}

export default function Dashboard({
  userName,      // This is the persistent UUID used for API calls [2, 4]
  displayName,   // NEW: Add this to fix the TypeScript error
  onStart,
  onLogout,
  onRefresh,     // NEW: Add refresh function prop
}: {
  userName: string
  displayName: string // NEW: Define the type here
  onStart: () => void
  onLogout: () => void
  onRefresh: () => void // NEW: Define refresh function type
}) {
  const [stats, setStats] = useState<UserStats | null>(null) // Explicit typing for production [3]
  const [todayFocus, setTodayFocus] = useState<any>(null)
  // NEW: State for Phase 4 Personalized Readiness Data
  const [readinessData, setReadinessData] = useState<any>(null)
  // NEW: State for the "Recent Activity" list
  const [history, setHistory] = useState<PracticeHistoryItem[]>([])
  // NEW: Add a refresh state
  const [lastUpdate, setLastUpdate] = useState(Date.now())
  // NEW: Add loading state for readiness data
  const [isLoadingReadiness, setIsLoadingReadiness] = useState(true)

  // NEW: Function to handle resuming practice
  const handleResumePractice = async (practiceId: string) => {
    try {
      const res = await fetch('/api/practice/generate', {
        method: 'POST',
        body: JSON.stringify({ 
          userId: userName,
          practiceId: practiceId // Send the practice ID to resume
        })
      });
      const result = await res.json();
      if (result.success && result.data) {
        // Store the practice data in localStorage to resume
        localStorage.setItem('resumePractice', JSON.stringify(result.data));
        onStart(); // Trigger practice session
      }
    } catch (error) {
      console.error("Failed to resume practice:", error);
    }
  };

  // NEW: Add refresh function
  const refreshDashboard = () => {
    setLastUpdate(Date.now());
  };

  useEffect(() => {
    // ADD THIS GUARD: Prevents 400/500 errors during auth load
    if (!userName || userName === "undefined") {
      console.log("⏳ Dashboard waiting for valid User ID...");
      return;
    }

    async function fetchDashboardData() {
      setIsLoadingReadiness(true); // Start loading
      try {
        // FIX: Reorder API calls - put slower readiness report first to prevent partial render
        const [readinessRes, todayRes, historyRes] = await Promise.all([
          fetch(`/api/user/readiness-report?userId=${userName}`), // Slower API - put first
          fetch(`/api/practice/generate?userId=${userName}`), // Removed /today
          fetch(`/api/practice/generate/history?userId=${userName}`) // Ensure history endpoint exists
        ])

        // 1. Handle Readiness Report FIRST (slower API)
        if (readinessRes.ok) {
          const readinessReport = await readinessRes.json();
          setReadinessData(readinessReport.data);
        }

        // 2. Handle Today's Focus
        if (todayRes.ok) {
          const todayData = await todayRes.json();
          setTodayFocus(todayData.data);
        }

        // 3. Handle Stats/History
        if (historyRes.ok) {
          const historyData = await historyRes.json();
          
          if (historyData.success) {
            setHistory(historyData.history || []);
            
            setStats({
              daily_streak: historyData.metadata?.daily_streak || 0,
              current_readiness_score: historyData.metadata?.average_performance_score || 0,
              completion_rate: historyData.metadata?.completion_rate || 0,
              total_questions_answered: historyData.metadata?.total_practices || 0,
              high_severity_reduction: historyData.metadata?.outcome_based_metrics?.high_severity_reduction || "Baseline"
            });
          }
        }
      } catch (e) {
        console.error("Dashboard sync partially failed", e)
      } finally {
        setIsLoadingReadiness(false); // End loading
      }
    }
    fetchDashboardData()
  }, [userName, lastUpdate]) // Update the effect dependency

  const getTodaysFocus = () => {
    // FIX: Remove hardcoded French/Spanish topics [4, 6]
    if (todayFocus) return todayFocus.grammar_concept || todayFocus.today_focus;
    return "Russian TORFL A1 Readiness";
  }

  return (
    <div className="min-h-screen bg-background px-4 py-6">
      <div className="max-w-2xl mx-auto">
        {/* Header with logout */}
        <div className="flex justify-between items-start mb-8">
          <div className="animate-slide-in">
            {/* FIX: Use displayName for the greeting instead of the UUID userName [2] */}
            <h1 className="text-3xl font-bold text-foreground mb-2">Hi, {displayName}!</h1>
            <p className="text-muted-foreground">Welcome back to ExamLingua</p>
          </div>
          <div className="flex flex-col items-end gap-2">
            <button onClick={onLogout} className="text-sm text-muted-foreground hover:text-foreground transition-colors">
              Logout
            </button>
            {/* NEW: Refresh button */}
            <button 
              onClick={refreshDashboard} 
              className="text-xs text-muted-foreground hover:text-foreground transition-colors"
            >
              ↻ Refresh
            </button>
          </div>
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
              Personalized Exam Readiness {readinessData?.readiness_summary?.status_icon || "📊"}
            </h3>
            <span className="text-[10px] bg-red-500/10 text-red-500 px-2 py-0.5 rounded-full font-mono uppercase">
              {readinessData?.proficiency_progression?.current_tier?.name || "A1 Bronze"}
            </span>
          </div>
          <div className="flex items-end gap-2">
            <span className="text-5xl font-bold text-red-600 tracking-tight">
              {readinessData?.readiness_summary?.score || 0}%
            </span>
            <span className="text-sm font-medium text-red-500 mb-1">
              ({readinessData?.readiness_summary?.status || "Calculating..."})
            </span>
          </div>
          
          {/* Blocker Analysis: Visualizing Top 3 Exam Blockers */}
          <div className="space-y-2 pt-4 border-t border-red-500/20">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Main Blockers:</p>
            <div className="space-y-2">
              {/* FIX: Add loading check to prevent partial render */}
              {isLoadingReadiness ? (
                <p className="text-muted-foreground italic">Loading readiness assessment...</p>
              ) : readinessData?.readiness_summary?.status === "Awaiting Baseline Assessment" 
                ? (
                    <p className="text-muted-foreground italic">Complete your first session to identify exam blockers.</p>
                  )
                : (readinessData?.performance_insights?.primary_blockers && readinessData.performance_insights.primary_blockers.length > 0 
                    ? readinessData.performance_insights.primary_blockers.map((blocker: any, idx: number) => (
                        <div key={idx} className="flex justify-between items-center">
                          <span className="text-sm">{blocker.display_name}</span>
                          <span className="text-sm font-mono text-red-600">+{blocker.frequency} errors</span>
                        </div>
                      ))
                    : (
                        <p className="text-muted-foreground italic">You've cleared all high-severity blockers for A1!</p>
                      )
                  )
              }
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
              Severity Trend: {stats?.high_severity_reduction || "Baseline"}
            </p>
          </div>
        </div>

        {/* NEW: Recent Activity Card Section [10, 12] */}
        <div
          className="bg-card border border-border rounded-xl p-6 mb-8 animate-slide-up shadow-sm"
          style={{ animationDelay: "0.3s" }}
        >
          <h3 className="text-lg font-bold mb-4 flex items-center gap-2">
            <span>📜</span> Recent Activity
          </h3>
          <div className="space-y-3">
            {history.length > 0 ? (
              history.map((item) => (
                <div 
                  key={item.id} 
                  className="flex justify-between items-center p-3 rounded-lg bg-muted/50 border border-border/50 hover:border-primary/50 transition-colors cursor-pointer"
                  onClick={() => !item.completed && handleResumePractice(item.id)} // Make clickable
                >
                  <div>
                    <p className="font-medium text-sm">{item.grammar_concept}</p>
                    <p className="text-xs text-muted-foreground">{item.focus_date}</p>
                  </div>
                  <div className="text-right">
                    <span className={`text-xs font-bold px-2 py-1 rounded ${
                      item.completed && item.performance_score && item.performance_score >= 80 
                        ? 'bg-green-500/10 text-green-600' 
                        : item.completed 
                        ? 'bg-amber-500/10 text-amber-600'
                        : 'bg-blue-500/10 text-blue-600 hover:bg-blue-500/20' // Different color for in-progress
                    }`}>
                      {item.completed 
                        ? `Score: ${item.performance_score || 0}%`
                        : 'Click to Resume'
                      }
                    </span>
                  </div>
                </div>
              ))
            ) : (
              <p className="text-sm text-muted-foreground italic text-center py-4">
                Complete your first session to see your activity history.
              </p>
            )}
          </div>
        </div>

        {/* Today's Focus Card */}
        <div
          className="bg-gradient-to-br from-primary/10 to-accent/10 border border-primary/20 rounded-xl p-6 mb-8 animate-slide-up"
          style={{ animationDelay: "0.4s" }}
        >
          <p className="text-xs font-semibold text-primary uppercase tracking-wide mb-1">Today's Focus</p>
          <h2 className="text-2xl font-bold text-foreground mb-3">{getTodaysFocus()}</h2>
          <p className="text-sm text-muted-foreground">
            {todayFocus?.reason || "Targeting high-severity Russian grammar blockers for your A1 exam."}
          </p>
        </div>

        {/* Start Button */}
        <button
          onClick={onStart}
          className="w-full bg-primary text-primary-foreground py-4 px-6 rounded-xl font-semibold text-lg hover:bg-primary/90 active:scale-95 transition-all shadow-lg animate-slide-up"
          style={{ animationDelay: "0.5s" }}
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
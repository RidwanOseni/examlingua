"use client"

import { useState, useEffect } from "react"

interface UserStats {
  streak: number
  questionsAnswered: number
  lastSession?: string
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
  const [stats, setStats] = useState<UserStats>({ streak: 0, questionsAnswered: 0 })

  useEffect(() => {
    const savedStats = localStorage.getItem("examPrepStats")
    if (savedStats) {
      try {
        setStats(JSON.parse(savedStats))
      } catch {
        setStats({ streak: 0, questionsAnswered: 0 })
      }
    }
  }, [])

  const getTodaysFocus = () => {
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
            <p className="text-muted-foreground">Welcome back to LinguaFlow</p>
          </div>
          <button onClick={onLogout} className="text-sm text-muted-foreground hover:text-foreground transition-colors">
            Logout
          </button>
        </div>

        {/* Stats Grid */}
        <div className="grid grid-cols-2 gap-4 mb-8">
          <div className="bg-card border border-border rounded-xl p-4 space-y-2 animate-slide-up">
            <p className="text-xs text-muted-foreground font-medium uppercase tracking-wide">Current Streak</p>
            <p className="text-3xl font-bold text-primary">{stats.streak}</p>
            <p className="text-xs text-muted-foreground">days in a row</p>
          </div>
          <div
            className="bg-card border border-border rounded-xl p-4 space-y-2 animate-slide-up"
            style={{ animationDelay: "0.1s" }}
          >
            <p className="text-xs text-muted-foreground font-medium uppercase tracking-wide">Questions</p>
            <p className="text-3xl font-bold text-accent">{stats.questionsAnswered}</p>
            <p className="text-xs text-muted-foreground">answered total</p>
          </div>
        </div>

        {/* Today's Focus Card */}
        <div
          className="bg-gradient-to-br from-primary/10 to-accent/10 border border-primary/20 rounded-xl p-6 mb-8 animate-slide-up"
          style={{ animationDelay: "0.2s" }}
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
          style={{ animationDelay: "0.3s" }}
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

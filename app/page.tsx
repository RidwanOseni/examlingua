"use client"

import { useState, useEffect } from "react"
import AuthScreen from "@/components/auth-screen"
import Dashboard from "@/components/dashboard"
import PracticeSession from "@/components/practice-session"
import LessonView from "@/components/lesson-view"

type AppState = "auth" | "dashboard" | "practice" | "lesson"

export default function Home() {
  const [appState, setAppState] = useState<AppState>("auth")
  const [userName, setUserName] = useState("")

  useEffect(() => {
    const savedUser = localStorage.getItem("examPrepUser")
    if (savedUser) {
      try {
        const user = JSON.parse(savedUser)
        setUserName(user.name)
        setAppState("dashboard")
      } catch {
        setAppState("auth")
      }
    }
  }, [])

  const handleLogin = (name: string) => {
    setUserName(name)
    localStorage.setItem("examPrepUser", JSON.stringify({ name, loginDate: new Date().toISOString() }))
    setAppState("dashboard")
  }

  const handleLogout = () => {
    setUserName("")
    localStorage.removeItem("examPrepUser")
    setAppState("auth")
  }

  return (
    <main className="min-h-screen bg-background text-foreground">
      {appState === "auth" && <AuthScreen onLogin={handleLogin} />}
      {appState === "dashboard" && (
        <Dashboard userName={userName} onStart={() => setAppState("practice")} onLogout={handleLogout} />
      )}
      {appState === "practice" && <PracticeSession userName={userName} onComplete={() => setAppState("lesson")} />}
      {appState === "lesson" && <LessonView onRestart={() => setAppState("dashboard")} />}
    </main>
  )
}

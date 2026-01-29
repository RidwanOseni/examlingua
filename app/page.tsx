"use client"

import { useState, useEffect } from "react"
import AuthScreen from "@/components/auth-screen"
import Dashboard from "@/components/dashboard"
import PracticeSession from "@/components/practice-session"
import LessonView from "@/components/lesson-view"

type AppState = "auth" | "dashboard" | "practice" | "lesson"

export default function Home() {
  const [appState, setAppState] = useState<AppState>("auth")
  const [user, setUser] = useState<{ id: string; name: string } | null>(null) // FIX: Store full user object
  const [lastSessionCount, setLastSessionCount] = useState(5)
  // FIX: Add state for dynamic concept [16]
  const [lastSessionConcept, setLastSessionConcept] = useState("Russian Grammar")
  // FIX: Persist session/thread identity to avoid fragmented traces on refresh [22]
  const [activeThreadId, setActiveThreadId] = useState<string>(`session_${Date.now()}`)

  useEffect(() => {
    const savedUser = localStorage.getItem("examPrepUser")
    if (savedUser) {
      try {
        const userData = JSON.parse(savedUser)
        setUser(userData) // FIX: Restore ID and Name
        setAppState("dashboard")
      } catch {
        setAppState("auth")
      }
    }
  }, [])

  // FIX: Update to handle ID and Name from your new Auth API
  const handleLogin = (name: string, id: string) => {
    const userData = { id, name }; // FIX: Use the actual UUID from the backend
    setUser(userData)
    localStorage.setItem("examPrepUser", JSON.stringify(userData))
    setAppState("dashboard")
  }

  const handleLogout = () => {
    setUser(null)
    localStorage.removeItem("examPrepUser")
    setAppState("auth")
  }

  const handleStartSession = () => {
    setActiveThreadId(`practice_${user?.id}_${Date.now()}`);
    setAppState("practice");
  };

  return (
    <main className="min-h-screen bg-background text-foreground transition-colors duration-300">
      {appState === "auth" && (
        <AuthScreen onLogin={handleLogin} />
      )}

      {appState === "dashboard" && user && (
        <Dashboard 
          userName={user.id} // FIX: Pass ID to fetch real Russian stats
          displayName={user.name} // For UI greeting
          onStart={handleStartSession} 
          onLogout={handleLogout} 
        />
      )}

      {appState === "practice" && user && (
        <PracticeSession
          userName={user.id}
          threadId={activeThreadId} // Passed to children for POST bodies [8]
          onComplete={(count, concept) => { // Capture dynamic concept [16]
            setLastSessionCount(count);
            setLastSessionConcept(concept || "Grammar Rule Alignment"); // FIX: Captured from PracticeSession [17]
            setAppState("lesson");
          }}
        />
      )}

      {appState === "lesson" && (
        <LessonView 
          onRestart={() => setAppState("dashboard")} 
          count={lastSessionCount} // Pass the dynamic count here
          concept={lastSessionConcept} // Now dynamic [18]
        />
      )}
    </main>
  )
}
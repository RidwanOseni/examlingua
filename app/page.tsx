"use client"

import { useState, useEffect } from "react"
import AuthScreen from "@/components/auth-screen"
import Dashboard from "@/components/dashboard"
import PracticeSession from "@/components/practice-session"
import LessonView from "@/components/lesson-view"

type AppState = "auth" | "dashboard" | "practice" | "lesson"

export default function Home() {
  const [appState, setAppState] = useState<AppState>("auth")
  const [user, setUser] = useState<{ id: string; name: string } | null>(null)
  const [lastSessionCount, setLastSessionCount] = useState(5)
  const [lastSessionConcept, setLastSessionConcept] = useState("Russian Grammar")
  const [activeThreadId, setActiveThreadId] = useState<string>(`session_${Date.now()}`)
  // NEW: Add state for lesson content
  const [lessonContent, setLessonContent] = useState<any>(null)

  const refreshDashboard = () => {
    // This will be passed to Dashboard
  };

  useEffect(() => {
    const savedUser = localStorage.getItem("examPrepUser")
    if (savedUser) {
      try {
        const userData = JSON.parse(savedUser)
        setUser(userData)
        setAppState("dashboard")
      } catch {
        setAppState("auth")
      }
    }
  }, [])

  const handleLogin = (name: string, id: string) => {
    const userData = { id, name };
    setUser(userData)
    localStorage.setItem("examPrepUser", JSON.stringify(userData))
    setAppState("dashboard")
  }

  const handleLogout = () => {
    setUser(null)
    localStorage.removeItem("examPrepUser")
    localStorage.removeItem('lastLesson') // Clear lesson data on logout
    setAppState("auth")
  }

  const handleStartSession = () => {
    setActiveThreadId(`practice_${user?.id}_${Date.now()}`);
    setAppState("practice");
  };

  // NEW: Handle practice completion with lesson data
  const handlePracticeComplete = (count: number, concept: string, content?: any) => {
    setLastSessionCount(count);
    setLastSessionConcept(concept || "Grammar Rule Alignment");
    
    if (content) {
      // Store in state for LessonView
      setLessonContent(content);
      localStorage.setItem('lastLesson', JSON.stringify(content));
    }
    
    setAppState("lesson");
  };

  // Load lesson content from localStorage if available
  useEffect(() => {
    if (appState === "lesson") {
      const savedLesson = localStorage.getItem('lastLesson');
      if (savedLesson) {
        try {
          setLessonContent(JSON.parse(savedLesson));
        } catch {
          // If parsing fails, use defaults
        }
      }
    }
  }, [appState]);

  return (
    <main className="min-h-screen bg-background text-foreground transition-colors duration-300">
      {appState === "auth" && <AuthScreen onLogin={handleLogin} />}

      {appState === "dashboard" && user && (
        <Dashboard 
          userName={user.id}
          displayName={user.name}
          onStart={handleStartSession} 
          onLogout={handleLogout} 
          onRefresh={refreshDashboard}
        />
      )}

      {appState === "practice" && user && (
        <PracticeSession
          userName={user.id}
          threadId={activeThreadId}
          onComplete={handlePracticeComplete} // Use the new handler
        />
      )}

      {appState === "lesson" && (
        <LessonView 
          onRestart={() => {
            refreshDashboard();
            setAppState("dashboard");
          }} 
          count={lastSessionCount}
          concept={lastSessionConcept}
          rules={lessonContent?.rules || []} // Pass dynamic rules
          tips={lessonContent?.tips || []} // Pass dynamic tips
        />
      )}
    </main>
  )
}
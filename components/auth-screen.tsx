"use client"

import type React from "react"

import { useState } from "react"

export default function AuthScreen({ onLogin }: { onLogin: (name: string, id: string) => void }) {
  const [mode, setMode] = useState<"login" | "signup">("login")
  const [email, setEmail] = useState("")
  const [name, setName] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null) // FIX: Production error handling

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError(null)

    try {
      const payload = {
        email,
        mode,
        ...(mode === "signup" && { fullName: name }) // Only include fullName if signing up
      };

      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const result = await res.json();

      if (!result.success) {
        setError(result.error);
        setLoading(false);
        return;
      }

      // FIX: Pass the UUID (id) for logic, and fullName for display
      onLogin(result.data.fullName, result.data.id);
    } catch (err) {
      setError("Connection failed. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-background via-background to-primary/5 flex items-center justify-center px-4 py-8">
      <div className="w-full max-w-md animate-slide-up">
        {/* Header */}
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold text-foreground mb-2">ExamLingua</h1>
          <p className="text-muted-foreground">Master language exams with daily practice</p>
        </div>

        {/* Auth Card */}
        <div className="bg-card border border-border rounded-2xl shadow-lg p-8 space-y-6">
          {/* Mode Toggle */}
          <div className="flex gap-2 bg-secondary rounded-lg p-1">
            <button
              onClick={() => { setMode("login"); setError(null); }}
              className={`flex-1 py-2 px-4 rounded-md font-medium transition-colors ${
                mode === "login" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Login
            </button>
            <button
              onClick={() => { setMode("signup"); setError(null); }}
              className={`flex-1 py-2 px-4 rounded-md font-medium transition-colors ${
                mode === "signup" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Sign Up
            </button>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && <div className="p-3 text-xs bg-red-50 text-red-600 border border-red-200 rounded-lg">{error}</div>}

            {mode === "signup" && (
              <div>
                <label className="block text-sm font-medium text-foreground mb-2">Full Name</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="John Doe"
                  className="w-full px-4 py-3 rounded-lg border border-border bg-input text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all"
                />
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-foreground mb-2">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                required
                className="w-full px-4 py-3 rounded-lg border border-border bg-input text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all"
              />
            </div>

            <button
              type="submit"
              disabled={loading || (mode === "signup" && name.length < 2)}
              className={`w-full py-3 px-4 rounded-lg font-semibold transition-all ${
                loading || (mode === "signup" && name.length < 2)
                  ? "bg-muted text-muted-foreground cursor-not-allowed"
                  : "bg-primary text-primary-foreground hover:bg-primary/90 active:scale-95"
              }`}
            >
              {loading ? "Verifying..." : mode === "login" ? "Login" : "Create Account"}
            </button>
          </form>

          {/* Demo Note */}
          <p className="text-xs text-center text-muted-foreground">
            {mode === "login"
              ? "Try any email to continue (demo mode)"
              : "Enter your name and email to create an account (demo mode)"}
          </p>
        </div>
      </div>
    </div>
  )
}
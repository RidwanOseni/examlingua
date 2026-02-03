"use client"

import { ScrollArea } from "@/components/ui/scroll-area" // Professional addition

interface LessonRule {
  title: string;
  description: string;
}

export default function LessonView({
  onRestart,
  count = 5,
  concept = "Russian Case Agreement",
  rules = [], // NEW: Dynamic rules array
  tips = [] // NEW: Dynamic tips array
}: {
  onRestart: () => void,
  count?: number,
  concept?: string,
  rules?: LessonRule[], // NEW: Accept dynamic rules
  tips?: string[] // NEW: Accept dynamic tips
}) {
  // FIX: Remove hardcoded fallback logic and map dynamic AI-generated rules [23, 24]
  const displayRules = rules.length > 0 ? rules : [
    { title: "Reviewing...", description: "We are synthesizing your specific lesson content." }
  ];

  const displayTips = tips.length > 0 ? tips : [
    "Standard SVO (Subject-Verb-Object) word order is the clearest for A1 communication and will help you avoid easy point deductions."
  ];

  return (
    <div className="min-h-screen bg-background px-4 py-8">
      <div className="max-w-2xl mx-auto space-y-6">
        {/* Header */}
        <div className="text-center space-y-2 mb-8 animate-slide-in">
          <h1 className="text-3xl font-bold text-foreground">Great Work!</h1>
          <p className="text-muted-foreground">You completed today's {count}-question session</p>
        </div>

        {/* Lesson Card */}
        <div className="bg-card border border-border rounded-2xl shadow-md p-8 space-y-6 animate-slide-up">
          <div className="space-y-2">
            <h2 className="text-2xl font-bold text-foreground">Micro-Lesson: {concept}</h2>
            <p className="text-muted-foreground text-sm">
              A brief focused lesson connecting all {count} questions you just practiced
            </p>
          </div>

          <div className="space-y-6 text-foreground">
            {/* Key Concept - NOW DYNAMIC */}
            <section className="space-y-3">
              <h3 className="font-bold text-lg">Key Concepts from Your Session</h3>
              
              {/* FIX #5: Added ScrollArea to handle continuity of 5-10 rules [1] */}
              <ScrollArea className="h-[350px] pr-4">
                <div className="space-y-3">
                  {displayRules.map((rule, index) => (
                    <div key={index} className="bg-primary/5 rounded-lg p-4 border border-primary/20">
                      <p className="font-semibold text-sm mb-1">{index + 1}. {rule.title}</p>
                      <p className="text-sm text-muted-foreground">{rule.description}</p>
                    </div>
                  ))}
                </div>
              </ScrollArea>
            </section>

            {/* Practice Tip - NOW DYNAMIC */}
            <section className="bg-accent/10 border border-accent/20 rounded-lg p-4 space-y-2">
              <p className="font-semibold text-sm">Exam Readiness Tip</p>
              {displayTips.map((tip, index) => (
                <p key={index} className="text-sm text-muted-foreground">
                  {tip}
                </p>
              ))}
            </section>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-col gap-3 pt-4">
          <button
            onClick={onRestart}
            className="w-full bg-primary text-primary-foreground py-4 px-6 rounded-lg font-semibold hover:bg-primary/90 active:scale-95 transition-all"
          >
            Return to Dashboard
          </button>
        </div>

        {/* Motivational Footer */}
        <p className="text-center text-sm text-muted-foreground italic">
          Consistency is key! Complete tomorrow's session to maintain your streak.
        </p>
      </div>
    </div>
  )
}
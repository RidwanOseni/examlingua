"use client"

export default function LessonView({ onRestart }: { onRestart: () => void }) {
  return (
    <div className="min-h-screen bg-background px-4 py-8">
      <div className="max-w-2xl mx-auto space-y-6">
        {/* Header */}
        <div className="text-center space-y-2 mb-8 animate-slide-in">
          <h1 className="text-3xl font-bold text-foreground">Great Work!</h1>
          <p className="text-muted-foreground">You completed today's 5-question session</p>
        </div>

        {/* Lesson Card */}
        <div className="bg-card border border-border rounded-2xl shadow-md p-8 space-y-6 animate-slide-up">
          <div className="space-y-2">
            <h2 className="text-2xl font-bold text-foreground">Micro-Lesson: French Verb Conjugation</h2>
            <p className="text-muted-foreground text-sm">
              A brief focused lesson connecting all 5 questions you just practiced
            </p>
          </div>

          <div className="space-y-6 text-foreground">
            {/* Key Concept */}
            <section className="space-y-3">
              <h3 className="font-bold text-lg">The Three Essential Rules</h3>
              <div className="space-y-3">
                <div className="bg-primary/5 rounded-lg p-4 border border-primary/20">
                  <p className="font-semibold text-sm mb-1">1. Match the Subject</p>
                  <p className="text-sm text-muted-foreground">
                    Each subject pronoun (je, tu, il/elle, nous, vous, ils/elles) has its own verb form.
                  </p>
                </div>
                <div className="bg-primary/5 rounded-lg p-4 border border-primary/20">
                  <p className="font-semibold text-sm mb-1">2. Choose the Right Tense</p>
                  <p className="text-sm text-muted-foreground">
                    Different tenses (present, passé composé, imparfait) tell different stories about when something
                    happens.
                  </p>
                </div>
                <div className="bg-primary/5 rounded-lg p-4 border border-primary/20">
                  <p className="font-semibold text-sm mb-1">3. Remember Agreement Rules</p>
                  <p className="text-sm text-muted-foreground">
                    With être verbs and feminine subjects, add -e to past participles.
                  </p>
                </div>
              </div>
            </section>

            {/* Practice Tip */}
            <section className="bg-accent/10 border border-accent/20 rounded-lg p-4 space-y-2">
              <p className="font-semibold text-sm">Your Next Step</p>
              <p className="text-sm text-muted-foreground">
                Try reading French text aloud and identify these conjugation patterns. Context makes them stick!
              </p>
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

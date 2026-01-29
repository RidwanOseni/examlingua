"use client"

export default function LessonView({
  onRestart,
  count = 5,
  concept = "Russian Case Agreement"
}: {
  onRestart: () => void,
  count?: number,
  concept?: string
}) {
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
            {/* Key Concept */}
            <section className="space-y-3">
              <h3 className="font-bold text-lg">The Three Essential Rules</h3>
              <div className="space-y-3">
                <div className="bg-primary/5 rounded-lg p-4 border border-primary/20">
                  <p className="font-semibold text-sm mb-1">1. Master Case Government</p>
                  <p className="text-sm text-muted-foreground">
                    Transitive verbs like 'видеть' require the Accusative case for direct objects (e.g., 'Я вижу книгу').
                  </p>
                </div>
                <div className="bg-primary/5 rounded-lg p-4 border border-primary/20">
                  <p className="font-semibold text-sm mb-1">2. Adjective-Noun Agreement</p>
                  <p className="text-sm text-muted-foreground">
                    Adjectives must match the noun's gender. Feminine nouns like 'книга' require the '-ая' ending.
                  </p>
                </div>
                <div className="bg-primary/5 rounded-lg p-4 border border-primary/20">
                  <p className="font-semibold text-sm mb-1">3. Present Tense Conjugation</p>
                  <p className="text-sm text-muted-foreground">
                    Verb endings must match the person. 'Я' (I) requires the '-ю' or '-у' ending for present tense.
                  </p>
                </div>
              </div>
            </section>

            {/* Practice Tip */}
            <section className="bg-accent/10 border border-accent/20 rounded-lg p-4 space-y-2">
              <p className="font-semibold text-sm">Exam Readiness Tip</p>
              <p className="text-sm text-muted-foreground">
                "Standard SVO (Subject-Verb-Object) word order is the clearest for A1 communication and will help you avoid easy point deductions."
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
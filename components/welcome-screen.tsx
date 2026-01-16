"use client"

export default function WelcomeScreen({ onStart }: { onStart: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center min-h-screen px-4 py-8">
      <div className="max-w-md w-full text-center space-y-6">
        <div>
          <h1 className="text-4xl font-bold text-foreground mb-2">StudyFlow</h1>
          <p className="text-muted-foreground text-base">Master exam topics through daily practice</p>
        </div>

        <div className="bg-secondary/40 rounded-lg p-6 space-y-4 text-left">
          <h2 className="font-semibold text-foreground">Today's Session</h2>
          <ul className="space-y-3 text-sm text-foreground">
            <li className="flex gap-3">
              <span className="text-primary font-semibold">✓</span>
              <span>5 focused practice questions</span>
            </li>
            <li className="flex gap-3">
              <span className="text-primary font-semibold">✓</span>
              <span>Instant feedback on every answer</span>
            </li>
            <li className="flex gap-3">
              <span className="text-primary font-semibold">✓</span>
              <span>Key lesson after completion</span>
            </li>
          </ul>
        </div>

        <button
          onClick={onStart}
          className="w-full bg-primary text-primary-foreground py-3 px-6 rounded-lg font-semibold hover:bg-primary/90 transition-colors"
        >
          Start Practice Session
        </button>

        <p className="text-xs text-muted-foreground">Takes about 5-10 minutes</p>
      </div>
    </div>
  )
}

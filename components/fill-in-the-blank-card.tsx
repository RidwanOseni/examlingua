"use client"

interface Question {
  id: number
  text: string
  blanks: string[]
  explanation: string
  hint?: string
}

export default function FillInTheBlankCard({
  question,
  answer,
  onAnswer,
  onSubmit,
  isAnswered,
  questionNumber,
  totalQuestions,
}: {
  question: Question
  answer: string | null
  onAnswer: (text: string) => void
  onSubmit: () => void
  isAnswered: boolean
  questionNumber: number
  totalQuestions: number
}) {
  return (
    <div className="bg-card border border-border rounded-2xl shadow-md p-8 space-y-6 animate-slide-up">
      {/* Question number */}
      <div>
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-3">
          Question {questionNumber} of {totalQuestions}
        </p>
        <h2 className="text-xl font-semibold text-foreground leading-relaxed">{question.text}</h2>
      </div>

      {/* Input area */}
      <div className="space-y-3">
        <label className="block text-sm font-medium text-foreground">Your Answer</label>
        <input
          type="text"
          value={answer || ""}
          onChange={(e) => onAnswer(e.target.value)}
          onKeyPress={(e) => {
            if (e.key === "Enter" && isAnswered) {
              onSubmit()
            }
          }}
          placeholder="Type the correct form..."
          className="w-full px-4 py-4 rounded-lg border-2 border-border bg-input text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary transition-all text-lg"
          autoFocus
        />
      </div>

      {/* Hint if available */}
      {question.hint && (
        <div className="bg-secondary/40 rounded-lg p-3 border border-secondary">
          <p className="text-xs font-medium text-muted-foreground mb-1">Hint</p>
          <p className="text-sm text-foreground">{question.hint}</p>
        </div>
      )}

      {/* Submit button */}
      <button
        onClick={onSubmit}
        disabled={!isAnswered}
        className={`w-full py-4 px-4 rounded-lg font-semibold text-lg transition-all ${
          isAnswered
            ? "bg-primary text-primary-foreground hover:bg-primary/90 active:scale-95 cursor-pointer"
            : "bg-muted text-muted-foreground cursor-not-allowed opacity-60"
        }`}
      >
        Check Answer
      </button>
    </div>
  )
}

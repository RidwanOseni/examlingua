"use client"

interface Question {
  id: number
  text: string
  blanks: string[]
  explanation: string
  hint?: string
}

export default function FeedbackView({
  question,
  userAnswer,
  isCorrect,
  onNext,
  isLastQuestion,
}: {
  question: Question
  userAnswer: string
  isCorrect: boolean
  onNext: () => void
  isLastQuestion: boolean
}) {
  const correctAnswer = question.blanks[0]

  return (
    <div className="space-y-6 animate-slide-up">
      <div
        className={`p-6 rounded-2xl border-2 ${
          isCorrect
            ? "bg-green-50 border-green-300 dark:bg-green-950 dark:border-green-700"
            : "bg-red-50 border-red-300 dark:bg-red-950 dark:border-red-700"
        }`}
      >
        <div className="flex gap-4 items-start">
          <div
            className={`text-3xl font-bold ${isCorrect ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"}`}
          >
            {isCorrect ? "✓" : "✗"}
          </div>
          <div>
            <p
              className={`font-bold text-lg ${isCorrect ? "text-green-700 dark:text-green-300" : "text-red-700 dark:text-red-300"}`}
            >
              {isCorrect ? "Excellent!" : "Review Required"}
            </p>
            <p
              className={`text-sm mt-1 ${isCorrect ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"}`}
            >
              {isCorrect ? "You nailed this rule!" : "Let's break down why this didn't work."}
            </p>
          </div>
        </div>
      </div>

      {/* Answer comparison */}
      <div className="grid grid-cols-2 gap-4">
        <div className="bg-card border border-border rounded-lg p-4 space-y-2">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Your answer</p>
          <p
            className={`font-mono text-lg font-semibold ${isCorrect ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"}`}
          >
            {userAnswer}
          </p>
        </div>
        <div className="bg-card border border-primary/20 rounded-lg p-4 space-y-2">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Correct</p>
          <p className="font-mono text-lg font-semibold text-green-600 dark:text-green-400">{correctAnswer}</p>
        </div>
      </div>

      {/* Explanation */}
      <div className="bg-primary/5 border border-primary/20 rounded-xl p-6 space-y-3">
        <p className="text-xs font-semibold text-foreground uppercase tracking-wide">
          {isCorrect ? "Why This Is Correct" : "Understanding the Error"}
        </p>
        <p className="text-foreground leading-relaxed">{question.explanation}</p>
      </div>

      {/* Next button */}
      <button
        onClick={onNext}
        className="w-full bg-primary text-primary-foreground py-4 px-4 rounded-lg font-semibold text-lg hover:bg-primary/90 active:scale-95 transition-all"
      >
        {isLastQuestion ? "View Your Lesson" : "Next Question"}
      </button>
    </div>
  )
}
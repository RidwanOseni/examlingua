"use client"

interface Question {
  id: number
  text: string
  options: string[]
  correctAnswer: number
  explanation: string
}

interface QuestionCardProps {
  question: Question
  selectedAnswer: number | null
  onSelectAnswer: (index: number) => void
  onSubmit: () => void
  isAnswered: boolean
  questionNumber: number
  totalQuestions: number
}

export default function QuestionCard({
  question,
  selectedAnswer,
  onSelectAnswer,
  onSubmit,
  isAnswered,
  questionNumber,
  totalQuestions,
}: QuestionCardProps) {
  return (
    <div className="bg-card rounded-lg p-6 border border-border shadow-sm">
      {/* Question header */}
      <div className="mb-6">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">
          Question {questionNumber} of {totalQuestions}
        </p>
        <h2 className="text-lg font-semibold text-foreground leading-relaxed">{question.text}</h2>
      </div>

      {/* Answer options */}
      <div className="space-y-3 mb-6">
        {question.options.map((option, index) => (
          <button
            key={index}
            onClick={() => onSelectAnswer(index)}
            className={`w-full text-left p-4 rounded-lg border-2 transition-all ${
              selectedAnswer === index
                ? "border-primary bg-primary/5 text-foreground"
                : "border-border bg-background hover:border-primary/50 text-foreground"
            }`}
          >
            <div className="flex items-start gap-3">
              <div
                className={`flex-shrink-0 w-6 h-6 rounded-full border-2 mt-0.5 flex items-center justify-center text-sm font-semibold ${
                  selectedAnswer === index
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border text-muted-foreground"
                }`}
              >
                {String.fromCharCode(65 + index)}
              </div>
              <span className="flex-1 text-base">{option}</span>
            </div>
          </button>
        ))}
      </div>

      {/* Submit button */}
      <button
        onClick={onSubmit}
        disabled={!isAnswered}
        className={`w-full py-3 px-4 rounded-lg font-semibold transition-colors ${
          isAnswered
            ? "bg-primary text-primary-foreground hover:bg-primary/90"
            : "bg-muted text-muted-foreground cursor-not-allowed"
        }`}
      >
        Check Answer
      </button>
    </div>
  )
}

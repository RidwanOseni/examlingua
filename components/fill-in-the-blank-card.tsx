"use client"

interface Question {
  id: number
  context?: string // NEW: Field for dialogue or narrative setup
  text: string
  blanks: string[]
  explanation: string
  hint?: string
}

export default function FillInTheBlankCard({
  question,
  answers = [], // Changed to string array [6]
  onAnswer, // Signature: (text: string, index: number) => void
  onSubmit,
  isAnswered,
  questionNumber,
  totalQuestions,
  isSimulationMode = false, // NEW: Phase 4 Exam Mode prop
}: {
  question: Question
  answers: string[] // Changed to string array [6]
  onAnswer: (text: string, index: number) => void // Updated signature
  onSubmit: () => void
  isAnswered: boolean
  questionNumber: number
  totalQuestions: number
  isSimulationMode?: boolean // NEW: Optional prop for backward compatibility
}) {
  // Split by placeholder [6]
  const parts = question.text.split("___")

  return (
    <div className="bg-card border border-border rounded-2xl shadow-md p-8 space-y-6 animate-slide-up">
      {/* Question number with Exam Mode indicator */}
      <div>
        <div className="flex justify-between items-center mb-3">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
            Question {questionNumber} of {totalQuestions}
          </p>
          {isSimulationMode && (
            <span className="px-2 py-1 text-[10px] font-bold bg-red-500/10 text-red-600 border border-red-500/20 rounded-full uppercase tracking-tight">
              Exam Mode
            </span>
          )}
        </div>
        
        {/* Context Setup: Dialogue or Narrative background */}
        {question.context && (
          <div className="mb-6 p-4 bg-muted/50 rounded-xl border-l-4 border-primary/40 italic text-sm text-muted-foreground animate-in fade-in slide-in-from-left-2">
            <span className="font-semibold not-italic block mb-1 text-xs uppercase tracking-wider text-primary/70">Context Setup:</span>
            {question.context}
          </div>
        )}
        
        {/* The actual exercise prompt with dynamic inputs */}
        <div className="text-xl leading-relaxed bg-muted/30 p-6 rounded-xl border">
          {parts.map((part, index) => (
            <span key={index}>
              {part}
              {index < parts.length - 1 && (
                <input
                  type="text"
                  value={answers[index] || ""}
                  onChange={(e) => onAnswer(e.target.value, index)}
                  className="mx-2 px-2 py-1 w-32 border-b-2 border-primary bg-transparent text-center text-lg"
                  placeholder="..."
                  style={isSimulationMode ? {
                    borderColor: '#ef4444',
                    backgroundColor: '#fef2f2'
                  } : undefined}
                />
              )}
            </span>
          ))}
        </div>
      </div>

      {/* Input area removed - now part of the text above */}

      {/* Hint if available - HIDDEN in Exam Mode */}
      {question.hint && !isSimulationMode && (
        <div className="bg-secondary/40 rounded-lg p-3 border border-secondary">
          <p className="text-xs font-medium text-muted-foreground mb-1">Hint</p>
          <p className="text-sm text-foreground">{question.hint}</p>
        </div>
      )}

      {/* NEW: Exam Mode Warning (replaces hint) */}
      {isSimulationMode && question.hint && (
        <div className="bg-red-500/5 rounded-lg p-3 border border-red-500/20">
          <div className="flex items-start gap-2">
            <span className="text-red-600 text-sm mt-0.5">⚠️</span>
            <div>
              <p className="text-xs font-medium text-red-600 mb-1">Exam Mode Active</p>
              <p className="text-xs text-red-500/80 leading-relaxed">
                Hints are disabled. This simulates real exam conditions where no assistance is provided.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Submit button with Exam Mode styling */}
      <button
        onClick={onSubmit}
        disabled={!isAnswered}
        className={`w-full py-4 px-4 rounded-lg font-semibold text-lg transition-all ${
          isAnswered
            ? isSimulationMode
              ? "bg-red-600 text-white hover:bg-red-700 active:scale-95 cursor-pointer"
              : "bg-primary text-primary-foreground hover:bg-primary/90 active:scale-95 cursor-pointer"
            : "bg-muted text-muted-foreground cursor-not-allowed opacity-60"
        }`}
      >
        {isSimulationMode ? "Submit Answer" : "Check Answer"}
      </button>

      {/* NEW: Exam Mode Instructions */}
      {isSimulationMode && (
        <div className="text-center">
          <p className="text-[10px] text-muted-foreground italic">
            Answers will be graded at the end of the session. No immediate feedback.
          </p>
        </div>
      )}
    </div>
  )
}
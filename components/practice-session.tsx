"use client"

import { useState, useEffect } from "react"
import FillInTheBlankCard from "@/components/fill-in-the-blank-card"
import FeedbackView from "@/components/feedback-view"
import ProgressBar from "@/components/progress-bar"

// 1. Add this interface near the top of the file to maintain strict typing
interface GuardrailViolation {
  type: string
  severity: "warning" | "blocked"
  reason: string
}

interface Question {
  id: number
  text: string
  blanks: string[] // e.g., ["suis", "allé"]
  explanation: string
  hint?: string
}

const QUESTIONS: Question[] = [
  {
    id: 1,
    text: "Je _____ très heureux aujourd'hui. (être)",
    blanks: ["suis"],
    explanation: "First person singular of 'être' (to be) in present tense is 'suis'.",
    hint: "Present tense of être",
  },
  {
    id: 2,
    text: "Elle _____ à Paris la semaine dernière. (aller)",
    blanks: ["est allée"],
    explanation:
      "Passé composé of 'aller' (to go) requires 'être' as auxiliary. Agreement with feminine subject: 'allée'.",
    hint: "Passé composé, feminine form",
  },
  {
    id: 3,
    text: "Nous _____ pas compris la question. (ne... pas, comprendre)",
    blanks: ["n'avons"],
    explanation: "Passé composé negative form: 'ne' + avoir + past participle (compris).",
    hint: "Passé composé negative",
  },
  {
    id: 4,
    text: "Si j'_____ riche, j'achèterais une maison. (être)",
    blanks: ["étais"],
    explanation: "Conditional requires imparfait in the 'si' clause. Imparfait of être (singular) is 'étais'.",
    hint: "Imparfait of être",
  },
  {
    id: 5,
    text: "Bien que vous _____ fatigués, vous avez continué. (être)",
    blanks: ["soyez"],
    explanation: "After 'bien que' (although), use subjunctive mood. Subjunctive of être (vous) is 'soyez'.",
    hint: "Subjunctive mood, plural",
  },
]

export default function PracticeSession({
  userName,
  onComplete,
}: {
  userName: string
  onComplete: () => void
}) {
  const [currentIndex, setCurrentIndex] = useState(0)
  const [answers, setAnswers] = useState<(string | null)[]>(Array(QUESTIONS.length).fill(null))
  const [showFeedback, setShowFeedback] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [sessionData, setSessionData] = useState<any>(null)
  const [outcomeMessage, setOutcomeMessage] = useState<string | null>(null)

  // 1. Handle is_existing flag and load dynamic practice [1, 5]
  useEffect(() => {
    async function loadPractice() {
      const res = await fetch('/api/practice/generate', {
        method: 'POST',
        body: JSON.stringify({ userId: userName })
      })
      const result = await res.json()
      setSessionData(result)
    }
    loadPractice()
  }, [userName])

  const currentQuestion = QUESTIONS[currentIndex]
  const currentAnswer = answers[currentIndex]
  const isAnswered = currentAnswer !== null && currentAnswer.trim() !== ""
  const answeredCount = answers.filter((a) => a !== null && a.trim() !== "").length

  const handleAnswer = (text: string) => {
    const newAnswers = [...answers]
    newAnswers[currentIndex] = text
    setAnswers(newAnswers)
  }

  const handleSubmitAnswer = () => {
    if (isAnswered) {
      setShowFeedback(true)
      setSubmitted(true)
    }
  }

  // 2. Update completion handler to call PUT with performanceScore [1, 6]
  const handleFinish = async (score: number) => {
    const res = await fetch('/api/practice/generate', {
      method: 'PUT',
      body: JSON.stringify({
        userId: userName,
        focusId: sessionData.data.focus.id,
        performanceScore: score
      })
    })
    const completionResult = await res.json()
    // 3. Show outcome_message after completion [1, 7]
    setOutcomeMessage(completionResult.data.outcome_message)
    
    setTimeout(() => onComplete(), 3000)
  }

  const handleNext = () => {
    if (currentIndex < QUESTIONS.length - 1) {
      setCurrentIndex(currentIndex + 1)
      setShowFeedback(false)
      setSubmitted(false)
    } else {
      // Calculate performance score based on answers
      const correctCount = answers.filter((answer, index) => {
        const question = QUESTIONS[index]
        return answer && question.blanks.some(blank => answer.trim().toLowerCase() === blank.toLowerCase())
      }).length
      
      const performanceScore = Math.round((correctCount / QUESTIONS.length) * 100)
      handleFinish(performanceScore)
    }
  }

  const isCorrect =
  !!(
    currentAnswer && 
    currentQuestion.blanks.some((blank) => 
      currentAnswer.trim().toLowerCase() === blank.toLowerCase()
    )
  );
  return (
    <div className="min-h-screen bg-background px-4 py-6">
      <div className="max-w-2xl mx-auto space-y-6">
        {/* Header */}
        <div className="animate-slide-in">
          <h1 className="text-2xl font-bold text-foreground mb-1">French Fundamentals</h1>
          <p className="text-muted-foreground text-sm">Fill in the correct verb conjugation</p>
        </div>

        {/* Display estimated_improvement and validation_strict badge [8] */}
        <div className="flex justify-between items-center p-4 bg-primary/5 border-b border-primary/10">
          <div className="text-xs font-semibold text-primary uppercase tracking-wider">
            Target: {sessionData?.metadata?.estimated_improvement || 10}% Readiness Boost [8]
          </div>
          {sessionData?.metadata?.validation_strict && (
            <span className="px-2 py-0.5 text-[10px] bg-primary text-primary-foreground rounded-full">
              Opik-Validated Response [8]
            </span>
          )}
        </div>

        {/* Handle is_existing flag: Different UI for resumed practice [1, 9] */}
        {sessionData?.is_existing && (
          <div className="p-2 text-center text-xs bg-muted text-muted-foreground italic">
            Resuming in-progress session...
          </div>
        )}

        {/* 2. Refined Pedagogical Guardrail Section */}
        {sessionData?.metadata?.guardrail_checked && (
          <div className="px-4 py-2 space-y-1">
            {/* Display specific violations if they exist as warnings */}
            {sessionData?.metadata?.violations?.length > 0 ? (
              sessionData.metadata.violations.map((violation: GuardrailViolation, idx: number) => (
                <div 
                  key={idx} 
                  className="flex items-center gap-2 p-2 rounded bg-amber-500/10 border border-amber-500/20 text-[10px] text-amber-600 animate-in fade-in slide-in-from-top-1"
                >
                  <span className="font-bold uppercase tracking-tight">Pedagogical Alert:</span>
                  <span>{violation.reason}</span>
                </div>
              ))
            ) : (
              /* Fallback for the safe "Pass" state */
              <div className="text-[10px] text-muted-foreground text-center italic">
                Pedagogical guardrails active. Content optimized for A1 foundation level.
              </div>
            )}
          </div>
        )}

        {/* Progress bar */}
        <ProgressBar answered={answeredCount} total={QUESTIONS.length} />

        {/* Question or Feedback */}
        {!showFeedback ? (
          <FillInTheBlankCard
            question={currentQuestion}
            answer={currentAnswer}
            onAnswer={handleAnswer}
            onSubmit={handleSubmitAnswer}
            isAnswered={isAnswered}
            questionNumber={currentIndex + 1}
            totalQuestions={QUESTIONS.length}
          />
        ) : (
          <FeedbackView
            question={currentQuestion}
            userAnswer={currentAnswer!}
            isCorrect={isCorrect}
            onNext={handleNext}
            isLastQuestion={currentIndex === QUESTIONS.length - 1}
          />
        )}

        {/* Show outcome_message on finish [1, 7] */}
        {outcomeMessage && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm animate-fade-in">
            <div className="bg-card border p-8 rounded-2xl shadow-2xl text-center space-y-4">
              <h2 className="text-2xl font-bold text-primary">Session Complete!</h2>
              <p className="text-muted-foreground">{outcomeMessage}</p>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
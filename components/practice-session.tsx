"use client"

import { useState } from "react"
import FillInTheBlankCard from "@/components/fill-in-the-blank-card"
import FeedbackView from "@/components/feedback-view"
import ProgressBar from "@/components/progress-bar"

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

  const handleNext = () => {
    if (currentIndex < QUESTIONS.length - 1) {
      setCurrentIndex(currentIndex + 1)
      setShowFeedback(false)
      setSubmitted(false)
    } else {
      const stats = {
        streak: (JSON.parse(localStorage.getItem("examPrepStats") || '{"streak":0}').streak || 0) + 1,
        questionsAnswered:
          (JSON.parse(localStorage.getItem("examPrepStats") || '{"questionsAnswered":0}').questionsAnswered || 0) +
          QUESTIONS.length,
        lastSession: new Date().toISOString(),
      }
      localStorage.setItem("examPrepStats", JSON.stringify(stats))
      onComplete()
    }
  }

  const isCorrect =
    currentAnswer && currentQuestion.blanks.some((blank) => currentAnswer.trim().toLowerCase() === blank.toLowerCase())

  return (
    <div className="min-h-screen bg-background px-4 py-6">
      <div className="max-w-2xl mx-auto space-y-6">
        {/* Header */}
        <div className="animate-slide-in">
          <h1 className="text-2xl font-bold text-foreground mb-1">French Fundamentals</h1>
          <p className="text-muted-foreground text-sm">Fill in the correct verb conjugation</p>
        </div>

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
      </div>
    </div>
  )
}

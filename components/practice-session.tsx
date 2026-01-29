"use client"

import { useState, useEffect, useRef } from "react"
import FillInTheBlankCard from "@/components/fill-in-the-blank-card"
import FeedbackView from "@/components/feedback-view"
import ProgressBar from "@/components/progress-bar"
import { Switch } from "@/components/ui/switch"

// 1. Add this interface near the top of the file to maintain strict typing
interface GuardrailViolation {
  type: string
  severity: "warning" | "blocked"
  reason: string
}

export default function PracticeSession({
  userName,
  threadId,
  onComplete, // This should now accept count and concept: (count: number, concept: string) => void
}: {
  userName: string;
  threadId: string; // FIX: Explicitly assign the string type here
  onComplete: (count: number, concept: string) => void // NEW: Added concept
}) {
  const [currentIndex, setCurrentIndex] = useState(0)
  // FIX: Dynamically handle the questions from the AI Agent [8, 9]
  const [sessionData, setSessionData] = useState<any>(null)
  // FIX: Initialize answers array with dynamic length
  const [answers, setAnswers] = useState<(string | null)[]>([])
  const [showFeedback, setShowFeedback] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [outcomeMessage, setOutcomeMessage] = useState<string | null>(null)
  
  // NEW: Phase 4.1 Simulation Mode State
  const [isSimulationMode, setIsSimulationMode] = useState(false)
  // NEW: Phase 4.2 Timer Hook (300 seconds = 5 minutes)
  const [timeLeft, setTimeLeft] = useState(300)
  const timerRef = useRef<NodeJS.Timeout | null>(null)

  // NEW STATE: Capture simulation result (PASS/FAIL) [11]
  const [examResult, setExamResult] = useState<any>(null)

  // 1. Handle is_existing flag and load dynamic practice
  useEffect(() => {
    // ADD THIS GUARD: Ensures we don't hit the DB with "undefined"
    if (!userName || userName === "undefined") return;

    async function loadPractice() {
      const res = await fetch('/api/practice/generate', {
        method: 'POST',
        body: JSON.stringify({ 
          userId: userName,
          threadId: threadId // FIX: Use the prop here to maintain continuity
        })
      })
      const result = await res.json()
      setSessionData(result)
      // Initialize answers array with the correct length from dynamic data
      if (result?.data?.practice?.items) {
        setAnswers(Array(result.data.practice.items.length).fill(null))
      }
    }
    loadPractice()
  }, [userName, threadId])

  // NEW: Timer Effect for Exam Mode
  useEffect(() => {
    if (isSimulationMode && !submitted) {
      timerRef.current = setInterval(() => {
        setTimeLeft((prev) => {
          if (prev <= 1) {
            clearInterval(timerRef.current!)
            handleAutoSubmit()
            return 0
          }
          return prev - 1
        })
      }, 1000)
    } else {
      if (timerRef.current) clearInterval(timerRef.current)
    }
    return () => { if (timerRef.current) clearInterval(timerRef.current) }
  }, [isSimulationMode, submitted])

  const handleAutoSubmit = () => handleNext()

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60)
    const secs = seconds % 60
    return `${mins}:${secs.toString().padStart(2, '0')}`
  }

  // FIX: Access the dynamic Russian items from the AI Agent [13, 14]
  const currentItems = sessionData?.data?.practice?.items || [];
  const totalQuestions = currentItems.length || 5;
  
  // Initialize answers if not already done
  useEffect(() => {
    if (currentItems.length > 0 && answers.length === 0) {
      setAnswers(Array(currentItems.length).fill(null))
    }
  }, [currentItems, answers.length])

  const currentQuestion = currentItems && currentItems.length > currentIndex ? currentItems[currentIndex] : null;
  
  // FIX: 1. Sanitize the isAnswered check - prevent "Cannot read properties of undefined (reading 'trim')"
  const currentAnswer = answers[currentIndex];
  const isAnswered = currentAnswer !== null && 
                     currentAnswer !== undefined && 
                     String(currentAnswer).trim() !== "";
  
  const answeredCount = answers.filter((a) => a !== null && String(a).trim() !== "").length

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

  // 2. Update completion handler to call PUT with performanceScore
  const handleFinish = async (score: number) => {
    // FIX: Immediately clear interval to stop timer drift during network latency [14, 16]
    if (timerRef.current) clearInterval(timerRef.current);

    // FIX: Use correct route for simulation [12]
    if (isSimulationMode) {
      const res = await fetch('/api/practice/simulate', {
        method: 'POST',
        body: JSON.stringify({ 
          userId: userName, 
          responses: answers, 
          isFinalSubmission: true,
          threadId: threadId // FIX: Ensure exam history stays in the same thread
        })
      });
      
      const result = await res.json();
      
      if (result.data) {
        setExamResult(result.data); // Capture PASS/FAIL and Examiner Note [13]
        setSubmitted(true);
        // DO NOT call onComplete() immediately here
        return;
      }
    } else {
      // Standard Practice Mode
      const res = await fetch('/api/practice/generate', {
        method: 'PUT',
        body: JSON.stringify({
          userId: userName,
          // FIX: Support both formats of focus ID [18]
          focusId: sessionData?.data?.focus?.id || sessionData?.data?.daily_focus_id,
          performanceScore: score,
          threadId: threadId // FIX: Use the prop for continuity [8]
        })
      })
      const completionResult = await res.json()
      
      // FIX: Accurate path based on api/practice/generate/route.ts [18]
      if (completionResult.success) {
        setOutcomeMessage(completionResult.data.outcome_message)
      } else {
        setOutcomeMessage("Session recorded. Continue your streak tomorrow!")
      }
      
      // FIX: Extract dynamic concept from verified backend path for LessonView [16, 17]
      const concept = sessionData?.data?.focus?.today_focus || "Russian Grammar";
      setTimeout(() => onComplete(currentItems.length, concept), 3000);
    }
  }

  const handleNext = () => {
    if (currentIndex < totalQuestions - 1) {
      setCurrentIndex(currentIndex + 1)
      setShowFeedback(false)
      setSubmitted(false)
    } else {
      // FIX: Calculate score using the dynamic agent items, not the mock QUESTIONS array [7, 8]
      const correctCount = answers.filter((answer, index) => {
        const item = currentItems[index];
        return answer && item?.correct_answer && 
               answer.trim().toLowerCase() === item.correct_answer.toLowerCase();
      }).length;
      
      const performanceScore = Math.round((correctCount / totalQuestions) * 100)
      handleFinish(performanceScore)
    }
  }

  const isCorrect =
  !!(
    currentAnswer && 
    currentQuestion?.correct_answer &&
    currentAnswer.trim().toLowerCase() === currentQuestion.correct_answer.toLowerCase()
  );

  // FIX: 2. Harden the Loading Guard to prevent rendering empty states
  if (!sessionData || !currentItems || currentItems.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center p-12 space-y-4">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
        <p className="text-muted-foreground animate-pulse">
          Generating Targeted Russian A1 Practice...
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background px-4 py-6">
      <div className="max-w-2xl mx-auto space-y-6">
        {/* Header */}
        <div className="animate-slide-in">
          <div className="flex items-center justify-between mb-1">
            <div>
              {/* FIX: Dynamic Russian Header [9, 12] */}
              <h1 className="text-2xl font-bold text-foreground">Russian Fundamentals</h1>
              <p className="text-muted-foreground text-sm">
                {isSimulationMode ? `Timer: ${formatTime(timeLeft)}` : "TORFL A1 Standard"}
              </p>
            </div>
            
            {/* NEW: Simulation Mode Toggle (Phase 4.1) */}
            <div className="flex flex-col items-end gap-1">
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-bold uppercase text-muted-foreground">Exam Mode</span>
                <Switch 
                  checked={isSimulationMode} 
                  onCheckedChange={setIsSimulationMode} 
                  disabled={submitted} 
                />
              </div>
              <p className="text-[8px] text-muted-foreground">No hints, delayed results</p>
            </div>
          </div>
        </div>

        {/* Display estimated_improvement and validation_strict badge */}
        <div className="flex justify-between items-center p-4 bg-primary/5 border-b border-primary/10">
          <div className="text-xs font-semibold text-primary uppercase tracking-wider">
            {/* FIX: Dynamically show concept from backend [15] */}
            Target: {sessionData?.metadata?.estimated_improvement || 10}% Readiness Boost
          </div>
          {sessionData?.metadata?.validation_strict && (
            <span className="px-2 py-0.5 text-[10px] bg-primary text-primary-foreground rounded-full">
              Opik-Validated Response
            </span>
          )}
        </div>

        {/* Handle is_existing flag: Different UI for resumed practice */}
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

        {/* Show exam result for simulation mode [13] */}
        {submitted && isSimulationMode && examResult && (
          <div className="p-8 border-4 border-red-500 rounded-3xl bg-card animate-in zoom-in">
            <h2 className="text-3xl font-black mb-2">Simulation Status: {examResult.status}</h2>
            <p className="text-5xl font-mono mb-4">{examResult.readiness_percentage}%</p>
            <p className="text-lg italic mb-8">"{examResult.examiner_note}"</p>
            <button onClick={() => onComplete(currentItems.length, "Exam Simulation")} className="w-full bg-primary py-4 rounded-xl">
              Continue to Review
            </button>
          </div>
        )}

        {/* Only show practice content if not showing exam result */}
        {!(submitted && isSimulationMode && examResult) && (
          <>
            {/* Progress bar */}
            <ProgressBar answered={answeredCount} total={totalQuestions} />

            {/* Question or Feedback */}
            {!showFeedback ? (
              <FillInTheBlankCard
                question={{
                  id: currentIndex,
                  // NEW: Map context from currentItems[currentIndex]
                  context: currentQuestion?.context,
                  text: currentQuestion?.prompt || "Loading...",
                  blanks: [currentQuestion?.correct_answer || ""],
                  // FIX: Pass AI-generated explanation to avoid generic fallback
                  explanation: currentQuestion?.explanation || "Focusing on Russian exam readiness.",
                  hint: currentQuestion?.hint
                }}
                answer={currentAnswer}
                onAnswer={handleAnswer}
                onSubmit={handleSubmitAnswer}
                isAnswered={isAnswered}
                questionNumber={currentIndex + 1}
                totalQuestions={totalQuestions}
                isSimulationMode={isSimulationMode}
              />
            ) : (
              // Phase 4 Logic: Lock intermediate feedback in Simulation Mode
              isSimulationMode ? (
                <div className="bg-card border border-primary/20 rounded-xl p-8 text-center space-y-4 animate-in fade-in zoom-in-95">
                  <div className="h-12 w-12 bg-primary/10 rounded-full flex items-center justify-center mx-auto text-xl">📝</div>
                  <p className="text-sm font-medium">Answer Recorded</p>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Exam simulation active. Your final grade and passing status will be revealed once all items are graded.
                  </p>
                  <button 
                    onClick={handleNext} 
                    className="w-full bg-primary text-primary-foreground py-3 rounded-lg text-sm font-semibold hover:bg-primary/90 transition-colors"
                  >
                    {currentIndex === totalQuestions - 1 ? "Finish Exam" : "Next Question"}
                  </button>
                </div>
              ) : (
                <FeedbackView
                  question={{
                    id: currentIndex,
                    text: currentQuestion?.prompt || "",
                    blanks: [currentQuestion?.correct_answer || ""],
                    // CHANGE THIS: Use AI-generated explanation instead of hardcoded string
                    explanation: currentQuestion?.explanation || "Targeting TORFL A1 alignment.",
                    hint: currentQuestion?.hint
                  }}
                  userAnswer={currentAnswer!}
                  isCorrect={isCorrect}
                  onNext={handleNext}
                  isLastQuestion={currentIndex === totalQuestions - 1}
                />
              )
            )}

            {/* Show outcome_message on finish (only for normal practice mode) */}
            {outcomeMessage && !isSimulationMode && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm animate-fade-in">
                <div className="bg-card border p-8 rounded-2xl shadow-2xl text-center space-y-4">
                  <h2 className="text-2xl font-bold text-primary">Session Complete!</h2>
                  <p className="text-muted-foreground">{outcomeMessage}</p>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
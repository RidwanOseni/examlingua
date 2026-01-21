"use client"

export default function ProgressBar({ answered, total }: { answered: number; total: number }) {
  const percentage = (answered / total) * 100

  return (
    <div className="space-y-3">
      <div className="flex justify-between items-center">
        <span className="text-sm font-semibold text-foreground">Progress</span>
        <span className="text-sm font-semibold text-primary">
          {answered} of {total} answered
        </span>
      </div>
      <div className="w-full bg-secondary rounded-full h-3 overflow-hidden border border-border">
        <div
          className="bg-gradient-to-r from-primary to-accent h-full transition-all duration-500 ease-out"
          style={{ width: `${percentage}%` }}
        />
      </div>
    </div>
  )
}

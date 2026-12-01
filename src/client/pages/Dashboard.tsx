import type { Bootstrap } from '../../shared/types'
import { JourneyProgress, JourneyWorkout, StageReviewPanel, WeeklyConsistency } from '../components/Journey'

export function DashboardView({ data }: { data: Bootstrap }) {
  return (
    <div className="stack">
      <header className="page-head">
        <div>
          <h1>Your training journey</h1>
        </div>
      </header>
      {data.journey.review && <StageReviewPanel review={data.journey.review} hasActiveWorkout={Boolean(data.activeSession)} />}
      <JourneyWorkout data={data} />
      <WeeklyConsistency week={data.dashboard.week} />
      <JourneyProgress journey={data.journey} />
    </div>
  )
}

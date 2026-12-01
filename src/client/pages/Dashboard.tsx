import type { Bootstrap } from '../../shared/types'
import { JourneyProgress, JourneyWorkout, WeeklyConsistency } from '../components/Journey'

export function DashboardView({ data }: { data: Bootstrap }) {
  return (
    <div className="stack">
      <header className="page-head">
        <div>
          <h1>Your training journey</h1>
        </div>
      </header>
      <JourneyWorkout data={data} />
      <WeeklyConsistency week={data.dashboard.week} />
      <JourneyProgress journey={data.journey} />
    </div>
  )
}

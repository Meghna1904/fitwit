import type { Bootstrap } from '../../shared/types'
import { ACHIEVEMENTS } from '../../shared/xp'
import { Icon } from '../components/icons'
import { Button, Chip, Empty, Meter, Panel, Stat } from '../components/ui'
import { useApp } from '../context'
import { formatDate, percent } from '../lib'

const CATEGORY_LABEL = {
  consistency: 'Consistency',
  strength: 'Strength',
  skill: 'Skill',
  mobility: 'Mobility',
  milestone: 'Milestone',
} as const

export function AchievementsView({ data }: { data: Bootstrap }) {
  const { navigate } = useApp()
  const dashboard = data.dashboard
  const unlocked = dashboard.achievements.filter((achievement) => achievement.unlockedAt)
  const stats = [
    { label: 'Badges', value: `${unlocked.length}/${ACHIEVEMENTS.length}`, icon: 'trophy' as const, accent: true },
    { label: 'Lifetime XP', value: dashboard.level.xp.toLocaleString(), icon: 'spark' as const },
    { label: 'Workouts', value: dashboard.totalWorkouts, icon: 'bolt' as const },
    { label: 'Best streak', value: dashboard.bestStreak, icon: 'flame' as const },
  ]

  return (
    <div className="stack">
      <header className="page-head">
        <div>
          <span className="eyebrow">Progression system</span>
          <h1>Achievements</h1>
          <p>
            Rewards track real, repeated effort. They never require excessive frequency — rest days
            count towards consistency.
          </p>
        </div>
      </header>

      <section className="rank-banner">
        <div className="level-hex level-hex--large">
          <span className="level-hex__rank">{dashboard.level.rank}</span>
          <span className="level-hex__label">rank</span>
        </div>
        <div className="rank-banner__body">
          <span className="eyebrow">Fitness level</span>
          <h2>
            Level {dashboard.level.level} · Rank {dashboard.level.rank}
          </h2>
          <Meter
            value={dashboard.level.into}
            max={dashboard.level.needed}
            label={`${dashboard.level.into} / ${dashboard.level.needed} XP`}
            height={8}
          />
          <p className="muted">
            Ranks rise every ten levels: E → D → C → B → A → S. XP comes from completed sets, session
            completion and one-time achievements. Replaying or refreshing never duplicates it.
          </p>
        </div>
      </section>

      <div className="stat-grid stat-grid--four">
        {stats.map((stat) => (
          <Stat key={stat.label} label={stat.label} value={stat.value} icon={stat.icon} accent={stat.accent} />
        ))}
      </div>

      <div className="dash-grid">
        <Panel eyebrow="This week" title="Weekly quest" glow>
          {dashboard.weeklyChallenge ? (
            <>
              <h3 className="quest-title">{dashboard.weeklyChallenge.name}</h3>
              <p className="muted">{dashboard.weeklyChallenge.description}</p>
              <Meter
                value={dashboard.weeklyChallenge.progress}
                max={dashboard.weeklyChallenge.target}
                showValue
                label={dashboard.weeklyChallenge.unit}
                height={8}
              />
              <div className="row">
                <Chip tone={dashboard.weeklyChallenge.claimed ? 'accent' : 'muted'}>
                  {dashboard.weeklyChallenge.claimed ? 'Completed' : `${dashboard.weeklyChallenge.xp} XP`}
                </Chip>
                <Button variant="quiet" size="sm" onClick={() => navigate('/train')}>
                  Train
                </Button>
              </div>
            </>
          ) : (
            <Empty title="No quest" message="A new challenge appears each week." />
          )}
        </Panel>

        <Panel eyebrow="Measured" title="Personal records">
          {dashboard.records.length ? (
            <ul className="record-list">
              {dashboard.records.map((record) => (
                <li key={`${record.exerciseId}-${record.kind}`}>
                  <span className="record-list__icon">
                    <Icon name={record.kind === 'hold' ? 'clock' : 'bolt'} size={14} />
                  </span>
                  <div>
                    <strong>{record.label}</strong>
                    <span className="muted">{record.name}</span>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <Empty icon="target" title="No records yet" message="Log a set to start the record book." />
          )}
        </Panel>
      </div>

      <Panel eyebrow="Milestones" title="Long-term goals">
        <div className="milestone-grid">
          {dashboard.milestones.map((milestone) => {
            const reached = milestone.progress >= milestone.target
            return (
              <div key={milestone.id} className={`milestone-card ${reached ? 'is-complete' : ''}`}>
                <div className="milestone-card__head">
                  <strong>{milestone.name}</strong>
                  <Chip tone={reached ? 'accent' : 'muted'}>{reached ? 'Reached' : 'In progress'}</Chip>
                </div>
                <p className="muted">{milestone.description}</p>
                <Meter
                  value={milestone.progress}
                  max={milestone.target}
                  label={`${Math.round(milestone.progress)} / ${milestone.target} ${milestone.unit}`}
                  height={5}
                />
              </div>
            )
          })}
        </div>
        <p className="fine-print">
          Milestones are based on stored performance — best holds, reps, sessions and cleared
          variations. They are not awarded for app usage.
        </p>
      </Panel>

      <Panel
        eyebrow="Collection"
        title={`${unlocked.length} of ${ACHIEVEMENTS.length} unlocked`}
        action={<span className="mono muted">{percent(unlocked.length, ACHIEVEMENTS.length)}%</span>}
      >
        <div className="achievement-grid">
          {dashboard.achievements.map((achievement) => {
            const earned = Boolean(achievement.unlockedAt)
            return (
              <article key={achievement.id} className={`achievement ${earned ? 'is-earned' : 'is-locked'}`}>
                <span className="achievement__medal">
                  <Icon name={earned ? 'trophy' : 'lock'} size={18} />
                </span>
                <div>
                  <div className="achievement__head">
                    <strong>{achievement.name}</strong>
                    <span className="mono accent">+{achievement.xp}</span>
                  </div>
                  <p>{achievement.description}</p>
                  <span className="mono muted">
                    {CATEGORY_LABEL[achievement.category]}
                    {achievement.unlockedAt ? ` · ${formatDate(achievement.unlockedAt)}` : ' · locked'}
                  </span>
                </div>
              </article>
            )
          })}
        </div>
      </Panel>
    </div>
  )
}

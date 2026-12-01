import { useMemo, useState } from 'react'
import { EXERCISES, PATHWAYS, PATHWAY_ORDER, exerciseById } from '../../shared/catalog'
import type { Bootstrap, Exercise, ExerciseCategory, Pathway } from '../../shared/types'
import { Icon } from '../components/icons'
import { ExerciseDemonstration, ExerciseThumbnail } from '../illustrations/ExerciseDemonstration'
import { Button, Chip, Empty, Modal, Notice, Panel, Toggle } from '../components/ui'
import { useApp } from '../context'

const CATEGORIES: (ExerciseCategory | 'all')[] = [
  'all',
  'strength',
  'hold',
  'mobility',
  'balance',
  'skill',
  'warmup',
  'cardio',
]

function equipmentLabel(exercise: Exercise): string {
  if (exercise.equipment.includes('optional-household'))
    return 'Optional household support'
  if (exercise.equipment.includes('optional-support')) return 'Optional support'
  if (exercise.equipment.includes('wall')) return 'Wall'
  return 'No equipment'
}

export function LibraryView({ data }: { data: Bootstrap }) {
  const { navigate } = useApp()
  const [query, setQuery] = useState('')
  const [pathway, setPathway] = useState<Pathway | 'all'>('all')
  const [category, setCategory] = useState<ExerciseCategory | 'all'>('all')
  const [difficulty, setDifficulty] = useState<number>(0)
  const [noEquipment, setNoEquipment] = useState(false)
  const [selected, setSelected] = useState<Exercise | null>(null)

  const results = useMemo(() => {
    const term = query.trim().toLowerCase()
    return EXERCISES.filter((exercise) => {
      if (pathway !== 'all' && exercise.pathway !== pathway) return false
      if (category !== 'all' && exercise.category !== category) return false
      if (difficulty && exercise.difficulty !== difficulty) return false
      if (noEquipment && exercise.equipment.some((tag) => tag !== 'none' && tag !== 'wall'))
        return false
      if (!term) return true
      return [
        exercise.name,
        exercise.startingPosition,
        ...exercise.muscles,
        PATHWAYS[exercise.pathway].name,
      ]
        .join(' ')
        .toLowerCase()
        .includes(term)
    })
  }, [query, pathway, category, difficulty, noEquipment])

  const skillFor = (exerciseId: string) =>
    data.skills.find((view) => view.skill.chain.includes(exerciseId))

  const detail = selected ? exerciseById(selected.id) ?? selected : null
  const detailSkill = detail ? skillFor(detail.id) : undefined

  return (
    <div className="stack">
      <header className="page-head">
        <div>
          <h1>{EXERCISES.length} movements, no gym required</h1>
          <p>
            Every exercise works at home with bodyweight, floor, wall or optional household support.
            Equipment-dependent skills are labelled optional and never block a milestone.
          </p>
        </div>
      </header>

      <Panel className="library-filters">
        <div className="filter-row">
          <div className="search-field">
            <Icon name="target" size={16} />
            <input
              type="search"
              placeholder="Search exercise, muscle or position…"
              value={query}
              aria-label="Search exercises"
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <label className="inline-toggle">
            <Toggle checked={noEquipment} onChange={setNoEquipment} label="Equipment-free only" />
            <span>Equipment-free only</span>
          </label>
        </div>
        <div className="filter-row filter-row--scroll">
          <div className="filter-chips" role="group" aria-label="Pathway filter">
            <button className={`filter-chip ${pathway === 'all' ? 'is-active' : ''}`} onClick={() => setPathway('all')}>
              All pathways
            </button>
            {PATHWAY_ORDER.map((key) => (
              <button
                key={key}
                className={`filter-chip ${pathway === key ? 'is-active' : ''}`}
                onClick={() => setPathway(key)}
              >
                {PATHWAYS[key].short}
              </button>
            ))}
          </div>
          <div className="filter-chips" role="group" aria-label="Category filter">
            {CATEGORIES.map((key) => (
              <button
                key={key}
                className={`filter-chip ${category === key ? 'is-active' : ''}`}
                onClick={() => setCategory(key)}
              >
                {key === 'all' ? 'All types' : key}
              </button>
            ))}
          </div>
          <div className="filter-chips" role="group" aria-label="Difficulty filter">
            <button className={`filter-chip ${difficulty === 0 ? 'is-active' : ''}`} onClick={() => setDifficulty(0)}>
              Any level
            </button>
            {[1, 2, 3, 4, 5].map((level) => (
              <button
                key={level}
                className={`filter-chip ${difficulty === level ? 'is-active' : ''}`}
                onClick={() => setDifficulty(level)}
                aria-label={`Difficulty ${level} of 5`}
              >
                {'●'.repeat(level)}
              </button>
            ))}
          </div>
        </div>
        <span className="mono muted">
          {results.length} result{results.length === 1 ? '' : 's'}
        </span>
      </Panel>

      {results.length ? (
        <div className="library-grid">
          {results.map((exercise) => {
            const skill = skillFor(exercise.id)
            return (
              <button key={exercise.id} className="exercise-card" onClick={() => setSelected(exercise)}>
                <ExerciseThumbnail exerciseId={exercise.id} />
                <div className="exercise-card__top">
                  <span className="eyebrow">{PATHWAYS[exercise.pathway].short}</span>
                  <span className="difficulty" aria-label={`Difficulty ${exercise.difficulty} of 5`}>
                    {[1, 2, 3, 4, 5].map((level) => (
                      <span key={level} className={level <= exercise.difficulty ? 'is-on' : ''} />
                    ))}
                  </span>
                </div>
                <h3>{exercise.name}</h3>
                <p>{exercise.muscles.slice(0, 3).join(' · ')}</p>
                <div className="exercise-card__foot">
                  <span className="mono muted">{exercise.suggestedSets} sets</span>
                  <span className="mono muted">{equipmentLabel(exercise)}</span>
                </div>
                {skill && skill.currentExercise.id === exercise.id && (
                  <Chip tone="accent">Your current variation</Chip>
                )}
                {exercise.optional && <Chip tone="warn">Optional equipment</Chip>}
              </button>
            )
          })}
        </div>
      ) : (
        <Empty
          icon="book"
          title="No exercises match"
          message="Clear a filter or search for a muscle group, position or movement name."
          action={
            <Button
              variant="outline"
              onClick={() => {
                setQuery('')
                setPathway('all')
                setCategory('all')
                setDifficulty(0)
                setNoEquipment(false)
              }}
            >
              Reset filters
            </Button>
          }
        />
      )}

      <Modal
        open={Boolean(detail)}
        onClose={() => setSelected(null)}
        title={detail?.name ?? ''}
        eyebrow={detail ? `${PATHWAYS[detail.pathway].name} · difficulty ${detail.difficulty}/5` : undefined}
        wide
        footer={
          <div className="row row--end">
            <Button variant="quiet" onClick={() => setSelected(null)}>
              Close
            </Button>
            <Button variant="outline" icon="bolt" onClick={() => navigate('/train')}>
              Train
            </Button>
          </div>
        }
      >
        {detail && (
          <div className="exercise-detail">
            <div className="exercise-detail__meta">
              <Chip tone="muted">{detail.category}</Chip>
              <Chip tone="muted">{equipmentLabel(detail)}</Chip>
              <Chip tone="muted">{detail.suggestedSets} sets</Chip>
              {detail.suggestedReps && <Chip tone="muted">{detail.suggestedReps} reps</Chip>}
              {detail.suggestedHold && <Chip tone="muted">{detail.suggestedHold}s hold</Chip>}
              {detail.tempo && <Chip tone="muted">Tempo {detail.tempo}</Chip>}
            </div>
            <div className="exercise-detail__muscles">
              {detail.muscles.map((muscle) => (
                <Chip key={muscle} tone="muted">
                  {muscle}
                </Chip>
              ))}
            </div>

            <ExerciseDemonstration exercise={detail} showFallback={false} />

            {detail.equipmentNote && <Notice tone="info">{detail.equipmentNote}</Notice>}

            <section>
              <span className="eyebrow">Starting position</span>
              <p>{detail.startingPosition}</p>
            </section>
            <section>
              <span className="eyebrow">Execution</span>
              <ol>
                {detail.execution.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </section>
            <section>
              <span className="eyebrow">Breathing</span>
              <p>{detail.breathing}</p>
            </section>
            <div className="exercise-detail__cols">
              <section>
                <span className="eyebrow">Common mistakes</span>
                <ul>
                  {detail.mistakes.map((mistake) => (
                    <li key={mistake}>{mistake}</li>
                  ))}
                </ul>
              </section>
              <section>
                <span className="eyebrow">Safety</span>
                <ul>
                  {detail.safety.map((note) => (
                    <li key={note}>{note}</li>
                  ))}
                </ul>
              </section>
            </div>

            <div className="progression-jump">
              {detail.easierId && (
                <button onClick={() => setSelected(exerciseById(detail.easierId!) ?? detail)}>
                  <span className="eyebrow">Easier variation</span>
                  <strong>{exerciseById(detail.easierId)?.name}</strong>
                </button>
              )}
              {detail.harderId && (
                <button onClick={() => setSelected(exerciseById(detail.harderId!) ?? detail)}>
                  <span className="eyebrow">Harder variation</span>
                  <strong>{exerciseById(detail.harderId)?.name}</strong>
                </button>
              )}
            </div>

            {detailSkill && (
              <p className="fine-print">
                Part of the {detailSkill.skill.name} chain. Your current variation is{' '}
                <strong>{detailSkill.currentExercise.name}</strong> ({detailSkill.position} of{' '}
                {detailSkill.chainLength}).
              </p>
            )}
            {detail.optional && (
              <Notice tone="warn" title="Optional only">
                This skill needs equipment. It is never required for a level, milestone or achievement.
              </Notice>
            )}
          </div>
        )}
      </Modal>
    </div>
  )
}

import { useState } from 'react'
import { exerciseById } from '../../shared/catalog'
import { JOURNEY_DAYS } from '../../shared/journey'
import { Button, Panel } from '../components/ui'
import { ExerciseDemonstration } from './ExerciseDemonstration'
import { HumanFigure } from './HumanFigure'
import { exerciseIllustrations, sampleIllustration } from './programme'

const programmeIds = [...new Set(JOURNEY_DAYS.flatMap((day) => day.items.map((item) => item.exerciseId)))]
type Preview = 'example' | 'start' | 'intermediate' | 'end'

export function IllustrationGallery() {
  const [preview, setPreview] = useState<Preview>('example')
  const [open, setOpen] = useState<string | null>(null)
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === 'dark')

  function toggleTheme() {
    document.documentElement.dataset.theme = dark ? 'light' : 'dark'
    setDark(!dark)
  }

  return (
    <main className="illustration-gallery stack">
      <header className="page-head">
        <div>
          <h1>Programme illustrations</h1>
          <p>{programmeIds.filter((id) => exerciseIllustrations[id]).length} of {programmeIds.length} exercises illustrated</p>
        </div>
        <div className="row">
          <label className="row">
            Preview
            <select value={preview} onChange={(event) => setPreview(event.target.value as Preview)}>
              <option value="example">Example pose</option>
              <option value="start">Starting pose</option>
              <option value="intermediate">Intermediate pose</option>
              <option value="end">Ending pose</option>
            </select>
          </label>
          <Button variant="outline" size="sm" onClick={toggleTheme} aria-pressed={dark}>Dark mode</Button>
        </div>
      </header>
      <div className="illustration-gallery__grid">
        {programmeIds.map((id) => {
          const exercise = exerciseById(id)
          if (!exercise) return null
          const illustration = exerciseIllustrations[id]
          const example = illustration?.motion?.example ?? 0
          const position = { example, start: 0, intermediate: example / 2, end: 1 }[preview]
          return (
            <Panel key={id} title={exercise.name} className="illustration-gallery__entry">
              {illustration && <div className="exercise-thumbnail" data-exercise={id}>
                <HumanFigure label={`${exercise.name} preview`} pose={sampleIllustration(illustration, position)} equipment={illustration.equipment} />
              </div>}
              <Button variant="outline" size="sm" aria-expanded={open === id} onClick={() => setOpen(open === id ? null : id)}>
                {open === id ? 'Close inspection' : 'Inspect demonstration'}
              </Button>
              {open === id && <>
                <ExerciseDemonstration exercise={exercise} />
                <p>{exercise.startingPosition}</p>
                <ol>{exercise.execution.map((step) => <li key={step}>{step}</li>)}</ol>
              </>}
            </Panel>
          )
        })}
      </div>
    </main>
  )
}

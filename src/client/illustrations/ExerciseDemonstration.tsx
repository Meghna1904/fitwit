import { useEffect, useRef, useState } from 'react'
import type { Exercise } from '../../shared/types'
import { Button } from '../components/ui'
import { HumanFigure } from './HumanFigure'
import { exerciseIllustrations, sampleIllustration, type Illustration } from './programme'

export function ExerciseThumbnail({ exerciseId, size = 'card' }: { exerciseId: string; size?: 'card' | 'row' }) {
  const illustration = exerciseIllustrations[exerciseId]
  if (!illustration) return null
  return (
    <span className={`exercise-thumbnail exercise-thumbnail--${size}`}>
      <HumanFigure pose={sampleIllustration(illustration, illustration.motion?.example ?? 0)} equipment={illustration.equipment} />
    </span>
  )
}

function useReducedMotion() {
  const [reduced, setReduced] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => setReduced(query.matches)
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])
  return reduced
}

function Player({ exercise, illustration }: { exercise: Exercise; illustration: Illustration }) {
  const motion = illustration.motion!
  const reduced = useReducedMotion()
  const [playing, setPlaying] = useState(false)
  const [position, setPosition] = useState(0)
  const time = useRef(0)
  const steps = motion.frames.length === 2 ? [0, 0.2, 0.45, 0.7, 1] : motion.frames
    .filter((frame, index) => index === 0 || frame[1] !== motion.frames[index - 1]?.[1]).map(([at]) => at)

  useEffect(() => {
    if (!playing || reduced) return
    let request = 0
    let previous: number | null = null
    const tick = (now: number) => {
      if (previous !== null) time.current = (time.current + Math.min(now - previous, 64)) % motion.durationMs
      previous = now
      setPosition(time.current / motion.durationMs)
      request = requestAnimationFrame(tick)
    }
    request = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(request)
  }, [motion, playing, reduced])

  useEffect(() => {
    if (reduced) setPlaying(false)
  }, [reduced])

  function seek(fraction: number) {
    time.current = fraction * motion.durationMs
    setPosition(fraction)
  }

  return (
    <figure className="exercise-demonstration">
      <HumanFigure label={`${exercise.name} demonstration`} pose={sampleIllustration(illustration, position)} equipment={illustration.equipment} />
      <div className="row exercise-demonstration__controls" role="group" aria-label={`${exercise.name} demonstration controls`}>
        {reduced ? (
          <Button variant="outline" size="sm" onClick={() => seek(steps.find((step) => step > position) ?? 0)}>Next pose</Button>
        ) : (
          <Button variant="outline" size="sm" icon={playing ? 'pause' : 'play'} onClick={() => setPlaying(!playing)}>
            {playing ? 'Pause demonstration' : 'Play demonstration'}
          </Button>
        )}
        <Button variant="quiet" size="sm" icon="rotate" onClick={() => { seek(0); setPlaying(!reduced) }}>
          {reduced ? 'First pose' : 'Replay'}
        </Button>
      </div>
    </figure>
  )
}

export function ExerciseDemonstration({ exercise, showFallback = true }: { exercise: Exercise; showFallback?: boolean }) {
  const illustration = exerciseIllustrations[exercise.id]
  if (!illustration) {
    return showFallback ? (
      <details className="exercise-demonstration__instructions">
        <summary>Exercise instructions</summary>
        <p>{exercise.startingPosition}</p>
        <ol>{exercise.execution.map((step) => <li key={step}>{step}</li>)}</ol>
      </details>
    ) : null
  }
  if (illustration.motion) return <Player key={exercise.id} exercise={exercise} illustration={illustration} />
  return (
    <figure className="exercise-demonstration">
      <HumanFigure label={`${exercise.name} hold position`} pose={illustration.pose(0)} equipment={illustration.equipment} />
    </figure>
  )
}

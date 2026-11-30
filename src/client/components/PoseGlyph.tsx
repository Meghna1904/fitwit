import type { ExerciseCategory } from '../../shared/types'

/**
 * Hand-built line illustrations for each movement family. Deliberately
 * schematic: they communicate body position without pretending to be
 * photographic or video instruction.
 */
const POSES: Record<ExerciseCategory, string> = {
  strength:
    'M46 76 L78 76 M78 76 L104 68 M104 68 L120 74 M78 76 L94 92 M94 92 L112 96 M112 96 L124 88',
  hold: 'M38 84 L96 84 M96 84 L116 88 M96 84 L112 74 M52 84 L58 92 M70 84 L66 94',
  balance:
    'M84 30 L84 62 M84 44 L64 56 M84 44 L104 54 M84 62 L82 92 M84 62 L104 78 M84 92 L90 104',
  mobility:
    'M42 96 L86 96 M86 96 L112 74 M86 96 L96 78 M96 78 L110 70 M62 96 L58 106',
  skill:
    'M84 96 L84 66 M84 66 L70 54 M84 66 L98 54 M84 66 L60 86 M84 66 L108 86 M84 96 L76 108 M84 96 L92 108',
  warmup:
    'M84 28 L84 66 M84 40 L62 30 M84 40 L106 30 M84 66 L72 96 M84 66 L98 96 M84 30 L84 22',
  cardio:
    'M84 28 L86 62 M85 40 L74 54 L68 46 M85 40 L96 50 L104 44 M86 62 L100 80 L108 98 M86 62 L77 82 L61 94',
}

export function PoseGlyph({
  category,
  label,
  size = 'md',
}: {
  category: ExerciseCategory
  label?: string
  size?: 'sm' | 'md'
}) {
  return (
    <div className={`pose-glyph pose-glyph--${size}`} role="img" aria-label={label ?? `${category} position illustration`}>
      <svg viewBox="0 0 160 120" fill="none" aria-hidden="true">
        <defs>
          <pattern id="pose-grid" width="16" height="16" patternUnits="userSpaceOnUse">
            <path d="M16 0H0V16" stroke="rgba(255,255,255,0.06)" strokeWidth="1" fill="none" />
          </pattern>
        </defs>
        <rect width="160" height="120" fill="url(#pose-grid)" />
        <line x1="20" y1="112" x2="140" y2="112" stroke="rgba(185,255,59,0.35)" strokeWidth="1.5" />
        <circle cx="84" cy="24" r="7" stroke="var(--accent)" strokeWidth="1.8" />
        <path
          d={POSES[category]}
          stroke="var(--accent)"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  )
}

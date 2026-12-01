import { FLOOR, HEAD, type Anatomy, type Equipment, type FigurePose, type Point } from './rig'

const jointsBySide = {
  left: {
    arm: ['leftShoulder', 'leftElbow', 'leftWrist'],
    leg: ['leftHip', 'leftKnee', 'leftAnkle', 'leftToe', 'leftHeel', 'leftAnkle'],
    accents: ['leftShoulder', 'leftElbow', 'leftWrist', 'leftHip', 'leftKnee', 'leftAnkle'],
  },
  right: {
    arm: ['rightShoulder', 'rightElbow', 'rightWrist'],
    leg: ['rightHip', 'rightKnee', 'rightAnkle', 'rightToe', 'rightHeel', 'rightAnkle'],
    accents: ['rightShoulder', 'rightElbow', 'rightWrist', 'rightHip', 'rightKnee', 'rightAnkle'],
  },
} as const

const segments = (joints: Anatomy, names: readonly (keyof Anatomy)[]) =>
  names.map((name) => joints[name].map((value) => value.toFixed(2)).join(',')).join(' ')

function Bones({ joints, names }: { joints: Anatomy; names: readonly (keyof Anatomy)[] }) {
  const points = segments(joints, names)
  return (
    <>
      <polyline className="human-figure__outline" points={points} />
      <polyline className="human-figure__bone" points={points} />
    </>
  )
}

function Joint({ point }: { point: Point }) {
  return <circle className="human-figure__joint" cx={point[0]} cy={point[1]} r="2.45" />
}

function LimbPair({ joints, side, far = false }: { joints: Anatomy; side: keyof typeof jointsBySide; far?: boolean }) {
  const names = jointsBySide[side]
  return (
    <g className={far ? 'human-figure__far' : undefined}>
      <Bones joints={joints} names={names.arm} />
      <Bones joints={joints} names={names.leg} />
      {names.accents.map((name) => <Joint key={name} point={joints[name]} />)}
    </g>
  )
}

function Prop({ equipment }: { equipment: Equipment }) {
  switch (equipment.kind) {
    case 'wall':
      return <path d={`M${equipment.x} 21 V${FLOOR}`} />
    case 'chair': {
      const { x, width, seatY, backY } = equipment
      return <path d={`M${x} ${backY} V${FLOOR} M${x} ${seatY} H${x + width} V${FLOOR}`} />
    }
    case 'back-wall':
      return <path className="human-figure__wall-plane" d={`M${equipment.left} ${FLOOR} V4 M${equipment.right} 4 V${FLOOR}`} />
    case 'doorway':
      return <path d={`M${equipment.x} ${FLOOR} V14 H${equipment.x + 54} V${FLOOR}`} />
  }
}

export function HumanFigure({ pose, equipment, label }: { pose: FigurePose; equipment: readonly Equipment[]; label?: string }) {
  const { joints, view } = pose
  return (
    <svg className="human-figure" viewBox="0 0 240 176" role={label ? 'img' : undefined}
      aria-label={label} aria-hidden={!label || undefined} focusable="false" fill="none">
      <g className="human-figure__equipment">
        {equipment.map((item, index) => <Prop key={`${item.kind}-${index}`} equipment={item} />)}
        <path d={`M18 ${FLOOR} H222`} />
      </g>
      {view === 'side' && <LimbPair joints={joints} side="right" far />}
      <Bones joints={joints} names={['pelvis', 'spine', 'chest', 'neck', 'head']} />
      {view === 'front' && (
        <>
          <Bones joints={joints} names={['leftShoulder', 'chest', 'rightShoulder']} />
          <Bones joints={joints} names={['leftHip', 'pelvis', 'rightHip']} />
          <LimbPair joints={joints} side="right" />
        </>
      )}
      <LimbPair joints={joints} side="left" />
      <circle className="human-figure__outline human-figure__head" cx={joints.head[0]} cy={joints.head[1]} r={HEAD} />
      <circle className="human-figure__bone human-figure__head" cx={joints.head[0]} cy={joints.head[1]} r={HEAD} />
    </svg>
  )
}

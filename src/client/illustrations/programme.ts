import {
  ANKLE, BONE, FLOOR, ankleAtToe, armAt, armTo, core, direction, figure, hinge,
  legAt, legTo, mix, mixAngle, offset, type Equipment, type FigurePose, type Point, type Side,
} from './rig.js'

type Keyframe = readonly [position: number, amount: number]
export type Illustration = {
  pose: (amount: number) => FigurePose
  equipment: readonly Equipment[]
  motion?: { durationMs: number; frames: readonly Keyframe[]; example: number }
}

const lift: readonly Keyframe[] = [[0, 0], [0.42, 1], [0.56, 1], [1, 0]]
const alternate: readonly Keyframe[] = [[0, 0], [0.21, 1], [0.29, 1], [0.5, 0], [0.71, -1], [0.79, -1], [1, 0]]

function moving(
  pose: Illustration['pose'], equipment: readonly Equipment[] = [], durationMs = 5200,
  frames = lift, example = 0.5,
): Illustration {
  return { pose, equipment, motion: { durationMs, frames, example } }
}

const still = (pose: () => FigurePose, equipment: readonly Equipment[] = []): Illustration => ({ pose, equipment })

export function sampleIllustration(illustration: Illustration, position: number): FigurePose {
  if (!illustration.motion) return illustration.pose(0)
  const fraction = Math.max(0, Math.min(1, position))
  const frames = illustration.motion.frames
  const next = frames.findIndex(([at]) => at >= fraction)
  if (next <= 0) return illustration.pose(frames[0]![1])
  const [start, from] = frames[next - 1]!
  const [end, to] = frames[next]!
  const eased = (1 - Math.cos(Math.PI * (fraction - start) / (end - start))) / 2
  return illustration.pose(mix(from, to, eased))
}

const standingY = ANKLE - 66.6
const torsoLength = BONE.torsoHalf * 2
const squatChair = { kind: 'chair', x: 67, seatY: 105, width: 44, backY: 61 } as const
const extensionChair = { kind: 'chair', x: 85, seatY: 124, width: 47, backY: 82 } as const

function standingArms(body: ReturnType<typeof core>) {
  return [armAt(body.leftShoulder, 104, 100), armAt(body.rightShoulder, 76, 80)] as const
}

function frontFeet(body: ReturnType<typeof core>, left: Point, right: Point) {
  return [legTo(body.leftHip, left, -1, 1), legTo(body.rightHip, right, 1, -1)] as const
}

function march(amount: number) {
  const body = core([118, standingY], -90, 'side')
  const left = Math.max(amount, 0)
  const right = Math.max(-amount, 0)
  // Keep the standing foot fixed while the opposite hip and knee flex.
  const leg = (raise: number) => legAt(body.pelvis, 84.4 - 32 * raise, 96.8 + 21 * raise, 1, -8 * raise)
  return figure(body, armAt(body.leftShoulder, 90 + 20 * amount, 84 + 18 * amount),
    armAt(body.rightShoulder, 90 - 20 * amount, 84 - 18 * amount), leg(left), leg(right))
}

function shoulderCircles(amount: number) {
  if (amount <= 0.4) {
    const roll = amount / 0.4 * Math.PI * 4
    const body = core([120, standingY], -90, 'front', { shoulderLift: 1.9 * (1 - Math.cos(roll)) })
    const swing = 4 * Math.sin(roll)
    return figure(body, armAt(body.leftShoulder, 105 + swing, 103 - swing),
      armAt(body.rightShoulder, 75 - swing, 77 + swing), ...frontFeet(body, [108, ANKLE], [132, ANKLE]))
  }
  // Small projected circles come from the shoulder and elbow changing angles,
  // with the same segment lengths in every position. Reverse halfway through.
  const progress = (amount - 0.4) / 0.6
  const angle = Math.min(progress, 1 - progress) * Math.PI * 8
  const spread = Math.sin(progress * Math.PI) * 1.1
  const body = core([120, standingY], -90, 'front')
  const upper = (27 + 8 * Math.sin(angle)) * spread
  const lower = (12 + 8 * (1 - Math.cos(angle))) * spread
  return figure(body, armAt(body.leftShoulder, 105 + upper, 103 + lower),
    armAt(body.rightShoulder, 75 - upper, 77 - lower), ...frontFeet(body, [108, ANKLE], [132, ANKLE]))
}

function squat(amount: number) {
  const body = core([mix(124, 113, amount), mix(standingY, 99, amount)], -90 + 25 * amount, 'side', { headAngle: -90 })
  const arm = armAt(body.leftShoulder, mix(84, 10, amount), mix(76, -5, amount))
  const leg = legTo(body.leftHip, [126, ANKLE], 1, -1)
  return figure(body, arm, arm, leg, leg)
}

function kneeExtension(amount: number) {
  const body = core([105, ANKLE - BONE.shin], -90, 'side')
  const support = armTo(body.leftShoulder, [129, 116], 1)
  const extend = (lifted: number) => legAt(body.pelvis, 0, mix(90, 5, lifted), 1, -62 * lifted * lifted)
  return figure(body, support, support, extend(Math.max(amount, 0)), extend(Math.max(-amount, 0)))
}

function wallPushup(amount: number) {
  const angle = mix(-113, -124, amount)
  const ankle: Point = [140, ANKLE]
  const pelvis = offset(ankle, angle, BONE.thigh + BONE.shin)
  const body = core(pelvis, angle, 'side')
  const wrist: Point = [55, 57]
  const arm = armTo(body.leftShoulder, wrist, -1)
  const leg = legTo(pelvis, ankle, -1, 1)
  return figure(body, arm, arm, leg, leg)
}

function calfRaise(amount: number) {
  const tilt = 36 * amount
  const ankle = ankleAtToe([130, FLOOR], 1, tilt)
  const body = core([ankle[0] + 1.5, ankle[1] - 66.6], -90, 'side')
  const arm = armTo(body.leftShoulder, [161, 55], 1)
  const leg = legTo(body.leftHip, ankle, 1, -1, tilt)
  return figure(body, arm, arm, leg, leg)
}

function singleLegStand() {
  const body = core([108, standingY + 0.5], -90, 'front')
  return figure(body, ...standingArms(body), ...frontFeet(body, [105, ANKLE], [128, ANKLE - 6]))
}

function wallAngels(amount: number) {
  const body = core([120, standingY], -90, 'front')
  return figure(body, armAt(body.leftShoulder, 180 + 62 * amount, -90 + 11 * amount),
    armAt(body.rightShoulder, -62 * amount, -90 - 11 * amount), ...frontFeet(body, [109, ANKLE], [131, ANKLE]))
}

function floorArm(shoulder: Point) {
  return armTo(shoulder, [shoulder[0] + 44, ANKLE], -1)
}

function gluteBridge(amount: number) {
  const shoulder: Point = [65, 145]
  const ankle: Point = [153, ANKLE]
  // At the top, shoulders, hips and knees share one line.
  const topKnee = hinge(shoulder, ankle, torsoLength + BONE.thigh, BONE.shin, -1)
  const angle = mix(0, direction(shoulder, topKnee), amount)
  const body = core(offset(shoulder, angle, torsoLength), angle + 180, 'side', { headAngle: 180 })
  const arm = floorArm(shoulder)
  const leg = legTo(body.pelvis, ankle, 1, -1)
  return figure(body, arm, arm, leg, leg)
}

function allFours() {
  const body = core([104, ANKLE - BONE.thigh], -12.5, 'side', { headAngle: 8 })
  const wrist: Point = [140, FLOOR - 2]
  const arm = armTo(body.leftShoulder, wrist, -1)
  const leg = legAt(body.leftHip, 90, 180, -1)
  return { body, wrist, arm, leg }
}

function catCow(amount: number) {
  const neutral = allFours()
  const body = core(neutral.body.pelvis, -12.5 - 21 * amount, 'side', {
    upperAngle: -12.5 + 21 * amount, headAngle: mix(6, 72, amount),
  })
  const arm = armTo(body.leftShoulder, neutral.wrist, -1)
  return figure(body, arm, arm, neutral.leg, neutral.leg)
}

function ankleMobility(amount: number) {
  const frontAnkle: Point = [160, ANKLE]
  const shinAngle = -92 + 30 * amount
  const knee = offset(frontAnkle, shinAngle, BONE.shin)
  const body = core(offset(knee, -126, BONE.thigh), -77, 'side', { headAngle: -86 })
  const arm = armTo(body.leftShoulder, [184, 83], 1)
  const front = legAt(body.leftHip, 54, shinAngle + 180, 1)
  const rear = legTo(body.rightHip, [122, ANKLE], 1, -1)
  return figure(body, arm, arm, front, rear)
}

function sideLegRaise(amount: number) {
  const body = core([116 - 7 * amount, standingY], -90, 'front')
  const supportingArm = armTo(body.leftShoulder, [60, 69], -1)
  const otherArm = armAt(body.rightShoulder, 77, 83)
  const standing = legTo(body.leftHip, [105, ANKLE], -1, 1)
  const ankle: Point = [128, ANKLE]
  const neutralHip: Point = [126, standingY]
  const neutral = legTo(neutralHip, ankle, 1, -1)
  const lifted = legAt(body.rightHip, direction(neutralHip, neutral.knee) - 22 * amount,
    direction(neutral.knee, ankle) - 22 * amount, 1)
  return figure(body, supportingArm, otherArm, standing, lifted)
}

function lyingBody() {
  return core([116, 145], 180, 'side')
}

function deadBug(amount: number) {
  const body = lyingBody()
  const reach = (side: Side, progress: number) => armAt(side === 'left' ? body.leftShoulder : body.rightShoulder,
    mix(-90, -174, progress), mix(-90, -174, progress))
  const leg = (progress: number) => legAt(body.pelvis, mix(-90, -17, progress), mix(0, -13, progress), 1)
  const left = Math.max(amount, 0)
  const right = Math.max(-amount, 0)
  return figure(body, reach('left', left), reach('right', right), leg(right), leg(left))
}

function hipFlexorStretch() {
  const body = core([116, 121], -90, 'side')
  const support = armTo(body.leftShoulder, [132, 115], 1)
  return figure(body, support, support, legTo(body.leftHip, [154, ANKLE], 1, -1),
    legAt(body.rightHip, 102, 182.25, -1))
}

function sideStretch() {
  const body = core([120, standingY + 1], -107, 'front')
  return figure(body, armAt(body.leftShoulder, 100, 90), armAt(body.rightShoulder, -114, -125),
    ...frontFeet(body, [106, ANKLE], [134, ANKLE]))
}

function kneePlank() {
  const knee: Point = [153, ANKLE]
  const angle = -162.5
  const body = core(offset(knee, angle, BONE.thigh), angle, 'side')
  const arm = armAt(body.leftShoulder, 90, 180)
  const leg = legAt(body.leftHip, angle + 180, 0, 1)
  return figure(body, arm, arm, leg, leg)
}

function birdDog(amount: number) {
  const { body, arm, leg } = allFours()
  const reach = (progress: number) => armAt(body.leftShoulder,
    mixAngle(direction(body.leftShoulder, arm.elbow), -1, progress),
    mixAngle(direction(arm.elbow, arm.wrist), -1, progress))
  const extend = (progress: number) => legAt(body.leftHip, mix(90, 180, progress), 180, -1)
  const left = Math.max(amount, 0)
  const right = Math.max(-amount, 0)
  return figure(body, reach(left), reach(right), extend(right), extend(left))
}

function stepJack(amount: number) {
  const step = Math.abs(amount)
  const body = core([120 + 12 * amount, standingY + 3.5 * step], -90, 'front')
  const clearance = 6 * Math.sin(Math.PI * step)
  const left: Point = amount < 0 ? [108 - 31 * step, ANKLE - clearance] : [108, ANKLE]
  const right: Point = amount > 0 ? [132 + 31 * step, ANKLE - clearance] : [132, ANKLE]
  return figure(body, armAt(body.leftShoulder, mix(104, 181, step), mix(100, 186, step)),
    armAt(body.rightShoulder, mix(76, -1, step), mix(80, -6, step)), ...frontFeet(body, left, right))
}

function straightLegRaise(amount: number) {
  const body = lyingBody()
  const arm = floorArm(body.chest)
  const resting = legTo(body.rightHip, [163, ANKLE], 1, -1)
  const groundAngle = Math.asin((ANKLE - body.pelvis[1]) / (BONE.thigh + BONE.shin)) * 180 / Math.PI
  const angle = mix(groundAngle, -24, amount)
  return figure(body, arm, arm, legAt(body.leftHip, angle, angle, 1, -45 * amount), resting)
}

function doorwayStretch() {
  const body = core([121, 87.4], -90, 'front', { headAngle: -105 })
  return figure(body, armAt(body.leftShoulder, 104, 100), armAt(body.rightShoulder, 0, -90),
    legTo(body.leftHip, [103, ANKLE], 1, 1), legTo(body.rightHip, [143, ANKLE], 1, -1))
}

export const exerciseIllustrations: Readonly<Record<string, Illustration | undefined>> = {
  'march-in-place': moving(march, [], 5900, alternate, 0.24),
  'shoulder-rolls-arm-circles': moving(shoulderCircles, [], 8800, [[0, 0], [1, 1]], 0.51),
  'chair-squat': moving(squat, [squatChair]),
  'seated-knee-extension': moving(kneeExtension, [extensionChair], 9200, alternate, 0.24),
  'wall-pushup': moving(wallPushup, [{ kind: 'wall', x: 55 }]),
  'calf-raise': moving(calfRaise, [{ kind: 'wall', x: 161 }], 7200),
  'single-leg-stand': still(singleLegStand),
  'wall-angels': moving(wallAngels, [{ kind: 'back-wall', left: 60, right: 180 }], 6400, lift, 0.22),
  'glute-bridge': moving(gluteBridge, [], 6300),
  'cat-cow': moving(catCow, [], 8000, alternate, 0.24),
  'ankle-dorsiflexion-wall': moving(ankleMobility, [{ kind: 'wall', x: 184 }], 6200),
  'standing-side-leg-raise': moving(sideLegRaise, [{ kind: 'wall', x: 60 }], 6200),
  'dead-bug': moving(deadBug, [], 9000, alternate, 0.24),
  'hip-flexor-stretch': still(hipFlexorStretch),
  'standing-side-stretch': still(sideStretch),
  'knee-plank': still(kneePlank),
  'bird-dog': moving(birdDog, [], 9000, alternate, 0.24),
  'low-impact-step-jack': moving(stepJack, [], 6700, alternate, 0.24),
  'straight-leg-raise': moving(straightLegRaise, [], 6200),
  'doorway-chest-stretch': still(doorwayStretch, [{ kind: 'doorway', x: 159 }]),
}

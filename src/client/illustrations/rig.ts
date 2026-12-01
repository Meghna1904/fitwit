export type Point = readonly [x: number, y: number]
export type Side = 'left' | 'right'
export type View = 'front' | 'side'
export type Arm = { elbow: Point; wrist: Point }
export type Leg = { knee: Point; ankle: Point; heel: Point; toe: Point }

export type Anatomy = {
  head: Point
  neck: Point
  chest: Point
  spine: Point
  pelvis: Point
  leftShoulder: Point
  rightShoulder: Point
  leftElbow: Point
  rightElbow: Point
  leftWrist: Point
  rightWrist: Point
  leftHip: Point
  rightHip: Point
  leftKnee: Point
  rightKnee: Point
  leftAnkle: Point
  rightAnkle: Point
  leftHeel: Point
  rightHeel: Point
  leftToe: Point
  rightToe: Point
}

export type FigurePose = { view: View; joints: Anatomy }
export type Equipment = { kind: 'wall'; x: number }
  | { kind: 'chair'; x: number; seatY: number; width: number; backY: number }
  | { kind: 'back-wall'; left: number; right: number }
  | { kind: 'doorway'; x: number }

export const FLOOR = 158
export const ANKLE = FLOOR - 5
export const HEAD = 10
export const BONE = { torsoHalf: 18, upperArm: 24, forearm: 22, thigh: 34, shin: 33, neck: 8 } as const

export function offset([x, y]: Point, angle: number, length: number): Point {
  const radians = angle * Math.PI / 180
  return [x + Math.cos(radians) * length, y + Math.sin(radians) * length]
}

export function direction([x, y]: Point, [endX, endY]: Point): number {
  return Math.atan2(endY - y, endX - x) * 180 / Math.PI
}

export const mix = (a: number, b: number, amount: number) => a + (b - a) * amount

export function mixAngle(a: number, b: number, amount: number) {
  return a + (((b - a + 540) % 360) - 180) * amount
}

// Intersect two circles to find the middle of a two-bone chain. The chosen branch
// sets the bend direction. Ground or support anchors stay fixed as the root moves.
export function hinge(root: Point, tip: Point, first: number, second: number, bend: -1 | 1): Point {
  const dx = tip[0] - root[0]
  const dy = tip[1] - root[1]
  const length = Math.hypot(dx, dy)
  if (length < Math.abs(first - second) - 0.00001 || length > first + second + 0.00001 || length === 0)
    throw new RangeError(`Unreachable pose anchor ${root} → ${tip} for ${first} + ${second}`)
  const along = (first * first - second * second + length * length) / (2 * length)
  const across = bend * Math.sqrt(Math.max(0, first * first - along * along))
  return [root[0] + (along * dx - across * dy) / length, root[1] + (along * dy + across * dx) / length]
}

export function armTo(root: Point, wrist: Point, bend: -1 | 1): Arm {
  return { elbow: hinge(root, wrist, BONE.upperArm, BONE.forearm, bend), wrist }
}

export function armAt(root: Point, upper: number, lower: number): Arm {
  const elbow = offset(root, upper, BONE.upperArm)
  return { elbow, wrist: offset(elbow, lower, BONE.forearm) }
}

function soleVector(forward: -1 | 1, x: number, tilt: number): Point {
  const radians = tilt * Math.PI / 180
  return [x * forward * Math.cos(radians) - 5 * Math.sin(radians),
    x * forward * Math.sin(radians) + 5 * Math.cos(radians)]
}

function foot(ankle: Point, forward: -1 | 1, tilt: number) {
  const heel = soleVector(forward, -5, tilt)
  const toe = soleVector(forward, 13, tilt)
  return { ankle, heel: [ankle[0] + heel[0], ankle[1] + heel[1]] as Point,
    toe: [ankle[0] + toe[0], ankle[1] + toe[1]] as Point }
}

export function ankleAtToe(toe: Point, forward: -1 | 1, tilt: number): Point {
  const relative = soleVector(forward, 13, tilt)
  return [toe[0] - relative[0], toe[1] - relative[1]]
}

export function legTo(root: Point, ankle: Point, forward: -1 | 1, bend: -1 | 1, tilt = 0): Leg {
  return { knee: hinge(root, ankle, BONE.thigh, BONE.shin, bend), ...foot(ankle, forward, tilt) }
}

export function legAt(root: Point, upper: number, lower: number, forward: -1 | 1, tilt = 0): Leg {
  const knee = offset(root, upper, BONE.thigh)
  return { knee, ...foot(offset(knee, lower, BONE.shin), forward, tilt) }
}

export function core(
  pelvis: Point,
  angle: number,
  view: View,
  options: { upperAngle?: number; headAngle?: number; shoulderLift?: number } = {},
) {
  const upperAngle = options.upperAngle ?? angle
  const spine = offset(pelvis, angle, BONE.torsoHalf)
  const chest = offset(spine, upperAngle, BONE.torsoHalf)
  const neck = offset(chest, options.headAngle ?? upperAngle, BONE.neck)
  const head = offset(neck, options.headAngle ?? upperAngle, HEAD)
  const shoulderPosition: Point = [chest[0], chest[1] - (options.shoulderLift ?? 0)]
  const shoulders = view === 'front' ? 14 : 0
  const hips = view === 'front' ? 10 : 0
  return {
    view, pelvis, spine, chest, neck, head,
    leftShoulder: offset(shoulderPosition, upperAngle - 90, shoulders),
    rightShoulder: offset(shoulderPosition, upperAngle + 90, shoulders),
    leftHip: offset(pelvis, 180, hips), rightHip: offset(pelvis, 0, hips),
  }
}

export function figure(body: ReturnType<typeof core>, left: Arm, right: Arm, leftLeg: Leg, rightLeg: Leg): FigurePose {
  const { view, ...joints } = body
  return {
    view,
    joints: {
      ...joints,
      leftElbow: left.elbow, leftWrist: left.wrist, rightElbow: right.elbow, rightWrist: right.wrist,
      leftKnee: leftLeg.knee, leftAnkle: leftLeg.ankle, leftHeel: leftLeg.heel, leftToe: leftLeg.toe,
      rightKnee: rightLeg.knee, rightAnkle: rightLeg.ankle, rightHeel: rightLeg.heel, rightToe: rightLeg.toe,
    },
  }
}

import { describe, expect, test } from 'bun:test'
import { JOURNEY_DAYS } from '../src/shared/journey'
import { exerciseIllustrations, sampleIllustration } from '../src/client/illustrations/programme'
import { BONE, FLOOR, HEAD, type Anatomy, type Point } from '../src/client/illustrations/rig'

const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1])
const bones: readonly [keyof Anatomy, keyof Anatomy, number][] = [
  ['pelvis', 'spine', BONE.torsoHalf], ['spine', 'chest', BONE.torsoHalf],
  ['chest', 'neck', BONE.neck], ['neck', 'head', HEAD],
  ['leftShoulder', 'leftElbow', BONE.upperArm], ['leftElbow', 'leftWrist', BONE.forearm],
  ['rightShoulder', 'rightElbow', BONE.upperArm], ['rightElbow', 'rightWrist', BONE.forearm],
  ['leftHip', 'leftKnee', BONE.thigh], ['leftKnee', 'leftAnkle', BONE.shin],
  ['rightHip', 'rightKnee', BONE.thigh], ['rightKnee', 'rightAnkle', BONE.shin],
  ['leftHeel', 'leftToe', 18], ['rightHeel', 'rightToe', 18],
]
const positions = Array.from({ length: 101 }, (_, index) => index / 100)
const joints = (id: string, position: number) => sampleIllustration(exerciseIllustrations[id]!, position).joints

describe('beginner exercise illustrations', () => {
  test('the registry covers exactly the movements in the actual programme', () => {
    const exercises = [...new Set(JOURNEY_DAYS.flatMap((day) => day.items.map((item) => item.exerciseId)))].sort()
    expect(Object.keys(exerciseIllustrations).sort()).toEqual(exercises)
    const examples = exercises.map((id) => joints(id, exerciseIllustrations[id]!.motion?.example ?? 0))
    expect(new Set(examples.map((pose) => JSON.stringify(pose))).size).toBe(exercises.length)
  })

  for (const [id, illustration] of Object.entries(exerciseIllustrations)) {
    test(`${id} preserves rig lengths and remains inside the illustration`, () => {
      for (const frame of positions) {
        const pose = joints(id, frame)
        for (const [first, second, length] of bones) {
          expect(distance(pose[first], pose[second]), `${id} ${first}–${second} at ${frame}`).toBeCloseTo(length, 6)
        }
        for (const [x, y] of Object.values(pose)) {
          expect(x).toBeGreaterThan(2)
          expect(x).toBeLessThan(238)
          expect(y).toBeGreaterThan(2)
          expect(y).toBeLessThanOrEqual(FLOOR + 0.2)
        }
        expect(pose.head[1] - HEAD).toBeGreaterThanOrEqual(0)
      }
      if (illustration?.motion) {
        const start = joints(id, 0)
        const end = joints(id, 1)
        for (const name of Object.keys(start) as (keyof Anatomy)[]) expect(distance(start[name], end[name])).toBeLessThan(0.00001)
      } else {
        expect(joints(id, 0)).toEqual(joints(id, 0.5))
      }
    })
  }

  test('supported movements preserve the correct contacts through the whole cycle', () => {
    const fixed: Record<string, (keyof Anatomy)[]> = {
      'chair-squat': ['leftHeel', 'leftToe', 'rightHeel', 'rightToe'],
      'wall-pushup': ['leftWrist', 'rightWrist', 'leftHeel', 'leftToe'],
      'calf-raise': ['leftWrist', 'leftToe', 'rightWrist', 'rightToe'],
      'glute-bridge': ['head', 'leftShoulder', 'leftWrist', 'leftHeel', 'leftToe'],
      'cat-cow': ['leftWrist', 'rightWrist', 'leftKnee', 'rightKnee'],
      'ankle-dorsiflexion-wall': ['leftWrist', 'leftHeel', 'leftToe'],
      'standing-side-leg-raise': ['leftWrist', 'leftHeel', 'leftToe'],
      'seated-knee-extension': ['pelvis', 'leftKnee', 'rightKnee'],
      'straight-leg-raise': ['head', 'rightHeel', 'rightToe'],
    }
    for (const [id, anchors] of Object.entries(fixed)) {
      const start = joints(id, 0)
      for (const frame of positions) {
        const pose = joints(id, frame)
        for (const anchor of anchors) expect(distance(pose[anchor], start[anchor]), `${id} ${anchor}`).toBeLessThan(0.00001)
      }
    }
    for (const id of ['low-impact-step-jack', 'march-in-place', 'seated-knee-extension']) {
      for (const frame of positions) {
        const pose = joints(id, frame)
        expect(Math.max(pose.leftToe[1], pose.rightToe[1]), id).toBeCloseTo(FLOOR, 1)
      }
    }
    const plank = joints('knee-plank', 0)
    expect(plank.leftElbow[1]).toBeCloseTo(plank.leftWrist[1], 6)
    expect(plank.leftElbow[1]).toBeGreaterThan(FLOOR - 3)
    const doorway = joints('doorway-chest-stretch', 0)
    expect(doorway.rightWrist[0]).toBeCloseTo(159, 6)
    expect(doorway.rightElbow[0]).toBeCloseTo(159, 6)
  })

  test('the loaded poses follow the intended movement directions', () => {
    const chairTop = joints('chair-squat', 0)
    const chairBottom = joints('chair-squat', 0.5)
    expect(chairBottom.pelvis[0]).toBeLessThan(chairTop.pelvis[0])
    expect(chairBottom.pelvis[1]).toBeGreaterThan(chairTop.pelvis[1])
    expect(joints('wall-pushup', 0.5).chest[0]).toBeLessThan(joints('wall-pushup', 0).chest[0])
    expect(joints('wall-pushup', 0.5).head[0] - HEAD).toBeGreaterThan(58)
    expect(joints('calf-raise', 0.5).leftHeel[1]).toBeLessThan(FLOOR - 9)
    const bridge = joints('glute-bridge', 0.5)
    expect(distance(bridge.chest, bridge.leftKnee)).toBeCloseTo(2 * BONE.torsoHalf + BONE.thigh, 6)
    const birdDogStart = joints('bird-dog', 0)
    const birdDog = joints('bird-dog', 0.24)
    expect(birdDog.leftWrist[0]).toBeGreaterThan(birdDogStart.leftWrist[0])
    expect(birdDog.rightAnkle[1]).toBeLessThan(birdDogStart.rightAnkle[1])
    expect(distance(birdDog.rightWrist, birdDogStart.rightWrist)).toBeLessThan(0.00001)
    expect(distance(birdDog.leftKnee, birdDogStart.leftKnee)).toBeLessThan(0.00001)
  })
})

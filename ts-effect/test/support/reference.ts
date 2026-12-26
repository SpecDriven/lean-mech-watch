/**
 * The original JavaScript model (../js/model.js), loaded as a reference
 * implementation for differential tests. It is evaluated in its own context,
 * exactly as shipped, with the same Lean constants.
 */
import { existsSync, readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import vm from "node:vm"
import { WATCH_CONST_RAW } from "../../src/generated/lean.ts"

/** Walk up from the working directory to the repository's js/ folder (also works from Stryker's sandbox). */
export const findJs = (file: string): string => {
  let dir = process.cwd()
  for (;;) {
    const candidate = join(dir, "js", file)
    if (existsSync(candidate)) return candidate
    const parent = dirname(dir)
    if (parent === dir) throw new Error(`reference implementation js/${file} not found above ${process.cwd()}`)
    dir = parent
  }
}

export interface RefState {
  b: number
  amp: number
  powered: boolean
  offset: number
  frozenE: number
  nInit: number
  wound: number
  slipH: number
  slipAnim: number
  paused: boolean
}

export interface RefSim {
  readonly s: RefState
  step(dt: number): void
  wind(du: number): number
  stored(): number
  nMax(): number
  advance(dt: number): void
  setHands(targetBeats: number): { ran: number; secondsSynced: boolean; slipH: number }
  pose(): Record<string, any>
}

export interface RefModel {
  readonly [key: string]: any
  newSim(bStart: number, woundTurns: number): RefSim
  poseOf(s: RefState): Record<string, any>
  forkAngle(thetaDeg: number): number
}

const context = vm.createContext({})
vm.runInContext(readFileSync(findJs("model.js"), "utf8"), context)
const api = (context as { WatchModel: { create(K: unknown): RefModel } }).WatchModel

export const createReference = (K: unknown = WATCH_CONST_RAW): RefModel => api.create(K)

/** The reference model for the constants of this watch. */
export const reference: RefModel = createReference()

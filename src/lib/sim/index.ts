import { createHash, randomBytes } from 'node:crypto'
import { simulateFootball } from './sports/football'
import { simulateBasketball } from './sports/basketball'
import { simulateTennis } from './sports/tennis'
import { simulateRally } from './sports/rally'
import { simulateAmericanFootball, simulateHandball, simulateIceHockey, simulateRugby } from './sports/timed'
import { simulateBaseball, simulateCricket } from './sports/batball'
import { simulateCombat, simulateDarts, simulateEsports, simulateSnooker } from './sports/individual'
import type { SimInput, SimOptions, SimResult, Simulator, SportKey } from './types'

export const ENGINE_VERSION = 'viebet-sim-1.0.0'

const SIMULATORS: Record<SportKey, Simulator> = {
  football: simulateFootball,
  basketball: simulateBasketball,
  tennis: simulateTennis,
  volleyball: simulateRally,
  rugby: simulateRugby,
  cricket: simulateCricket,
  baseball: simulateBaseball,
  'ice-hockey': simulateIceHockey,
  handball: simulateHandball,
  'table-tennis': simulateRally,
  badminton: simulateRally,
  boxing: simulateCombat,
  mma: simulateCombat,
  darts: simulateDarts,
  snooker: simulateSnooker,
  'american-football': simulateAmericanFootball,
  esports: simulateEsports,
}

export function simulate(input: SimInput, seed: string, opts?: SimOptions): SimResult {
  return SIMULATORS[input.sport](input, seed, opts)
}

export const sha256 = (value: string) => createHash('sha256').update(value).digest('hex')

export function newSeed() {
  return randomBytes(32).toString('hex')
}

/** Canonical JSON with sorted keys so hashes are stable regardless of property insertion order. */
export function canonical(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value ?? null)
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`
}

/** The commitment binds the engine version, the exact inputs and the full simulated result. */
export function resultHash(engine: string, input: SimInput, result: SimResult) {
  return sha256(canonical({ engine, input, result }))
}

export interface VerificationReport {
  seedMatchesCommitment: boolean
  resultMatchesCommitment: boolean
  recomputedResultHash: string
  committedResultHash: string
  committedSeedHash: string
  recomputedSeedHash: string
}

export function verifyCommitment(params: {
  engine: string
  input: SimInput
  seed: string
  seedHash: string
  resultHash: string
}): VerificationReport {
  const recomputed = simulate(params.input, params.seed)
  const recomputedResultHash = resultHash(params.engine, params.input, recomputed)
  const recomputedSeedHash = sha256(params.seed)
  return {
    seedMatchesCommitment: recomputedSeedHash === params.seedHash,
    resultMatchesCommitment: recomputedResultHash === params.resultHash,
    recomputedResultHash,
    committedResultHash: params.resultHash,
    committedSeedHash: params.seedHash,
    recomputedSeedHash,
  }
}

export type { SimInput, SimResult, SportKey }

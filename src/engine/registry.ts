import type { EngineId, InpaintEngine } from './types'
import { miganEngine } from './migan'
import { classicEngine } from './classic'

export function getEngine(id: EngineId): InpaintEngine {
  return id === 'migan' ? miganEngine : classicEngine
}

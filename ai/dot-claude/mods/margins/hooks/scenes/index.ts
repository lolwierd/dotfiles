// Every scene the margins can show. The first is the fallback when a scene
// throws or draws past the size limit.

import type { Scene } from './contract.js'
import { scene as fireflies } from './fireflies/scene.js'
import { scene as koi } from './koi/scene.js'
import { scene as nest } from './nest/scene.js'
import { scene as puddling } from './puddling/scene.js'

export const SCENES: readonly Scene[] = [koi, fireflies, puddling, nest]

export function sceneById(id: string): Scene | undefined {
  return SCENES.find(scene => scene.id === id)
}

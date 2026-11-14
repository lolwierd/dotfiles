// Koi as a margin scene: a koi pond seen from above, living in the margins.

import type { Scene } from '../contract.js'
import { describe, draw } from './pond.js'

export const scene: Scene = {
  id: 'koi',
  title: 'Koi',
  render: state => {
    const pond = { now: state.now, waiting: state.waiting }

    return { desktop: draw('desktop', pond), mobile: draw('mobile', pond), alt: describe(pond) }
  },
}

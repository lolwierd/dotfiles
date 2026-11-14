// The shape every margin scene shares, so one mod can draw any of them and
// pick one per session. A scene is a pure function of this state: it never
// touches `$`, so it can be rendered and tested on its own.

/** Everything a scene may draw from. Plain data; times are ms since the epoch. */
export type SceneState = {
  /** When the drawing is made. */
  now: number
  /** When this session started. */
  sessionStart: number
  /** A turn is running. */
  working: boolean
  /** A permission prompt or a question is waiting on the person. */
  waiting: boolean
  /** How full the session's context is, 0 to 1. */
  context: number
  /** Turns completed this session. */
  turns: number
  /** When the latest failed tool call happened; 0 for none. */
  failedAt: number
}

/**
 * One scene. `desktop` fills the window with the art living in the left and
 * right margins and bare ground behind the chat; `mobile` is a portrait. Each
 * is a whole `<svg>` of at most 131,072 characters, fully static.
 */
export type Scene = {
  id: string
  title: string
  render: (state: SceneState) => { desktop: string; mobile: string; alt: string }
}

// What this mod keeps in `$.state`: the scene this session shows, and the
// things a scene is drawn from.

export type MarginsSession = {
  /** The id of the scene this session shows. */
  scene: string
  /** When the session started, ms since the epoch. */
  sessionStart: number
  /** A turn is running on the main loop. */
  working: boolean
  /** A permission prompt or a question is waiting on the person. */
  waiting: boolean
  /** Turns completed this session. */
  turns: number
  /** How full the context is, 0 to 1, as of the last turn boundary. */
  context: number
  /** When the latest failed tool call happened, ms since the epoch; 0 for none. */
  failedAt: number
}

declare module 'claude-code' {
  interface PluginState {
    'margins': {
      session: Shaped<MarginsSession>
    }
  }
}

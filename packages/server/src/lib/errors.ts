/**
 * A failure the agent or the web app can act on: its message is shown as is. The message stays in English (agents
 * read it); `code` and `params` let the web app show its own translation instead.
 */
export class UserError extends Error {
  readonly code: string | undefined
  readonly params: Record<string, string | number> | undefined

  constructor(message: string, code?: string, params?: Record<string, string | number>) {
    super(message)
    this.code = code
    this.params = params
  }
}

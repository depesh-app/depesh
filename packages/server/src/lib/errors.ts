/**
 * A failure the agent or the web app can act on: its message is shown as is. `code` lets callers tell failures apart
 * without parsing the message.
 */
export class UserError extends Error {
  readonly code: string | undefined

  constructor(message: string, code?: string) {
    super(message)
    this.code = code
  }
}

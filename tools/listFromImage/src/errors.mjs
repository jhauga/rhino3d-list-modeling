// Exit codes and the one error type the tool throws on purpose.

export const EXIT = Object.freeze({
  // A list was produced.
  ok: 0,
  // The run failed: the AI tool failed, timed out, or answered with something that is not a list.
  failed: 1,
  // The call was wrong: an unknown option, a missing or unsupported file, an unknown AI tool.
  usage: 2,
  // A list was written, but the checker still reports errors in it.
  listHasErrors: 3,
});

/**
 * An error whose message is meant for the person at the terminal. It carries the exit code
 * the process ends with. Anything else that is thrown is a bug and prints its stack.
 */
export class ToolError extends Error {
  /**
   * @param {number} exitCode one of EXIT
   * @param {string} message one or more plain lines
   */
  constructor(exitCode, message) {
    super(message);
    this.name = 'ToolError';
    this.exitCode = exitCode;
  }
}

/** The call was wrong (exit 2). */
export function usageError(message) {
  return new ToolError(EXIT.usage, message);
}

/** The run failed (exit 1). */
export function runError(message) {
  return new ToolError(EXIT.failed, message);
}

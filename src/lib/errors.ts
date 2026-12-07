/** Errors shared across modules so `instanceof` works everywhere. */

export class NotFoundError extends Error {
  constructor(message = 'Not found') {
    super(message);
    this.name = 'NotFoundError';
  }
}

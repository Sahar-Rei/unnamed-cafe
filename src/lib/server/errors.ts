/** An error that is safe to show to the caller. */
export class AppError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

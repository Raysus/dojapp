/** A promise-returning test double with async-function execution/error semantics. */
export function resolveAction<T>(action: () => T): Promise<Awaited<T>> {
  try {
    return Promise.resolve(action());
  } catch (error) {
    return Promise.reject(
      error instanceof Error
        ? error
        : new Error('Test double threw a non-Error value', { cause: error }),
    );
  }
}

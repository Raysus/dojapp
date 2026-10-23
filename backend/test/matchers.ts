/** Typed asymmetric matchers: preserve Jest's runtime checks without leaking any. */
function any(type: StringConstructor): string;
function any(type: NumberConstructor): number;
function any(type: BooleanConstructor): boolean;
function any(type: DateConstructor): Date;
function any<T>(type: new (...args: never[]) => T): T;
function any(type: unknown): unknown {
  const matcher: unknown = expect.any(type);
  return matcher;
}
export const matching = {
  any,
  anything: (): unknown => expect.anything(),
  objectContaining: <T extends object>(value: T): T =>
    expect.objectContaining(value) as T,
  arrayContaining: <T>(value: T[]): T[] => expect.arrayContaining(value) as T[],
  stringMatching: (value: string | RegExp): string =>
    expect.stringMatching(value) as string,
  stringContaining: (value: string): string =>
    expect.stringContaining(value) as string,
};

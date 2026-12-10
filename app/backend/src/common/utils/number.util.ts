export function toSafeInteger(
  value: number | string,
  field: string,
  errorFactory: (msg: string) => Error = (msg) => new Error(msg),
): number {
  const converted = typeof value === 'number' ? value : Number(value);
  if (!Number.isSafeInteger(converted) || converted < 0) {
    throw errorFactory(`${field} must be a non-negative safe integer.`);
  }
  return converted;
}

export function validateSafeInteger(
  value: number,
  field: string,
  errorFactory?: (msg: string) => Error,
): void {
  toSafeInteger(value, field, errorFactory);
}

export function isValidSecret(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value === value.trim() &&
    !/[^\x21-\x7e]/.test(value)
  );
}

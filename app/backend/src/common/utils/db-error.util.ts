export function isUniqueViolation(error: unknown): boolean {
  return (
    !!error &&
    typeof error === 'object' &&
    'code' in error &&
    ((error as { code?: string }).code === '23505' ||
      (error as { code?: string }).code === 'ER_DUP_ENTRY')
  );
}

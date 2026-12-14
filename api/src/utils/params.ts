// Express can type a path parameter as string or string[]. The IDs in our routes are always one string.
export function pathParam(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '');
}


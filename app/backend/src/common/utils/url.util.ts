export interface ValidateEndpointOptions {
  blockLoopback?: boolean;
  errorFactory?: (msg: string) => Error;
}

export function validateEndpoint(
  endpoint: string,
  options?: ValidateEndpointOptions,
): void {
  if (!options?.blockLoopback) {
    return;
  }
  const errorFactory = options.errorFactory ?? ((msg) => new Error(msg));
  const host = new URL(endpoint).hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '::1' ||
    host === '[::1]' ||
    /^127(?:\.\d{1,3}){3}$/.test(host)
  ) {
    throw errorFactory('Loopback storage endpoints are disabled.');
  }
}

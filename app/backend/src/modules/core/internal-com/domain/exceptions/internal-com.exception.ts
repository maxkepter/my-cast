export class InternalComException extends Error {
  readonly code: string;

  constructor(message: string, code = 'INTERNAL_COM_ERROR') {
    super(message);
    this.name = new.target.name;
    this.code = code;
  }
}

export class InternalComConfigurationException extends InternalComException {
  constructor(message = 'Invalid or missing INTERNAL_SERVICE_KEY') {
    super(message, 'INVALID_INTERNAL_SERVICE_KEY');
  }
}

export class InternalOriginMismatchException extends InternalComException {
  constructor(message = 'Target URL origin does not match BACKEND_URL') {
    super(message, 'INTERNAL_ORIGIN_MISMATCH');
  }
}

export class InternalHttpException extends InternalComException {
  readonly status: number;
  readonly data: unknown;
  readonly response: { status: number; data: unknown };

  constructor(message: string, status: number, data: unknown) {
    super(message, 'INTERNAL_HTTP_ERROR');
    this.status = status;
    this.data = data;
    this.response = { status, data };
  }
}

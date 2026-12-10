import axios from "axios";

interface HttpErrorResponseData {
  code?: string;
  message?: string | string[];
  error?: string;
}

interface HttpErrorShape {
  response?: {
    status?: number;
    data?: HttpErrorResponseData;
  };
  code?: string;
  name?: string;
  message?: string;
}

export interface ExtractApiErrorOptions {
  fallback: string;
  nullishFallback?: string;
  statusMessages?: Record<number, string>;
  codeMessages?: Record<string, string>;
  preferStatusForCodes?: number[];
  arrayMode?: "join" | "first";
  includeDataError?: boolean;
  badRequestArrayPrefix?: string;
}

export function getHttpStatusCode(error: unknown): number | undefined {
  if (!error || typeof error !== "object") {
    return undefined;
  }
  const status = (error as HttpErrorShape).response?.status;
  return typeof status === "number" ? status : undefined;
}

export function isCancelledError(error: unknown): boolean {
  if (axios.isCancel(error)) {
    return true;
  }
  const err = error as HttpErrorShape | null | undefined;
  return (
    err?.name === "CanceledError" ||
    err?.name === "AbortError" ||
    err?.code === "ERR_CANCELED"
  );
}

function formatResponseMessage(
  data: HttpErrorResponseData | undefined,
  arrayMode: "join" | "first",
  includeDataError: boolean,
): { text: string | null; fromArray: boolean } {
  const message = data?.message;
  if (Array.isArray(message) && message.length > 0) {
    const joined =
      arrayMode === "first" ? String(message[0] ?? "") : message.join(", ");
    if (joined.trim().length > 0) {
      return { text: joined, fromArray: true };
    }
  }
  if (typeof message === "string" && message.trim().length > 0) {
    return { text: message, fromArray: false };
  }
  if (
    includeDataError &&
    typeof data?.error === "string" &&
    data.error.trim().length > 0
  ) {
    return { text: data.error, fromArray: false };
  }
  return { text: null, fromArray: false };
}

export function extractApiErrorMessage(
  error: unknown,
  options: ExtractApiErrorOptions,
): string {
  if (!error) {
    return options.nullishFallback ?? options.fallback;
  }

  const err = error as HttpErrorShape;
  const status = getHttpStatusCode(error);
  const data = err.response?.data;
  const code = data?.code;

  if (code && options.codeMessages?.[code]) {
    return options.codeMessages[code];
  }

  if (
    status !== undefined &&
    options.preferStatusForCodes?.includes(status) &&
    options.statusMessages?.[status]
  ) {
    return options.statusMessages[status];
  }

  const { text: backendMessage, fromArray } = formatResponseMessage(
    data,
    options.arrayMode ?? "join",
    options.includeDataError ?? false,
  );

  if (backendMessage) {
    if (fromArray && status === 400 && options.badRequestArrayPrefix) {
      return `${options.badRequestArrayPrefix}${backendMessage}`;
    }
    return backendMessage;
  }

  if (status !== undefined && options.statusMessages?.[status]) {
    return options.statusMessages[status];
  }

  if (typeof err.message === "string" && err.message.trim().length > 0) {
    return err.message;
  }

  return options.fallback;
}

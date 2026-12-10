import axios, { AxiosError } from "axios";
import { describe, expect, it } from "vitest";
import {
  extractApiErrorMessage,
  getHttpStatusCode,
  isCancelledError,
} from "./http-error";

describe("http-error utilities", () => {
  describe("getHttpStatusCode", () => {
    it("extracts numeric status code and returns undefined otherwise", () => {
      expect(getHttpStatusCode(null)).toBeUndefined();
      expect(getHttpStatusCode("err")).toBeUndefined();
      expect(getHttpStatusCode({ response: { status: 404 } })).toBe(404);
      expect(getHttpStatusCode({ response: {} })).toBeUndefined();
    });
  });

  describe("isCancelledError", () => {
    it("detects axios cancel, CanceledError, AbortError, and ERR_CANCELED", () => {
      expect(isCancelledError(new axios.CanceledError("aborted"))).toBe(true);
      expect(isCancelledError({ name: "AbortError" })).toBe(true);
      expect(isCancelledError({ code: "ERR_CANCELED" })).toBe(true);
      expect(isCancelledError(new Error("boom"))).toBe(false);
      expect(isCancelledError(null)).toBe(false);
    });
  });

  describe("extractApiErrorMessage", () => {
    it("handles nullish, string message, array join/first, and data.error", () => {
      expect(
        extractApiErrorMessage(null, {
          fallback: "Generic",
          nullishFallback: "Nullish",
        }),
      ).toBe("Nullish");

      expect(
        extractApiErrorMessage(
          { response: { status: 400, data: { message: ["a", "b"] } } },
          { fallback: "Generic" },
        ),
      ).toBe("a, b");

      expect(
        extractApiErrorMessage(
          { response: { status: 400, data: { message: ["first", "second"] } } },
          { fallback: "Generic", arrayMode: "first" },
        ),
      ).toBe("first");

      expect(
        extractApiErrorMessage(
          {
            response: {
              status: 400,
              data: { message: ["field invalid"] },
            },
          },
          { fallback: "Generic", badRequestArrayPrefix: "Invalid: " },
        ),
      ).toBe("Invalid: field invalid");

      expect(
        extractApiErrorMessage(
          new AxiosError("Bad Request", "ERR_BAD_REQUEST", undefined, undefined, {
            status: 400,
            statusText: "Bad Request",
            headers: {},
            config: {} as never,
            data: { error: "Bad Request Detail" },
          }),
          { fallback: "Generic", includeDataError: true },
        ),
      ).toBe("Bad Request Detail");
    });

    it("respects codeMessages, preferStatusForCodes, statusMessages, Error.message, and fallback", () => {
      expect(
        extractApiErrorMessage(
          {
            response: {
              status: 409,
              data: { code: "DUPLICATE_ID", message: "raw" },
            },
          },
          {
            fallback: "Generic",
            codeMessages: { DUPLICATE_ID: "Mapped Code" },
          },
        ),
      ).toBe("Mapped Code");

      expect(
        extractApiErrorMessage(
          { response: { status: 413, data: { message: "Payload Too Large" } } },
          {
            fallback: "Generic",
            statusMessages: { 413: "Too big" },
            preferStatusForCodes: [413],
          },
        ),
      ).toBe("Too big");

      expect(
        extractApiErrorMessage(
          { response: { status: 404, data: {} } },
          { fallback: "Generic", statusMessages: { 404: "Not found" } },
        ),
      ).toBe("Not found");

      expect(
        extractApiErrorMessage(new Error("Network down"), {
          fallback: "Generic",
        }),
      ).toBe("Network down");

      expect(
        extractApiErrorMessage({}, { fallback: "Generic" }),
      ).toBe("Generic");
    });
  });
});

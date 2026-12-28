import { rateLimit, type Options } from "express-rate-limit";
import type { ZodType } from "zod";

/* An error whose message is safe to show to the person using the app. */
export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/* Checks what the browser sent. The first problem is shown to the person. */
export function parse<T>(schema: ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value ?? {});
  if (result.success) return result.data;
  throw new HttpError(400, result.error.issues[0]?.message ?? "Check the form.");
}

export const limiter = (
  limit: number,
  minutes: number,
  options: Partial<Options> = {},
) =>
  rateLimit({
    windowMs: minutes * 60_000,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      message: "Too many attempts. Please wait a few minutes and try again.",
    },
    ...options,
  });

import type { HandleServerError } from "@sveltejs/kit/hooks";

export const handleError: HandleServerError = ({ kind, error }) => ({
  code: "server",
  ...(kind === "unknown" &&
    error instanceof Error && { message: error.message }),
});

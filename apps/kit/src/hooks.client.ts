import type { HandleClientError } from "@sveltejs/kit/hooks";

export const handleError: HandleClientError = ({ kind, error }) => ({
  code: "client",
  ...(kind === "unknown" &&
    error instanceof Error && { message: error.message }),
});

import type { RequestHandler } from "./$types";

const counter = { count: 0 };

export const GET: RequestHandler = () => {
  counter.count += 1;
  return Response.json(counter.count);
};

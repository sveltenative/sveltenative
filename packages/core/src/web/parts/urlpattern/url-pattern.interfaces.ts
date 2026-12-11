export type URLPatternComponent =
  | "protocol"
  | "username"
  | "password"
  | "hostname"
  | "port"
  | "pathname"
  | "search"
  | "hash";

export type URLPatternInit = Partial<
  Record<URLPatternComponent, string | undefined>
> & { baseURL?: string | undefined };

export type URLPatternComponentResult = {
  input: string;
  groups: Record<string, string | undefined>;
};

export type URLPatternResult = {
  inputs: Array<URLPatternInit | string>;
} & Record<URLPatternComponent, URLPatternComponentResult>;

export type URLPatternOptions = { ignoreCase?: boolean };

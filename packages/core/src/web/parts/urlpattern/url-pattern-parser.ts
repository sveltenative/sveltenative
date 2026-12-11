import type { LexToken } from "./path-to-regex-modified.ts";
import type { URLPatternInit } from "./url-pattern.interfaces.ts";
import { lexer, stringToRegexp } from "./path-to-regex-modified.ts";
import {
  DEFAULT_OPTIONS,
  isSpecialScheme,
  protocolEncodeCallback,
} from "./url-utils.ts";

const State = {
  INIT: 0,
  PROTOCOL: 1,
  AUTHORITY: 2,
  USERNAME: 3,
  PASSWORD: 4,
  HOSTNAME: 5,
  PORT: 6,
  PATHNAME: 7,
  SEARCH: 8,
  HASH: 9,
  DONE: 10,
} as const;
type StateValue = (typeof State)[keyof typeof State];

const BEFORE_HOSTNAME = new Set<StateValue>([
  State.PROTOCOL,
  State.AUTHORITY,
  State.USERNAME,
  State.PASSWORD,
]);
const AFTER_HOSTNAME = new Set<StateValue>([
  State.PORT,
  State.PATHNAME,
  State.SEARCH,
  State.HASH,
]);
const BEFORE_PATHNAME = new Set<StateValue>([
  ...BEFORE_HOSTNAME,
  State.HOSTNAME,
  State.PORT,
]);
const BEFORE_SEARCH = new Set<StateValue>([...BEFORE_PATHNAME, State.PATHNAME]);
export class Parser {
  readonly #input: string;
  #tokenList: Array<LexToken> = [];
  readonly #internalResult: URLPatternInit = {};
  #tokenIndex = 0;
  #tokenIncrement = 1;
  #componentStart = 0;
  #state: StateValue = State.INIT;
  #groupDepth = 0;
  #hostnameIPv6BracketDepth = 0;
  #shouldTreatAsStandardURL = false;

  constructor(input: string) {
    this.#input = input;
  }
  #changeState(newState: StateValue, skip: number): void {
    switch (this.#state) {
      case State.INIT: {
        break;
      }
      case State.PROTOCOL: {
        this.#internalResult.protocol = this.#makeComponentString();
        break;
      }
      case State.AUTHORITY: {
        break;
      }
      case State.USERNAME: {
        this.#internalResult.username = this.#makeComponentString();
        break;
      }
      case State.PASSWORD: {
        this.#internalResult.password = this.#makeComponentString();
        break;
      }
      case State.HOSTNAME: {
        this.#internalResult.hostname = this.#makeComponentString();
        break;
      }
      case State.PORT: {
        this.#internalResult.port = this.#makeComponentString();
        break;
      }
      case State.PATHNAME: {
        this.#internalResult.pathname = this.#makeComponentString();
        break;
      }
      case State.SEARCH: {
        this.#internalResult.search = this.#makeComponentString();
        break;
      }
      case State.HASH: {
        this.#internalResult.hash = this.#makeComponentString();
        break;
      }
      case State.DONE: {
        break;
      }
    }
    if (this.#state !== State.INIT && newState !== State.DONE) {
      if (BEFORE_HOSTNAME.has(this.#state) && AFTER_HOSTNAME.has(newState)) {
        this.#internalResult.hostname ??= "";
      }
      if (
        BEFORE_PATHNAME.has(this.#state) &&
        (newState === State.SEARCH || newState === State.HASH)
      ) {
        this.#internalResult.pathname ??= this.#shouldTreatAsStandardURL
          ? "/"
          : "";
      }
      if (BEFORE_SEARCH.has(this.#state) && newState === State.HASH) {
        this.#internalResult.search ??= "";
      }
    }
    this.#changeStateWithoutSettingComponent(newState, skip);
  }
  #changeStateWithoutSettingComponent(
    newState: StateValue,
    skip: number,
  ): void {
    this.#state = newState;
    this.#componentStart = this.#tokenIndex + skip;
    this.#tokenIndex += skip;
    this.#tokenIncrement = 0;
  }
  #rewind(): void {
    this.#tokenIndex = this.#componentStart;
    this.#tokenIncrement = 0;
  }
  #rewindAndSetState(newState: StateValue): void {
    this.#rewind();
    this.#state = newState;
  }
  #safeToken(index: number): LexToken {
    const at = index < 0 ? this.#tokenList.length - index : index;
    return (
      this.#tokenList[at] ??
      this.#tokenList.at(-1) ?? { type: "END", index: 0, value: "" }
    );
  }
  #isNonSpecialPatternChar(index: number, value: string): boolean {
    const token = this.#safeToken(index);
    return (
      token.value === value &&
      ["CHAR", "ESCAPED_CHAR", "INVALID_CHAR"].includes(token.type)
    );
  }
  #isProtocolSuffix(): boolean {
    return this.#isNonSpecialPatternChar(this.#tokenIndex, ":");
  }
  #nextIsAuthoritySlashes(): boolean {
    return (
      this.#isNonSpecialPatternChar(this.#tokenIndex + 1, "/") &&
      this.#isNonSpecialPatternChar(this.#tokenIndex + 2, "/")
    );
  }
  #isIdentityTerminator(): boolean {
    return this.#isNonSpecialPatternChar(this.#tokenIndex, "@");
  }
  #isPasswordPrefix(): boolean {
    return this.#isNonSpecialPatternChar(this.#tokenIndex, ":");
  }
  #isPortPrefix(): boolean {
    return this.#isNonSpecialPatternChar(this.#tokenIndex, ":");
  }
  #isPathnameStart(): boolean {
    return this.#isNonSpecialPatternChar(this.#tokenIndex, "/");
  }
  #isSearchPrefix(): boolean {
    if (this.#isNonSpecialPatternChar(this.#tokenIndex, "?")) {
      return true;
    }
    if (this.#safeToken(this.#tokenIndex).value !== "?") {
      return false;
    }
    const previousToken = this.#safeToken(this.#tokenIndex - 1);
    return (
      previousToken.type !== "NAME" &&
      previousToken.type !== "REGEX" &&
      previousToken.type !== "CLOSE" &&
      previousToken.type !== "ASTERISK"
    );
  }
  #isHashPrefix(): boolean {
    return this.#isNonSpecialPatternChar(this.#tokenIndex, "#");
  }
  #isGroupOpen(): boolean {
    return this.#safeToken(this.#tokenIndex).type === "OPEN";
  }
  #isGroupClose(): boolean {
    return this.#safeToken(this.#tokenIndex).type === "CLOSE";
  }
  #isIPv6Open(): boolean {
    return this.#isNonSpecialPatternChar(this.#tokenIndex, "[");
  }
  #isIPv6Close(): boolean {
    return this.#isNonSpecialPatternChar(this.#tokenIndex, "]");
  }
  #makeComponentString(): string {
    const token = this.#safeToken(this.#tokenIndex);
    const componentCharStart = this.#safeToken(this.#componentStart).index;
    return this.#input.slice(componentCharStart, token.index);
  }
  #computeShouldTreatAsStandardURL(): void {
    const regexp = stringToRegexp(this.#makeComponentString(), undefined, {
      ...DEFAULT_OPTIONS,
      encodePart: protocolEncodeCallback,
    });
    this.#shouldTreatAsStandardURL = isSpecialScheme(regexp);
  }

  get result(): URLPatternInit {
    return this.#internalResult;
  }

  parse(): void {
    this.#tokenList = lexer(this.#input, true);
    for (
      ;
      this.#tokenIndex < this.#tokenList.length;
      this.#tokenIndex += this.#tokenIncrement
    ) {
      this.#tokenIncrement = 1;
      if (this.#safeToken(this.#tokenIndex).type === "END") {
        if (this.#state === State.INIT) {
          this.#rewind();
          if (this.#isHashPrefix()) {
            this.#changeState(State.HASH, 1);
          } else if (this.#isSearchPrefix()) {
            this.#changeState(State.SEARCH, 1);
          } else {
            this.#changeState(State.PATHNAME, 0);
          }
          continue;
        }
        if (this.#state === State.AUTHORITY) {
          this.#rewindAndSetState(State.HOSTNAME);
          continue;
        }
        this.#changeState(State.DONE, 0);
        break;
      }
      if (this.#groupDepth > 0) {
        if (this.#isGroupClose()) {
          this.#groupDepth -= 1;
        } else {
          continue;
        }
      }
      if (this.#isGroupOpen()) {
        this.#groupDepth += 1;
        continue;
      }
      switch (this.#state) {
        case State.INIT: {
          if (this.#isProtocolSuffix()) {
            this.#rewindAndSetState(State.PROTOCOL);
          }
          break;
        }
        case State.PROTOCOL: {
          if (this.#isProtocolSuffix()) {
            this.#computeShouldTreatAsStandardURL();
            let nextState: StateValue = State.PATHNAME;
            let skip = 1;
            if (this.#nextIsAuthoritySlashes()) {
              nextState = State.AUTHORITY;
              skip = 3;
            } else if (this.#shouldTreatAsStandardURL) {
              nextState = State.AUTHORITY;
            }
            this.#changeState(nextState, skip);
          }
          break;
        }
        case State.AUTHORITY: {
          if (this.#isIdentityTerminator()) {
            this.#rewindAndSetState(State.USERNAME);
          } else if (
            this.#isPathnameStart() ||
            this.#isSearchPrefix() ||
            this.#isHashPrefix()
          ) {
            this.#rewindAndSetState(State.HOSTNAME);
          }
          break;
        }
        case State.USERNAME: {
          if (this.#isPasswordPrefix()) {
            this.#changeState(State.PASSWORD, 1);
          } else if (this.#isIdentityTerminator()) {
            this.#changeState(State.HOSTNAME, 1);
          }
          break;
        }
        case State.PASSWORD: {
          if (this.#isIdentityTerminator()) {
            this.#changeState(State.HOSTNAME, 1);
          }
          break;
        }
        case State.HOSTNAME: {
          if (this.#isIPv6Open()) {
            this.#hostnameIPv6BracketDepth += 1;
          } else if (this.#isIPv6Close()) {
            this.#hostnameIPv6BracketDepth -= 1;
          }
          if (this.#isPortPrefix() && this.#hostnameIPv6BracketDepth === 0) {
            this.#changeState(State.PORT, 1);
          } else if (this.#isPathnameStart()) {
            this.#changeState(State.PATHNAME, 0);
          } else if (this.#isSearchPrefix()) {
            this.#changeState(State.SEARCH, 1);
          } else if (this.#isHashPrefix()) {
            this.#changeState(State.HASH, 1);
          }
          break;
        }
        case State.PORT: {
          if (this.#isPathnameStart()) {
            this.#changeState(State.PATHNAME, 0);
          } else if (this.#isSearchPrefix()) {
            this.#changeState(State.SEARCH, 1);
          } else if (this.#isHashPrefix()) {
            this.#changeState(State.HASH, 1);
          }
          break;
        }
        case State.PATHNAME: {
          if (this.#isSearchPrefix()) {
            this.#changeState(State.SEARCH, 1);
          } else if (this.#isHashPrefix()) {
            this.#changeState(State.HASH, 1);
          }
          break;
        }
        case State.SEARCH: {
          if (this.#isHashPrefix()) {
            this.#changeState(State.HASH, 1);
          }
          break;
        }
        case State.HASH: {
          break;
        }
        case State.DONE: {
          break;
        }
      }
    }
    if (
      this.#internalResult.hostname !== undefined &&
      this.#internalResult.port === undefined
    ) {
      this.#internalResult.port = "";
    }
  }
}

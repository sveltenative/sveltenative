import type { Validity, ValidityFlag } from "#validity";
import { idl } from "#web/idl";

const readers = new WeakMap<ValidityState, () => Validity>();

function readerOf(state: ValidityState): () => Validity {
  const read = readers.get(state);
  if (read == null) throw new TypeError("Illegal invocation");
  return read;
}

function isFlagged(state: ValidityState, flag: ValidityFlag): boolean {
  return readerOf(state)().flags.has(flag);
}

export class ValidityState {
  constructor(read: () => Validity) {
    readers.set(this, read);
  }

  get valueMissing(): boolean {
    return isFlagged(this, "valueMissing");
  }

  get typeMismatch(): boolean {
    return isFlagged(this, "typeMismatch");
  }

  get patternMismatch(): boolean {
    return isFlagged(this, "patternMismatch");
  }

  get tooLong(): boolean {
    return isFlagged(this, "tooLong");
  }

  get tooShort(): boolean {
    return isFlagged(this, "tooShort");
  }

  get rangeUnderflow(): boolean {
    return isFlagged(this, "rangeUnderflow");
  }

  get rangeOverflow(): boolean {
    return isFlagged(this, "rangeOverflow");
  }

  get stepMismatch(): boolean {
    return isFlagged(this, "stepMismatch");
  }

  get badInput(): boolean {
    return isFlagged(this, "badInput");
  }

  get customError(): boolean {
    return isFlagged(this, "customError");
  }

  get valid(): boolean {
    return readerOf(this)().flags.size === 0;
  }
}

idl(ValidityState);

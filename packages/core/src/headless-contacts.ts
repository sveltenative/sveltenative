import type { ContactRecord, ContactsRequest } from "./web/contacts.native.ts";

export type HeadlessContact = {
  name?: string;
  email?: Array<string>;
  tel?: Array<string>;
  address?: Array<{
    city?: string;
    country?: string;
    dependentLocality?: string;
    organization?: string;
    phone?: string;
    postalCode?: string;
    recipient?: string;
    region?: string;
    sortingCode?: string;
    addressLine?: Array<string>;
  }>;
  icon?: Array<Blob>;
};

export class HeadlessContacts {
  private finish: ((records: Array<ContactRecord> | null) => void) | null =
    null;

  request: {
    isMultiple: boolean;
    hasNames: boolean;
    hasEmails: boolean;
    hasNumbers: boolean;
    hasAddresses: boolean;
    hasIcons: boolean;
  } | null = null;

  private settle(records: Array<ContactRecord> | null): void {
    const { finish } = this;
    if (finish == null) throw new Error("no contact picker is open");
    this.finish = null;
    this.request = null;
    finish(records);
  }

  get isOpen(): boolean {
    return this.finish != null;
  }

  choose(contacts: Array<HeadlessContact>): void {
    this.settle(
      contacts.map((contact) => ({
        name: contact.name == null ? [] : [contact.name],
        email: contact.email ?? [],
        tel: contact.tel ?? [],
        address: (contact.address ?? []).map((address) => ({
          city: "",
          country: "",
          dependentLocality: "",
          organization: "",
          phone: "",
          postalCode: "",
          recipient: "",
          region: "",
          sortingCode: "",
          addressLine: [],
          ...address,
        })),
        icon: contact.icon ?? [],
      })),
    );
  }

  cancel(): void {
    this.settle([]);
  }

  fail(): void {
    this.settle(null);
  }

  stubs(): Record<string, (...args: Array<never>) => unknown> {
    return {
      select: async (request: ContactsRequest) =>
        new Promise<Array<ContactRecord> | null>((resolve) => {
          this.request = request;
          this.finish = resolve;
        }),
      complete: (records: Array<ContactRecord> | null) => {
        if (this.finish == null) return false;
        this.settle(records ?? []);
        return true;
      },
    };
  }
}

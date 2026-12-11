declare global {
  interface Navigator {
    contacts: { select: (properties: Array<string>) => Promise<unknown> };
  }
}

document.body.addEventListener("click", () => {
  void navigator.contacts.select(["name"]);
});

export {};

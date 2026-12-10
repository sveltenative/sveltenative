importScripts("./helper.js");
self.onmessage = (event) => {
  let error = null;
  try {
    importScripts("./missing.js");
  } catch (caught) {
    error = `${caught.name}: ${caught.message}`;
  }
  self.postMessage({ value: helper(event.data), error });
};

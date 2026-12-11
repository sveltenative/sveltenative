export type EditCase = [command: string, value: string, markup: string];

export function editContent([command, value, markup]: EditCase): unknown {
  const editor = document.createElement("div");
  editor.setAttribute("contenteditable", "");
  document.body.replaceChildren(editor);
  editor.innerHTML = markup;
  const points: Array<[Node, number]> = [];
  const visit = (node: Node): void => {
    for (const child of node.childNodes) {
      if (child.nodeType !== 3) visit(child);
      for (const mark of ["[", "]"]) {
        const text = child as Text;
        const at = child.nodeType === 3 ? text.data.indexOf(mark) : -1;
        if (at === -1) continue;
        text.deleteData(at, 1);
        points.push([text, at]);
      }
    }
  };
  visit(editor);
  const [start, end] = points;
  editor.focus();
  if (start != null && end != null)
    getSelection()?.setBaseAndExtent(start[0], start[1], end[0], end[1]);
  const events: Array<unknown> = [];
  const log = (event: Event): void => {
    const input = event as InputEvent;
    events.push([
      event.type,
      input.inputType,
      input.data,
      event.isTrusted,
      event.cancelable,
    ]);
  };
  document.addEventListener("beforeinput", log);
  document.addEventListener("input", log);
  let isDone = false;
  for (const name of command.split("+"))
    isDone = document.execCommand(name, false, value);
  document.removeEventListener("beforeinput", log);
  document.removeEventListener("input", log);
  const selection = getSelection();
  const range = selection?.rangeCount === 1 ? selection.getRangeAt(0) : null;
  const mark = (node: Node, offset: number, isEnd: boolean): void => {
    if (node.nodeType === 3)
      (node as Text).insertData(offset, isEnd ? "]" : "[");
    else
      node.insertBefore(
        document.createTextNode(isEnd ? "}" : "{"),
        node.childNodes[offset] ?? null,
      );
  };
  if (range != null) {
    mark(range.endContainer, range.endOffset, true);
    mark(range.startContainer, range.startOffset, false);
  }
  return [isDone, editor.getHTML(), events];
}

export function editControl([command, value, markup]: EditCase): unknown {
  const [tag, text] = markup.split(":") as [string, string];
  const control = document.createElement(tag) as HTMLInputElement;
  document.body.replaceChildren(control);
  control.value = text.replace("[", "").replace("]", "");
  control.focus();
  control.setSelectionRange(text.indexOf("["), text.indexOf("]") - 1);
  const events: Array<unknown> = [];
  const log = (event: Event): void => {
    const input = event as InputEvent;
    events.push([event.type, input.inputType, input.data, event.isTrusted]);
  };
  control.addEventListener("beforeinput", log);
  control.addEventListener("input", log);
  const isDone = document.execCommand(command, false, value);
  return [
    isDone,
    control.value,
    control.selectionStart,
    control.selectionEnd,
    events,
  ];
}

export function queryValues([command, value, markup]: EditCase): unknown {
  const editor = document.createElement("div");
  editor.setAttribute("contenteditable", "");
  document.body.replaceChildren(editor);
  editor.innerHTML = markup;
  const points: Array<[Node, number]> = [];
  const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
  for (let text = walker.nextNode(); text != null; text = walker.nextNode())
    for (const mark of ["[", "]"]) {
      const at = (text as Text).data.indexOf(mark);
      if (at === -1) continue;
      (text as Text).deleteData(at, 1);
      points.push([text, at]);
    }
  const [start, end] = points;
  editor.focus();
  if (start != null && end != null)
    getSelection()?.setBaseAndExtent(start[0], start[1], end[0], end[1]);
  for (const name of command.split("+"))
    if (name !== "") document.execCommand(name, false, value);
  return ["foreColor", "backColor", "fontName", "fontSize", "hiliteColor"].map(
    (name) => [name, document.queryCommandValue(name)],
  );
}

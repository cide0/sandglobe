/** A full-height sheet (a native <dialog>) with a title and a Close button. */
export interface Sheet {
  readonly dialog: HTMLDialogElement;
  /** Where the sheet's content goes (it scrolls). */
  readonly body: HTMLElement;
  open(): void;
  close(): void;
}

export function createSheet(id: string, title: string): Sheet {
  const dialog = document.createElement('dialog');
  dialog.className = 'sheet';
  dialog.id = id;
  dialog.setAttribute('aria-labelledby', `${id}-title`);

  const head = document.createElement('header');
  const h = document.createElement('h2');
  h.id = `${id}-title`;
  h.textContent = title;
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'tool close';
  close.textContent = '✕';
  close.setAttribute('aria-label', 'Close');
  close.addEventListener('click', () => dialog.close());
  head.append(h, close);

  const body = document.createElement('div');
  body.className = 'sheet-body';
  dialog.append(head, body);
  // A tap on the dimmed backdrop (outside the sheet's box) closes it.
  dialog.addEventListener('click', (e) => {
    if (e.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    const inside =
      e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    if (!inside) dialog.close();
  });
  document.body.append(dialog);
  return {
    dialog,
    body,
    open: () => {
      if (!dialog.open) dialog.showModal();
    },
    close: () => dialog.close(),
  };
}

/** A small element with text, for building sheets. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  text = '',
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text) e.textContent = text;
  return e;
}

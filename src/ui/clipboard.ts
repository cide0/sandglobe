/**
 * Copies text to the clipboard. The Clipboard API only exists on https (and
 * localhost), so on plain http, such as a phone opening the dev server by its LAN
 * address, this falls back to selecting a hidden text box and copying that.
 * Returns false if neither worked.
 */
export async function copyText(text: string): Promise<boolean> {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Blocked: try the old way.
    }
  }
  const box = document.createElement('textarea');
  box.value = text;
  box.setAttribute('readonly', '');
  box.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;';
  // Inside the open sheet, if there is one: a modal dialog makes the rest of the page inert.
  (document.querySelector('dialog[open]') ?? document.body).append(box);
  box.select();
  box.setSelectionRange(0, text.length);
  let ok: boolean;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  box.remove();
  return ok;
}

/** Offers bytes or text as a file download. */
export function downloadFile(name: string, contents: string, type: string): void {
  const url = URL.createObjectURL(new Blob([contents], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

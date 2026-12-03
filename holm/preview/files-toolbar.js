// Flyfish 3.3.7 exposes a toolbar part, but no filename/close slots. Keep these
// additions inside that bar (and its shadow root), leaving native actions intact.
export function addFilesToolbar(host, filename, { onClose, metadata = '' } = {}) {
  const root = host.shadowRoot || host;
  const toolbar = root.querySelector('[part~="toolbar"]');
  if (!toolbar) throw new Error('File Viewer toolbar is unavailable');

  toolbar.classList.add('fb-file-viewer-toolbar');
  const style = document.createElement('style');
  style.textContent = `
    .file-viewer-web-shell { container-type: inline-size; }
    [part~="toolbar"].fb-file-viewer-toolbar {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
      align-items: center;
      width: 100%;
      overflow: visible;
    }
    .fb-file-viewer-toolbar > .fb-file-viewer-actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: center;
      gap: var(--file-viewer-toolbar-gap);
      min-width: 0;
      max-width: 100%;
    }
    .fb-file-viewer-toolbar .file-viewer-web-toolbar-group {
      justify-content: center;
    }
    .fb-file-viewer-toolbar > .fb-file-viewer-title {
      min-width: 0;
      margin: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      color: var(--file-viewer-text);
      font: 600 14px/1.5 system-ui, sans-serif;
    }
    .fb-file-viewer-toolbar > .fb-file-viewer-close {
      justify-self: end;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 32px;
      width: 32px;
      padding: 0;
      font-size: 24px;
      font-weight: 400;
    }
    .fb-file-viewer-toolbar > .fb-file-viewer-close:focus-visible {
      outline: 2px solid currentColor;
      outline-offset: -2px;
    }
    /* Keep the title/close on a compact first row when all actions no longer
       fit alongside them. Measure the viewer, not the browser viewport. */
    @container (max-width: 1100px) {
      [part~="toolbar"].fb-file-viewer-toolbar {
        grid-template-columns: minmax(0, 1fr) auto;
      }
      .fb-file-viewer-toolbar > .fb-file-viewer-title {
        grid-column: 1;
        grid-row: 1;
      }
      .fb-file-viewer-toolbar > .fb-file-viewer-close {
        grid-column: 2;
        grid-row: 1;
      }
      .fb-file-viewer-toolbar > .fb-file-viewer-actions {
        grid-column: 1 / -1;
        grid-row: 2;
      }
    }
  `;
  root.append(style);

  const title = document.createElement('h3');
  title.className = 'fb-file-viewer-title';
  title.textContent = filename;
  title.title = metadata ? `${filename}\n${metadata}` : filename;
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'fb-file-viewer-close';
  close.textContent = '×';
  close.title = 'Close preview';
  close.setAttribute('aria-label', 'Close preview');
  close.addEventListener('click', () => onClose?.());

  const actions = document.createElement('div');
  actions.className = 'fb-file-viewer-actions';

  // The library replaces toolbar children on zoom, search, theme and load events.
  // Group the original controls (not clones) so their handlers and keyboard
  // semantics survive, with equal space either side on desktop. Observe only
  // the bar, not document content; our own mutations must settle to a no-op.
  const restore = () => {
    const active = root.activeElement || host.ownerDocument.activeElement;
    const focusedControl = active && toolbar.contains(active) ? active : null;
    const selection = focusedControl?.tagName === 'INPUT'
      ? [focusedControl.selectionStart, focusedControl.selectionEnd, focusedControl.selectionDirection] : null;
    const native = Array.from(toolbar.childNodes).filter(node => node !== title && node !== close && node !== actions);
    if (actions.parentNode !== toolbar) {
      actions.replaceChildren(...native);
      toolbar.append(actions);
    } else if (native.length) actions.append(...native);
    if (title.parentNode !== toolbar) toolbar.prepend(title);
    if (close.parentNode !== toolbar) toolbar.append(close);
    // Reparenting a focused search field otherwise drops focus after the
    // library's own focus restoration. Preserve its caret as well as focus.
    if (focusedControl && (root.activeElement || host.ownerDocument.activeElement) !== focusedControl) {
      focusedControl.focus({ preventScroll: true });
      if (selection?.[0] != null) focusedControl.setSelectionRange(...selection);
    }
  };
  restore();
  const observer = new MutationObserver(restore);
  observer.observe(toolbar, { childList: true });
  return () => {
    observer.disconnect();
    actions.replaceWith(...actions.childNodes);
    toolbar.classList.remove('fb-file-viewer-toolbar');
    title.remove();
    close.remove();
    style.remove();
  };
}

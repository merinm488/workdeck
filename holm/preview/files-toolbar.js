// Flyfish 3.3.7 exposes a toolbar part, but no filename/close slots. Keep these
// additions inside that bar (and its shadow root), leaving native actions intact.
export function addFilesToolbar(host, filename, { onClose, metadata = '' } = {}) {
  const root = host.shadowRoot || host;
  const toolbar = root.querySelector('[part~="toolbar"]');
  if (!toolbar) throw new Error('File Viewer toolbar is unavailable');

  const style = document.createElement('style');
  style.textContent = `
    [part~="toolbar"] > .fb-file-viewer-title {
      flex: 1 1 140px;
      min-width: 0;
      margin: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      color: var(--file-viewer-text);
      font: 600 14px/1.5 system-ui, sans-serif;
    }
    [part~="toolbar"] > .fb-file-viewer-close {
      min-width: 32px;
      width: 32px;
      padding: 0;
      font-size: 24px;
      font-weight: 400;
    }
    [part~="toolbar"] > .fb-file-viewer-close:focus-visible {
      outline: 2px solid currentColor;
      outline-offset: -2px;
    }
    @media (max-width: 640px) {
      [part~="toolbar"] > .fb-file-viewer-title {
        order: -2;
        flex-basis: calc(100% - 44px);
      }
      [part~="toolbar"] > .fb-file-viewer-close { order: -1; }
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

  // The library replaces toolbar children on zoom, search, theme and load events.
  // Observe only this bar, not document content; do not duplicate the additions.
  const restore = () => {
    if (title.parentNode !== toolbar) toolbar.prepend(title);
    if (close.parentNode !== toolbar) toolbar.append(close);
  };
  restore();
  const observer = new MutationObserver(restore);
  observer.observe(toolbar, { childList: true });
  return () => {
    observer.disconnect();
    title.remove();
    close.remove();
    style.remove();
  };
}

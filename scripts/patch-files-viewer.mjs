// Keep the vendored spreadsheet renderer readable in Workdeck dark mode.
// Flyfish preserves explicit Excel font colours; legacy XLS commonly declares
// black text even when it has no cell fill. Against the viewer's dark canvas
// that becomes invisible. This narrowly adjusts only colours failing WCAG 4.5
// against their effective dark cell background, retaining light-theme styling.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const replaceRequired = (source, oldText, newText, label) => {
  if (source.includes(newText)) return source;
  if (!source.includes(oldText)) throw new Error(`File Viewer ${label} patch no longer matches the pinned renderer.`);
  return source.replace(oldText, newText);
};

export function applyFilesViewerPatches(root) {
  const file = join(root, 'holm/preview/node_modules/@file-viewer/renderer-spreadsheet/dist/spreadsheet/view.js');
  let source = readFileSync(file, 'utf8');
  source = replaceRequired(source, `export const normalizeCellStyle = (meta) => {
    var _a;
    if (!meta) {
        return undefined;
    }
    const style = meta.style || {};
    const nextStyle = {};`, `const spreadsheetDarkText = '#e5e7eb';
const spreadsheetDarkBody = '#111827';
const readableDarkCellColor = (color, backgroundColor) => {
    const foreground = tinycolor(color);
    const background = tinycolor(backgroundColor || spreadsheetDarkBody);
    return foreground.isValid() && background.isValid() && tinycolor.readability(foreground, background) < 4.5
        ? spreadsheetDarkText
        : color;
};
export const normalizeCellStyle = (meta, darkMode = false) => {
    var _a;
    if (!meta) {
        return undefined;
    }
    const style = meta.style || {};
    const nextStyle = {};`, 'spreadsheet theme helper');
  source = replaceRequired(source, `    if (style.color) {
        nextStyle.color = style.color;
    }
    else if (style.backgroundColor && tinycolor(style.backgroundColor).isDark()) {`, `    if (style.color) {
        nextStyle.color = darkMode ? readableDarkCellColor(style.color, style.backgroundColor) : style.color;
    }
    else if (style.backgroundColor && tinycolor(style.backgroundColor).isDark()) {`, 'spreadsheet cell colour');
  writeFileSync(file, source);
  const runtimeFile = join(root, 'holm/preview/node_modules/@file-viewer/renderer-spreadsheet/dist/spreadsheet.js');
  let runtime = readFileSync(runtimeFile, 'utf8');
  runtime = replaceRequired(runtime, 'const style = normalizeCellStyle(value);', 'const style = normalizeCellStyle(value, darkMode);', 'spreadsheet theme call-site');
  writeFileSync(runtimeFile, runtime);
}

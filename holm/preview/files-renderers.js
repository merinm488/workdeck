import { archiveRenderer } from '@file-viewer/renderer-archive';
import { emailRenderer } from '@file-viewer/renderer-email';
import { wordRenderer } from '@file-viewer/renderer-word';
import { textRenderer } from '@file-viewer/renderer-text';
import { spreadsheetRenderer } from '@file-viewer/renderer-spreadsheet';
import { pdfRenderer } from '@file-viewer/renderer-pdf';
import { pptxRenderer } from '@file-viewer/renderer-pptx';
import { pptRenderer } from '@file-viewer/renderer-ppt';
import { imageRenderer } from '@file-viewer/renderer-image';
import { mediaRenderer } from '@file-viewer/renderer-media';
import { FILES_FORMAT_LIMITS } from './files-config.js';

// Native video containers previously handled by Video.js. Keep the actual type
// (do not relabel their bytes as MP4); browser codec support still determines playback.
const nativeMediaRenderer = {
  ...mediaRenderer,
  definitions: mediaRenderer.definitions.map(definition => definition.id === 'video'
    ? { ...definition, extensions: [...definition.extensions, 'mov', 'avi', 'mkv', 'ogv'] }
    : definition),
};
export const filesRenderers = [
  archiveRenderer, emailRenderer, wordRenderer, textRenderer, spreadsheetRenderer,
  pdfRenderer, pptxRenderer, pptRenderer, imageRenderer, nativeMediaRenderer,
];

// Derive routing from the very same definitions mounted by File Viewer. This
// prevents a second hard-coded whitelist from leaving supported files behind.
export const filesFormats = Object.freeze(Object.fromEntries(filesRenderers.flatMap(renderer =>
  renderer.definitions.flatMap(definition => definition.extensions.map(extension => [extension, definition.id]))
)));
const aliases = { jsonl: 'json', ndjson: 'json', jpeg: 'jpg', text: 'txt' };
const mimeTypes = {
  'application/pdf': 'pdf',
  'application/msword': 'doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.ms-word.document.macroenabled.12': 'docm',
  'application/rtf': 'rtf', 'text/rtf': 'rtf',
  'application/vnd.oasis.opendocument.text': 'odt',
  'application/vnd.oasis.opendocument.presentation': 'odp',
  'application/vnd.ms-excel': 'xls',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.ms-excel.sheet.macroenabled.12': 'xlsm',
  'application/vnd.ms-excel.sheet.binary.macroenabled.12': 'xlsb',
  'application/vnd.oasis.opendocument.spreadsheet': 'ods',
  'application/vnd.ms-powerpoint': 'ppt',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
  'application/json': 'json', 'application/ld+json': 'json',
  'application/x-ndjson': 'json', 'application/json5': 'json5',
  'application/javascript': 'js', 'text/javascript': 'js',
  'application/xml': 'xml', 'text/xml': 'xml', 'text/html': 'html',
  'text/csv': 'csv', 'text/tab-separated-values': 'tsv', 'text/markdown': 'md',
  'application/zip': 'zip', 'application/x-zip-compressed': 'zip',
  'application/x-7z-compressed': '7z', 'application/vnd.rar': 'rar',
  'application/x-tar': 'tar', 'application/gzip': 'gz',
  'message/rfc822': 'eml', 'application/vnd.ms-outlook': 'msg',
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/bmp': 'bmp',
  'image/tiff': 'tiff', 'image/svg+xml': 'svg', 'image/webp': 'webp', 'image/avif': 'avif',
  'image/x-icon': 'ico', 'image/heic': 'heic', 'image/heif': 'heif', 'image/jxl': 'jxl',
  'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov',
  'video/x-msvideo': 'avi', 'video/x-matroska': 'mkv', 'video/ogg': 'ogv',
  'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/wav': 'wav', 'audio/x-wav': 'wav',
  'audio/ogg': 'ogg', 'audio/opus': 'opus', 'audio/flac': 'flac',
  'audio/mp4': 'm4a', 'audio/aac': 'aac', 'audio/webm': 'weba',
  'audio/midi': 'mid', 'application/vnd.apple.mpegurl': 'm3u8',
};
export function resolveFilesFormat(file) {
  const extension = /\.([a-z0-9]+)$/i.exec(file.name || '')?.[1].toLowerCase() || '';
  const mime = (file.type || file.mime || '').split(';')[0].trim().toLowerCase();
  const type = aliases[extension] || (filesFormats[extension] ? extension : '') ||
    mimeTypes[mime] || (mime.startsWith('text/') ? 'txt' : '');
  if (FILES_FORMAT_LIMITS[type]) return { type, reason: FILES_FORMAT_LIMITS[type] };
  if (filesFormats[type]) return { type, renderer: filesFormats[type] };
  return { type: extension, reason: 'No inline preview is available for this format. Download the original file to open it.' };
}

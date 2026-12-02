export const MAX_FILE_BYTES = 25 * 1024 * 1024;
export const EXTENSIONS = new Set(['zip', 'eml', 'msg', 'doc', 'docx', 'odt', 'txt', 'md']);

export function validateFile(file) {
  if (!file || typeof file.name !== 'string') return 'Choose a file from your device.';
  const extension = file.name.split('.').pop().toLowerCase();
  if (!EXTENSIONS.has(extension)) return 'This beta opens ZIP, EML, MSG, DOC, DOCX, ODT, TXT and MD files. For PDFs, spreadsheets and slides, use the Files app.';
  if (!file.size) return 'This file is empty. Please choose a file with some content.';
  if (file.size > MAX_FILE_BYTES) return 'This file is too large for the beta. Choose a file smaller than 25 MB.';
  return null;
}

export function formatSize(size) {
  return size < 1024 * 1024 ? `${Math.max(1, Math.round(size / 1024))} KB` : `${(size / 1024 / 1024).toFixed(1)} MB`;
}

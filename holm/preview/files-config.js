// One renderer selection shared by the Files build and runtime registry.
// The separate local-only Preview beta deliberately keeps its smaller selection.
export const FILES_RENDERER_IDS = [
  'word', 'archive', 'email', 'text', 'spreadsheet', 'pdf',
  'presentation-openxml', 'presentation-binary', 'image', 'media',
];

// These need optional engines or external/sibling resources that Files does not
// provide. Never silently route them through the old preview implementations.
export const FILES_FORMAT_LIMITS = {
  mid: 'MIDI preview requires an additional engine. Download this file to open it in a MIDI player.',
  midi: 'MIDI preview requires an additional engine. Download this file to open it in a MIDI player.',
  m3u8: 'Streaming playlists need external or sibling media files. Download this playlist to open it in a media player.',
  jxl: 'JPEG XL requires an additional decoder. Download this image to view it.',
  heic: 'HEIC decoding requires a worker that is not supported by this deployment. Download this image to view it.',
  heif: 'HEIF decoding requires a worker that is not supported by this deployment. Download this image to view it.',
};

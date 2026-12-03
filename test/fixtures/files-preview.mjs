// Fictional, in-memory browser fixtures. Never copied into a release.
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import path from 'node:path';

export async function filesPreviewFixtures() {
  const XLSX = runInNewContext(await readFile(new URL('../../holm/sheets/vendor-xlsx.js', import.meta.url), 'utf8') + ';XLSX;', { TextDecoder, TextEncoder, Buffer });
  const workbook = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([['Format audit', 'Amount'], ['First row', 42], ['Second row', 17]]);
  sheet.B4 = {t:'n',v:59,f:'SUM(B2:B3)'};
  sheet.A2 = {t:'s',v:'Legacy black font',s:{font:{color:{rgb:'000000'}}}};
  sheet.A3 = {t:'s',v:'Legacy red font',s:{font:{color:{rgb:'CC0000'}}}};
  sheet['!ref'] = 'A1:B4';
  XLSX.utils.book_append_sheet(workbook,sheet,'First sheet');
  XLSX.utils.book_append_sheet(workbook,XLSX.utils.aoa_to_sheet([['Second sheet content'],['Format audit two']]),'Second sheet');
  const fixtures = [];
  const add = (name, bytes, family, text = '', mime = 'application/octet-stream') => {
    fixtures.push({id:'audit_' + fixtures.length + '_abcdef',name,bytes:Buffer.from(bytes),family,text,mime,size:bytes.length,tags:[],updatedAt:'2026-12-02T00:00:00.000Z'});
  };
  for (const ext of ['xlsx','xls','xlsb','xlsm','ods','fods','csv','dbf']) {
    const bytes = XLSX.write(workbook,{bookType:ext,type:'buffer'});
    add('Budget.'+ext,bytes,'sheet','Format audit');
  }
  add('Budget.tsv',Buffer.from('Format audit\tAmount\nFirst row\t42'),'sheet','Format audit','text/tab-separated-values');
  const xlsx = fixtures[0].bytes;
  add('BUDGET.XLSX',xlsx,'sheet','Format audit');
  add('Budget without extension',xlsx,'sheet','Format audit','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');

  for (const ext of ['js','ts','css','py','xml','sh','yml','yaml','java','c','cpp','rb','go','rs','log','jsonl','ndjson','toml','ini','sql','tsx']) {
    add('source.'+ext,Buffer.from(ext === 'jsonl' || ext === 'ndjson' ? '{"title":"Format audit"}\n{"count":42}' : 'Format audit\nsource preview'), 'code','Format audit');
  }
  add('page.html',Buffer.from('<h1>Safe HTML audit</h1><img src="https://tracking.example.invalid/pixel"><script>parent.document.body.dataset.compromised="yes"</script>'), 'html','Safe HTML audit');
  // RTF needs the upstream optional RTF capability; exercise the installed
  // Word containers here and leave unsupported capability packages explicit.
  // add('notes.rtf',Buffer.from('{\\rtf1\\ansi Format audit RTF document.}'),'word','Format audit');
  add('drawing.svg',Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80"><rect width="120" height="80" fill="#0d9488"/></svg>'),'image','', 'image/svg+xml');
  add('pixel.png',Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a7S8AAAAASUVORK5CYII=','base64'),'image','', 'image/png');
  add('pixel.gif',Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7','base64'),'image','', 'image/gif');
  const wav = Buffer.alloc(44+8000*2);
  wav.write('RIFF'); wav.writeUInt32LE(wav.length-8,4); wav.write('WAVEfmt ',8);
  wav.writeUInt32LE(16,16); wav.writeUInt16LE(1,20); wav.writeUInt16LE(1,22);
  wav.writeUInt32LE(8000,24); wav.writeUInt32LE(16000,28); wav.writeUInt16LE(2,32); wav.writeUInt16LE(16,34);
  wav.write('data',36); wav.writeUInt32LE(wav.length-44,40);
  add('tone.wav',wav,'audio','', 'audio/wav');

  // A valid multi-page PDF exercises actual scrolling and page navigation.
  const text = 'BT /F1 18 Tf 40 200 Td (Format audit PDF) Tj ET';
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R 4 0 R 5 0 R] /Count 3 >>',
    ...Array(3).fill('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 300] /Resources << /Font << /F1 6 0 R >> >> /Contents 7 0 R >>'),
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',`<< /Length ${text.length} >>\nstream\n${text}\nendstream`];
  let pdf = '%PDF-1.4\n'; const offsets = [0];
  objects.forEach((object,i) => { offsets.push(Buffer.byteLength(pdf)); pdf += `${i+1} 0 obj\n${object}\nendobj\n`; });
  const xref = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.slice(1).map(n => String(n).padStart(10,'0')+' 00000 n \n').join('')}trailer\n<< /Root 1 0 R /Size ${objects.length + 1} >>\nstartxref\n${xref}\n%%EOF\n`;
  add('report.pdf',Buffer.from(pdf),'pdf','Format audit PDF','application/pdf');

  if (process.env.FILES_VIEWER_EXTRA_FIXTURES) {
    for (const [name, family] of [['test.doc','word'],['sample.msg','email'],['office-demo.ppt','slides'],['sample-presentation.pptx','slides'],['video.mp4','video']]) {
      add(name,await readFile(path.join(process.env.FILES_VIEWER_EXTRA_FIXTURES,name)),family);
    }
  }
  for (const [name,mime] of [['unknown.bin','application/octet-stream'],['drawing.dwg','application/octet-stream'],['playlist.m3u8','application/vnd.apple.mpegurl']]) {
    add(name,Buffer.from('unsupported sample'),'fallback','',mime);
  }
  // Damaged spreadsheets are handled by File Viewer's in-surface error state;
  // they are not a separate legacy renderer or a fallback route.
  return fixtures;
}

// Makes the teachers' slides as PDFs from docs/slides (a copy of the online deck): one to project, and one on A4 pages with the teacher's
// notes under each slide. Needs Chrome (set CHROME to say where it is) and, for the typefaces, an internet connection.
//   npm run docs:slides
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const docs = fileURLToPath(new URL('../docs/', import.meta.url));
const source = join(docs, 'slides');
const chrome = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const deck = JSON.parse(readFileSync(join(source, 'deck.json'), 'utf8'));
const slides = deck.order.map((id) => readFileSync(join(source, 'slides', `${id}.html`), 'utf8'));
const fonts = Object.values(deck.faces).map((f) => `<link rel="stylesheet" href="${f.href}">`).join('');
const css = `* { margin: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact } body { font: 32px/1.2 sans-serif }
section { width: 1920px; height: 1080px; overflow: hidden; box-sizing: border-box; position: relative }
aside { display: none } h1, h2, h3, p, li, td, th { overflow-wrap: break-word; text-wrap: pretty }
table { width: 100%; border-collapse: separate; border-spacing: 0; border: solid #0003; border-width: 2px 0 0 2px }
th, td { padding: .35em .6em; text-align: left; border: solid #0003; border-width: 0 2px 2px 0 }
${readFileSync(join(source, 'deck.css'), 'utf8')}`;

const page = (style, body) => `<!doctype html><html lang="fr"><meta charset="utf-8"><title>${deck.title}</title><base href="${pathToFileURL(`${source}/`).href}">${fonts}<style>${css}\n${style}</style>${body}</html>`;

const projected = page('@page { size: 1920px 1080px; margin: 0 } section { break-after: page }', slides.join(''));

// (the notes are plain text, with **bold** and lines that begin with "- ")
const notes = (slide) => (slide.match(/<aside>([\s\S]*?)<\/aside>/)?.[1] ?? '').trim().replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
const handout = page(
  `@page { size: A4; margin: 14mm } .sheet { break-after: page } .frame { zoom: .357; border: 3px solid #ccc; width: 1920px }
   .notes { white-space: pre-wrap; font: 11.5pt/1.5 'Nunito Sans', Arial, sans-serif; color: #182033; margin-top: 8mm }
   .number { font: 9pt 'Nunito Sans', Arial, sans-serif; color: #666; margin-bottom: 3mm }`,
  slides.map((slide, i) => `<div class="sheet"><div class="number">${deck.title} · diapositive ${i + 1} sur ${slides.length}</div><div class="frame">${slide}</div><div class="notes">${notes(slide)}</div></div>`).join(''),
);

const work = mkdtempSync(join(tmpdir(), 'slides-'));
try {
  for (const [name, html] of [['diapositives-enseignants', projected], ['diapositives-enseignants-notes', handout]]) {
    const file = join(work, `${name}.html`);
    writeFileSync(file, html);
    execFileSync(chrome, ['--headless=new', '--disable-gpu', `--user-data-dir=${join(work, 'profile')}`, '--allow-file-access-from-files', '--no-pdf-header-footer',
      '--virtual-time-budget=10000', `--print-to-pdf=${join(docs, `${name}.pdf`)}`, pathToFileURL(file).href], { stdio: 'ignore' });
    console.log(`docs/${name}.pdf`);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}

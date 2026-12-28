// Makes the teachers' slides as a PowerPoint file that can be edited (docs/diapositives-enseignants.pptx), with the teacher's notes, from
// docs/slides (a copy of the online deck). Chrome lays each slide out and says where every text, box, picture and table is; scripts/pptx.mjs
// writes them as real PowerPoint objects. Needs Chrome (set CHROME to say where it is).
//   npm run docs:slides
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, basename, extname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { pptx } from './pptx.mjs';

const docs = fileURLToPath(new URL('../docs/', import.meta.url));
const source = join(docs, 'slides');
const chrome = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const work = mkdtempSync(join(tmpdir(), 'slides-'));
const run = (args, file) => execFileSync(chrome, ['--headless=new', '--disable-gpu', `--user-data-dir=${join(work, 'profile')}`, '--allow-file-access-from-files',
  '--hide-scrollbars', '--virtual-time-budget=8000', ...args, pathToFileURL(file).href], { stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64e6 }).toString();

// ---- in the page: what is where ---------------------------------------------------------------------------------------------
function measure() {
  const hex = (c) => { const m = c.match(/[\d.]+/g); return !m || (m[3] !== undefined && +m[3] === 0) ? null : m.slice(0, 3).map((v) => Math.round(+v).toString(16).padStart(2, '0')).join('').toUpperCase(); };
  const lineHeight = (cs) => parseFloat(cs.lineHeight) || 1.2 * parseFloat(cs.fontSize);
  // the lines of an element (a <br> starts a new one), each made of runs that look alike
  const lines = (el) => {
    const out = [[]];
    const walk = (node) => {
      if (node.nodeType === 3) {
        const text = node.textContent.replace(/[ \t\r\n]+/g, ' ');
        if (!text) return;
        const cs = getComputedStyle(node.parentElement);
        const font = cs.fontFamily.split(',')[0].replace(/["']/g, '');
        out.at(-1).push({ text, size: parseFloat(cs.fontSize), bold: +cs.fontWeight >= 600, italic: cs.fontStyle === 'italic', color: hex(cs.color), font });
      } else if (node.nodeName === 'BR') out.push([]);
      else node.childNodes.forEach(walk);
    };
    el.childNodes.forEach(walk);
    for (const l of out) if (l.length) { l[0].text = l[0].text.replace(/^ /, ''); l.at(-1).text = l.at(-1).text.replace(/ $/, ''); }
    return out.map((l) => l.filter((r) => r.text)).filter((l) => l.length).map((runs) => ({ runs, lineHeight: lineHeight(getComputedStyle(el)) }));
  };
  // the handwritten notes: the hand used here is wider than the one of the online deck, so it is written smaller
  for (const el of document.querySelectorAll('.hand')) el.style.fontSize = `${Math.round(parseFloat(getComputedStyle(el).fontSize) * 0.72)}px`;
  return [...document.querySelectorAll('section')].map((section, index) => {
    const origin = section.getBoundingClientRect();
    const box = (el) => { const r = el.getBoundingClientRect(); return { x: r.left - origin.left, y: r.top - origin.top, w: r.width, h: r.height }; };
    const visit = (el) => {
      const cs = getComputedStyle(el), r = box(el), tag = el.tagName;
      if (cs.display === 'none' || tag === 'ASIDE') return [];
      if (tag === 'TABLE') {
        const rows = [...el.rows].map((row) => ({ h: box(row).h, cells: [...row.cells].map((c) => ({ paragraphs: lines(c), align: getComputedStyle(c).textAlign, fill: hex(getComputedStyle(c).backgroundColor) })) }));
        return [{ type: 'table', ...r, cols: [...el.rows[0].cells].map((c) => box(c).w), rows }];
      }
      if (tag === 'IMG') {                                                       // (object-fit: contain)
        const k = Math.min(r.w / el.naturalWidth, r.h / el.naturalHeight), w = el.naturalWidth * k, h = el.naturalHeight * k;
        return [{ type: 'picture', x: r.x + (r.w - w) / 2, y: r.y + (r.h - h) / 2, w, h, src: el.getAttribute('src'), alt: el.alt }];
      }
      if (tag === 'OL' || tag === 'UL') {
        const paragraphs = [...el.children].flatMap((li) => lines(li).map((p, i) => ({ ...p, number: i === 0 })));
        const pad = parseFloat(cs.paddingLeft);
        return [{ type: 'text', x: r.x + pad - 48, y: r.y, w: r.w - pad + 48, h: r.h, text: { paragraphs } }];
      }
      const fill = hex(cs.backgroundColor);
      const radius = parseFloat(cs.borderTopLeftRadius) || 0;
      const [pt, pr, pb, pl] = ['Top', 'Right', 'Bottom', 'Left'].map((s) => parseFloat(cs[`padding${s}`]) || 0);
      if (/^(P|H1|H2|H3)$/.test(tag)) {
        const paragraphs = lines(el);
        if (!paragraphs.length && !fill) return [];
        const one = r.h - pt - pb < 1.6 * lineHeight(cs);
        // a label in its own shape (a tag, a small word box): centred, so that a wider typeface does not spill to one side
        if (fill) {
          // a small label: its words are inside its shape, centred so that a wider typeface does not spill to one side
          if (one && (r.w < 700 || radius >= r.h / 2 - 1)) return [{ type: 'shape', ...r, fill, radius, text: { paragraphs, align: pl ? 'center' : cs.textAlign, anchor: 'ctr', insets: [4, 0, 4, 0], wrap: false } }];
          // a wide band: a rectangle and a text box of its own, grouped (the width of the box is what makes the lines break, in every program)
          return [{ type: 'group', ...r, items: [{ type: 'shape', ...r, fill, radius }, { type: 'text', x: r.x + pl, y: r.y + pt, w: r.w - pl - pr - 16, h: r.h - pt - pb, text: { paragraphs, align: cs.textAlign } }] }];
        }
        const slack = one ? Math.max(24, 0.08 * r.w) : 0.02 * r.w, centred = cs.textAlign === 'center';
        return [{ type: 'text', x: r.x + pl - (centred ? slack / 2 : 0), y: r.y + pt, w: r.w - pl - pr + slack, h: r.h - pt - pb, text: { paragraphs, align: cs.textAlign } }];
      }
      const children = [...el.children].flatMap(visit);
      const edge = cs.borderTopStyle === 'solid' ? parseFloat(cs.borderTopWidth) || 0 : 0;
      const shapes = [];
      if (el !== section && edge) shapes.push({ type: 'shape', ...r, fill: hex(cs.borderTopColor), radius }, { type: 'shape', x: r.x, y: r.y + edge, w: r.w, h: r.h - edge, fill: fill ?? 'FFFFFF', radius });
      else if (el !== section && fill) shapes.push({ type: 'shape', ...r, fill, radius });
      return shapes.length && children.length ? [{ type: 'group', ...r, items: [...shapes, ...children] }] : [...shapes, ...children];
    };
    // the slide's number (deck.css writes it with section::after): the script cannot read such a text, only its style
    const after = getComputedStyle(section, '::after'), numbered = after.content.includes('counter(');
    const number = numbered ? [{ type: 'number', number: index + 1, x: 1920 - parseFloat(after.right) - 96, y: 1080 - parseFloat(after.bottom) - lineHeight(after), w: 96, h: lineHeight(after), size: parseFloat(after.fontSize), color: hex(after.color) }] : [];
    return { background: hex(getComputedStyle(section).backgroundColor), items: [...[...section.children].flatMap(visit), ...number], notes: section.querySelector('aside')?.textContent.trim() ?? '' };
  });
}

try {
  const deck = JSON.parse(readFileSync(join(source, 'deck.json'), 'utf8'));
  const css = `* { margin: 0 } body { font: 32px/1.2 Arial } section { width: 1920px; height: 1080px; overflow: hidden; box-sizing: border-box; position: relative }
aside { display: none } h1, h2, h3, p, li, td, th { overflow-wrap: break-word }
table { width: 100%; border-collapse: collapse } th, td { padding: .35em .6em; text-align: left; border: 2px solid #0003 }
${readFileSync(join(source, 'deck.css'), 'utf8')}
body, body * { font-family: Arial !important }
.hand, .hand * { font-family: 'Comic Sans MS' !important } .code { font-family: 'Courier New' !important }`;   // (laid out with the typefaces of the PowerPoint file, all on Mac and Windows)
  const page = join(work, 'deck.html');
  writeFileSync(page, `<!doctype html><meta charset="utf-8"><base href="${pathToFileURL(`${source}/`).href}"><style>${css}</style>${deck.order.map((id) => readFileSync(join(source, 'slides', `${id}.html`), 'utf8')).join('')}
<script>addEventListener('load', () => { const out = document.createElement('pre'); out.id = 'measured'; out.textContent = encodeURIComponent(JSON.stringify((${measure})())); document.body.append(out); });</script>`);
  const slides = JSON.parse(decodeURIComponent(run(['--window-size=1920,1080', '--dump-dom'], page).match(/<pre id="measured">([^<]*)/)[1]));

  // the pictures, as PNG or JPEG (PowerPoint does not take the QR code's SVG as it is)
  const images = new Map();
  const image = (src) => {
    if (!images.has(src)) {
      let file = join(source, src);
      if (extname(src) === '.svg') {
        const shot = join(work, `${basename(src, '.svg')}.png`), holder = join(work, 'picture.html');
        // (drawn in its own shape, 1000 pixels on the long side, with nothing behind it)
        const [, , vw, vh] = readFileSync(file, 'utf8').match(/viewBox="([^"]+)"/)[1].split(/[ ,]+/).map(Number);
        const [w, h] = [vw, vh].map((v) => Math.round((1000 * v) / Math.max(vw, vh)));
        writeFileSync(holder, `<!doctype html><body style="margin:0"><img src="${pathToFileURL(file).href}" style="width:${w}px;height:${h}px;display:block">`);
        run([`--window-size=${w},${h}`, '--default-background-color=00000000', `--screenshot=${shot}`], holder);
        file = shot;
      }
      images.set(src, { name: basename(file), data: readFileSync(file) });
    }
    return images.get(src);
  };
  const withImages = (items) => items.map((i) => (i.type === 'picture' ? { ...i, image: image(i.src) } : i.type === 'group' ? { ...i, items: withImages(i.items) } : i));

  const out = join(docs, 'diapositives-enseignants.pptx');
  writeFileSync(out, pptx({ title: deck.title, slides: slides.map((s) => ({ ...s, items: withImages(s.items) })) }));
  console.log(`docs/diapositives-enseignants.pptx (${slides.length} slides)`);
} finally {
  rmSync(work, { recursive: true, force: true });
}

// Writes a .pptx (PowerPoint, Keynote, LibreOffice Impress and Google Slides open and edit it) from a plain description of the slides:
// text boxes, rectangles, groups, pictures, native tables, lists and speaker's notes. No library: a .pptx is a zip of XML files.
// Positions and sizes are given in pixels of a 1920 x 1080 slide.
import { crc32, deflateRawSync } from 'node:zlib';

const EMU = 6350;                                                  // per pixel: 1920 px = 13.33 in
const emu = (px) => Math.round(px * EMU);
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const FONT = 'Arial';                                              // on every computer, so the text does not move when the file is opened (a run may name another: r.font)

function zip(files) {
  const parts = [], central = [];
  let offset = 0;
  for (const [name, content] of files) {
    const data = Buffer.from(content), packed = deflateRawSync(data), label = Buffer.from(name), sum = crc32(data);
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(0x0800, 6); head.writeUInt16LE(8, 8); head.writeUInt32LE(0x00210000, 10);
    head.writeUInt32LE(sum, 14); head.writeUInt32LE(packed.length, 18); head.writeUInt32LE(data.length, 22); head.writeUInt16LE(label.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt16LE(20, 4); entry.writeUInt16LE(20, 6); entry.writeUInt16LE(0x0800, 8); entry.writeUInt16LE(8, 10); entry.writeUInt32LE(0x00210000, 12);
    entry.writeUInt32LE(sum, 16); entry.writeUInt32LE(packed.length, 20); entry.writeUInt32LE(data.length, 24); entry.writeUInt16LE(label.length, 28); entry.writeUInt32LE(offset, 42);
    parts.push(head, label, packed); central.push(entry, label);
    offset += head.length + label.length + packed.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, directory, end]);
}

const xml = (body) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${body}`;
const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const CT = 'application/vnd.openxmlformats-officedocument';
const rels = (list) => xml(`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.map(([id, type, target]) => `<Relationship Id="${id}" Type="${type.startsWith('http') ? type : `${REL}/${type}`}" Target="${target}"/>`).join('')}</Relationships>`);

// ---- text ---------------------------------------------------------------------------------------------------------------
const solid = (color) => `<a:solidFill><a:srgbClr val="${color}"/></a:solidFill>`;
const run = (r) => `<a:r><a:rPr lang="fr-CH" sz="${Math.max(100, Math.round(r.size * 50))}" b="${r.bold ? 1 : 0}" i="${r.italic ? 1 : 0}" kern="1200" dirty="0">${solid(r.color ?? '182033')}<a:latin typeface="${r.font ?? FONT}"/><a:cs typeface="${r.font ?? FONT}"/></a:rPr><a:t>${esc(r.text)}</a:t></a:r>`;
function paragraph(p, align) {
  const spacing = p.lineHeight ? `<a:lnSpc><a:spcPts val="${Math.round(p.lineHeight * 50)}"/></a:lnSpc>` : '';
  const list = p.number ? `<a:buFont typeface="+mj-lt"/><a:buAutoNum type="arabicPeriod"/>` : '<a:buNone/>';
  const indent = p.number ? ` marL="${emu(48)}" indent="${-emu(48)}"` : ' marL="0" indent="0"';
  return `<a:p><a:pPr algn="${align === 'center' ? 'ctr' : 'l'}"${indent}>${spacing}${list}</a:pPr>${p.runs.map(run).join('')}</a:p>`;
}
const body = (text, tag = 'p:txBody') => {
  const [l, t, r, b] = (text.insets ?? [0, 0, 0, 0]).map(emu);
  return `<${tag}><a:bodyPr wrap="${text.wrap === false ? 'none' : 'square'}" lIns="${l}" tIns="${t}" rIns="${r}" bIns="${b}" anchor="${text.anchor ?? 't'}"><a:noAutofit/></a:bodyPr><a:lstStyle/>${text.paragraphs.map((p) => paragraph(p, text.align)).join('')}</${tag}>`;
};

// ---- the things on a slide ------------------------------------------------------------------------------------------------
const xfrm = (o, tag = 'a:xfrm') => `<${tag}><a:off x="${emu(o.x)}" y="${emu(o.y)}"/><a:ext cx="${emu(o.w)}" cy="${emu(o.h)}"/></${tag}>`;

function element(item, next, pictures) {
  const id = next();
  if (item.type === 'group') {
    const same = `<a:off x="${emu(item.x)}" y="${emu(item.y)}"/><a:ext cx="${emu(item.w)}" cy="${emu(item.h)}"/>`;
    return `<p:grpSp><p:nvGrpSpPr><p:cNvPr id="${id}" name="Groupe ${id}"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm>${same}${same.replace('a:off', 'a:chOff').replace('a:ext', 'a:chExt')}</a:xfrm></p:grpSpPr>${item.items.map((i) => element(i, next, pictures)).join('')}</p:grpSp>`;
  }
  if (item.type === 'number') {                                      // a field: PowerPoint keeps it right when slides are moved
    return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Numéro ${id}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(item)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr><p:txBody><a:bodyPr wrap="square" lIns="0" tIns="0" rIns="0" bIns="0" anchor="b"><a:noAutofit/></a:bodyPr><a:lstStyle/><a:p><a:pPr algn="r"/><a:fld id="{B6F15528-21DE-4FAA-801E-634DDDAF4B2B}" type="slidenum"><a:rPr lang="fr-CH" sz="${Math.round(item.size * 50)}">${solid(item.color)}<a:latin typeface="${FONT}"/></a:rPr><a:t>${item.number}</a:t></a:fld></a:p></p:txBody></p:sp>`;
  }
  if (item.type === 'picture') {
    const rid = pictures(item.image);
    return `<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="Image ${id}" descr="${esc(item.alt ?? '')}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${xfrm(item)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;
  }
  if (item.type === 'table') {
    const line = (side) => `<a:${side} w="12700"><a:solidFill><a:srgbClr val="C9CBC8"/></a:solidFill></a:${side}>`;
    const cell = (c) => `<a:tc>${body({ paragraphs: c.paragraphs.length ? c.paragraphs : [{ runs: [] }], align: c.align }, 'a:txBody')}<a:tcPr marL="${emu(16)}" marR="${emu(12)}" marT="${emu(8)}" marB="${emu(8)}" anchor="ctr">${line('lnL')}${line('lnR')}${line('lnT')}${line('lnB')}${c.fill ? solid(c.fill) : '<a:noFill/>'}</a:tcPr></a:tc>`;
    return `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${id}" name="Tableau ${id}"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr>${xfrm(item, 'p:xfrm')}<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr firstRow="1"/><a:tblGrid>${item.cols.map((w) => `<a:gridCol w="${emu(w)}"/>`).join('')}</a:tblGrid>${item.rows.map((r) => `<a:tr h="${emu(r.h)}">${r.cells.map(cell).join('')}</a:tr>`).join('')}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
  }
  // a rectangle (rounded when it has a radius), a text box, or both in one
  const round = item.radius > 0;
  const adjust = round ? `<a:gd name="adj" fmla="val ${Math.min(50000, Math.round((item.radius / Math.min(item.w, item.h)) * 100000))}"/>` : '';
  const geometry = `<a:prstGeom prst="${round ? 'roundRect' : 'rect'}"><a:avLst>${adjust}</a:avLst></a:prstGeom>`;
  const textBox = item.type === 'text';
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${textBox ? 'Texte' : 'Forme'} ${id}"/><p:cNvSpPr${textBox ? ' txBox="1"' : ''}/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(item)}${geometry}${item.fill ? solid(item.fill) : '<a:noFill/>'}<a:ln><a:noFill/></a:ln></p:spPr>${item.text ? body(item.text) : ''}</p:sp>`;
}

const tree = (inner) => `<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${inner}</p:spTree>`;
const CLRMAP = 'bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"';

function theme(name) {
  const colour = (tag, value) => `<a:${tag}><a:srgbClr val="${value}"/></a:${tag}>`;
  const fill = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>';
  const line = `<a:ln w="9525">${fill}</a:ln>`;
  const effect = '<a:effectStyle><a:effectLst/></a:effectStyle>';
  const font = (tag) => `<a:${tag}><a:latin typeface="${FONT}"/><a:ea typeface=""/><a:cs typeface=""/></a:${tag}>`;
  return xml(`<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="${name}"><a:themeElements><a:clrScheme name="${name}">${colour('dk1', '182033')}${colour('lt1', 'FFFFFF')}${colour('dk2', '3C465C')}${colour('lt2', 'F7F5EF')}${colour('accent1', '2456C4')}${colour('accent2', 'B03A6E')}${colour('accent3', '146C34')}${colour('accent4', 'A7530C')}${colour('accent5', '5B3FC4')}${colour('accent6', '0B727B')}${colour('hlink', '2456C4')}${colour('folHlink', '5B3FC4')}</a:clrScheme><a:fontScheme name="${name}">${font('majorFont')}${font('minorFont')}</a:fontScheme><a:fmtScheme name="${name}"><a:fillStyleLst>${fill}${fill}${fill}</a:fillStyleLst><a:lnStyleLst>${line}${line}${line}</a:lnStyleLst><a:effectStyleLst>${effect}${effect}${effect}</a:effectStyleLst><a:bgFillStyleLst>${fill}${fill}${fill}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`);
}

// the notes are plain text, with **bold** and lines that begin with "- "
const noteParagraphs = (notes) => notes.split('\n').map((line) => `<a:p>${line.split('**').map((part, i) => (part ? `<a:r><a:rPr lang="fr-CH" sz="1200" b="${i % 2}" dirty="0"/><a:t>${esc(part)}</a:t></a:r>` : '')).join('')}</a:p>`).join('');
const placeholder = (id, type, idx, o, inner) => `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${type} ${id}"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="${type}"${idx ? ` idx="${idx}"` : ''}/></p:nvPr></p:nvSpPr><p:spPr>${o ? `${xfrm(o)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>` : ''}</p:spPr>${inner}</p:sp>`;

// deck: { title, slides: [{ background, items: [...], notes }] }. -> the bytes of the .pptx
export function pptx(deck) {
  const files = [], media = new Map(), count = deck.slides.length;
  const add = (name, content) => files.push([name, content]);

  deck.slides.forEach((slide, i) => {
    const n = i + 1, links = [['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml'], ['rId2', 'notesSlide', `../notesSlides/notesSlide${n}.xml`]];
    const used = new Map();
    const pictures = (image) => {
      if (!media.has(image.name)) media.set(image.name, image.data);
      if (!used.has(image.name)) { used.set(image.name, `rId${links.length + 1}`); links.push([used.get(image.name), 'image', `../media/${image.name}`]); }
      return used.get(image.name);
    };
    let id = 1;
    const next = () => ++id;
    const inner = slide.items.map((item) => element(item, next, pictures)).join('');
    add(`ppt/slides/slide${n}.xml`, xml(`<p:sld ${NS}><p:cSld><p:bg><p:bgPr>${solid(slide.background ?? 'FFFFFF')}<a:effectLst/></p:bgPr></p:bg>${tree(inner)}</p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`));
    add(`ppt/slides/_rels/slide${n}.xml.rels`, rels(links));
    const notes = `<p:txBody><a:bodyPr/><a:lstStyle/>${noteParagraphs(slide.notes ?? '')}</p:txBody>`;
    add(`ppt/notesSlides/notesSlide${n}.xml`, xml(`<p:notes ${NS}><p:cSld>${tree(placeholder(2, 'sldImg', 0, null, '') + placeholder(3, 'body', 1, null, notes))}</p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notes>`));
    add(`ppt/notesSlides/_rels/notesSlide${n}.xml.rels`, rels([['rId1', 'notesMaster', '../notesMasters/notesMaster1.xml'], ['rId2', 'slide', `../slides/slide${n}.xml`]]));
  });
  for (const [name, data] of media) add(`ppt/media/${name}`, data);

  add('ppt/slideMasters/slideMaster1.xml', xml(`<p:sldMaster ${NS}><p:cSld>${tree('')}</p:cSld><p:clrMap ${CLRMAP}/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>`));
  add('ppt/slideMasters/_rels/slideMaster1.xml.rels', rels([['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml'], ['rId2', 'theme', '../theme/theme1.xml']]));
  add('ppt/slideLayouts/slideLayout1.xml', xml(`<p:sldLayout ${NS} type="blank" preserve="1"><p:cSld name="Vide">${tree('')}</p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`));
  add('ppt/slideLayouts/_rels/slideLayout1.xml.rels', rels([['rId1', 'slideMaster', '../slideMasters/slideMaster1.xml']]));
  const image = { x: 144, y: 90, w: 792, h: 446 }, text = { x: 108, y: 576, w: 864, h: 756 };          // (of a notes page of 1080 x 1440 px)
  add('ppt/notesMasters/notesMaster1.xml', xml(`<p:notesMaster ${NS}><p:cSld>${tree(placeholder(2, 'sldImg', 2, image, '') + placeholder(3, 'body', 3, text, '<p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="fr-CH"/></a:p></p:txBody>'))}</p:cSld><p:clrMap ${CLRMAP}/></p:notesMaster>`));
  add('ppt/notesMasters/_rels/notesMaster1.xml.rels', rels([['rId1', 'theme', '../theme/theme2.xml']]));
  add('ppt/theme/theme1.xml', theme('Thymio'));
  add('ppt/theme/theme2.xml', theme('Notes'));

  add('ppt/presentation.xml', xml(`<p:presentation ${NS}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:notesMasterIdLst><p:notesMasterId r:id="rId2"/></p:notesMasterIdLst><p:sldIdLst>${deck.slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 10}"/>`).join('')}</p:sldIdLst><p:sldSz cx="12192000" cy="6858000"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`));
  add('ppt/_rels/presentation.xml.rels', rels([['rId1', 'slideMaster', 'slideMasters/slideMaster1.xml'], ['rId2', 'notesMaster', 'notesMasters/notesMaster1.xml'], ['rId3', 'theme', 'theme/theme1.xml'], ['rId4', 'presProps', 'presProps.xml'], ...deck.slides.map((_, i) => [`rId${i + 10}`, 'slide', `slides/slide${i + 1}.xml`])]));
  add('ppt/presProps.xml', xml(`<p:presentationPr ${NS}/>`));
  add('docProps/core.xml', xml(`<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${esc(deck.title)}</dc:title></cp:coreProperties>`));
  add('docProps/app.xml', xml('<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Thymio assistant</Application></Properties>'));
  add('_rels/.rels', rels([['rId1', 'officeDocument', 'ppt/presentation.xml'], ['rId2', 'http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties', 'docProps/core.xml'], ['rId3', 'extended-properties', 'docProps/app.xml']]));

  const over = (part, type) => `<Override PartName="/${part}" ContentType="${type}"/>`;
  const ml = `${CT}.presentationml`;
  add('[Content_Types].xml', xml(`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpg" ContentType="image/jpeg"/>${[
    over('ppt/presentation.xml', `${ml}.presentation.main+xml`), over('ppt/presProps.xml', `${ml}.presProps+xml`),
    over('ppt/slideMasters/slideMaster1.xml', `${ml}.slideMaster+xml`), over('ppt/slideLayouts/slideLayout1.xml', `${ml}.slideLayout+xml`),
    over('ppt/notesMasters/notesMaster1.xml', `${ml}.notesMaster+xml`),
    over('ppt/theme/theme1.xml', `${CT}.theme+xml`), over('ppt/theme/theme2.xml', `${CT}.theme+xml`),
    ...Array.from({ length: count }, (_, i) => over(`ppt/slides/slide${i + 1}.xml`, `${ml}.slide+xml`) + over(`ppt/notesSlides/notesSlide${i + 1}.xml`, `${ml}.notesSlide+xml`)),
    over('docProps/core.xml', 'application/vnd.openxmlformats-package.core-properties+xml'), over('docProps/app.xml', `${CT}.extended-properties+xml`),
  ].join('')}</Types>`));

  // ([Content_Types].xml first, as PowerPoint writes it)
  return zip([files.at(-1), ...files.slice(0, -1)]);
}

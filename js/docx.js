// Schreibt den getippten Text und die Bilder eines Hefts als Word-Datei (.docx).
import { db } from './db.js';
import { parasOf, HSIZE } from './richtext.js';
import { rgbaToHex, isPale } from './model.js';
import { safeName } from './store.js';

const enc = new TextEncoder();
const x = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---------- ZIP (ohne Komprimierung) ----------
const TABLE = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc32 = b => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = TABLE[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
export function zip(files) {
  const parts = [], central = [];
  let off = 0;
  for (const [name, data] of files) {
    const n = enc.encode(name), b = typeof data === 'string' ? enc.encode(data) : data, crc = crc32(b);
    const head = (sig, extra) => {
      const v = new DataView(new ArrayBuffer(extra ? 46 : 30));
      let o = 0;
      const u16 = q => { v.setUint16(o, q, true); o += 2; }, u32 = q => { v.setUint32(o, q, true); o += 4; };
      u32(sig); if (extra) u16(20);
      u16(20); u16(0x0800); u16(0); u16(0); u16(0x5a21); u32(crc); u32(b.length); u32(b.length); u16(n.length); u16(0);
      if (extra) { u16(0); u16(0); u16(0); u32(0); u32(off); }
      return new Uint8Array(v.buffer);
    };
    central.push(head(0x02014b50, true), n);
    parts.push(head(0x04034b50, false), n, b);
    off += 30 + n.length + b.length;
  }
  const size = central.reduce((s, c) => s + c.length, 0), end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, size, true); end.setUint32(16, off, true);
  return [...parts, ...central, new Uint8Array(end.buffer)];
}

const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

export async function exportDocx(nb) {
  const media = new Map(), body = [], lists = [];
  let texts = 0, images = 0, ink = false, pic = 0;
  const pages = nb.pages.map(p => {
    if (p.items.some(i => i.type === 'stroke')) ink = true;
    return p.items.filter(i => (i.type === 'text' && i.text.trim()) || i.type === 'image').sort((a, b) => Math.abs(a.frame.y - b.frame.y) > 8 ? a.frame.y - b.frame.y : a.frame.x - b.frame.x);
  });
  let started = false;
  for (const items of pages) {
    if (!items.length) continue;
    if (started) body.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>');
    started = true;
    for (const it of items) {
      if (it.type === 'image') {
        const m = await picture(nb, it, media);
        if (!m) continue;
        images++; pic++;
        const k = Math.min(1, 453 / it.frame.w, 680 / it.frame.h), cx = Math.round(it.frame.w * k * 12700), cy = Math.round(it.frame.h * k * 12700);
        body.push(`<w:p><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${pic}" name="Bild ${pic}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${pic}" name="${m.name}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${m.rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`);
        continue;
      }
      texts++;
      const base = isPale(it.color) ? '' : rgbaToHex(it.color).slice(1); // weiße Folienschrift wäre auf weißem Papier unsichtbar
      let list = null; // laufende Nummerierung
      for (const p of parasOf(it)) {
        if (p.l !== 'ol') list = null;
        else if (list === null) { list = lists.length + 2; lists.push(list); }
        const num = p.l ? `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${p.l === 'ul' ? 1 : list}"/></w:numPr>` : '';
        const pPr = `<w:pPr>${p.h ? `<w:pStyle w:val="Heading${p.h}"/>` : ''}${num}${p.a ? `<w:jc w:val="${p.a === 'c' ? 'center' : 'right'}"/>` : ''}</w:pPr>`;
        const sz = Math.round(it.size * HSIZE[p.h || 0] * 2);
        body.push(`<w:p>${pPr}${p.r.map(r => {
          const col = r.c ? r.c.slice(1) : base;
          const pr = `${r.b || p.h ? '<w:b/>' : ''}${r.i ? '<w:i/>' : ''}${r.s ? '<w:strike/>' : ''}${col ? `<w:color w:val="${col}"/>` : ''}<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>${r.u ? '<w:u w:val="single"/>' : ''}`;
          return `<w:r><w:rPr>${pr}</w:rPr>${r.t.split('\t').map(t => t ? `<w:t xml:space="preserve">${x(t)}</w:t>` : '').join('<w:tab/>')}</w:r>`;
        }).join('')}</w:p>`);
      }
      body.push('<w:p/>');
    }
  }
  const doc = `${XML}<w:document ${NS}><w:body>${body.join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1417" w:bottom="1134" w:left="1417" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  const style = n => `<w:style w:type="paragraph" w:styleId="Heading${n}"><w:name w:val="heading ${n}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="${n === 1 ? 240 : 160}" w:after="80"/><w:outlineLvl w:val="${n - 1}"/></w:pPr><w:rPr><w:b/><w:sz w:val="${n === 1 ? 40 : 30}"/></w:rPr></w:style>`;
  const styles = `${XML}<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Helvetica Neue" w:hAnsi="Helvetica Neue" w:cs="Arial"/><w:sz w:val="24"/><w:lang w:val="de-DE"/></w:rPr></w:rPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>${style(1)}${style(2)}</w:styles>`;
  const abs = (id, fmt, txt) => `<w:abstractNum w:abstractNumId="${id}"><w:nsid w:val="${(0x1a2b3c00 + id).toString(16).toUpperCase()}"/><w:multiLevelType w:val="hybridMultilevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${txt}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="567" w:hanging="425"/></w:pPr></w:lvl></w:abstractNum>`;
  const numbering = `${XML}<w:numbering ${NS}>${abs(0, 'bullet', '•')}${lists.map(n => abs(n, 'decimal', '%1.')).join('')}<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>${lists.map(n => `<w:num w:numId="${n}"><w:abstractNumId w:val="${n}"/></w:num>`).join('')}</w:numbering>`;
  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const files = [
    ['[Content_Types].xml', `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/></Types>`],
    ['_rels/.rels', `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="word/document.xml"/></Relationships>`],
    ['word/document.xml', doc], ['word/styles.xml', styles], ['word/numbering.xml', numbering],
    ['word/_rels/document.xml.rels', `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/styles" Target="styles.xml"/><Relationship Id="rId2" Type="${REL}/numbering" Target="numbering.xml"/>${[...media.values()].map(m => `<Relationship Id="${m.rid}" Type="${REL}/image" Target="media/${m.name}"/>`).join('')}</Relationships>`],
    ...[...media.values()].map(m => ['word/media/' + m.name, m.bytes]),
  ];
  const file = new File(zip(files), safeName(nb.title) + '.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  return { file, texts, images, ink };
}

async function picture(nb, it, media) {
  if (media.has(it.file)) return media.get(it.file);
  const blob = await db.get('files', nb.id + '/' + it.file);
  if (!blob) return null;
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const m = { name: `bild${media.size + 1}.${bytes[0] === 0x89 ? 'png' : 'jpg'}`, rid: 'rId' + (media.size + 10), bytes };
  media.set(it.file, m);
  return m;
}

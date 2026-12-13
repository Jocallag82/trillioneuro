// Builds synthetic Dublin City Council weekly planning lists (.docx) with the same structure as the
// real ones: bold field labels, tabs, line breaks, underscore separators and "Area N SECTION"
// headings. All names and addresses are invented — real lists contain personal data and must never
// be committed.
import zlib from 'node:zlib';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const run = (text, bold = false) => `<w:r>${bold ? '<w:rPr><w:b/></w:rPr>' : '<w:rPr><w:sz w:val="20"/></w:rPr>'}<w:t xml:space="preserve">${esc(text)}</w:t></w:r>`;
const tab = '<w:r><w:tab/></w:r>';
const br = '<w:r><w:br/></w:r>';
const para = (inner) => `<w:p><w:pPr><w:spacing w:after="0"/></w:pPr>${inner}</w:p>`;

/** One record: [label, value] pairs rendered as "Label<tabs>value" lines, Proposal as "Proposal: value".
 *  A value given as an array runs over several lines, as long addresses do. */
function record(fields) {
  const value = (v) => (Array.isArray(v) ? v.map((x) => run(x)).join(`${br}${tab}${tab}${tab}`) : run(v));
  return para(fields.map(([label, v]) => (label === 'Proposal' ? `${run('Proposal', true)}${run(`: ${v}`)}` : `${run(label, true)}${tab}${tab}${value(v)}${br}`)).join(''));
}

/** headingStyle: 'joined' ("Area 1" and the section name in one paragraph, as usual), 'split' (two
 *  paragraphs) or 'bare' (the section name alone, split across runs) — all three occur in real lists.
 *  A section given as [] is printed with "None", as the council does. */
export function dccDocumentXml({ weekStart = '30/11/2026', weekEnd = '06/12/2026', area = 1, areaName = 'South East', sections = {}, headingStyle = 'joined' } = {}) {
  const heading = (name) => (headingStyle === 'split' ? para(run(`Area ${area} `, true)) + para(run(name, true))
    : headingStyle === 'bare' ? para(run(name.slice(0, 1), true) + run(name.slice(1), true))
      : para(`${run(`Area ${area} `, true)}<w:r><w:rPr><w:b/></w:rPr><w:br/><w:t>${esc(name)}</w:t></w:r>`));
  const sep = para(run('_'.repeat(78)));
  const notices = [para(run('Dublin City Council', true)), para(run(`(${weekStart}-${weekEnd})`, true)), para(run('WEEKLY PLANNING LISTS', true)),
    para(run('It is the responsibility of any person wishing to use the personal data on planning applications and decisions lists for direct marketing purposes to be satisfied that they may do so legitimately.'))];
  const body = [...notices];
  const order = [['commercial', 'COMMERCIAL'], ['domestic', 'DOMESTIC'], ['decisions', 'Decisions'], ['appealsNotified', 'Appeals Notified'], ['appealsDecided', 'Appeals Decided']];
  for (const [key, name] of order) {
    const recs = sections[key];
    if (!recs) continue;
    body.push(heading(name));
    if (!recs.length) body.push(para(run('None', true)), sep);
    for (const fields of recs) body.push(record([['Area', `Area ${area} - ${areaName}`], ...fields]), sep);
  }
  body.push(para(run('WEEKLY PLANNING LISTS', true)), para(run('PLANNING INFORMATION SESSIONS', true)), para(run('Area Contact Number Meeting Location__')));
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body.join('')}<w:sectPr/></w:body></w:document>`;
}

/** A zip archive, deflated like Word's own files unless { deflate: false } (stored). */
export function zip(files, { deflate = true } = {}) {
  const locals = [], centrals = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const raw = Buffer.from(content);
    const data = deflate ? zlib.deflateRawSync(raw) : raw;
    const method = deflate ? 8 : 0;
    const nameBuf = Buffer.from(name);
    const crc = zlib.crc32(raw);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(method, 8);
    local.writeUInt32LE(crc, 14); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(raw.length, 22); local.writeUInt16LE(nameBuf.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(method, 10);
    central.writeUInt32LE(crc, 16); central.writeUInt32LE(data.length, 20); central.writeUInt32LE(raw.length, 24); central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, nameBuf, data);
    centrals.push(central, nameBuf);
    offset += local.length + nameBuf.length + data.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 8); end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

export function dccDocx(opts) {
  return zip({
    '[Content_Types].xml': '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
    'word/document.xml': dccDocumentXml(opts),
  });
}

/** The council page listing documents, as it appears on dublincity.ie (relative links). */
export function dccPage(paths) {
  return `<html><body><main><h1>This Week's Planning Applications and Decisions</h1><ul>${paths.map((p) => `<li><a href="${p}">Weekly planning list</a></li>`).join('')}</ul></main></body></html>`;
}

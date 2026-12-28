// Checks the figures in a report against what was really read, because a model fills gaps with numbers that sound right.
const UNIT = 'mm|cm|km|m|in|ft|kg|g|lbs?|hz|khz|mhz|ghz|v|mv|a|ma|mah|w|kw|wh|kwh|ohms?|nm|rpm|fps|mph|km/h|gb|tb|mb|mbps|gbps|%|°c|°f|hours?|usd|dollars|million|billion';
const MONEY = /[$€£]\s?(\d+(?:,\d{3})*(?:\.\d+)?)(?:\s?(?:-|–|—|to)\s?[$€£]?\s?(\d+(?:,\d{3})*(?:\.\d+)?))?/g;
const MEASURE = new RegExp(`(?<![\\w.$])(\\d+(?:,\\d{3})*(?:\\.\\d+)?)(?:\\s?(?:-|–|—|to)\\s?(\\d+(?:,\\d{3})*(?:\\.\\d+)?))?\\s?(${UNIT})(?![\\w])`, 'gi');
const plain = s => s.replace(/(\d),(?=\d{3})/g, '$1').toLowerCase();
const safe = s => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

function unconfirmed(report, read) {
  const known = plain(read);
  const money = n => new RegExp(`[$€£][^a-z\\n]{0,10}(?<![\\d.])${safe(n)}(?:\\.0+)?(?![\\d]|\\.\\d)|(?<![\\d.])${safe(n)}(?:\\.0+)?\\s?(usd|dollars|eur|gbp)`).test(known);
  const measure = (n, unit) => new RegExp(`(?<![\\d.])${safe(n)}(?:\\.0+)?(?![\\d]|\\.\\d)[^a-z\\n]{0,12}${safe(unit)}(?![a-z])`).test(known);
  const rows = [];
  let heading = '';
  for (const line of report.replace(/https?:\/\/\S+/g, '').split('\n')) {
    if (/^#{2,6}\s/.test(line)) heading = line.replace(/^#+\s+(\d+[.)]\s*)?/, '').replace(/[*_`]/g, '').trim().slice(0, 40);
    const bad = [];
    for (const m of line.matchAll(MONEY)) if (![m[1], m[2]].filter(Boolean).every(n => money(plain(n)))) bad.push(m[0].trim());
    for (const m of line.matchAll(MEASURE)) if (![m[1], m[2]].filter(Boolean).every(n => measure(plain(n), m[3].toLowerCase()))) bad.push(m[0].trim());
    if (!bad.length) continue;
    const about = line.replace(/^[\s|#>*-]+/, '').replace(/[*_`]/g, '').split(/\||—|: /)[0].trim().slice(0, 60);
    // "Range" alone does not say whose range it is.
    rows.push({ about: heading && /^\s*[-*]\s/.test(line) ? `${heading}, ${about}` : about, bad: [...new Set(bad)] });
  }
  return rows;
}
// The same, as a section for the end of the report.
function checkSection(report, read) {
  const rows = unconfirmed(report, read);
  if (!rows.length) return null;
  const merged = new Map();
  for (const r of rows) merged.set(r.about, [...new Set([...(merged.get(r.about) || []), ...r.bad])]);
  const list = [...merged].slice(0, 20);
  return { count: rows.reduce((n, r) => n + r.bad.length, 0), text: `\n\n## Check these figures first\n\nThese were not in anything Edith read for this report, so they may be wrong.\n\n${list.map(([about, bad]) => `- ${about}: ${bad.join(', ')}`).join('\n')}\n` };
}
module.exports = { unconfirmed, checkSection };

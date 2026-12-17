import { VERIFIED } from './verified.js';
// Offline-Analyse eines Textes: Fachbegriffe, Abkürzungen, Laborwerte, ICD-Codes,
// Medikamente, Hinweise und Terminvorschläge. Alles regelbasiert, ohne Internet.
import { LABS, ICD_CHAPTERS, ICD_COMMON, PARTS, MEDS, INTERACTIONS, ACTION_WORDS, BUILTIN_TERMS, BUILTIN_ABBR } from './knowledge.js';

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const L = 'A-Za-zÄÖÜäöüß';

export function num(s) {
  if (s == null) return NaN;
  s = String(s).trim().replace(/\s/g, '');
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '');
  return parseFloat(s.replace(',', '.'));
}

// Wissensbasis = eingebaut + eigene/importierte Einträge
export function buildKB(userKb = []) {
  const terms = BUILTIN_TERMS.map((x) => ({ ...x, q: VERIFIED.term[x.t], q1: VERIFIED.term1 && VERIFIED.term1[x.t] }));
  const abbr = BUILTIN_ABBR.map((x) => ({ ...x, q: VERIFIED.abbr[x.t], q1: VERIFIED.abbr1 && VERIFIED.abbr1[x.t], plain: !!(VERIFIED.abbrPlain && VERIFIED.abbrPlain.includes(x.t)) }));
  const meds = MEDS.map((m) => ({ ...m, src: 'eingebaut', q: VERIFIED.med[m.n], q1: VERIFIED.med1 && VERIFIED.med1[m.n] }));
  const notes = [];
  for (const k of userKb) {
    if (k.kind === 'term') terms.unshift({ t: k.t, e: k.e, a: k.a || [], src: k.src || 'eigener Eintrag' });
    else if (k.kind === 'abbr') abbr.unshift({ t: k.t, e: k.e, src: k.src || 'eigener Eintrag' });
    else if (k.kind === 'med') meds.unshift({ n: k.t, a: k.a || [], g: k.g || [], f: k.f || '', b: k.e || '', src: k.src || 'eigener Eintrag' });
    else if (k.kind === 'note') notes.push({ t: k.t, e: k.e, a: k.a || [], src: k.src || 'eigener Eintrag' });
  }
  return { terms, abbr, meds, notes };
}

function findTerms(text, list, caseSensitive) {
  const found = new Map();
  for (const item of list) {
    const forms = [item.t, ...(item.a || [])].filter(Boolean);
    for (const f of forms) {
      const re = caseSensitive
        ? new RegExp(`(^|[^${L}])${esc(f)}(?![${L}])`)
        : new RegExp(`(^|[^${L}])${esc(f)}(e|en|n|s|es|er)?(?![${L}])`, 'i');
      const m = re.exec(text);
      if (m) {
        const key = item.t.toLowerCase();
        if (!found.has(key)) found.set(key, { ...item, hit: m[0].slice(m[1].length).trim(), pos: m.index });
        break;
      }
    }
  }
  return [...found.values()].sort((a, b) => a.pos - b.pos);
}

// Geschlecht aus dem Profil: manche Normbereiche unterscheiden sich für Frauen und Männer (lab.w / lab.m)
let patientSex = '';
export function setPatient({ sex } = {}) { patientSex = sex === 'w' || sex === 'm' ? sex : ''; }
export function labRange(lab, sex = patientSex) {
  if (lab.labOnly) return { lo: null, hi: null, none: true, note: 'kein fester Richtwert – es gilt der Bereich deines Labors' };
  if (sex && lab[sex]) return { lo: lab[sex][0], hi: lab[sex][1], note: sex === 'w' ? 'Richtwert für Frauen' : 'Richtwert für Männer' };
  if (lab.w && lab.m) return { lo: Math.min(lab.w[0], lab.m[0]), hi: Math.max(lab.w[1], lab.m[1]), note: 'Richtwert (Frauen und Männer verschieden – Geschlecht im Profil eintragen)' };
  return { lo: lab.lo, hi: lab.hi, note: 'Richtwert der App' };
}
// Laborwerte aus Zeilen lesen: "Kalium 5,6 mmol/l 3,5 - 5,1 H"
export function findLabs(text) {
  const out = [];
  const lines = text.split(/\r?\n/);
  const seen = new Set();
  for (const line of lines) {
    for (const lab of LABS) {
      if (seen.has(lab.k)) continue;
      for (const name of lab.n) {
        const cs = name.length <= 3; // kurze Kürzel nur exakt
        const re = new RegExp(`(^|[^${L}])${esc(name)}(?![${L}])[^0-9<>\\n]{0,25}?([<>]?\\s*\\d+(?:[.,]\\d+)?)\\s*([a-zA-Zµ%/0-9.\\^]*(?:/[a-zA-Z0-9.µ]+)?)?(.*)$`, cs ? '' : 'i');
        const m = re.exec(line);
        if (!m) continue;
        const v = num(m[2].replace(/[<>]/g, ''));
        if (isNaN(v)) continue;
        const rest = m[4] || '';
        const rr = labRange(lab);
        let lo = rr.lo, hi = rr.hi, refSrc = rr.note;
        const r = /(\d+(?:[.,]\d+)?)\s*[-–]\s*(\d+(?:[.,]\d+)?)/.exec(rest);
        const r2 = /(<|bis|unter)\s*(\d+(?:[.,]\d+)?)/.exec(rest);
        const r3 = /(>|über|ab)\s*(\d+(?:[.,]\d+)?)/.exec(rest);
        if (r) { lo = num(r[1]); hi = num(r[2]); refSrc = 'Normbereich laut Dokument'; }
        else if (r2) { lo = 0; hi = num(r2[2]); refSrc = 'Normbereich laut Dokument'; }
        else if (r3) { lo = num(r3[2]); hi = Infinity; refSrc = 'Normbereich laut Dokument'; }
        const flagH = /(^|\s)(H|\+|↑|\*|hoch)(\s|$)/.test(rest);
        const flagL = /(^|\s)(L|N|-|↓|niedrig|tief)(\s|$)/.test(rest) && !/\d\s*-\s*\d/.test(rest.slice(0, 3));
        let status = 'normal';
        if (lo == null) status = 'unklar';
        else if (v > hi || (flagH && refSrc !== 'Normbereich laut Dokument')) status = 'hoch';
        else if (v < lo || (flagL && refSrc !== 'Normbereich laut Dokument')) status = 'niedrig';
        // Einheiten-Plausibilität: bei sehr abweichenden Einheiten nicht bewerten
        const unit = (m[3] || '').trim().replace(/d[Ii1|]$/, 'dl').replace(/^m[Il1|]$/, 'ml');
        let unsicher = false;
        if (refSrc !== 'Normbereich laut Dokument' && unit && lab.u && unit.toLowerCase().replace('µ', 'u') !== lab.u.toLowerCase().replace('µ', 'u')) unsicher = true;
        out.push({ q: VERIFIED.lab[lab.k], key: lab.k, name: lab.n[0], found: name, value: v, raw: m[2].trim(), unit: unit || lab.u, lo, hi, refSrc,
          status: unsicher ? 'unklar' : status, e: lab.e, tip: lab.tip, hint: status === 'hoch' ? lab.H : status === 'niedrig' ? lab.L : '', line: line.trim() });
        seen.add(lab.k);
        break;
      }
    }
  }
  return out;
}

export function findICD(text) {
  const out = [];
  const re = /\b([A-TV-Z][0-9]{2})(\.[0-9]{1,2}[-+]?)?\s*([GAVZ])?\b/g;
  const seen = new Set();
  let m;
  while ((m = re.exec(text))) {
    const code = m[1] + (m[2] || '');
    if (seen.has(code)) continue;
    // nur werten, wenn Kontext nach ICD aussieht (Punkt-Untercode, Diagnosezusatz oder Wort "ICD" in der Nähe)
    const ctx = text.slice(Math.max(0, m.index - 60), m.index + 20);
    if (!m[2] && !m[3] && !/ICD|Diagnose/i.test(ctx)) continue;
    seen.add(code);
    const n = (c) => c.charCodeAt(0) * 1000 + parseInt(c.slice(1), 10);
    const ch = ICD_CHAPTERS.find(([a, b]) => n(m[1]) >= n(a) && n(m[1]) <= n(b));
    const zus = { G: 'gesichert', V: 'Verdacht', A: 'ausgeschlossen', Z: 'Zustand nach' }[m[3]] || '';
    out.push({ code, chapter: ch ? ch[2] : '', common: ICD_COMMON[m[1]] || '', zusatz: zus });
  }
  return out;
}

export function sentences(text) {
  return text.replace(/\r/g, '').split(/(?<=[.!?])\s+|\n{2,}|\n(?=[-•*]\s)/).map((s) => s.replace(/\s+/g, ' ').trim()).filter((s) => s.length > 8);
}

export function findActions(text) {
  const re = new RegExp(`(^|[^${L}])(${ACTION_WORDS.map(esc).join('|')})`, 'i');
  return sentences(text).filter((s) => re.test(s)).slice(0, 25);
}

// Unbekannte Fachwörter in Bestandteile zerlegen
// Prüfstand eines Bausteins: ohne Zusatz = 2 Quellen, sonst kurzer Vermerk
const partMark = (art, b) => (VERIFIED.part && VERIFIED.part[art] && VERIFIED.part[art][b] ? '' : VERIFIED.part1 && VERIFIED.part1[art] && VERIFIED.part1[art][b] ? ' (1 Quelle)' : ' (ungeprüft)');
export function decodeWord(word) {
  const w = word.toLowerCase();
  const parts = [];
  let rest = w;
  for (const [p, m] of PARTS.prefix.filter(([p]) => p.length > 2)) if (rest.startsWith(p)) { parts.push(`${p}- = ${m}${partMark('prefix', p)}`); rest = rest.slice(p.length); break; }
  const roots = [];
  for (const [r, m] of [...PARTS.root].sort((a, b) => b[0].length - a[0].length)) {
    if (r.length < 3) continue;
    if (rest.includes(r) && !roots.some((x) => x.r.includes(r))) roots.push({ r, m });
  }
  roots.slice(0, 2).forEach(({ r, m }) => parts.push(`${r} = ${m}${partMark('root', r)}`));
  let suf = null;
  for (const [s, m] of [...PARTS.suffix].sort((a, b) => b[0].length - a[0].length)) if (w.endsWith(s) || w.endsWith(s + 'n') || w.endsWith(s + 'en')) { suf = `-${s} = ${m}${partMark('suffix', s)}`; break; }
  if (suf) parts.push(suf);
  return (roots.length && (suf || parts.length >= 2)) ? parts : null;
}

export function findMeds(text, meds) {
  return findTerms(text, meds.map((m) => ({ ...m, t: m.n, a: m.a || [] })), false);
}

export const interKey = (a, b) => [a, b].map((s) => (Array.isArray(s) ? s.join('+') : s)).join('|');
export function interactionsFor(medList) {
  const groups = new Map();
  for (const m of medList) for (const g of m.g || []) { if (!groups.has(g)) groups.set(g, []); groups.get(g).push(m.n || m.t); }
  const out = [];
  const names = medList.map((m) => m.n || m.t);
  // Eine Seite ist entweder eine Wirkstoffgruppe oder eine Liste bestimmter Wirkstoffe
  const side = (s) => (Array.isArray(s) ? names.filter((n) => s.includes(n)) : groups.get(s) || []);
  for (const [a, b, msg, opt] of INTERACTIONS) {
    const weg = (l) => (opt && opt.ohne ? l.filter((n) => !opt.ohne.includes(n)) : l);
    const na = [...new Set(weg(side(a)))], nb = [...new Set(weg(side(b)))];
    if (!na.length || !nb.length) continue;
    if (!na.some((x) => nb.some((y) => x !== y))) continue;
    out.push({ msg, between: [...new Set([...na, ...nb])], q: VERIFIED.inter[interKey(a, b)] });
  }
  return out;
}

// Termin-/Kontroll-Vorschläge aus dem Text
export function findReminders(text, baseDate) {
  const base = baseDate ? new Date(baseDate) : new Date();
  const out = [];
  const units = { tag: 1, tage: 1, tagen: 1, woche: 7, wochen: 7, monat: 30, monate: 30, monaten: 30, jahr: 365, jahre: 365, jahren: 365, quartal: 91 };
  const wordNum = { einem: 1, einer: 1, ein: 1, eine: 1, zwei: 2, drei: 3, vier: 4, fünf: 5, sechs: 6, acht: 8, zwölf: 12, zehn: 10 };
  for (const s of sentences(text)) {
    const m = /(?:in|nach|binnen|innerhalb von)\s+(\d+|einem|einer|ein|eine|zwei|drei|vier|fünf|sechs|acht|zehn|zwölf)(?:\s*[-–]\s*(\d+))?\s+(Tag(?:e|en)?|Woche(?:n)?|Monat(?:e|en)?|Jahr(?:e|en)?|Quartal)/i.exec(s);
    if (m && /(Kontrolle|Wiedervorstellung|WV|Termin|Verlauf|Nachsorge|kontroll|Vorstellung|Untersuchung|wiederholen|erneut)/i.test(s)) {
      const n = /^\d+$/.test(m[1]) ? parseInt(m[1], 10) : wordNum[m[1].toLowerCase()] || 1;
      const days = n * units[m[3].toLowerCase()];
      const d = new Date(base.getTime() + days * 86400000);
      out.push({ title: 'Kontrolltermin vereinbaren', date: d.toISOString().slice(0, 10), source: s });
    }
    const d2 = /(?:Termin|Wiedervorstellung|WV|Kontrolle|Vorstellung)[^.]{0,30}?(?:am\s+)?(\d{1,2})\.(\d{1,2})\.(\d{2,4})(?:[^\d]{1,10}(\d{1,2})[:.](\d{2}))?/i.exec(s);
    if (d2) {
      const y = d2[3].length === 2 ? 2000 + +d2[3] : +d2[3];
      const iso = `${y}-${String(d2[2]).padStart(2, '0')}-${String(d2[1]).padStart(2, '0')}`;
      out.push({ title: 'Arzttermin', date: iso, time: d2[4] ? `${d2[4].padStart(2, '0')}:${d2[5]}` : '', source: s });
    }
  }
  return out;
}

function unknownWords(text, knownSet) {
  const words = new Set(text.match(new RegExp(`[${L}]{9,}`, 'g')) || []);
  const out = [];
  for (const w of words) {
    if (knownSet.has(w.toLowerCase())) continue;
    const d = decodeWord(w);
    if (d) out.push({ word: w, parts: d });
    if (out.length >= 30) break;
  }
  return out;
}

export function analyze(text, kb) {
  text = text || '';
  const terms = findTerms(text, kb.terms, false);
  const abbr = findTerms(text, kb.abbr, true).filter((a) => a.t.length > 1 || /^[A-Z]$/.test(a.t) === false);
  const labs = findLabs(text);
  const icd = findICD(text);
  const meds = findMeds(text, kb.meds);
  const notes = findTerms(text, kb.notes, false);
  const known = new Set(terms.flatMap((t) => [t.t, ...(t.a || []), t.hit].map((x) => (x || '').toLowerCase())));
  const decoded = unknownWords(text, known);
  const actions = findActions(text);
  const abnormal = labs.filter((l) => l.status === 'hoch' || l.status === 'niedrig');
  return { terms, abbr: abbr.filter((a) => a.t.length > 1), labs, abnormal, icd, meds, interactions: interactionsFor(meds), notes, decoded, actions };
}

// Briefdatum finden: Geburtsdaten und Zukunft ausschließen, „Datum:“ / „Ort, den …“ bevorzugen, sonst das neueste Datum
export function detectLetterDate(text, { birthDate = '', today = new Date().toISOString().slice(0, 10) } = {}) {
  const t = String(text || '');
  const re = /\b(\d{1,2})\.\s?(\d{1,2})\.\s?((?:19|20)\d{2})\b/g;
  const found = [];
  let m;
  while ((m = re.exec(t))) {
    const iso = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    if (+m[2] < 1 || +m[2] > 12 || +m[1] < 1 || +m[1] > 31) continue;
    const before = t.slice(Math.max(0, m.index - 25), m.index).toLowerCase();
    if (/geb\.?|geboren|geburt|\*\s*$/.test(before) || iso === birthDate || iso > today) continue;
    const strong = /(datum|den|vom|am)\s*:?\s*$/.test(before) || /,\s*$/.test(before);
    found.push({ iso, strong, pos: m.index });
  }
  if (!found.length) return '';
  const head = found.filter((f) => f.strong && f.pos < 1500);
  if (head.length) return head[0].iso;
  return found.map((f) => f.iso).sort().pop();
}
// Absender (Klinik/Praxis/Arzt) aus dem Briefkopf
export function detectSender(text) {
  const lines = String(text || '').split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter((l) => l.length > 3).slice(0, 30);
  const inst = /\b(Universitätsklinikum|Uniklinik\w*|Klinikum|Klinik|Kliniken|Krankenhaus|Hospital|Spital|MVZ|Medizinisches Versorgungszentrum|Gemeinschaftspraxis|Praxis|Labor(?:praxis|zentrum|gemeinschaft)?|Radiologie(?:zentrum|praxis)?|Institut)\b/i;
  for (const l of lines) {
    if (/patient|versichert|geb\.|anschrift des|herrn|frau /i.test(l)) continue;
    const m = inst.exec(l);
    if (m) return l.slice(m.index).replace(/[|•·,;].*$/, '').trim().slice(0, 45);
  }
  for (const l of lines) {
    const m = /\bDr\.\s*(?:med\.\s*(?:dent\.\s*)?)?[A-ZÄÖÜ][a-zäöüß-]+(?:\s+[A-ZÄÖÜ][a-zäöüß-]+)?/.exec(l);
    if (m && !/patient|herrn|frau /i.test(l)) return m[0].trim();
  }
  return '';
}
// Kontaktdaten aus dem Briefkopf (oberer Teil und Fußzeile)
export function detectContactInfo(text) {
  const lines = String(text || '').split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const zone = [...lines.slice(0, 30), ...lines.slice(-12)].filter((l) => !/patient|versichert|geb\.|herrn |frau /i.test(l)).join('\n');
  const num = (re) => { const m = re.exec(zone); return m ? m[1].replace(/[^\d+/ ()-]/g, '').replace(/\s+/g, ' ').trim() : ''; };
  const phone = num(/(?:Tel(?:efon)?\.?|Fon|☎)\s*:?\s*((?:\+?\d[\d ()/-]{5,}\d))/i);
  const fax = num(/Fax\.?\s*:?\s*((?:\+?\d[\d ()/-]{5,}\d))/i);
  const em = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/.exec(zone);
  const st = /([A-ZÄÖÜ][\wäöüß.-]*(?: [\wäöüß.-]+)*?(?:str\.|straße|strasse|weg|allee|platz|ring|gasse|damm) ?\d+ ?[a-z]?)\b/i.exec(zone);
  const pl = /\b(\d{5}) +([A-ZÄÖÜ][\wäöüß-]+(?: [A-ZÄÖÜ][\wäöüß-]+)?)/.exec(zone);
  return { phone, fax, email: em ? em[0] : '', address: [st && st[1], pl && `${pl[1]} ${pl[2]}`].filter(Boolean).join(', ') };
}
export function detectCategory(text) {
  const t = text.toLowerCase();
  if (/(laborbefund|referenzbereich|normbereich|blutbild|leukozyten|kreatinin)/.test(t)) return 'Labor';
  if (/(entlassungsbrief|entlassbrief|arztbrief|sehr geehrte|epikrise|wir berichten)/.test(t)) return 'Arztbrief';
  if (/(mrt|ct |computertomograph|röntgen|sonograph|ultraschall|befundung|beurteilung)/.test(t)) return 'Bildgebung';
  if (/(medikationsplan|einnahme|wirkstoff)/.test(t)) return 'Medikation';
  return 'Befund';
}

// Medikationsplan (z. B. bundeseinheitlicher Medikationsplan) aus Text lesen
const FR = '(?:\\d(?:[.,]5)?|½|1/2|0)';
export function parseSchedule(s) {
  return String(s || '').split(/[-–\s]+/).filter(Boolean).map((x) => x === '½' || x === '1/2' ? 0.5 : parseFloat(x.replace(',', '.')) || 0);
}
export function parseMedPlan(text, meds) {
  const out = [];
  const seen = new Set();
  for (const line of String(text || '').split(/\r?\n/)) {
    let m = findMeds(line, meds)[0];
    if (!m) {
      // Unbekannter Name (nicht im eingebauten Wissen): „Name … 10 mg“ trotzdem vorschlagen, als unbekannt markiert
      const u = /^\s*(?:\d+[.)]?\s+)?([A-ZÄÖÜ][A-Za-zÄÖÜäöüß-]{3,}(?:[ -][A-Za-zÄÖÜäöüß-]{2,}){0,2}?)\s+(?:[\w-]+\s+){0,2}?\d+(?:[.,]\d+)?\s*(?:mg|µg|ug|mcg|ml|IE|I\.E\.|Hub|Hübe)(?![a-z])/.exec(line);
      if (!u || /^(Datum|Seite|Gewicht|Größe|Kreatinin|Telefon|Tel|Fax|Stand|Gesamt|Dosis|Hinweis)/i.test(u[1])) continue;
      const nm = u[1].trim();
      const pre = meds.find((k) => k.n.length >= 5 && nm.toLowerCase().startsWith(k.n.toLowerCase())); // z. B. Metoprololsuccinat → Metoprolol
      m = pre ? { ...pre, hit: nm, pos: u.index + u[0].indexOf(u[1]) } : { n: nm, hit: nm, pos: u.index + u[0].indexOf(u[1]), f: '', unknown: true };
    }
    if (seen.has(m.n)) continue;
    seen.add(m.n);
    const str = /(\d+(?:[.,]\d+)?)\s*(mg|µg|ug|mcg|g|ml|IE|I\.E\.|%|Hub|Hübe)(?![a-z])/i.exec(line);
    const after = str ? line.slice(str.index + str[0].length) : line.slice(m.pos + (m.hit || '').length);
    let sched = '';
    const dash = new RegExp(`(${FR})\\s*[-–]\\s*(${FR})\\s*[-–]\\s*(${FR})(?:\\s*[-–]\\s*(${FR}))?`).exec(after);
    const spaced = new RegExp(`(?:^|\\s)(${FR})\\s+(${FR})\\s+(${FR})(?:\\s+(${FR}))?(?=\\s|$)`).exec(after);
    const mm = dash || spaced;
    const compact = /(?:^|\s)([0-2½]{3,4})(?=\s|$)/.exec(after);
    if (mm) sched = [mm[1], mm[2], mm[3], mm[4]].filter((x) => x != null).join('-');
    else if (compact) sched = [...compact[1]].join('-');
    else if (/bei Bedarf|b\.\s?B\./i.test(line)) sched = 'bei Bedarf';
    const reason = (/(?:Grund|wegen|gegen|für)\s*:?\s*([A-Za-zÄÖÜäöüß \-]{3,40})\s*$/i.exec(line) || [])[1] || m.f || '';
    out.push({ name: m.hit && m.hit.length > 3 ? m.hit : m.n, kbName: m.unknown ? '' : m.n, unknown: !!m.unknown, dose: str ? str[0].replace(/\s+/, ' ') : '', schedule: sched, reason: reason.trim(), line: line.trim() });
  }
  return out;
}

// Anonymisierung: persönliche Angaben werden durch Platzhalter wie [PERSON_1] ersetzt.
// Die Zuordnung bleibt verschlüsselt in der App, damit Antworten aus dem Internet
// später wieder mit den echten Angaben zusammengeführt werden können.

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Fehlertolerante Suche: Texterkennung verwechselt oft Buchstaben (Mül1er, MUELLER, Mu1ler, Sch0lz).
// Für Wörter ab 4 Zeichen wird jedes Zeichen durch die typischen Verwechslungen ersetzt.
const CONF = {
  a: '(?:a|ä|ae|à|á|@)', ä: '(?:ä|ae|a)', o: '(?:o|0|ö|ó)', ö: '(?:ö|oe|o|0)', u: '(?:u|ü|v)', ü: '(?:ü|ue|u|ii|ü)',
  i: '[i1l|!íì]', l: '[l1i|!I]', '1': '[1li|!]', '0': '[0o]', e: '[eéèc]', s: '[s5$]', ß: '(?:ß|ss|B|8)', b: '[b8]', g: '[g9q]',
  m: '(?:m|rn|nn|ni)', n: '(?:n|ri)', rn: '(?:rn|m)', c: '[ce]', z: '[z2]', t: '[tf]', f: '[ft]', h: '[hb]', ' ': '[\\s.-]*', '-': '[\\s.-]*',
};
export function fuzzyPattern(word) {
  const w = word.trim().toLowerCase();
  if (w.length < 4) return esc(word.trim());
  let out = '';
  for (let i = 0; i < w.length; i++) {
    if (w[i] === 'r' && w[i + 1] === 'n') { out += CONF.rn; i++; continue; }
    out += CONF[w[i]] || esc(w[i]);
  }
  return out;
}
const fuzzyRe = (word) => new RegExp(`(?<![A-Za-zÄÖÜäöüß0-9])${fuzzyPattern(word)}(?![A-Za-zÄÖÜäöüß0-9])`, 'gi');
const U = 'A-ZÄÖÜ';
const Lw = 'a-zäöüß';

export const DETECTORS = [
  { id: 'profile', label: 'Meine Profildaten (Name, Geburtsdatum, Adresse …)', on: true },
  { id: 'names', label: 'Namen nach Herr/Frau/Dr./Patient', on: true },
  { id: 'dates', label: 'Datumsangaben', on: true },
  { id: 'contact', label: 'Telefon, E-Mail, Fax', on: true },
  { id: 'address', label: 'Straßen, Postleitzahlen und Orte', on: true },
  { id: 'ids', label: 'Versicherten-, Fall- und Patientennummern, IBAN', on: true },
  { id: 'doctors', label: 'Praxis-/Kliniknamen und Ärzte', on: false },
];

function profileValues(p) {
  if (!p) return [];
  const vals = [];
  const add = (v, cat) => { if (v && String(v).trim().length >= 2) vals.push([String(v).trim(), cat]); };
  add([p.firstName, p.lastName].filter(Boolean).join(' '), 'PERSON');
  add([p.lastName, p.firstName].filter(Boolean).join(', '), 'PERSON');
  add(p.lastName, 'PERSON'); add(p.firstName, 'PERSON');
  if (p.birthDate) {
    const [y, m, d] = p.birthDate.split('-');
    add(`${d}.${m}.${y}`, 'GEBURTSDATUM'); add(`${+d}.${+m}.${y}`, 'GEBURTSDATUM'); add(`${d}.${m}.${y.slice(2)}`, 'GEBURTSDATUM');
  }
  add(p.street, 'ADRESSE'); add(p.city, 'ORT'); add(p.zip, 'PLZ'); add(p.insuranceNo, 'VERSICHERTENNR'); add(p.phone, 'TELEFON'); add(p.email, 'EMAIL');
  return vals.sort((a, b) => b[0].length - a[0].length);
}

export function anonymize(text, { profile, enabled, extra = [], map = {} }) {
  const rev = new Map(Object.entries(map).map(([k, v]) => [v, k]));
  const counters = {};
  for (const k of Object.keys(map)) { const m = /^\[([A-ZÄÖÜ]+)_(\d+)\]$/.exec(k); if (m) counters[m[1]] = Math.max(counters[m[1]] || 0, +m[2]); }
  const ph = (orig, cat) => {
    const key = orig.trim();
    if (rev.has(key)) return rev.get(key);
    counters[cat] = (counters[cat] || 0) + 1;
    const p = `[${cat}_${counters[cat]}]`;
    rev.set(key, p); map[p] = key;
    return p;
  };
  const on = (id) => enabled[id] !== false;
  let t = text;
  const rep = (re, cat, group = 0) => {
    t = t.replace(re, (...m) => {
      const full = m[0];
      const g = m[group];
      if (!g || /^\[[A-ZÄÖÜ]+_\d+\]$/.test(g)) return full;
      return full.replace(g, ph(g, cat));
    });
  };

  // Eigene Schwärz-Liste (Profil → „Immer schwärzen“) gilt IMMER, auch wenn andere Erkennungen ausgeschaltet sind
  const own = [...extra, ...String(profile?.extraTerms || '').split(/[,;\n]/)].map((x) => x.trim()).filter((x) => x.length >= 2);
  for (const x of [...new Set(own)].sort((a, b) => b.length - a.length)) rep(fuzzyRe(x), 'PRIVAT');
  if (on('profile')) for (const [v, cat] of profileValues(profile)) rep(/^[\d.]+$/.test(v) || v.length < 4 ? new RegExp(`(?<![A-Za-zÄÖÜäöüß0-9])${esc(v)}(?![A-Za-zÄÖÜäöüß0-9])`, 'gi') : fuzzyRe(v), cat);
  if (on('contact')) {
    rep(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, 'EMAIL');
    rep(/(?:\+49|0049|\b0)[1-9][\d\s/()-]{5,}\d/g, 'TELEFON');
  }
  if (on('ids')) {
    rep(/\b[A-Z]\d{9}\b/g, 'VERSICHERTENNR');
    rep(/\bDE\d{2}(?:\s?\d{4}){4}\s?\d{2}\b/g, 'IBAN');
    rep(/((?:Fall|Patienten|Pat\.?|Auftrags|Versicherten|Kassen|Mitglieds|Akten|Proben|Labor|Barcode|Befund)[- ]?(?:Nr\.?|nummer|ID|-ID)|Aufnahme-?Nr\.?|ID)\s*[:.]?\s*([A-Za-z0-9/-]*\d[A-Za-z0-9/-]{2,})/gi, 'NUMMER', 2);
    rep(/(Geb\.?[- ]?(?:Datum|dat\.?)?|geboren(?: am)?|geb\. am|\*)\s*:?\s*(\d{1,2}\.\d{1,2}\.\d{2,4})/gi, 'GEBURTSDATUM', 2);
  }
  if (on('address')) {
    rep(new RegExp(`\\b[${U}][${Lw}-]*(?:straße|strasse|str\\.|weg|gasse|platz|allee|ring|damm|ufer|chaussee|steig|pfad)\\s*\\d+\\s*[a-zA-Z]?\\b`, 'g'), 'ADRESSE');
    rep(new RegExp(`\\b[${U}][${Lw}]+(?:-[${U}][${Lw}]+)?\\s+(?:Straße|Str\\.|Weg|Platz|Allee|Ring)\\s*\\d+\\s*[a-zA-Z]?\\b`, 'g'), 'ADRESSE');
    rep(new RegExp(`\\b(D-)?\\d{5}\\s+[${U}][${Lw}]+(?:[ -](?:am|an der|im|bei)?\\s?[${U}][${Lw}]+)?`, 'g'), 'ORT');
  }
  if (on('names')) {
    rep(new RegExp(`(?:Herrn?|Frau|Hr\\.|Fr\\.|Patient(?:in)?|Pat\\.|Name|Versicherte[rn]?)\\s*:?\\s+((?:[${U}][${Lw}]+[- ]?){1,3})`, 'g'), 'PERSON', 1);
    rep(new RegExp(`(?:Name,\\s*Vorname|Nachname|Vorname)\\s*:?\\s*((?:[${U}][${Lw}]+[,]?\\s?){1,3})`, 'g'), 'PERSON', 1);
  }
  if (on('doctors')) {
    rep(new RegExp(`((?:Prof\\.\\s*)?(?:Dr\\.|Dipl\\.-Med\\.)\\s*(?:med\\.\\s*)?(?:(?:univ\\.|habil\\.)\\s*)?(?:[${U}]\\.\\s*)?(?:[${U}][${Lw}]+(?:-[${U}][${Lw}]+)?\\s?){1,2})`, 'g'), 'ARZT', 1);
    rep(new RegExp(`((?:Praxis|Klinikum|Klinik|Krankenhaus|MVZ|Gemeinschaftspraxis|Uniklinik|Universitätsklinikum|Radiologie|Labor)\\s+(?:für\\s+[${U}${Lw}]+\\s+)?(?:[${U}][${Lw}.-]+\\s?){1,3})`, 'g'), 'EINRICHTUNG', 1);
  }
  if (on('dates')) rep(/\b\d{1,2}\.\s?\d{1,2}\.\s?(?:19|20)?\d{2}\b/g, 'DATUM');
  return { text: t, map };
}

// Platzhalter in einem (z. B. aus dem Internet kommenden) Text zurück in echte Angaben verwandeln
export function deanonymize(text, map) {
  let t = text;
  const keys = Object.keys(map).sort((a, b) => b.length - a.length);
  for (const k of keys) {
    const inner = k.slice(1, -1);
    t = t.replace(new RegExp(`\\[?\\s*${esc(inner)}(?!\\d)\\s*\\]?`, 'g'), map[k]);
  }
  return t;
}

export function countPlaceholders(text) {
  return (text.match(/\[[A-ZÄÖÜ]+_\d+\]/g) || []).length;
}

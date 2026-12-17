// PDF-Erzeugung (jsPDF, offline): Laufzettel für den Arztbesuch und Erklär-Bericht.
import { loadScript } from './importers.js';

const clean = (s) => String(s ?? '')
  .replace(/[“”„]/g, '"').replace(/[‘’‚]/g, "'").replace(/[–—]/g, '-').replace(/…/g, '...')
  .replace(/≥/g, '>=').replace(/≤/g, '<=').replace(/→/g, '->').replace(/↑/g, '(hoch)').replace(/↓/g, '(niedrig)')
  .replace(/µ/g, 'µ').replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/g, '');

class Writer {
  constructor(title) {
    this.doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' });
    this.W = 210; this.M = 16; this.y = 18; this.title = title;
  }
  need(h) { if (this.y + h > 280) { this.doc.addPage(); this.y = 18; } }
  h1(t, sub) {
    const d = this.doc;
    d.setFillColor(15, 118, 110); d.rect(0, 0, this.W, 28, 'F');
    d.setTextColor(255); d.setFont('helvetica', 'bold'); d.setFontSize(18); d.text(clean(t), this.M, 13);
    d.setFont('helvetica', 'normal'); d.setFontSize(10); if (sub) d.text(clean(sub), this.M, 21);
    d.setTextColor(20); this.y = 36;
  }
  h2(t) {
    this.y += 3; this.need(14); const d = this.doc;
    d.setFont('helvetica', 'bold'); d.setFontSize(12.5); d.setTextColor(15, 118, 110);
    d.text(clean(t), this.M, this.y); this.y += 1.8;
    d.setDrawColor(15, 118, 110); d.setLineWidth(0.4); d.line(this.M, this.y, this.W - this.M, this.y);
    d.setTextColor(20); this.y += 5.5;
  }
  p(t, { size = 10.5, bold = false, indent = 0, color } = {}) {
    const d = this.doc; d.setFont('helvetica', bold ? 'bold' : 'normal'); d.setFontSize(size);
    if (color) d.setTextColor(...color);
    const lines = d.splitTextToSize(clean(t), this.W - 2 * this.M - indent);
    for (const l of lines) { this.need(5.5); d.text(l, this.M + indent, this.y); this.y += size * 0.47; }
    d.setTextColor(20); this.y += 1.2;
  }
  bullet(t, opts = {}) {
    this.need(6); this.doc.setFontSize(10.5); this.doc.text('•', this.M + 1, this.y);
    this.p(t, { ...opts, indent: 6 });
  }
  check(t) {
    this.need(7); const d = this.doc; d.setDrawColor(90); d.setLineWidth(0.3); d.rect(this.M + 0.5, this.y - 3.4, 3.8, 3.8);
    this.p(t, { indent: 7 });
  }
  kv(k, v) {
    if (!v) return; this.need(6); const d = this.doc;
    d.setFont('helvetica', 'bold'); d.setFontSize(10.5); d.text(clean(k), this.M, this.y);
    d.setFont('helvetica', 'normal');
    const lines = d.splitTextToSize(clean(v), this.W - 2 * this.M - 45);
    lines.forEach((l, i) => { if (i) this.need(5.5); d.text(l, this.M + 45, this.y); this.y += 4.9; });
    this.y += 0.6;
  }
  table(head, rows, widths) {
    const d = this.doc; const x0 = this.M; const total = this.W - 2 * this.M;
    const ws = widths.map((w) => w * total);
    const drawRow = (cells, bold, fill) => {
      d.setFont('helvetica', bold ? 'bold' : 'normal'); d.setFontSize(9.5);
      const wrapped = cells.map((c, i) => d.splitTextToSize(clean(c), ws[i] - 2.5));
      const h = Math.max(...wrapped.map((w) => w.length)) * 4.3 + 2.4;
      this.need(h + 1);
      if (fill) { d.setFillColor(...fill); d.rect(x0, this.y - 4, total, h, 'F'); }
      let x = x0;
      wrapped.forEach((w, i) => { d.text(w, x + 1.2, this.y); x += ws[i]; });
      this.y += h; d.setDrawColor(210); d.setLineWidth(0.2); d.line(x0, this.y - 4, x0 + total, this.y - 4);
    };
    drawRow(head, true, [230, 244, 242]);
    rows.forEach((r) => (Array.isArray(r) ? drawRow(r, false, null) : drawRow(r.cells, false, r.fill)));
    this.y += 2;
  }
  lines(n, label) {
    if (label) this.p(label, { size: 9.5, color: [90, 90, 90] });
    const d = this.doc; d.setDrawColor(170); d.setLineWidth(0.2);
    for (let i = 0; i < n; i++) { this.need(8); this.y += 6.5; d.line(this.M, this.y, this.W - this.M, this.y); }
    this.y += 4;
  }
  footer(note) {
    const d = this.doc; const n = d.getNumberOfPages();
    for (let i = 1; i <= n; i++) {
      d.setPage(i); d.setFont('helvetica', 'normal'); d.setFontSize(7.8); d.setTextColor(120);
      d.text(d.splitTextToSize(clean(note), this.W - 2 * this.M - 20), this.M, 289);
      d.text(`Seite ${i}/${n}`, this.W - this.M, 289, { align: 'right' });
    }
  }
  blob() { return this.doc.output('blob'); }
}

async function ready() { await loadScript('lib/jspdf.umd.min.js'); }
const de = (iso) => iso ? iso.split('-').reverse().join('.') : '';

// z: Laufzettel-Daten (siehe app.js buildLaufzettel)
// Hinweis für Grundwissen, das noch nicht gegen eine Quelle geprüft ist
const NB = (x) => (x && (x.q || (x.src && x.src !== 'eingebaut'))) ? '' : ' (nicht durch Quelle bestätigt)';

export async function laufzettelPDF(z) {
  await ready();
  const w = new Writer('Laufzettel');
  w.h1('Laufzettel für den Arztbesuch', [z.doctor && `Termin bei: ${z.doctor}`, z.date && `am ${de(z.date)}`].filter(Boolean).join('  ·  ') || `Erstellt am ${new Date().toLocaleDateString('de-DE')}`);
  if (z.person) {
    w.h2('Zur Person');
    w.kv('Name:', z.person.name); w.kv('Geburtsdatum:', de(z.person.birthDate)); w.kv('Krankenkasse:', z.person.insurer);
    w.kv('Versichertennr.:', z.person.insuranceNo); w.kv('Hausarzt:', z.person.gp); w.kv('Notfallkontakt:', z.person.emergency);
  }
  if (z.reason) { w.h2('Anlass / Worum es heute geht'); w.p(z.reason); }
  if (z.complaints) { w.h2('Aktuelle Beschwerden'); w.p(z.complaints); }
  if (z.symptoms?.length) { w.h2('Beschwerde-Tagebuch (Auszug)'); w.table(['Datum', 'Eintrag', 'Stärke'], z.symptoms.map((s) => [de(s.date), s.text, s.severity ? s.severity + '/10' : '']), [0.16, 0.7, 0.14]); }
  if (z.diagnoses) { w.h2('Bekannte Diagnosen / Vorerkrankungen'); z.diagnoses.split('\n').filter(Boolean).forEach((x) => w.bullet(x)); }
  if (z.allergies) { w.h2('Allergien / Unverträglichkeiten'); w.p(z.allergies, { bold: true, color: [170, 30, 30] }); }
  if (z.meds?.length) {
    w.h2('Aktuelle Medikamente');
    w.table(['Medikament', 'Dosis', 'Einnahme', 'Wofür'], z.meds.map((m) => [m.name, m.dose, m.schedule, m.reason]), [0.32, 0.18, 0.2, 0.3]);
  }
  if (z.interactions?.length) { w.h2('Mögliche Wechselwirkungen (bitte prüfen)'); z.interactions.forEach((i) => w.bullet(i)); }
  if (z.findings?.length) {
    w.h2('Relevante Befunde');
    for (const f of z.findings) {
      w.p(`${f.title}${f.date ? ' (' + de(f.date) + ')' : ''}${f.doctor ? ' - ' + f.doctor : ''}`, { bold: true });
      if (f.abnormal?.length) w.table(['Wert', 'Ergebnis', 'Normbereich', ''], f.abnormal.map((a) => ({ cells: [a.name, `${a.raw} ${a.unit}`, `${a.lo === 0 ? '<' : a.lo}${a.hi < 999 && a.hi !== Infinity ? ' - ' + a.hi : '+'}`, a.status], fill: a.status === 'hoch' ? [253, 236, 234] : [234, 241, 253] })), [0.34, 0.24, 0.26, 0.16]);
      if (f.summary) w.p(f.summary, { size: 9.5 });
    }
  }
  if (z.questions?.length) { w.h2('Meine Fragen'); z.questions.forEach((q) => w.check(q)); }
  w.h2('Notizen des Arztes / der Ärztin');
  w.lines(z.noteLines || 7);
  w.h2('Vereinbarte nächste Schritte');
  w.check('Nächster Termin: ____________________');
  w.check('Neue/geänderte Medikamente: ____________________');
  w.check('Überweisung / Untersuchung: ____________________');
  w.footer('Selbst erstellt mit „Meine Gesundheit“ (offline). Angaben ohne Gewähr, keine ärztliche Bewertung. Erstellt am ' + new Date().toLocaleDateString('de-DE') + '.');
  return w.blob();
}

export async function reportPDF(doc, a) {
  await ready();
  const w = new Writer('Erklärung');
  w.h1('Erklärung zum Dokument', `${doc.title}${doc.date ? ' · ' + de(doc.date) : ''}`);
  w.p('Hinweis: Automatisch und offline erstellt. Die Erklärungen sind vereinfacht und können Fehler enthalten. Sie ersetzen keine ärztliche Beratung.', { size: 9, color: [150, 60, 0] });
  if (a.abnormal.length) {
    w.h2('Auffällige Werte');
    w.table(['Wert', 'Ergebnis', 'Normbereich', 'Bedeutung'], a.abnormal.map((l) => [l.name, `${l.raw} ${l.unit} (${l.status})`, `${l.lo} - ${l.hi === Infinity ? '' : l.hi}${l.refSrc === 'Normbereich laut Dokument' ? '' : NB(l)}`, l.hint]), [0.2, 0.2, 0.17, 0.43]);
  }
  if (a.actions.length) { w.h2('Was laut Dokument zu beachten ist'); a.actions.forEach((s) => w.bullet(s)); }
  if (a.terms.length) { w.h2('Fachbegriffe'); a.terms.forEach((t) => w.bullet(`${t.hit || t.t}: ${t.e}${NB(t)}`)); }
  if (a.abbr.length) { w.h2('Abkürzungen'); a.abbr.forEach((t) => w.bullet(`${t.t} = ${t.e}${NB(t)}`)); }
  if (a.icd.length) { w.h2('Diagnoseschlüssel (ICD-10)'); a.icd.forEach((c) => w.bullet(`${c.code}${c.zusatz ? ' (' + c.zusatz + ')' : ''}: ${c.common || c.chapter}`)); }
  if (a.meds.length) { w.h2('Erwähnte Medikamente'); a.meds.forEach((m) => w.bullet(`${m.n}: ${m.f}. ${m.b}${NB(m)}${m.tip ? ' Empfehlung (vorsichtiger Rat, ohne Quellenbeleg): ' + m.tip : ''}`)); }
  if (a.interactions.length) { w.h2('Mögliche Wechselwirkungen'); a.interactions.forEach((i) => w.bullet(i.msg + NB(i))); }
  if (a.decoded.length) { w.h2('Wortbestandteile weiterer Fachwörter'); a.decoded.forEach((d) => w.bullet(`${d.word}: ${d.parts.join(' + ')}`)); }
  if (a.labs.length) {
    w.h2('Alle erkannten Laborwerte');
    w.table(['Wert', 'Ergebnis', 'Normbereich', 'Einordnung'], a.labs.map((l) => [l.name, `${l.raw} ${l.unit}`, `${l.lo} - ${l.hi === Infinity ? '' : l.hi} (${l.refSrc === 'Normbereich laut Dokument' ? 'Dok.' : 'App'})`, l.status]), [0.3, 0.22, 0.3, 0.18]);
  }
  w.footer('Meine Gesundheit (offline) · Automatische Erklärung ohne Gewähr · ' + new Date().toLocaleDateString('de-DE'));
  return w.blob();
}

const SLOTS = ['morgens', 'mittags', 'abends', 'nachts'];
const fmtN = (x) => x === 0.5 ? '½' : String(x).replace('.', ',');

// Tablettenplan / Reiseplan
export async function medPlanPDF(z) {
  await ready();
  const w = new Writer('Tablettenplan');
  const days = z.from && z.to ? Math.max(1, Math.round((new Date(z.to) - new Date(z.from)) / 86400000) + 1) : 0;
  w.h1(z.title || 'Mein Tablettenplan', days ? `${de(z.from)} bis ${de(z.to)} · ${days} Tage` : `Stand ${new Date().toLocaleDateString('de-DE')}`);
  if (z.person) { w.kv('Name:', z.person.name); w.kv('Geburtsdatum:', de(z.person.birthDate)); }
  if (z.allergies) w.p('Allergien/Unverträglichkeiten: ' + z.allergies, { bold: true, color: [170, 30, 30] });
  w.h2('Einnahme');
  w.table(['Medikament', 'Stärke', 'Mo', 'Mi', 'Ab', 'Na', days ? 'Benötigt' : 'Wofür'], z.meds.map((m) => {
    const s = m.sched;
    const perDay = s.reduce((a, b) => a + b, 0);
    return [m.name, m.dose || '', ...[0, 1, 2, 3].map((i) => s[i] ? fmtN(s[i]) : (m.asNeeded && i === 0 ? 'b. B.' : '')), days ? (perDay ? `${Math.ceil(perDay * (days + (z.reserve || 0)))} Stück` : 'nach Bedarf') : (m.reason || '')];
  }), [0.3, 0.14, 0.07, 0.07, 0.07, 0.07, 0.28]);
  if (days) w.p(`Benötigte Menge = Tagesmenge × (${days} Reisetage + ${z.reserve || 0} Reservetage). Bitte rechtzeitig Rezepte besorgen.`, { size: 9, color: [90, 90, 90] });
  const notes = z.meds.filter((m) => m.hint);
  if (notes.length) { w.h2('Was beachten'); notes.forEach((m) => w.bullet(`${m.name}: ${m.hint}${m.hintQ ? '' : ' (nicht durch Quelle bestätigt)'}`)); }
  if (z.interactions?.length) { w.h2('Mögliche Wechselwirkungen (in der Apotheke nachfragen)'); z.interactions.forEach((i) => w.bullet(i)); }
  if (days) {
    w.h2('Reise-Tipps');
    [...(z.travelHints || []),
      'Medikamente im Handgepäck mitnehmen, möglichst in Originalverpackung, mit diesem Plan und dem Medikationsplan.',
      'Bei Zeitverschiebung: Einnahmezeiten schrittweise anpassen; bei Insulin, Pille oder Blutverdünnern vorher ärztlich/in der Apotheke beraten lassen.',
      'Bei Erbrechen oder Durchfall können Tabletten schlechter wirken (z. B. Pille). Einige Medikamente (z. B. Metformin, SGLT2-Hemmer, Entwässerungstabletten) müssen dann evtl. pausiert werden – vorher klären.',
      'Hitze: Medikamente nicht im Auto liegen lassen; Insulin und manche Sprays kühl lagern.',
      'Für Flugreisen mit Spritzen/Betäubungsmitteln: ärztliche Bescheinigung (ggf. Schengen-Formular) mitnehmen.'].forEach((t) => w.bullet(t));
    w.h2('Abhak-Liste');
    const used = [0, 1, 2, 3].filter((i) => z.meds.some((m) => m.sched[i]));
    const start = new Date(z.from);
    const rows = [];
    for (let d = 0; d < days; d++) {
      const dt = new Date(start.getTime() + d * 86400000);
      rows.push([dt.toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' }), ...used.map(() => '[   ]')]);
    }
    w.table(['Tag', ...used.map((i) => SLOTS[i])], rows, [0.28, ...used.map(() => 0.72 / used.length)]);
  }
  w.footer('Selbst erstellt mit „Meine Gesundheit“. Ohne Gewähr – maßgeblich ist der ärztliche Medikationsplan.');
  return w.blob();
}

// Rückfrage für die Apotheke
export async function pharmacyPDF(z) {
  await ready();
  const w = new Writer('Apotheke');
  w.h1('Rückfrage für die Apotheke', `Erstellt am ${new Date().toLocaleDateString('de-DE')}`);
  w.p('Bitte prüfen Sie meine Medikamente auf Wechselwirkungen und Einnahmefehler. Die folgenden Hinweise hat eine Offline-App automatisch erstellt – sie können unvollständig sein.', { size: 10 });
  if (z.person) { w.kv('Name:', z.person.name); w.kv('Geburtsdatum:', de(z.person.birthDate)); }
  if (z.allergies) w.kv('Allergien:', z.allergies);
  if (z.diagnoses) w.kv('Erkrankungen:', z.diagnoses.replace(/\n/g, ', '));
  w.h2('Meine Medikamente');
  w.table(['Medikament', 'Stärke', 'Einnahme', 'Wofür'], z.meds.map((m) => [m.name, m.dose || '', m.schedule || '', m.reason || '']), [0.34, 0.16, 0.18, 0.32]);
  w.p('Zusätzlich rezeptfrei / pflanzlich / Nahrungsergänzung:', { bold: true });
  w.lines(2);
  w.h2('Von der App gefundene mögliche Wechselwirkungen');
  if (z.interactions.length) z.interactions.forEach((i) => w.bullet(`${i.between.join(' + ')}: ${i.msg}${NB(i)}`));
  else w.p('Keine bekannten Kombinationen gefunden (das heißt nicht, dass es keine gibt).');
  const hints = z.meds.filter((m) => m.hint);
  if (hints.length) { w.h2('Hinweise zu einzelnen Medikamenten'); hints.forEach((m) => w.bullet(`${m.name}: ${m.hint}${m.hintQ ? '' : ' (nicht durch Quelle bestätigt)'}`)); }
  if (z.unknown?.length) { w.h2('Nicht in der App-Datenbank (bitte besonders prüfen)'); z.unknown.forEach((n) => w.bullet(n)); }
  w.h2('Meine Fragen');
  z.questions.forEach((q) => w.check(q));
  w.h2('Antwort / Notizen der Apotheke');
  w.lines(6);
  w.footer('Erstellt mit „Meine Gesundheit“ (offline). Automatische Hinweise ohne Gewähr, keine pharmazeutische Bewertung.');
  return w.blob();
}

export async function labTrendPDF(z) {
  await ready();
  const w = new Writer('Laborverlauf');
  w.h1('Meine Laborwerte im Verlauf', `Stand ${new Date().toLocaleDateString('de-DE')}${z.person ? ' – ' + z.person : ''}`);
  w.p('„hoch“/„niedrig“ = außerhalb des Normbereichs. Normbereich laut Befund, sonst Richtwert der App (nicht durch Quelle bestätigt).', { size: 8 });
  const cols = z.dates.slice(-5);
  const wName = 0.22, wNorm = 0.16, wc = (1 - wName - wNorm) / Math.max(cols.length, 1);
  w.table(['Wert', ...cols.map(de), 'Normbereich'], z.rows.map((r) => ({ cells: [r.name + (r.unit ? ` (${r.unit})` : ''), ...cols.map((d) => { const v = r.vals[d]; return v ? `${v.raw}${v.status === 'hoch' ? ' (hoch)' : v.status === 'niedrig' ? ' (niedrig)' : ''}` : ''; }), r.norm], fill: cols.some((d) => ['hoch', 'niedrig'].includes(r.vals[d]?.status)) ? [253, 243, 232] : null })), [wName, ...cols.map(() => wc), wNorm]);
  if (z.dates.length > 5) w.p(`Nur die letzten 5 Befunddaten gezeigt (insgesamt ${z.dates.length}).`, { size: 8 });
  w.footer('Automatisch aus Befunden gelesen – bitte mit den Originalbefunden vergleichen. Erstellt mit „Meine Gesundheit“.');
  return w.blob();
}
export async function contactsPDF(z) {
  await ready();
  const w = new Writer('Kontakte');
  w.h1('Wichtige Kontakte & Notfallinfos', `Stand ${new Date().toLocaleDateString('de-DE')}`);
  w.kv('Name:', z.person?.name); w.kv('Geburtsdatum:', de(z.person?.birthDate)); w.kv('Blutgruppe:', z.bloodType); w.kv('Allergien:', z.allergies);
  w.p('Notruf 112 · Ärztlicher Bereitschaftsdienst 116 117', { bold: true, color: [170, 30, 30] });
  w.h2('Kontakte');
  w.table(['Art', 'Name', 'Telefon', 'Adresse / Notiz'], z.contacts.map((c) => [c.role, [c.name, c.person].filter(Boolean).join('\n'), [c.phone, c.fax && 'Fax ' + c.fax].filter(Boolean).join('\n'), [c.address, c.hours && 'Zeiten: ' + c.hours, c.email, c.note].filter(Boolean).join('\n')]), [0.2, 0.28, 0.18, 0.34]);
  if (z.meds?.length) { w.h2('Aktuelle Medikamente'); z.meds.forEach((m) => w.bullet(m)); }
  w.footer('Erstellt mit „Meine Gesundheit“.');
  return w.blob();
}

// Gesundheits-Zusammenfassung (Kurzakte) zum Ausdrucken
export async function summaryPDF(z) {
  await ready();
  const w = new Writer('Zusammenfassung');
  w.h1('Meine Gesundheits-Zusammenfassung', `Stand ${new Date().toLocaleDateString('de-DE')} – selbst zusammengestellt`);
  w.h2('Zur Person');
  w.kv('Name:', z.p.name); w.kv('Geburtsdatum:', de(z.p.birthDate)); w.kv('Adresse:', z.p.address); w.kv('Krankenkasse:', z.p.insurer); w.kv('Versichertennr.:', z.p.insuranceNo);
  w.kv('Blutgruppe:', z.p.bloodType); w.kv('Notfallkontakt:', z.p.emergency);
  if (z.allergies) { w.h2('Allergien / Unverträglichkeiten'); w.p(z.allergies, { bold: true, color: [170, 30, 30] }); }
  if (z.diagnoses.length) { w.h2('Diagnosen / Vorerkrankungen'); z.diagnoses.forEach((d) => w.bullet(d)); }
  if (z.icd.length) { w.h2('Diagnoseschlüssel aus Dokumenten (ICD-10)'); w.table(['Code', 'Bedeutung', 'Quelle'], z.icd.map((c) => [c.code + (c.zusatz ? ' (' + c.zusatz + ')' : ''), c.text, c.src]), [0.16, 0.5, 0.34]); }
  if (z.surgeries) { w.h2('Operationen / Krankenhausaufenthalte'); z.surgeries.split('\n').filter(Boolean).forEach((x) => w.bullet(x)); }
  if (z.implants) { w.h2('Implantate / Schrittmacher / Stents'); w.p(z.implants); }
  if (z.livingWill || z.poa || z.organDonation) { w.h2('Patientenverfügung, Vollmacht, Organspende'); w.kv('Patientenverfügung:', z.livingWill); w.kv('Vorsorgevollmacht:', z.poa); w.kv('Organspende:', z.organDonation); }
  if (z.vaccs && z.vaccs.length) { w.h2('Impfungen'); w.table(['Impfung', 'Datum', 'Nächste Auffrischung'], z.vaccs.map((v) => [v.name, de(v.date), v.next ? de(v.next) : '']), [0.45, 0.25, 0.3]); }
  if (z.meds.length) { w.h2('Aktuelle Medikamente'); w.table(['Medikament', 'Stärke', 'Einnahme', 'Wofür'], z.meds.map((m) => [m.name, m.dose || '', m.schedule || '', m.reason || '']), [0.32, 0.18, 0.2, 0.3]); }
  if (z.labs.length) { w.h2('Zuletzt auffällige Laborwerte'); w.table(['Wert', 'Ergebnis', 'Normbereich', 'Datum'], z.labs.map((l) => ({ cells: [l.name, `${l.raw} ${l.unit} (${l.status})`, `${l.lo} - ${l.hi === Infinity ? '' : l.hi}`, de(l.date)], fill: l.status === 'hoch' ? [253, 236, 234] : [234, 241, 253] })), [0.3, 0.28, 0.24, 0.18]); }
  if (z.docs.length) { w.h2('Wichtige Unterlagen (neueste zuerst)'); w.table(['Datum', 'Dokument', 'Arzt / Klinik', 'Original liegt'], z.docs.map((d) => [de(d.date), d.title, d.doctor || '', d.storage || '']), [0.14, 0.36, 0.28, 0.22]); }
  if (z.contacts.length) { w.h2('Behandelnde Ärzte & Kontakte'); w.table(['Art', 'Name', 'Telefon'], z.contacts.map((c) => [c.role, c.name, c.phone || '']), [0.3, 0.45, 0.25]); }
  if (z.symptoms.length) { w.h2('Aktuelle Beschwerden (letzte 14 Tage)'); z.symptoms.forEach((x) => w.bullet(`${de(x.date)}: ${x.text}${x.severity ? ' (' + x.severity + '/10)' : ''}`)); }
  w.footer('Von der Patientin/dem Patienten selbst zusammengestellt mit „Meine Gesundheit“. Ohne Gewähr auf Vollständigkeit – bitte Originalbefunde beachten.');
  return w.blob();
}

// Passwort-QR-Code zum Ausdrucken: Entsperren durch Scannen, dazu das Passwort lesbar (falls die Kamera ausfällt)
export async function passwordQrPDF({ qrPng, password, showPlain }) {
  await ready();
  const w = new Writer('Passwort-Karte');
  w.h1('Meine Gesundheit – Passwort-Karte', `Erstellt am ${new Date().toLocaleDateString('de-DE')}`);
  w.p('Diese Karte ist der Schlüssel zu allen Gesundheitsdaten. Wer sie hat, kann die App öffnen. Sicher aufbewahren (z. B. Ordner zu Hause und eine Kopie bei einer Vertrauensperson), nie zusammen mit dem Tablet.', { bold: true, color: [180, 35, 24] });
  w.y += 2;
  const size = 80;
  w.doc.addImage(qrPng, 'PNG', (w.W - size) / 2, w.y, size, size);
  w.y += size + 6;
  w.p('So geht es: App öffnen → „Mit Passwort-QR-Code entsperren“ → Kamera auf diesen Code halten.', { size: 11 });
  if (showPlain) {
    w.h2('Passwort zum Abtippen');
    w.doc.setFont('courier', 'bold'); w.doc.setFontSize(15);
    const lines = w.doc.splitTextToSize(password, w.W - 2 * w.M);
    for (const l of lines) { w.doc.text(l, w.M, w.y); w.y += 7; }
    w.y += 2;
    w.p('Groß-/Kleinschreibung und Leerzeichen genau so eingeben.', { size: 9.5, color: [90, 90, 90] });
  }
  w.h2('Wenn das Passwort geändert wird');
  w.p('Diese Karte gilt dann nicht mehr. Neue Karte drucken und diese vernichten (zerreißen, Schredder).');
  w.footer('Meine Gesundheit · Passwort-Karte · vertraulich');
  return w.blob();
}

// Notfall-Infokarte: eine Seite für Ersthelfer/Arzt + Karte zum Ausschneiden und Falten (Scheckkartengröße)
// z: { p, allergies, diagnoses[], meds[{name,dose,schedule,crit}], implants, emergency, livingWill, poa, organDonation, doctor }
export async function emergencyCardPDF(z) {
  await ready();
  const stand = new Date().toLocaleDateString('de-DE');
  const w = new Writer('Notfall-Information');
  const d = w.doc;
  d.setFillColor(180, 35, 24); d.rect(0, 0, w.W, 26, 'F');
  d.setTextColor(255); d.setFont('helvetica', 'bold'); d.setFontSize(20); d.text('NOTFALL-INFORMATION', w.M, 13);
  d.setFont('helvetica', 'normal'); d.setFontSize(10); d.text(clean(`Stand ${stand} – selbst zusammengestellt, ohne Gewähr`), w.M, 20.5);
  d.setTextColor(20); w.y = 34;
  w.kv('Name:', z.p.name); w.kv('Geburtsdatum:', de(z.p.birthDate)); w.kv('Blutgruppe:', z.p.bloodType || 'unbekannt');
  w.kv('Notfallkontakt:', z.emergency); w.kv('Hausarzt:', z.doctor);
  w.h2('Allergien / Unverträglichkeiten');
  w.p(z.allergies || 'keine bekannt', { bold: true, color: z.allergies ? [170, 30, 30] : undefined });
  if (z.diagnoses.length) { w.h2('Wichtige Diagnosen'); w.p(z.diagnoses.join(' · ')); }
  w.h2('Aktuelle Medikamente');
  if (z.meds.length) w.table(['Medikament', 'Stärke', 'Einnahme', 'Hinweis'], z.meds.map((m) => ({ cells: [m.name, m.dose || '', m.schedule || '', m.crit || ''], fill: m.crit ? [253, 236, 234] : null })), [0.36, 0.18, 0.2, 0.26]);
  else w.p('keine');
  if (z.implants) { w.h2('Implantate / Schrittmacher / Stents'); w.p(z.implants, { bold: true }); }
  if (z.livingWill || z.poa || z.organDonation) { w.h2('Patientenverfügung, Vollmacht, Organspende'); w.kv('Patientenverfügung:', z.livingWill); w.kv('Vorsorgevollmacht:', z.poa); w.kv('Organspende:', z.organDonation); }
  // Karte zum Ausschneiden: links Vorderseite, rechts Rückseite, in der Mitte falten
  const CW = 85.6, CH = 54, X = (w.W - 2 * CW) / 2;
  if (w.y > 280 - CH - 14) { d.addPage(); w.y = 18; }
  const Y = 280 - CH - 4;
  d.setFont('helvetica', 'normal'); d.setFontSize(8); d.setTextColor(110);
  d.text(clean('Ausschneiden, in der Mitte falten, in die Geldbörse stecken. Bei Änderungen neu drucken.'), X, Y - 3);
  d.setLineDashPattern([1.5, 1.2], 0); d.setDrawColor(120); d.setLineWidth(0.25);
  d.rect(X, Y, 2 * CW, CH); d.line(X + CW, Y, X + CW, Y + CH);
  d.setLineDashPattern([], 0);
  const box = (x0, lines) => {
    let y = Y + 5;
    for (const [t, o = {}] of lines) {
      if (!t) continue;
      d.setFont('helvetica', o.bold ? 'bold' : 'normal'); d.setFontSize(o.size || 7.2);
      d.setTextColor(...(o.color || [20, 20, 20]));
      for (const l of d.splitTextToSize(clean(t), CW - 6)) { if (y > Y + CH - 2.5) return; d.text(l, x0 + 3, y); y += (o.size || 7.2) * 0.42; }
      y += 0.6;
    }
  };
  const red = [170, 30, 30];
  box(X, [
    ['NOTFALL-INFO', { bold: true, size: 10, color: red }],
    [z.p.name, { bold: true, size: 8.5 }],
    [`geb. ${de(z.p.birthDate)}${z.p.bloodType ? ' · Blutgruppe ' + z.p.bloodType : ''}`],
    [`Allergien: ${z.allergies || 'keine bekannt'}`, { bold: !!z.allergies, color: z.allergies ? red : undefined }],
    [z.emergency ? `Notfallkontakt: ${z.emergency}` : ''],
    [z.doctor ? `Hausarzt: ${z.doctor}` : ''],
  ]);
  const crit = z.meds.filter((m) => m.crit);
  box(X + CW, [
    [crit.length ? `ACHTUNG: ${crit.map((m) => `${m.name} (${m.crit})`).join(', ')}` : '', { bold: true, color: red }],
    [z.implants ? `Implantate: ${z.implants}` : '', { bold: true }],
    [z.diagnoses.length ? `Diagnosen: ${z.diagnoses.join(', ')}` : ''],
    [z.meds.length ? `Medikamente: ${z.meds.filter((m) => !m.crit).map((m) => m.name + (m.dose ? ' ' + m.dose : '')).join(', ')}` : ''],
    [z.livingWill ? `Patientenverfügung: ${z.livingWill}` : ''],
    [`Stand ${stand}`, { size: 6.5, color: [110, 110, 110] }],
  ]);
  w.footer(`Notfall-Information · Stand ${stand} · bei Änderung der Medikamente neu drucken`);
  return w.blob();
}

// Notfall-Papierseite: Was tun, wenn Tablet weg/kaputt, Passwort vergessen, neues Gerät. Enthält KEINE Geheimnisse – nur Linien zum Ausfüllen.
export async function rescuePagePDF({ stickName, lastBackup }) {
  await ready();
  const w = new Writer('Notfall-Anleitung');
  w.h1('Meine Gesundheit – Notfall-Anleitung', 'Zum Ausdrucken und Abheften. Enthält kein Passwort.');
  w.h2('Wo liegt was? (von Hand ausfüllen)');
  w.lines(1, 'Passwort-Karte (Ort 1):');
  w.lines(1, 'Passwort-Karte (Ort 2, z. B. bei einer Vertrauensperson):');
  w.lines(1, `USB-Stick mit den Sicherungen${stickName ? ' (in der App: „' + stickName + '“)' : ''}:`);
  w.lines(1, 'Zweiter Stick / weitere Sicherung:');
  w.lines(1, 'Ansprechperson bei Fragen (Name, Telefon):');
  if (lastBackup) w.p(`Letzte Sicherung laut App beim Ausdruck: ${new Date(lastBackup).toLocaleDateString('de-DE')}`, { size: 9.5, color: [90, 90, 90] });
  w.h2('Tablet kaputt, verloren oder neu');
  ['App „Meine Gesundheit“ auf dem neuen Tablet installieren (Ansprechperson fragen).',
    'App öffnen, ein NEUES Passwort festlegen (darf auch das alte sein).',
    'USB-Stick anstecken → Mehr → Sicherung & Austausch → „Datei öffnen“ → auf dem Stick die neueste Datei „MeineGesundheit-Auto-…“ wählen.',
    'Das Passwort der SICHERUNG eingeben (das alte Passwort von der Passwort-Karte) → „Ersetzen“.',
    'Fingerabdruck danach neu einrichten (Mehr → Sicherheit & Einstellungen → Entsperren ohne langes Tippen).'].forEach((t, i) => w.bullet(`${i + 1}. ${t}`));
  w.h2('Passwort vergessen');
  w.p('Passwort-Karte holen und den QR-Code scannen oder das Passwort abtippen. Ohne Passwort kann NIEMAND die Daten öffnen – auch nicht der Entwickler. Darum die Karte an zwei Orten aufbewahren.');
  w.h2('Fingerabdruck geht nicht mehr');
  w.p('Das ist normal, wenn ein neuer Finger im Tablet gespeichert wurde. Mit dem Passwort öffnen und den Fingerabdruck in der App neu einrichten.');
  w.h2('Stick verloren');
  w.p('Die Sicherungen sind verschlüsselt – ohne Passwort kann ein Finder sie nicht lesen. Neuen Stick kaufen, in der App koppeln und sofort eine Sicherung machen.');
  w.footer('Meine Gesundheit · Notfall-Anleitung · keine Gesundheitsdaten, kein Passwort');
  return w.blob();
}

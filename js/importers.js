// Texterkennung (Tesseract, offline), PDF-Text (pdf.js) und ePA/FHIR-Import.
const loaded = {};
export function loadScript(src) {
  if (!loaded[src]) loaded[src] = new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = src; s.onload = res; s.onerror = () => rej(new Error('Konnte ' + src + ' nicht laden'));
    document.head.appendChild(s);
  });
  return loaded[src];
}

// Bis zu zwei Erkennungs-Arbeiter parallel (Tablets haben mehrere Kerne); Aufträge laufen in einer Warteschlange.
const POOL_MAX = Math.max(1, Math.min(2, Math.floor((navigator.hardwareConcurrency || 2) / 2)));
const pool = []; // { w, busy }
const queue = [];
async function makeWorker() {
  await loadScript('lib/tesseract.min.js');
  const w = await Tesseract.createWorker('deu', 1, {
    workerPath: new URL('lib/worker.min.js', location.href).href,
    corePath: new URL('lib/', location.href).href,
    langPath: new URL('lang', location.href).href,
    gzip: false,
    cacheMethod: 'none',
    workerBlobURL: false,
    logger: (m) => { if (m.status === 'recognizing text' && w._onProgress) w._onProgress(m.progress); },
  });
  await w.setParameters({ preserve_interword_spaces: '1' });
  return w;
}
let creating = 0;
async function nextJob() {
  if (!queue.length) return;
  let slot = pool.find((x) => !x.busy && x.w);
  if (!slot && pool.length + creating < POOL_MAX && queue.length > creating) {
    creating++;
    try { slot = { w: await makeWorker(), busy: false }; pool.push(slot); } finally { creating--; }
  }
  if (!slot || slot.busy || !queue.length) return;
  const job = queue.shift();
  slot.busy = true;
  slot.w._onProgress = job.onProgress;
  try { const { data } = await slot.w.recognize(job.img); job.ok(data.text); } catch (e) { job.fail(e); }
  finally { slot.busy = false; slot.w._onProgress = null; nextJob(); }
}
export function ocrImage(blobOrCanvas, onProgress) {
  return new Promise((ok, fail) => { queue.push({ img: blobOrCanvas, onProgress, ok, fail }); nextJob(); nextJob(); });
}
export async function stopOcr() { const ws = pool.splice(0); for (const x of ws) await x.w.terminate(); }

// Bild für die Texterkennung verbessern (Graustufen + Kontrast)
export async function prepareImage(blob) {
  const bmp = await createImageBitmap(blob);
  const scale = Math.min(1, 2200 / Math.max(bmp.width, bmp.height)); // gemessen: 2200 statt 2600 ≈ 25 % schneller, gleiche Erkennung
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  const ctx = c.getContext('2d');
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  const img = ctx.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    let g = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    g = Math.max(0, Math.min(255, (g - 128) * 1.35 + 140));
    d[i] = d[i + 1] = d[i + 2] = g;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

// pdf.js 6 (legacy-Build für ältere Android-WebViews), als Modul geladen
let pdfLib;
async function pdfjs() {
  if (!pdfLib) {
    pdfLib = await import(new URL('../lib/pdf.min.mjs', import.meta.url).href);
    pdfLib.GlobalWorkerOptions.workerSrc = new URL('../lib/pdf.worker.min.mjs', import.meta.url).href;
  }
  return pdfLib;
}
const PDF_OPTS = { isEvalSupported: false, disableFontFace: true, enableScripting: false, wasmUrl: new URL('../lib/pdfjs-wasm/', import.meta.url).href, useWasm: true };

// Liefert Text; gescannte PDFs (ohne Textebene) werden Seite für Seite per OCR gelesen
export async function pdfToText(bytes, onStatus) {
  const lib = await pdfjs();
  const doc = await lib.getDocument({ data: bytes.slice(0), ...PDF_OPTS }).promise;
  let text = '';
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    let lastY = null, line = '';
    for (const it of tc.items) {
      const y = it.transform[5];
      if (lastY !== null && Math.abs(y - lastY) > 3) { text += line.trimEnd() + '\n'; line = ''; }
      line += it.str + (it.hasEOL ? '' : ' ');
      lastY = y;
    }
    text += line.trimEnd() + '\n\n';
  }
  if (text.replace(/\s/g, '').length < 30 * doc.numPages) {
    text = '';
    for (let p = 1; p <= doc.numPages; p++) {
      onStatus && onStatus(`Texterkennung Seite ${p} von ${doc.numPages} …`);
      const page = await doc.getPage(p);
      const vp = page.getViewport({ scale: 2.2 });
      const c = document.createElement('canvas');
      c.width = vp.width; c.height = vp.height;
      await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
      text += (await ocrImage(c)) + '\n\n';
      c.width = c.height = 0;
    }
  }
  return text.trim();
}

export async function pdfThumb(bytes) {
  const lib = await pdfjs();
  const doc = await lib.getDocument({ data: bytes.slice(0), ...PDF_OPTS }).promise;
  return doc.numPages;
}

export async function renderPdfPages(bytes, container) {
  const lib = await pdfjs();
  const doc = await lib.getDocument({ data: bytes.slice(0), ...PDF_OPTS }).promise;
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const vp = page.getViewport({ scale: 1.5 });
    const c = document.createElement('canvas');
    c.width = vp.width; c.height = vp.height; c.className = 'page';
    await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
    container.appendChild(c);
  }
}

// ---------- FHIR (z. B. Export aus der elektronischen Patientenakte) ----------
const cc = (c) => c ? (c.text || (c.coding || []).map((x) => x.display || x.code).filter(Boolean).join(' / ')) : '';
const q = (v) => v ? `${v.value ?? ''} ${v.unit || v.code || ''}`.trim() : '';
const dt = (s) => s ? String(s).slice(0, 10).split('-').reverse().join('.') : '';

export function fhirToDocs(json) {
  const res = [];
  const entries = json.resourceType === 'Bundle' ? (json.entry || []).map((e) => e.resource).filter(Boolean) : [json];
  const by = {};
  for (const r of entries) (by[r.resourceType] = by[r.resourceType] || []).push(r);
  const sections = [];
  if (by.Patient) sections.push('PATIENT\n' + by.Patient.map((p) => {
    const n = (p.name || [])[0] || {};
    return `Name: ${[...(n.given || []), n.family].filter(Boolean).join(' ')}\nGeb.: ${dt(p.birthDate)}`;
  }).join('\n'));
  if (by.Condition) sections.push('DIAGNOSEN\n' + by.Condition.map((c) => {
    const code = (c.code?.coding || []).find((x) => /icd/i.test(x.system || ''));
    return `- ${cc(c.code)}${code ? ' (' + code.code + ')' : ''}${c.onsetDateTime ? ' seit ' + dt(c.onsetDateTime) : ''}`;
  }).join('\n'));
  if (by.Observation) sections.push('MESSWERTE / LABOR\n' + by.Observation.map((o) => {
    const rr = (o.referenceRange || [])[0];
    const ref = rr ? ` (${rr.low?.value ?? ''} - ${rr.high?.value ?? ''})` : '';
    const comp = (o.component || []).map((c) => `${cc(c.code)} ${q(c.valueQuantity)}`).join(', ');
    return `${cc(o.code)} ${q(o.valueQuantity) || o.valueString || cc(o.valueCodeableConcept) || comp}${ref}${o.effectiveDateTime ? '  [' + dt(o.effectiveDateTime) + ']' : ''}`;
  }).join('\n'));
  const meds = [...(by.MedicationStatement || []), ...(by.MedicationRequest || [])];
  if (meds.length) {
    const medName = (m) => {
      if (m.medicationCodeableConcept) return cc(m.medicationCodeableConcept);
      const ref = m.medicationReference?.reference;
      const found = ref && (by.Medication || []).find((x) => ref.endsWith(x.id));
      return found ? cc(found.code) : (m.medicationReference?.display || 'Medikament');
    };
    sections.push('MEDIKATION\n' + meds.map((m) => `- ${medName(m)} ${((m.dosage || m.dosageInstruction || [])[0] || {}).text || ''}`.trim()).join('\n'));
  }
  if (by.AllergyIntolerance) sections.push('ALLERGIEN / UNVERTRÄGLICHKEITEN\n' + by.AllergyIntolerance.map((a) => `- ${cc(a.code)}`).join('\n'));
  if (by.Immunization) sections.push('IMPFUNGEN\n' + by.Immunization.map((i) => `- ${cc(i.vaccineCode)} ${dt(i.occurrenceDateTime)}`).join('\n'));
  if (by.Procedure) sections.push('EINGRIFFE / PROZEDUREN\n' + by.Procedure.map((p) => `- ${cc(p.code)} ${dt(p.performedDateTime)}`).join('\n'));
  if (by.DiagnosticReport) sections.push('BEFUNDBERICHTE\n' + by.DiagnosticReport.map((d) => `- ${cc(d.code)} ${dt(d.effectiveDateTime || d.issued)}${d.conclusion ? ': ' + d.conclusion : ''}`).join('\n'));
  // Eingebettete Dokumente (Base64-PDF etc.)
  const attachments = [];
  for (const d of [...(by.DocumentReference || []), ...(by.Binary || [])]) {
    const atts = d.resourceType === 'Binary' ? [{ contentType: d.contentType, data: d.data, title: 'Dokument' }] : (d.content || []).map((c) => c.attachment);
    for (const a of atts) if (a && a.data) attachments.push({ mime: a.contentType || 'application/octet-stream', data: a.data, title: a.title || d.description || 'ePA-Dokument' });
  }
  if (sections.length) res.push({ title: 'ePA-Import ' + new Date().toLocaleDateString('de-DE'), text: sections.join('\n\n'), category: 'ePA' });
  return { docs: res, attachments };
}

// ---------- Data-Matrix-Code des bundeseinheitlichen Medikationsplans (BMP) ----------
let zxReady = null;
export async function decodeDataMatrix(blobOrCanvas) {
  await loadScript('lib/zxing-reader.js');
  const Z = window.ZXingWASM;
  if (!zxReady) zxReady = Z.prepareZXingModule({ overrides: { locateFile: (path, prefix) => (path.endsWith('.wasm') ? new URL('lib/zxing_reader.wasm', location.href).href : prefix + path) }, fireImmediately: true });
  await zxReady;
  let blob = blobOrCanvas;
  if (blob instanceof HTMLCanvasElement) blob = await new Promise((r) => blobOrCanvas.toBlob(r, 'image/png'));
  const res = await Z.readBarcodes(blob, { formats: ['DataMatrix', 'QRCode'], tryHarder: true, tryRotate: true, tryInvert: false, maxNumberOfSymbols: 3 });
  const hit = res.find((r) => r.isValid && /<MP[\s>]/.test(r.text)) || res.find((r) => r.isValid);
  return hit ? hit.text : null;
}

// BMP-XML auswerten: <MP><P g f b/><O ai="Allergien"/><S><M p a m d v h t r i><W w s/></M></S></MP>
export function parseBMP(xml) {
  if (!xml || !/<MP[\s>]/.test(xml)) return null;
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.querySelector('parsererror')) return null;
  const P = doc.querySelector('P');
  const A = doc.querySelector('A');
  const O = doc.querySelector('O');
  const meds = [];
  for (const M of doc.querySelectorAll('M')) {
    const ws = [...M.querySelectorAll('W')].map((w) => ({ w: w.getAttribute('w') || '', s: w.getAttribute('s') || '' }));
    const name = M.getAttribute('a') || ws.map((w) => w.w).filter(Boolean).join(' + ') || (M.getAttribute('p') ? `PZN ${M.getAttribute('p')}` : 'Medikament');
    const parts = ['m', 'd', 'v', 'h'].map((k) => M.getAttribute(k));
    const has = parts.some((x) => x != null && x !== '');
    meds.push({
      name, pzn: M.getAttribute('p') || '', wirkstoff: ws.map((w) => w.w).filter(Boolean).join(' + '),
      dose: ws.map((w) => w.s).filter(Boolean).join(' + '),
      schedule: has ? parts.map((x) => (x || '0').replace('.', ',')).join('-').replace(/-0$/, '') : (M.getAttribute('t') || ''),
      reason: M.getAttribute('r') || '', note: M.getAttribute('i') || '',
    });
  }
  const b = P?.getAttribute('b') || '';
  return {
    patient: P ? { firstName: P.getAttribute('g') || '', lastName: P.getAttribute('f') || '', birthDate: b.length === 8 ? `${b.slice(0, 4)}-${b.slice(4, 6)}-${b.slice(6, 8)}` : '' } : null,
    author: A ? [A.getAttribute('n'), A.getAttribute('s'), A.getAttribute('z'), A.getAttribute('c'), A.getAttribute('p')].filter(Boolean).join(', ') : '',
    allergies: O?.getAttribute('ai') || '',
    meds,
  };
}
export function bmpToText(b) {
  return ['MEDIKATIONSPLAN (aus Data-Matrix-Code)', b.author ? 'Ausgestellt von: ' + b.author : '', b.allergies ? 'Allergien: ' + b.allergies : '', '',
    ...b.meds.map((m) => `${m.name}${m.wirkstoff && m.wirkstoff !== m.name ? ' (' + m.wirkstoff + ')' : ''} ${m.dose} ${m.schedule}${m.reason ? ' Grund: ' + m.reason : ''}${m.note ? ' Hinweis: ' + m.note : ''}`.replace(/\s+/g, ' ').trim())].filter((x, i) => x || i === 3).join('\n');
}

// Verbindet die Web-App mit der Android-Hülle (nur aktiv, wenn sie in der Android-App läuft).
// Speichern, Teilen, Zwischenablage und Drucken laufen über Android, alles bleibt offline.
(function () {
  'use strict';
  var A = window.MGAndroid;
  if (!A || !A.isApp || !A.isApp()) return;
  window.MG_IS_ANDROID_APP = true;

  var jobs = {};
  var seq = 0;
  function uid() { seq += 1; return 'f' + Date.now().toString(36) + '_' + seq; }

  function b64(bytes) {
    var s = '';
    for (var i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }

  async function sendFiles(files) {
    var ids = [];
    for (var k = 0; k < files.length; k++) {
      var f = files[k];
      var id = uid();
      var bytes = new Uint8Array(await f.arrayBuffer());
      A.begin(id, f.name || 'datei', f.type || 'application/octet-stream');
      var CH = 384 * 1024; // in Stücken übergeben, damit auch große Sicherungen gehen
      for (var i = 0; i < bytes.length; i += CH) A.append(id, b64(bytes.subarray(i, i + CH)));
      ids.push(id);
    }
    return new Promise(function (resolve, reject) {
      var job = uid();
      jobs[job] = { resolve: resolve, reject: reject };
      A.deliver(job, ids.join(','));
    });
  }

  window.MGDone = function (job, ok) {
    var j = jobs[job];
    if (!j) return;
    delete jobs[job];
    if (ok) j.resolve();
    else j.reject(new DOMException('Abgebrochen', 'AbortError'));
  };

  window.MGToast = function (msg) {
    var t = document.createElement('div');
    t.className = 'toast';
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, 3500);
  };

  // Web-Share-Schnittstelle nachbilden -> Android-Dialog „Speichern / Öffnen / Teilen“
  try {
    navigator.canShare = function (d) { return !!(d && d.files && d.files.length); };
    navigator.share = function (d) {
      if (!d || !d.files || !d.files.length) return Promise.reject(new DOMException('Nur Dateien', 'NotAllowedError'));
      return sendFiles(Array.prototype.slice.call(d.files));
    };
  } catch (e) { /* ignorieren */ }

  // Downloads über <a download href="blob:…"> abfangen
  var origClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    var href = this.getAttribute('href') || '';
    if (this.hasAttribute('download') && (href.indexOf('blob:') === 0 || href.indexOf('data:') === 0)) {
      var name = this.getAttribute('download') || 'datei';
      fetch(href).then(function (r) { return r.blob(); }).then(function (b) {
        return sendFiles([new File([b], name, { type: b.type })]);
      }).catch(function () {});
      return;
    }
    return origClick.call(this);
  };
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[download]') : null;
    if (!a) return;
    var h = a.getAttribute('href') || '';
    if (h.indexOf('blob:') !== 0 && h.indexOf('data:') !== 0) return;
    e.preventDefault();
    a.click();
  }, true);

  // Zwischenablage (mit Kennzeichnung „vertraulich“)
  try {
    var clip = navigator.clipboard || {};
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: clip });
    clip.writeText = function (t) { A.copyText(String(t || '')); return Promise.resolve(); };
  } catch (e) { /* ignorieren */ }

  // Ordnerauswahl übernimmt Android selbst (Dialog „Ordner wählen“)
  try { delete window.showDirectoryPicker; window.showDirectoryPicker = undefined; } catch (e) { /* ignorieren */ }

  // Drucken / als PDF speichern
  window.print = function () { A.print(document.title || 'Meine Gesundheit'); };

  // Kein Service Worker nötig: alle Dateien sind fest in der App
  try {
    if (navigator.serviceWorker) {
      navigator.serviceWorker.register = function () { return Promise.resolve({}); };
    }
  } catch (e) { /* ignorieren */ }

  // Zurück-Taste: Dialog schließen oder eine Ebene zurück
  window.MGBack = function () {
    var bg = document.querySelectorAll('.modal-bg');
    if (bg.length) {
      var last = bg[bg.length - 1];
      var cancel = last.querySelector('button.ghost');
      if (cancel) cancel.click(); else last.remove();
      return true;
    }
    var btns = document.querySelectorAll('button.link');
    for (var i = 0; i < btns.length; i++) {
      if ((btns[i].textContent || '').trim().indexOf('←') === 0) { btns[i].click(); return true; }
    }
    return false;
  };
})();

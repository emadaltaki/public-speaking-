// Training with a coach: recording a talk (video or voice only) or picking a
// file, then uploading it straight to storage through a signed link and
// asking the backend to run the AI. Used by the coach page and the
// attendee's own page. Exposes window.CoachRec.
(function () {
  'use strict';
  var S = window.SUF;
  var MAX_SECONDS = 300;

  var TYPES = {
    video: ['video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'],
    audio: ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus']
  };
  var EXT = { mp4: 'video/mp4', mov: 'video/quicktime', m4v: 'video/x-m4v', webm: 'video/webm', '3gp': 'video/3gpp',
    m4a: 'audio/mp4', mp3: 'audio/mpeg', wav: 'audio/wav', aac: 'audio/aac', ogg: 'audio/ogg' };

  function pickType(kind) {
    if (!window.MediaRecorder || !MediaRecorder.isTypeSupported) return '';
    for (var i = 0; i < TYPES[kind].length; i++) if (MediaRecorder.isTypeSupported(TYPES[kind][i])) return TYPES[kind][i];
    return '';
  }
  // The type sent to storage: no codec details (the signed link names it).
  function baseType(t) { return (t || '').split(';')[0].trim().toLowerCase(); }

  function fmt(sec) {
    sec = Math.max(0, Math.round(sec || 0));
    return Math.floor(sec / 60) + ':' + ('0' + (sec % 60)).slice(-2);
  }

  // Reads a file's length in seconds (0 when the browser can't tell).
  function durationOf(blob) {
    return new Promise(function (resolve) {
      var el = document.createElement(/^audio\//.test(blob.type) ? 'audio' : 'video');
      var url = URL.createObjectURL(blob);
      var done = function (v) { URL.revokeObjectURL(url); resolve(isFinite(v) && v > 0 ? v : 0); };
      el.preload = 'metadata';
      el.muted = true;
      el.onloadedmetadata = function () {
        if (el.duration === Infinity) { // webm from MediaRecorder: seek to find it
          el.ontimeupdate = function () { el.ontimeupdate = null; done(el.duration); };
          el.currentTime = 1e9;
        } else done(el.duration);
      };
      el.onerror = function () { done(0); };
      setTimeout(function () { done(0); }, 8000);
      el.src = url;
    });
  }

  // Lets the person pick a video or voice file from their phone.
  function pickFile() {
    return new Promise(function (resolve) {
      var input = document.createElement('input');
      input.type = 'file';
      input.accept = 'video/*,audio/*';
      input.style.display = 'none';
      document.body.appendChild(input);
      var finish = function (v) { input.remove(); resolve(v); };
      input.addEventListener('cancel', function () { finish(null); });
      input.addEventListener('change', function () {
        var f = input.files && input.files[0];
        if (!f) return finish(null);
        var type = baseType(f.type);
        if (!type) type = EXT[(f.name.split('.').pop() || '').toLowerCase()] || '';
        var kind = /^audio\//.test(type) ? 'audio' : 'video';
        // Phones sometimes label voice memos as video/mp4 or m4a files as audio/x-m4a.
        if (type === 'audio/x-m4a' || type === 'audio/m4a') type = 'audio/mp4';
        finish({ blob: f, type: type, kind: kind, name: f.name });
      });
      input.click();
    });
  }

  // A recorder panel inside el. o.onDone({blob, type, kind, duration}) is
  // called after Stop; o.onCancel when they back out.
  function recorder(el, kind, o) {
    var type = pickType(kind);
    if (!type) {
      el.innerHTML = '<p class="cr-err">This browser can\'t record here. Use "Upload a file" instead, or open the page in Chrome or Safari.</p>';
      return { stop: function () {} };
    }
    var stream = null, rec = null, chunks = [], started = 0, timer = null, stopped = false;
    el.innerHTML = '<div class="cr-rec' + (kind === 'audio' ? ' voice' : '') + '">' +
      (kind === 'video' ? '<video class="cr-live" playsinline muted autoplay></video>' :
        '<div class="cr-voice"><span class="cr-pulse"></span><span>Voice only</span></div>') +
      '<div class="cr-bar"><span class="cr-dot"></span><b class="cr-time">0:00</b><small>/ 5:00</small></div>' +
      '<div class="cr-actions"><button class="btn btn-primary cr-stop" type="button" disabled>Stop</button>' +
      '<button class="btn btn-ghost cr-cancel" type="button">Cancel</button></div>' +
      '<p class="cr-msg">Allow the ' + (kind === 'video' ? 'camera and microphone' : 'microphone') + ' to start.</p></div>';
    var msg = el.querySelector('.cr-msg'), stopBtn = el.querySelector('.cr-stop');
    function release() {
      clearInterval(timer);
      if (stream) stream.getTracks().forEach(function (t) { t.stop(); });
      stream = null;
    }
    function stop() {
      if (stopped) return;
      stopped = true;
      clearInterval(timer);
      if (rec && rec.state !== 'inactive') rec.stop(); else release();
    }
    el.querySelector('.cr-cancel').addEventListener('click', function () {
      stopped = true;
      if (rec && rec.state !== 'inactive') { rec.onstop = null; rec.stop(); }
      release();
      if (o.onCancel) o.onCancel();
    });
    stopBtn.addEventListener('click', stop);
    var constraints = kind === 'video'
      ? { audio: { echoCancellation: true, noiseSuppression: true }, video: { facingMode: o.facing || 'user', width: { ideal: 1280 }, height: { ideal: 720 } } }
      : { audio: { echoCancellation: true, noiseSuppression: true } };
    navigator.mediaDevices.getUserMedia(constraints).then(function (s) {
      if (stopped) { s.getTracks().forEach(function (t) { t.stop(); }); return; }
      stream = s;
      if (kind === 'video') el.querySelector('.cr-live').srcObject = s;
      var opts = { mimeType: type };
      if (kind === 'video') opts.videoBitsPerSecond = 1500000; else opts.audioBitsPerSecond = 96000;
      rec = new MediaRecorder(s, opts);
      rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
      rec.onstop = function () {
        var secs = (Date.now() - started) / 1000;
        release();
        var blob = new Blob(chunks, { type: baseType(rec.mimeType || type) });
        o.onDone({ blob: blob, type: baseType(rec.mimeType || type), kind: kind, duration: Math.min(secs, MAX_SECONDS) });
      };
      rec.start(1000);
      started = Date.now();
      stopBtn.disabled = false;
      msg.textContent = 'Recording. Tap Stop when the talk is over.';
      el.querySelector('.cr-rec').classList.add('on');
      timer = setInterval(function () {
        var secs = (Date.now() - started) / 1000;
        el.querySelector('.cr-time').textContent = fmt(secs);
        if (secs >= MAX_SECONDS) stop();
      }, 250);
    }).catch(function () {
      msg.textContent = 'The ' + (kind === 'video' ? 'camera or microphone' : 'microphone') + ' is blocked. Allow it in the browser settings, or upload a file instead.';
      msg.classList.add('cr-err');
    });
    return { stop: stop };
  }

  // Sends one take: asks the backend for an upload link (POST startPath with
  // meta), PUTs the file there, then calls the recording's /uploaded route.
  // onProgress(fraction) while uploading; resolves {recording} when the
  // upload is in, and .analysed resolves with the AI result later.
  function send(startPath, uploadedPath, meta, take, onProgress) {
    var body = Object.assign({}, meta, { kind: take.kind, contentType: take.type, size: take.blob.size, durationSeconds: Math.round(take.duration || 0) });
    return S.api(startPath, { method: 'POST', body: body, timeout: 20000 }).then(function (r) {
      if (!r) throw { message: "Couldn't reach the server. Check the connection and try again." };
      if (r.status !== 201) throw { message: r.body.error || 'Something went wrong.', code: r.body.code, status: r.status };
      var rec = r.body.recording, up = r.body.upload;
      return new Promise(function (resolve, reject) {
        var xhr = new XMLHttpRequest();
        xhr.open(up.method || 'PUT', up.url);
        Object.keys(up.headers || {}).forEach(function (k) { xhr.setRequestHeader(k, up.headers[k]); });
        xhr.upload.onprogress = function (e) { if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total); };
        xhr.onload = function () {
          if (xhr.status >= 200 && xhr.status < 300) resolve(rec);
          else reject({ message: 'The upload was refused (' + xhr.status + '). Please try again.' });
        };
        xhr.onerror = function () { reject({ message: 'The upload stopped. Check the connection and try again.' }); };
        xhr.send(take.blob);
      });
    }).then(function (rec) {
      if (onProgress) onProgress(1);
      var analysed = S.api(uploadedPath(rec.id), { method: 'POST', body: { durationSeconds: Math.round(take.duration || 0) }, timeout: 300000 });
      return { recording: rec, analysed: analysed };
    });
  }

  window.CoachRec = { recorder: recorder, pickFile: pickFile, durationOf: durationOf, send: send, fmt: fmt, MAX_SECONDS: MAX_SECONDS };
})();

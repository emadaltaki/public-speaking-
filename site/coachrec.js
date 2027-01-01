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

  // Phones write a recording in pieces with no length in it, so a player
  // calls it a live broadcast and can't jump around in it. This rewrites it as
  // a normal file, copying picture and sound as they are, and notes
  // where the picture stopped if it did. Resolves {blob, type, duration,
  // frozeAt}, or null when the file can't be read (the original is used).
  var libP = null;
  function lib() {
    return libP || (libP = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = '/assets/mediabunny.js';
      s.onload = function () { resolve(window.MediaFile); };
      s.onerror = function () { libP = null; s.remove(); reject(); };
      document.head.appendChild(s);
    }));
  }
  var FREEZE = 1.5; // seconds without a new picture
  function tidy(blob, kind) {
    var work = lib().then(async function (M) {
      var input = new M.Input({ source: new M.BlobSource(blob), formats: [M.MP4, M.QTFF, M.WEBM] });
      var v = await input.getPrimaryVideoTrack(), a = await input.getPrimaryAudioTrack();
      var end = await input.computeDuration(), froze = 0;
      if (v) {
        var last = null;
        for await (var p of new M.EncodedPacketSink(v).packets(undefined, undefined, { metadataOnly: true })) {
          if (last !== null && p.timestamp - last > FREEZE) break;
          last = p.timestamp;
        }
        var sound = a ? await a.computeDuration() : end;
        if (last === null) froze = 0.01; else if (sound - last > FREEZE) froze = Math.max(last, 0.01);
      } else if (kind === 'video') froze = 0.01;
      var webm = /webm/.test(blob.type);
      var output = new M.Output({ format: webm ? new M.WebMOutputFormat() : new M.Mp4OutputFormat({ fastStart: 'in-memory' }), target: new M.BufferTarget() });
      var conv = await M.Conversion.init({ input: input, output: output, showWarnings: false });
      if (!conv.isValid || conv.discardedTracks.length) return { blob: blob, type: baseType(blob.type), duration: end, frozeAt: froze };
      await conv.execute();
      var type = (kind === 'audio' ? 'audio/' : 'video/') + (webm ? 'webm' : 'mp4');
      return { blob: new Blob([output.target.buffer], { type: type }), type: type, duration: end, frozeAt: froze };
    }).catch(function () { return null; });
    return Promise.race([work, new Promise(function (resolve) { setTimeout(function () { resolve(null); }, 20000); })]);
  }

  // Talks saved before this have no length in the file either. When one
  // opens that way, it is fetched, rewritten and played from there.
  document.addEventListener('loadedmetadata', function (e) {
    var el = e.target, src = el.currentSrc || '';
    if (!el.matches || !el.matches('.tc-player video, .vp audio') || el.dataset.tidy || !/^https?:/.test(src)) return;
    if (isFinite(el.duration) && el.duration < 36000) return;
    el.dataset.tidy = '1';
    // no-store: otherwise Chrome waits for the player's own download to end.
    fetch(src, { cache: 'no-store' }).then(function (r) { if (!r.ok) throw 0; return r.blob(); }).then(function (b) {
      return tidy(b, el.tagName === 'AUDIO' ? 'audio' : 'video');
    }).then(function (t) {
      if (!t || !el.isConnected) return;
      var at = el.currentTime, going = !el.paused;
      el.addEventListener('loadedmetadata', function () {
        if (at) el.currentTime = at;
        if (going) { var p = el.play(); if (p && p.catch) p.catch(function () {}); }
      }, { once: true });
      el.src = URL.createObjectURL(t.blob);
    }).catch(function () {});
  }, true);

  // What to say under a take whose picture stopped while the voice went on.
  function warning(take) {
    return take.frozeAt ? '<p class="cr-warn" role="alert">The picture stopped at ' + fmt(take.frozeAt) + '. The voice is fine. Record again if you need the video.</p>' : '';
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

  var SWITCH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9a8.5 8.5 0 0 1 14.6-2.6L20 8M20 3.5V8h-4.5M20 15a8.5 8.5 0 0 1-14.6 2.6L4 16M4 20.5V16h4.5"/></svg>';
  var CAM_KEY = 'speakupfearless.camera'; // the side they used last

  // A recorder panel inside el. The camera or microphone opens first, and
  // recording begins with Start. Before that, a button switches between the
  // front and back camera. o.onDone({blob, type, kind, duration}) is called
  // after Stop; o.onCancel when they back out.
  function recorder(el, kind, o) {
    var type = pickType(kind), video = kind === 'video';
    if (!type) {
      el.innerHTML = '<p class="cr-err">This browser can\'t record here. Use "Upload a file" instead, or open the page in Chrome or Safari.</p>';
      return { stop: function () {} };
    }
    var stream = null, rec = null, chunks = [], started = 0, timer = null, stopped = false, cancelled = false;
    var saved = S.store(CAM_KEY);
    var cam = { facing: saved === 'user' || saved === 'environment' ? saved : o.facing || 'user', id: '' };
    el.innerHTML = '<div class="cr-rec' + (video ? '' : ' voice') + '">' +
      (video ? '<video class="cr-live" playsinline muted autoplay></video><button class="cr-switch" type="button" hidden>' + SWITCH + '<span>Switch camera</span></button>' :
        '<div class="cr-voice"><span class="cr-pulse"></span><span>Voice only</span></div>') +
      '<div class="cr-bar"><span class="cr-dot"></span><b class="cr-time">0:00</b><small>/ 5:00</small></div>' +
      '<div class="cr-actions"><button class="btn btn-primary cr-start" type="button" disabled>Start recording</button>' +
      '<button class="btn btn-primary cr-stop" type="button" hidden>Stop</button>' +
      '<button class="btn btn-ghost cr-cancel" type="button">Cancel</button></div>' +
      '<p class="cr-msg" role="status"></p></div>';
    var msg = el.querySelector('.cr-msg'), startBtn = el.querySelector('.cr-start'), stopBtn = el.querySelector('.cr-stop');
    var live = el.querySelector('.cr-live'), swap = el.querySelector('.cr-switch');
    var ON = 'Recording. Tap Stop when the talk is over.';
    function say(text, bad) { msg.textContent = text; msg.classList.toggle('cr-err', !!bad); }
    // A phone that locks itself mid-talk stops the camera, so keep it awake.
    var awake = null, over = false;
    function stayAwake() {
      if (over || awake || document.hidden || !navigator.wakeLock) return;
      navigator.wakeLock.request('screen').then(function (w) {
        if (over) return w.release();
        awake = w;
        w.addEventListener('release', function () { awake = null; });
      }).catch(function () {});
    }
    function sleepAgain() {
      over = true;
      document.removeEventListener('visibilitychange', stayAwake);
      if (awake) awake.release().catch(function () {});
    }
    document.addEventListener('visibilitychange', stayAwake);
    stayAwake();
    lib().catch(function () {});
    function release() {
      clearInterval(timer);
      if (stream) stream.getTracks().forEach(function (t) { t.stop(); });
      stream = null;
    }
    function stop() {
      if (stopped) return;
      stopped = true;
      clearInterval(timer);
      if (rec && rec.state !== 'inactive') rec.stop(); else { release(); sleepAgain(); }
    }
    el.querySelector('.cr-cancel').addEventListener('click', function () {
      stopped = true;
      cancelled = true;
      if (rec && rec.state !== 'inactive') { rec.onstop = null; rec.stop(); }
      release();
      sleepAgain();
      if (o.onCancel) o.onCancel();
    });
    stopBtn.addEventListener('click', stop);

    // Opens the camera and microphone, without recording yet. Phones allow
    // one camera at a time, so the one before is let go first.
    function open(want) {
      release();
      startBtn.disabled = true;
      if (swap) swap.disabled = true;
      var c = { audio: { echoCancellation: true, noiseSuppression: true } };
      if (video) {
        c.video = { width: { ideal: 1280 }, height: { ideal: 720 } };
        if (want.id) c.video.deviceId = { exact: want.id }; else c.video.facingMode = want.facing;
      }
      return navigator.mediaDevices.getUserMedia(c).then(function (s) {
        if (stopped) { s.getTracks().forEach(function (t) { t.stop(); }); return; }
        stream = s;
        cam = want;
        if (video) {
          var track = s.getVideoTracks()[0], side = (track.getSettings && track.getSettings().facingMode) || (/back|rear|environment/i.test(track.label) ? 'environment' : '');
          // You see yourself as in a mirror; the back camera shows things as they are.
          live.classList.toggle('back', side === 'environment');
          live.srcObject = s;
          track.onmute = function () { if (rec && !stopped) say('The camera paused. Keep this page open on the screen.', true); };
          track.onunmute = function () { if (rec && !stopped) say(ON); };
          offerSwitch(track, side);
        }
        startBtn.disabled = false;
        say('Ready. Tap Start when the talk begins.');
      });
    }
    // The switch shows when there's another camera to go to: the other side on
    // a phone, or the next one plugged into a computer.
    var next = null;
    function offerSwitch(track, side) {
      navigator.mediaDevices.enumerateDevices().then(function (all) {
        var cams = all.filter(function (d) { return d.kind === 'videoinput'; });
        if (side) next = { facing: side === 'environment' ? 'user' : 'environment', id: '' };
        else {
          var now = track.getSettings ? track.getSettings().deviceId : '';
          var at = cams.map(function (d) { return d.deviceId; }).indexOf(now);
          next = cams.length > 1 ? { facing: cam.facing, id: cams[(at + 1) % cams.length].deviceId } : null;
        }
        swap.hidden = cams.length < 2 || !next || !!rec;
        swap.disabled = false;
      }).catch(function () {});
    }
    if (swap) swap.addEventListener('click', function () {
      var before = cam, to = next;
      if (!to || rec || swap.disabled) return;
      say('Switching camera...');
      open(to).then(function () {
        if (!to.id && !stopped) S.store(CAM_KEY, to.facing);
      }).catch(function () {
        if (stopped) return;
        return open(before).then(function () { say("Couldn't open the other camera. You can still record with this one.", true); }).catch(blocked);
      });
    });
    function blocked() {
      if (stopped) return;
      say('The ' + (video ? 'camera or microphone' : 'microphone') + ' is blocked. Allow it in the browser settings, or upload a file instead.', true);
    }

    startBtn.addEventListener('click', function () {
      if (!stream || rec || stopped) return;
      var opts = { mimeType: type };
      if (video) opts.videoBitsPerSecond = 1500000; else opts.audioBitsPerSecond = 96000;
      try {
        rec = new MediaRecorder(stream, opts);
        rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
        rec.onstop = function () {
          var secs = (Date.now() - started) / 1000;
          release();
          sleepAgain();
          stopBtn.disabled = true;
          say('Getting it ready...');
          var was = baseType(rec.mimeType || type), blob = new Blob(chunks, { type: was });
          tidy(blob, kind).then(function (t) {
            if (cancelled) return;
            o.onDone({ blob: t ? t.blob : blob, type: t ? t.type : was, kind: kind, duration: Math.min(t && t.duration || secs, MAX_SECONDS), frozeAt: t ? t.frozeAt : 0 });
          });
        };
        rec.start(1000);
      } catch (_) {
        rec = null;
        say("Recording didn't start. Cancel and try again.", true);
        return;
      }
      started = Date.now();
      startBtn.hidden = true;
      stopBtn.hidden = false;
      if (swap) swap.hidden = true; // a recording keeps one camera
      say(ON);
      el.querySelector('.cr-rec').classList.add('on');
      timer = setInterval(function () {
        var secs = (Date.now() - started) / 1000;
        el.querySelector('.cr-time').textContent = fmt(secs);
        if (secs >= MAX_SECONDS) stop();
      }, 250);
    });

    say('Allow the ' + (video ? 'camera and microphone' : 'microphone') + ' when your browser asks.');
    try { open(cam).catch(blocked); } catch (_) { blocked(); }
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

  window.CoachRec = { recorder: recorder, tidy: tidy, warning: warning, pickFile: pickFile, durationOf: durationOf, send: send, fmt: fmt, MAX_SECONDS: MAX_SECONDS };
})();

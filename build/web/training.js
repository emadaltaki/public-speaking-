// Training with a coach, the attendee's side (/training). Locked until the
// coach joins a session profile to this account (invite link, or an upload
// window opened for their email). Then: their recordings with the voice
// feedback the coach approved, their progress, and recording from their own
// phone while the coach has it open.
(function () {
  'use strict';
  var S = window.SUF, R = window.CoachRec, esc = S.esc;
  var main = document.getElementById('main');
  var INVITE_KEY = 'speakupfearless.coachInvite';
  var ICON = {
    lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="3"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
    open: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="3"/><path d="M8 11V8a4 4 0 0 1 7.8-1.3"/></svg>',
    video: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="6" width="13" height="12" rx="3"/><path d="m16 10 5-3v10l-5-3"/></svg>',
    mic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>',
    up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16V4M7 9l5-5 5 5M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>',
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>',
    clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    chart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><path d="m7 15 4-4 3 3 5-6"/></svg>',
    eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>'
  };
  var state = null; // GET /v1/coach/me
  var tick = null;

  // Keep an invite from the link through sign-up or sign-in.
  var params = new URLSearchParams(location.search);
  if (params.get('invite')) {
    S.store(INVITE_KEY, params.get('invite'));
    history.replaceState(null, '', '/training' + location.hash);
  }

  function dateLabel(iso) {
    return new Intl.DateTimeFormat('en-CA', { weekday: 'short', month: 'short', day: 'numeric' }).format(new Date(iso));
  }
  function statusChip(r) {
    if (r.status === 'shared') return '<span class="chip ok">Feedback ready</span>';
    if (r.status === 'waiting') return '<span class="chip wait">With your coach</span>';
    if (r.status === 'failed') return '<span class="chip bad">Couldn\'t be read</span>';
    return '<span class="chip muted">Processing</span>';
  }

  // ------------------------------------------------------------ locked
  function lockedView(signedIn) {
    var invite = S.store(INVITE_KEY);
    var actions;
    if (!signedIn) {
      actions = '<a class="btn btn-primary" href="/login?mode=signup&next=%2Ftraining">' + (invite ? 'Create my account' : 'Sign up') + '</a>' +
        '<a class="btn btn-ghost" href="/login?next=%2Ftraining">I have an account</a>';
    } else {
      actions = '<a class="btn btn-primary" href="/#book">Book a session</a>';
    }
    var body = invite && !signedIn
      ? 'Your coach sent you this link so you can see your talks and feedback. Create a free account, or sign in if you have one, and they\'ll be waiting for you.'
      : 'Speak at one of our in-person sessions, then come back here to watch your talk and read your coach\'s feedback.';
    main.innerHTML =
      '<section class="tc-hero is-locked"><span class="tc-lock" aria-hidden="true">' + ICON.lock + '</span>' +
      '<span class="kick">' + ICON.lock + (invite && !signedIn ? 'Waiting for you' : 'Opens after your first session') + '</span><h1>Training with a coach</h1><p>' + esc(body) + '</p>' +
      '<div class="btn-row">' + actions + '</div></section>' +
      (signedIn ? requestCard() : '') +
      '<div class="card"><h2 class="tc-title">How it works</h2><ol class="tc-steps">' +
      '<li><span class="n">1</span><span><b>Give a short talk</b><small>Your coach records you at the session, on video or voice only. You choose.</small></span></li>' +
      '<li><span class="n">2</span><span><b>Get feedback on your voice</b><small>AI drafts it, then your coach checks it before you see it.</small></span></li>' +
      '<li><span class="n">3</span><span><b>Watch yourself improve</b><small>Your talks stay here, with your score, pace and filler words over time.</small></span></li></ol></div>';
    if (signedIn) bindRequest();
  }

  function requestCard() {
    var u = S.user();
    if (state && state.requested) {
      return '<div class="card"><h2 class="tc-title">Record on your phone</h2><div class="tc-window">' + ICON.check + '<span>Your coach has your request. When they open recording for <b>' + esc(u.email) + '</b>, the record buttons appear here.</span></div></div>';
    }
    return '<div class="card"><h2 class="tc-title">At a session right now?</h2>' +
      '<p class="tc-empty">Ask your coach to open recording on your own phone. They\'ll see your account, <b>' + esc(u.email) + '</b>.</p>' +
      '<div class="btn-row tc-left"><button class="btn btn-primary" type="button" id="askRec">' + ICON.video + 'Ask to record</button></div></div>';
  }
  function bindRequest() {
    var b = document.getElementById('askRec');
    if (!b) return;
    b.addEventListener('click', function () {
      b.disabled = true;
      S.api('/v1/coach/request', { method: 'POST' }).then(function (r) {
        if (r && r.status === 200) { state.requested = true; S.toast('Sent. Your coach will open recording for you.'); render(); }
        else { b.disabled = false; S.toast("Couldn't send that. Please try again."); }
      });
    });
  }

  // ------------------------------------------------------------ home
  function windowLine(w) {
    if (!w) return '';
    if (w.open) {
      var mins = Math.max(1, Math.ceil((new Date(w.closesAt) - Date.now()) / 60000));
      return '<div class="tc-window" id="winLine">' + ICON.clock + '<span>Recording is open for <b>' + mins + ' more minute' + (mins === 1 ? '' : 's') + '</b>. ' +
        w.uploadsLeft + ' recording' + (w.uploadsLeft === 1 ? '' : 's') + ' left.</span></div>';
    }
    return '<div class="tc-window closed">' + ICON.lock + '<span>Recording is closed. Ask your coach to open it again.</span></div>';
  }

  function recordCard() {
    var w = state.window;
    if (!w) return '';
    var off = w.open ? '' : ' disabled';
    return '<div class="card tc-rec" id="recCard"><h2 class="tc-title">Record your talk</h2>' +
      '<p class="tc-empty" style="margin-bottom:12px">Pick video, or just your voice if that feels easier. Up to 5 minutes.</p>' +
      windowLine(w) +
      '<div class="btn-row rec-row" style="margin-top:14px"><button class="btn btn-primary" type="button" data-rec="video"' + off + '>' + ICON.video + 'Record video</button>' +
      '<button class="btn btn-ghost" type="button" data-rec="audio"' + off + '>' + ICON.mic + 'Voice only</button>' +
      '<button class="btn btn-ghost" type="button" data-rec="file"' + off + '>' + ICON.up + 'Upload a file</button></div>' +
      '<div id="recArea"></div></div>';
  }

  function progressCard() {
    var p = state.progress || [];
    if (!p.length) return '<div class="card"><h2 class="tc-title">Your progress</h2><p class="tc-empty">Your score, pace and filler words show up here after your coach shares your first feedback.</p></div>';
    var first = p[0], last = p[p.length - 1];
    var chart = '';
    if (p.length >= 2) {
      var W = 320, H = 130, pad = 22;
      var xs = function (i) { return pad + (W - pad * 2) * (i / (p.length - 1)); };
      var maxF = Math.max(5, Math.max.apply(null, p.map(function (x) { return x.fillerCount; })));
      var ys = function (v) { return H - pad - (H - pad * 2) * (v / 10); };
      var yf = function (v) { return H - pad - (H - pad * 2) * (v / maxF); };
      var line = function (f) { return p.map(function (x, i) { return (i ? 'L' : 'M') + xs(i).toFixed(1) + ' ' + f(x).toFixed(1); }).join(' '); };
      chart = '<svg class="tc-chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Your overall score and filler words in each session">' +
        [0, 5, 10].map(function (v) { return '<line class="grid" x1="' + pad + '" x2="' + (W - pad) + '" y1="' + ys(v) + '" y2="' + ys(v) + '"/><text x="2" y="' + (ys(v) + 4) + '">' + v + '</text>'; }).join('') +
        '<path class="line" d="' + line(function (x) { return ys(x.overall); }) + '"/>' +
        '<path class="line b" d="' + line(function (x) { return yf(x.fillerCount); }) + '"/>' +
        p.map(function (x, i) { return '<circle class="pt" r="4" cx="' + xs(i) + '" cy="' + ys(x.overall) + '"/><circle class="pt b" r="4" cx="' + xs(i) + '" cy="' + yf(x.fillerCount) + '"/><text class="val" x="' + xs(i) + '" y="' + (yf(x.fillerCount) - 8) + '">' + x.fillerCount + '</text>'; }).join('') +
        '</svg><div class="tc-legend"><span><i></i>Overall score (out of 10)</span><span><i class="b"></i>Filler words</span></div>';
    }
    var delta = function (label, a, b, lowerBetter, unit) {
      var d = b - a, cls = d === 0 || lowerBetter === null ? '' : ((d < 0) === lowerBetter ? 'up' : 'down');
      return '<div class="d"><small>' + esc(label) + '</small><b>' + b + (unit || '') + '</b>' +
        (p.length > 1 && d !== 0 ? '<em class="' + cls + '">' + (d > 0 ? '+' : '') + d + ' since first</em>' : '') + '</div>';
    };
    return '<div class="card"><div class="tc-h"><h2>Your progress</h2><span class="chip muted">' + p.length + ' talk' + (p.length === 1 ? '' : 's') + '</span></div>' + chart +
      '<div class="tc-delta">' + delta('Overall score', first.overall, last.overall, false, '/10') +
      delta('Filler words', first.fillerCount, last.fillerCount, true) +
      delta('Words per minute', first.wordsPerMinute, last.wordsPerMinute, null) + '</div></div>';
  }

  function listCard() {
    var recs = state.recordings || [];
    var items = recs.length ? '<ul class="tc-list">' + recs.map(function (r) {
      return '<li><a class="tc-item" href="#r=' + esc(r.id) + '"><span class="k">' + (r.kind === 'audio' ? ICON.mic : ICON.video) + '</span>' +
        '<span class="t"><b>' + esc(r.sessionTitle || r.topic || (r.kind === 'audio' ? 'Voice recording' : 'Video')) + '</b><small>' + esc(dateLabel(r.createdAt)) +
        (r.durationSeconds ? ' · ' + R.fmt(r.durationSeconds) : '') + '</small></span>' + statusChip(r) + '</a></li>';
    }).join('') + '</ul>' : '<p class="tc-empty">No talks yet. After you speak at a session, your talk and its feedback show up here.</p>';
    return '<div class="card"><div class="tc-h"><h2>Your talks</h2></div>' + items + '</div>';
  }

  // One part at a time: talks, progress, record. Opens on Record while the
  // coach has recording open.
  var tab = null;
  function homeView() {
    var n = (state.recordings || []).length, open = !!(state.window && state.window.open);
    if (!tab) tab = open ? 'record' : 'talks';
    var btn = function (k, icon, label, extra) {
      return '<button type="button" role="tab" id="tab-' + k + '" aria-controls="p-' + k + '" data-tab="' + k + '">' + icon + '<span>' + label + '</span>' + (extra || '') + '</button>';
    };
    var panel = function (k, html) { return '<div class="stack" role="tabpanel" id="p-' + k + '" aria-labelledby="tab-' + k + '">' + html + '</div>'; };
    main.innerHTML =
      '<section class="tc-hero"><h1>Training with a coach</h1>' +
      '<p>Hi ' + esc(state.firstName || S.user().shortName) + '! Your talks from our sessions, with feedback approved by your coach.</p></section>' +
      '<div class="tc-tabs" role="tablist" aria-label="Training with a coach">' +
      btn('talks', ICON.video, 'Talks', n ? '<em>' + n + '</em>' : '') + btn('progress', ICON.chart, 'Progress') +
      btn('record', ICON.mic, 'Record', open ? '<i class="live" title="Recording is open"></i>' : '') + '</div>' +
      '<div>' + panel('talks', listCard()) + panel('progress', progressCard()) + panel('record', recordCard() || requestCard()) + '</div>';
    var tabs = [].slice.call(main.querySelectorAll('[data-tab]'));
    var show = function (k) {
      tab = k;
      tabs.forEach(function (b) {
        var on = b.dataset.tab === k;
        b.setAttribute('aria-selected', String(on));
        b.tabIndex = on ? 0 : -1;
        document.getElementById('p-' + b.dataset.tab).hidden = !on;
      });
    };
    tabs.forEach(function (b, i) {
      b.addEventListener('click', function () { show(b.dataset.tab); });
      b.addEventListener('keydown', function (e) {
        var d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (!d) return;
        var next = tabs[(i + d + tabs.length) % tabs.length];
        show(next.dataset.tab);
        next.focus();
      });
    });
    show(tab);
    bindRecord();
    bindRequest();
    clearInterval(tick);
    if (state.window && state.window.open) {
      tick = setInterval(function () {
        if (new Date(state.window.closesAt) <= Date.now()) { load(); return; }
        var line = document.getElementById('winLine');
        if (line) line.outerHTML = windowLine(state.window);
      }, 20000);
    }
  }

  // ------------------------------------------------------------ recording
  var busy = false;
  function bindRecord() {
    var card = document.getElementById('recCard');
    if (!card) return;
    var area = document.getElementById('recArea');
    card.querySelectorAll('[data-rec]').forEach(function (b) {
      b.addEventListener('click', function () {
        if (busy) return;
        var what = b.dataset.rec;
        if (what === 'file') {
          R.pickFile().then(function (f) {
            if (!f) return;
            R.durationOf(f.blob).then(function (d) { f.duration = d; confirmTake(area, f); });
          });
          return;
        }
        card.querySelector('.btn-row').hidden = true;
        R.recorder(area, what, {
          onDone: function (take) { confirmTake(area, take); },
          onCancel: function () { area.innerHTML = ''; card.querySelector('.btn-row').hidden = false; }
        });
      });
    });
  }

  function confirmTake(area, take) {
    var card = document.getElementById('recCard');
    card.querySelector('.btn-row').hidden = true;
    if (take.duration > R.MAX_SECONDS + 5) {
      area.innerHTML = '<p class="cr-err">That one is longer than 5 minutes. Please pick a shorter recording.</p>';
      card.querySelector('.btn-row').hidden = false;
      return;
    }
    var url = URL.createObjectURL(take.blob);
    area.innerHTML = '<div class="tc-player' + (take.kind === 'audio' ? ' audio' : '') + '" style="margin-top:12px">' +
      (take.kind === 'audio' ? '<div class="voice-card">' + ICON.mic + '<b>Your voice</b></div><audio controls src="' + url + '"></audio>' : '<video controls playsinline src="' + url + '"></video>') + '</div>' +
      '<div class="btn-row" style="justify-content:flex-start;margin-top:12px"><button class="btn btn-primary" type="button" id="sendIt">Send to my coach</button>' +
      '<button class="btn btn-ghost" type="button" id="redo">Record again</button></div><div id="sendState"></div>';
    document.getElementById('redo').addEventListener('click', function () { URL.revokeObjectURL(url); area.innerHTML = ''; card.querySelector('.btn-row').hidden = false; });
    document.getElementById('sendIt').addEventListener('click', function () {
      busy = true;
      var st = document.getElementById('sendState');
      area.querySelectorAll('button').forEach(function (b) { b.disabled = true; });
      st.innerHTML = '<p class="cr-msg">Uploading... keep this page open.</p><div class="tc-progress"><i></i></div>';
      var bar = st.querySelector('i');
      R.send('/v1/coach/recordings', function (id) { return '/v1/coach/recordings/' + id + '/uploaded'; }, {}, take, function (f) { bar.style.width = Math.round(f * 100) + '%'; })
        .then(function (res) {
          busy = false;
          URL.revokeObjectURL(url);
          S.toast('Sent! After your coach reviews it, your feedback will appear here.');
          tab = 'talks';
          res.analysed.then(function () { load(); });
          load();
        }).catch(function (e) {
          busy = false;
          st.innerHTML = '<p class="cr-err">' + esc(e.message || 'Something went wrong.') + '</p>';
          area.querySelectorAll('button').forEach(function (b) { b.disabled = false; });
          if (e.code === 'closed' || e.code === 'full') load();
        });
    });
  }

  // ------------------------------------------------------------ one talk
  function detailView(id) {
    clearInterval(tick);
    main.innerHTML = '<a class="tc-back" href="#">' + ICON.back + 'All talks</a><div class="card center"><span class="tc-spin" style="display:inline-block"></span></div>';
    S.api('/v1/coach/recordings/' + encodeURIComponent(id)).then(function (r) {
      if (!r || r.status !== 200) {
        main.innerHTML = '<a class="tc-back" href="#">' + ICON.back + 'All talks</a><div class="card"><p class="tc-empty">Couldn\'t open this talk. Please try again.</p></div>';
        return;
      }
      var t = r.body;
      var isVideo = t.kind !== 'audio';
      var player = function (listen) {
        if (!t.playUrl) return '<div class="tc-player audio"><div class="voice-card">' + ICON.clock + '<b>Still uploading...</b></div></div>';
        if (isVideo && !listen) return '<div class="tc-player"><video controls playsinline preload="metadata" src="' + esc(t.playUrl) + '"></video></div>';
        return '<div class="tc-player audio"><div class="voice-card"><span class="wave">' +
          [14, 26, 18, 32, 22, 12, 28, 20, 34, 16, 24, 30, 14].map(function (h) { return '<i style="height:' + h + 'px"></i>'; }).join('') +
          '</span><b>' + (isVideo ? 'Listening only' : 'Your voice') + '</b></div><audio controls preload="metadata" src="' + esc(t.playUrl) + '"></audio></div>';
      };
      var fb = t.feedback;
      var list = function (items) { return '<ul>' + items.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>'; };
      var feedback;
      if (t.status === 'shared' && fb) {
        var sc = t.score;
        feedback = '<div class="card stack"><span class="tc-badge">' + ICON.check + 'Made by AI, approved by your coach</span>' +
          (t.coachNote ? '<div class="tc-note"><b>Note from your coach</b>' + esc(t.coachNote).replace(/\n/g, '<br>') + '</div>' : '') +
          '<div class="tc-fb">' +
          (fb.wentWell.length ? '<h3><span class="dot"></span>What went well</h3>' + list(fb.wentWell) : '') +
          (fb.workOn.length ? '<h3><span class="dot work"></span>What to work on</h3>' + list(fb.workOn) : '') +
          (fb.nextStep ? '<h3><span class="dot next"></span>Your next step</h3><p>' + esc(fb.nextStep) + '</p>' : '') + '</div>' +
          (sc ? '<div class="tc-scores"><div class="s"><b>' + sc.overall + '/10</b><span>Overall voice</span></div><div class="s"><b>' + sc.wordsPerMinute + '</b><span>Words per minute</span></div><div class="s"><b>' + sc.fillerCount + '</b><span>Filler words</span></div></div>' : '') +
          '<div class="tc-soon">' + ICON.eye + '<span>AI feedback on your video (body language) is coming soon.</span></div></div>';
      } else if (t.status === 'failed') {
        feedback = '<div class="card"><p class="tc-empty">We couldn\'t read this recording. Your coach can see it and will sort it out.</p></div>';
      } else {
        feedback = '<div class="card"><div class="tc-window closed">' + ICON.clock + '<span>Your coach will review this. Your feedback will appear here once it\'s approved.</span></div></div>';
      }
      main.innerHTML = '<a class="tc-back" href="#">' + ICON.back + 'All talks</a>' +
        '<div><h1 class="page-title" style="font-size:26px">' + esc(t.sessionTitle || t.topic || (isVideo ? 'Your talk' : 'Your voice recording')) + '</h1>' +
        '<div class="tc-meta">' + esc(dateLabel(t.createdAt)) + (t.durationSeconds ? ' · ' + R.fmt(t.durationSeconds) : '') + ' ' + statusChip(t) + '</div></div>' +
        (isVideo && t.playUrl ? '<div class="tc-seg" role="group" aria-label="How to play it"><button type="button" data-mode="watch" aria-pressed="true">Watch</button><button type="button" data-mode="listen" aria-pressed="false">Just listen</button></div>' : '') +
        '<div id="player">' + player(false) + '</div>' + feedback;
      main.querySelectorAll('[data-mode]').forEach(function (b) {
        b.addEventListener('click', function () {
          var listen = b.dataset.mode === 'listen';
          var cur = main.querySelector('#player video, #player audio');
          var at = cur ? cur.currentTime : 0;
          main.querySelectorAll('[data-mode]').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
          document.getElementById('player').innerHTML = player(listen);
          var next = main.querySelector('#player video, #player audio');
          if (next && at) next.addEventListener('loadedmetadata', function () { next.currentTime = at; }, { once: true });
        });
      });
    });
  }

  // ------------------------------------------------------------ routing
  function render() {
    var u = S.user();
    if (!u) return lockedView(false);
    if (!state) return;
    var m = location.hash.match(/^#r=(\d+)$/);
    if (!state.linked) lockedView(true);
    else if (m) return detailView(m[1]);
    else homeView();
  }
  function load() {
    return S.api('/v1/coach/me').then(function (r) {
      if (!r || r.status !== 200) {
        main.innerHTML = '<div class="card"><p class="tc-empty">Couldn\'t load this page. Check the connection and try again.</p></div>';
        return;
      }
      state = r.body;
      render();
    });
  }
  window.addEventListener('hashchange', function () { if (!busy) render(); });
  window.addEventListener('beforeunload', function (e) { if (busy) { e.preventDefault(); e.returnValue = ''; } });

  if (!S.user()) { render(); return; }
  // This page is the attendee's side. The coach goes to the coach's side, and
  // opening an invite link to check it doesn't use it up.
  S.me(!!S.store(INVITE_KEY)).then(function (m) {
    if (m && m.isAdmin) { S.store(INVITE_KEY, null); location.replace('/coach-admin'); return; }
    start();
  });
  function start() {
    var invite = S.store(INVITE_KEY);
    if (invite) {
      S.api('/v1/coach/claim', { method: 'POST', body: { code: invite } }).then(function (r) {
        S.store(INVITE_KEY, null);
        if (r && r.status === 200) S.toast('Your coach-session talks are now in your account.');
        else if (r && r.body && r.body.error) S.toast(r.body.error.charAt(0).toUpperCase() + r.body.error.slice(1) + '.');
        S.me(true);
        load();
      });
    } else load();
  }
})();

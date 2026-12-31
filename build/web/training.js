// Training with a coach, the attendee's side (/training). Locked until the
// coach joins a session profile to this account (invite link, or an upload
// window opened for their email). Then: their recordings with the voice
// feedback the coach approved, their progress, and recording from their own
// phone while the coach has it open.
(function () {
  'use strict';
  var S = window.SUF, R = window.CoachRec, T = window.CoachTalk, esc = S.esc;
  var main = document.getElementById('main');
  var INVITE_KEY = 'speakupfearless.coachInvite';
  var ICON = {
    lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="3"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
    open: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="3"/><path d="M8 11V8a4 4 0 0 1 7.8-1.3"/></svg>',
    video: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="6" width="13" height="12" rx="3"/><path d="m16 10 5-3v10l-5-3"/></svg>',
    mic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>',
    up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16V4M7 9l5-5 5 5M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>',
    clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    chart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><path d="m7 15 4-4 3 3 5-6"/></svg>'
  };
  var state = null; // GET /v1/coach/me
  var tick = null;

  // Keep an invite from the link through sign-up or sign-in.
  var params = new URLSearchParams(location.search);
  if (params.get('invite')) {
    S.store(INVITE_KEY, params.get('invite'));
    history.replaceState(null, '', '/training' + location.hash);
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

  function progressList() {
    var titles = {};
    (state.recordings || []).forEach(function (r) { titles[r.id] = T.title(r); });
    return (state.progress || []).map(function (p) { return Object.assign({ label: titles[p.id] }, p); });
  }

  function listCard() {
    var recs = state.recordings || [];
    if (!recs.length) return '<div class="card"><p class="tc-empty" style="margin:0">No talks yet. After you speak at a session, your talk and its feedback show up here.</p></div>';
    return '<p class="tc-hint">Tap a talk to watch it and read the feedback.</p>' + recs.map(function (r) {
      return '<details class="card tc-talk" data-id="' + esc(r.id) + '">' + T.summary(r, statusChip(r)) + '<div class="in stack"></div></details>';
    }).join('');
  }

  // One part at a time: talks, progress, record. Opens on Record while the
  // coach has recording open.
  var tab = null;
  function homeView(openId) {
    var opened = [].map.call(main.querySelectorAll('.tc-talk[open]'), function (d) { return d.dataset.id; });
    if (openId) opened = [openId];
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
      '<div>' + panel('talks', listCard()) + panel('progress', '') + panel('record', recordCard() || requestCard()) + '</div>';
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
    window.CoachProgress.render(document.getElementById('p-progress'), progressList());
    show(tab);
    main.querySelectorAll('.tc-talk').forEach(function (d) {
      d.addEventListener('toggle', function () { if (d.open) fillTalk(d); });
      if (opened.indexOf(d.dataset.id) >= 0) d.open = true;
      if (d.dataset.id === openId) d.scrollIntoView({ block: 'start' });
    });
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
  // Filled in the first time it's opened: the play link comes with it.
  function fillTalk(box) {
    var el = box.querySelector('.in');
    if (box.dataset.full) return;
    box.dataset.full = '1';
    el.innerHTML = '<div class="center"><span class="tc-spin" style="display:inline-block"></span></div>';
    S.api('/v1/coach/recordings/' + encodeURIComponent(box.dataset.id)).then(function (r) {
      if (!r || r.status !== 200) {
        delete box.dataset.full;
        el.innerHTML = '<p class="tc-empty">Couldn\'t open this talk. Close it and try again.</p>';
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
      var feedback;
      if (t.status === 'shared' && t.feedback) feedback = T.feedback(t);
      else if (t.status === 'failed') feedback = '<p class="tc-empty">We couldn\'t read this recording. Your coach can see it and will sort it out.</p>';
      else feedback = '<div class="tc-window closed">' + ICON.clock + '<span>Your coach will review this. Your feedback will appear here once it\'s approved.</span></div>';
      el.innerHTML = '<div class="player">' + player(false) + '</div>' +
        (isVideo && t.playUrl ? '<div><div class="tc-seg" role="group" aria-label="How to play it"><button type="button" data-mode="watch" aria-pressed="true">Watch</button><button type="button" data-mode="listen" aria-pressed="false">Just listen</button></div></div>' : '') +
        feedback;
      el.querySelectorAll('[data-mode]').forEach(function (b) {
        b.addEventListener('click', function () {
          var cur = el.querySelector('.player video, .player audio');
          var at = cur ? cur.currentTime : 0;
          el.querySelectorAll('[data-mode]').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
          el.querySelector('.player').innerHTML = player(b.dataset.mode === 'listen');
          var next = el.querySelector('.player video, .player audio');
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
    if (!state.linked) return lockedView(true);
    // A bar in the progress chart opens its talk.
    var m = location.hash.match(/^#r=(\d+)$/);
    if (m) {
      history.replaceState(null, '', location.pathname);
      tab = 'talks';
    }
    homeView(m && m[1]);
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

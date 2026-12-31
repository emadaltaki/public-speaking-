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
    next: '<svg class="go" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>',
    lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="3"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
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
    var invite = !signedIn && S.store(INVITE_KEY);
    if (invite) {
      main.innerHTML = '<section class="tc-hero"><span class="kick">' + ICON.check + 'Waiting for you</span><h1>Your talk and feedback are ready to open</h1>' +
        '<p>Your coach sent you this link. Create a free account, or sign in if you have one, to see your talks.</p>' +
        '<div class="btn-row"><a class="btn btn-primary" href="/login?mode=signup&next=%2Ftraining">Create my account</a><a class="btn btn-ghost" href="/login?next=%2Ftraining">I have an account</a></div></section>';
      return;
    }
    var row = function (href, icon, title, sub) {
      return '<a class="tc-go" href="' + href + '"><span class="k">' + icon + '</span><span class="t"><b>' + title + '</b><small>' + sub + '</small></span>' + ICON.next + '</a>';
    };
    main.innerHTML =
      '<section class="tc-hero"><h1>Training with a coach</h1><p>Give a short talk at one of our sessions, on video or voice only. You get two reviews of it.</p>' +
      '<div class="tc-duo"><div><span>' + T.ICON.ai + '</span><b>AI review</b><small>Your score, pace, pauses and filler words</small></div>' +
      '<div><span>' + T.ICON.coach + '</span><b>Coach review</b><small>What your coach noticed and what to try next</small></div></div></section>' +
      '<div class="card"><h2 class="tc-title">New here? Start with one of these</h2>' +
      row('/#book', T.ICON.day, 'Book an appointment', 'A free 20 minute video call with a coach') +
      row('/#sessions', ICON.mic, 'Come to a session', 'See what we do at our sessions around the GTA') + '</div>' +
      (signedIn ? requestCard() : '<div class="card"><h2 class="tc-title">Already came to a session?</h2><p class="tc-empty">Sign in to see your videos, sessions and progress.</p>' +
        '<div class="btn-row tc-left"><a class="btn btn-ghost" href="/login?next=%2Ftraining">Sign in</a></div></div>');
    if (signedIn) bindRequest();
  }

  function requestCard() {
    var u = S.user();
    if (state && state.requested) {
      return '<div class="card"><h2 class="tc-title">Record on your phone</h2><div class="tc-window">' + ICON.check + '<span>Your coach has your request. Keep this page open: the record buttons appear here as soon as they open recording for <b>' + esc(u.email) + '</b>.</span></div></div>';
    }
    return '<div class="card"><h2 class="tc-title">' + (state && state.linked ? 'Record on your phone' : 'Already came to a session?') + '</h2>' +
      '<p class="tc-empty">' + (state && state.linked ? 'At a session right now? Ask your coach to open recording for you.' : 'Ask your coach for your link, and your talks show up here. At a session right now? You can ask to record on this phone.') + '</p>' +
      '<div class="btn-row tc-left"><button class="btn btn-ghost" type="button" id="askRec">' + ICON.video + 'Ask to record</button></div></div>';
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

  // The talks, or only one session's when it was picked under Sessions.
  var only = null;
  function listCard() {
    var recs = (state.recordings || []).filter(function (r) { return !only || sessionKey(r) === only; });
    if (!recs.length) return '<div class="card"><p class="tc-empty" style="margin:0">No talks yet. After you speak at a session, your talk and its feedback show up here.</p></div>';
    return (only ? '<div class="tc-only"><b>' + esc(sessionName(recs[0])) + '</b><button class="link" type="button" id="allTalks">Show all videos</button></div>'
      : '<p class="tc-hint">Tap a talk to watch it and read both reviews.</p>') + recs.map(function (r) {
      return '<details class="card tc-talk" data-id="' + esc(r.id) + '">' + T.summary(r, statusChip(r)) + '<div class="in stack"></div></details>';
    }).join('');
  }

  function sessionKey(r) { return r.sessionId ? 's' + r.sessionId : r.sessionTitle || 'own'; }
  function sessionName(r) { return r.sessionTitle || 'Outside a session'; }
  function sessionsCard() {
    var by = {}, order = [];
    (state.recordings || []).forEach(function (r) {
      var k = sessionKey(r);
      if (!by[k]) { by[k] = []; order.push(k); }
      by[k].push(r);
    });
    return (order.length ? '<div class="card">' + order.map(function (k) {
      var list = by[k], r = list[0], ready = list.filter(function (x) { return x.status === 'shared'; }).length;
      // A session's date has no time: noon keeps it on the same day everywhere.
      var day = new Intl.DateTimeFormat('en-CA', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(r.sessionDate ? r.sessionDate + 'T12:00:00' : r.createdAt));
      return '<button class="tc-go" type="button" data-session="' + esc(k) + '"><span class="k">' + T.ICON.day + '</span><span class="t"><b>' + esc(sessionName(r)) + '</b><small>' + esc(day) + '</small>' +
        '<small>' + list.length + ' talk' + (list.length === 1 ? '' : 's') + (ready ? ', ' + (ready === list.length ? '' : ready + ' with ') + 'feedback ready' : '') + '</small></span>' + ICON.next + '</button>';
    }).join('') + '</div>' : '<div class="card"><p class="tc-empty" style="margin:0">Your sessions show up here after your first talk.</p></div>') +
      '<div class="btn-row tc-left"><a class="btn btn-ghost" href="/#book">Book an appointment</a></div>';
  }

  // One part at a time: talks, sessions, progress, record. Opens on Record while the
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
      '<div><h1 class="page-title" style="margin-top:0">Hi ' + esc(state.firstName || S.user().shortName) + '</h1>' +
      '<p class="lead">Every talk gets an AI review and a coach review.</p></div>' +
      '<div class="tc-tabs four" role="tablist" aria-label="Training with a coach">' +
      btn('talks', ICON.video, 'Videos', n ? '<em>' + n + '</em>' : '') + btn('sessions', T.ICON.day, 'Sessions') + btn('progress', ICON.chart, 'Progress') +
      btn('record', ICON.mic, 'Record', open ? '<i class="live" title="Recording is open"></i>' : '') + '</div>' +
      '<div>' + panel('talks', '') + panel('sessions', sessionsCard()) + panel('progress', '') + panel('record', recordCard() || requestCard()) + '</div>';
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
      b.addEventListener('click', function () {
        main.querySelectorAll('#p-talks video, #p-talks audio').forEach(function (m) { m.pause(); });
        if (only) { only = null; showTalks(); }
        show(b.dataset.tab);
      });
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
    var talks = document.getElementById('p-talks');
    var showTalks = function () {
      talks.innerHTML = listCard();
      talks.querySelectorAll('.tc-talk').forEach(function (d) {
        d.addEventListener('toggle', function () { if (d.open) fillTalk(d); });
        if (opened.indexOf(d.dataset.id) >= 0) d.open = true;
        if (d.dataset.id === openId) d.scrollIntoView({ block: 'start' });
      });
      opened = [];
      openId = null;
      var all = document.getElementById('allTalks');
      if (all) all.addEventListener('click', function () { only = null; showTalks(); });
    };
    if (openId) only = null;
    showTalks();
    main.querySelectorAll('[data-session]').forEach(function (b) {
      b.addEventListener('click', function () { only = b.dataset.session; showTalks(); show('talks'); window.scrollTo({ top: 0 }); });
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
          only = null;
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
  // Waiting to record: check for the coach opening it, so nobody has to refresh.
  setInterval(function () {
    if (!state || busy || document.hidden || (state.window && state.window.open) || !(state.requested || (state.linked && tab === 'record'))) return;
    if ([].some.call(main.querySelectorAll('video, audio'), function (m) { return !m.paused; })) return;
    S.api('/v1/coach/me').then(function (r) {
      if (!r || r.status !== 200 || !r.body.window || !r.body.window.open || busy) return;
      state = r.body;
      tab = 'record';
      render();
      S.me(true);
      window.scrollTo({ top: 0 });
      S.toast('Your coach opened recording. You can start now.');
    });
  }, 8000);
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

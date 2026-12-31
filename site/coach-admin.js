// Training with a coach, the coach's side (/coach-admin, admin account only).
// Sessions and attendees, recording or uploading each talk (video or voice
// only), reviewing the AI's voice feedback, sharing it, invite links and
// 1-hour upload windows for attendees' own phones.
(function () {
  'use strict';
  var S = window.SUF, R = window.CoachRec, T = window.CoachTalk, esc = S.esc;
  var main = document.getElementById('main');
  var ICON = {
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
    video: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="6" width="13" height="12" rx="3"/><path d="m16 10 5-3v10l-5-3"/></svg>',
    mic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>',
    up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16V4M7 9l5-5 5 5M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>',
    user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>',
    x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>'
  };
  var data = null; // GET /v1/admin/coach
  var SESSION_KEY = 'speakupfearless.coachSession';
  var uploads = {}; // traineeId -> [{label, pct, state, error}]
  var pending = 0;

  function fail(r, fallback) {
    S.toast((r && r.body && r.body.error) ? r.body.error.charAt(0).toUpperCase() + r.body.error.slice(1) + '.' : (fallback || 'Something went wrong. Please try again.'));
  }
  function name(t) { return (t.firstName + ' ' + (t.lastName || '')).trim(); }
  function dateLabel(iso) { return new Intl.DateTimeFormat('en-CA', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(iso)); }
  function today() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function trainee(id) { return (data.trainees || []).filter(function (t) { return String(t.id) === String(id); })[0]; }
  function session() {
    var id = S.store(SESSION_KEY);
    return (data.sessions || []).filter(function (s) { return String(s.id) === id; })[0] || null;
  }
  function windowText(w) {
    if (!w || !w.open) return '';
    var mins = Math.max(1, Math.ceil((new Date(w.closesAt) - Date.now()) / 60000));
    return 'Recording open on their phone: ' + mins + ' min left, ' + w.uploadsLeft + ' left';
  }
  function statusChip(r) {
    switch (r.status) {
      case 'uploading': return '<span class="chip muted">Uploading</span>';
      case 'analysing': return '<span class="chip muted">AI is listening</span>';
      case 'review': return '<span class="chip wait">Ready to review</span>';
      case 'shared': return '<span class="chip ok">Shared</span>';
      default: return '<span class="chip bad">Failed</span>';
    }
  }

  // ------------------------------------------------------------ home
  function attendeeRows() {
    var all = data.trainees || [];
    return all.length ? '<ul class="tc-list" id="tList">' + all.map(function (t) {
      var up = (uploads[t.id] || []).filter(function (u) { return u.state === 'up'; }).length;
      var sub = t.linked ? (t.email || 'Account linked') : 'No account yet';
      return '<li data-q="' + esc((name(t) + ' ' + (t.email || '')).toLowerCase()) + '"><a class="tc-item" href="#t=' + t.id + '"><span class="k">' + ICON.user + '</span><span class="t"><b>' + esc(name(t)) + '</b><small>' + esc(windowText(t.window) || sub) + '</small></span>' +
        (up ? '<span class="chip muted">Uploading</span>' : t.toReview ? '<span class="chip wait">' + t.toReview + ' to review</span>' : t.recordings ? '<span class="chip muted">' + t.recordings + ' talk' + (t.recordings === 1 ? '' : 's') + '</span>' : '') + '</a></li>';
    }).join('') + '</ul><p class="tc-empty" id="noMatch" hidden>Nobody matches that search.</p>' : '<p class="tc-empty">Add the first attendee below.</p>';
  }

  // Find anyone with an account as you type, without leaving the page. What
  // was already found narrows down at once while the server looks for more.
  var found = {}; // query -> accounts, for this visit
  // o: {input, box: ids, none: text when nobody matches, action(u): the
  // button's HTML, pick(u, btn): its click}.
  function bindUserSearch(o) {
    var input = document.getElementById(o.input), box = document.getElementById(o.box);
    var timer = null, latest = '';
    var matches = function (u, q) {
      var hay = (u.name + ' ' + u.email).toLowerCase();
      return q.split(' ').every(function (w) { return hay.indexOf(w) >= 0; });
    };
    var show = function (list, q, more) {
      box.innerHTML = list.length ? '<ul class="tc-list">' + list.map(function (u) {
        return '<li><div class="tc-item" style="cursor:default"><span class="k">' + ICON.user + '</span><span class="t"><b>' + esc(u.name || u.email.split('@')[0]) + '</b><small>' + esc(u.email) + '</small></span>' +
          o.action(u) + '</div></li>';
      }).join('') + '</ul>' + (list.length >= 20 ? '<p class="cr-msg">Showing the first 20. Type more to narrow it down.</p>' : '')
        : '<p class="tc-empty">' + (more ? 'Searching...' : q ? o.none : 'Nobody has signed up yet.') + '</p>';
    };
    var run = function () {
      var q = input.value.trim().toLowerCase().replace(/\s+/g, ' ');
      latest = q;
      clearTimeout(timer);
      if (found[q]) return show(found[q], q);
      // The nearest shorter search already answered, narrowed down.
      var near = null;
      for (var n = q.length - 1; n >= 0 && !near; n--) near = found[q.slice(0, n).trim()];
      show((near || []).filter(function (u) { return matches(u, q); }), q, true);
      timer = setTimeout(function () {
        S.api('/v1/admin/coach/users?q=' + encodeURIComponent(q)).then(function (r) {
          if (r && r.status === 200) found[q] = r.body.users;
          if (latest !== q || !box.isConnected) return;
          if (found[q]) show(found[q], q);
          else box.innerHTML = '<p class="tc-empty">Couldn\'t search. Check the connection and try again.</p>';
        });
      }, q ? 150 : 0);
    };
    input.addEventListener('input', run);
    input.addEventListener('focus', function () { if (!box.innerHTML) run(); });
    box.addEventListener('click', function (e) {
      var b = e.target.closest('[data-uid]');
      if (!b || b.disabled) return;
      var u = null;
      Object.keys(found).forEach(function (k) { found[k].forEach(function (x) { if (x.uid === b.dataset.uid) u = x; }); });
      if (u) o.pick(u, b);
    });
  }
  // An attendee the server just made or changed: put it in the lists on the page.
  function keepTrainee(t, uid) {
    if (trainee(t.id)) Object.assign(trainee(t.id), t); else data.trainees.push(t);
    data.trainees.sort(function (a, c) { return name(a).toLowerCase() < name(c).toLowerCase() ? -1 : 1; });
    Object.keys(found).forEach(function (k) { found[k].forEach(function (u) { if (u.uid === uid) u.traineeId = t.id; }); });
  }

  // People asking to record on their own phone: first thing on the page.
  function requests() {
    var mine = (S.user().email || '').toLowerCase(); // not the coach's own account
    return (data.requests || []).filter(function (r) { return (r.email || '').toLowerCase() !== mine; });
  }
  function requestRows() {
    var reqs = requests();
    return !reqs.length ? '' : '<div class="card tc-asks"><div class="tc-h"><h2>' + ICON.mic + 'Asking to record on their phone</h2><span class="chip">' + reqs.length + '</span></div>' +
      '<p class="tc-empty">Open it and the record buttons appear on their phone for 1 hour.</p><ul class="tc-list">' + reqs.map(function (r) {
        return '<li><div class="tc-item" style="cursor:default"><span class="k">' + ICON.user + '</span><span class="t"><b>' + esc(r.name || r.email) + '</b><small>' + esc(r.email) + '</small></span>' +
          '<button class="btn btn-primary btn-sm" type="button" data-open-email="' + esc(r.email) + '">Open 1 hour</button></div></li>';
      }).join('') + '</ul></div>';
  }
  function showRequests() {
    var n = requests().length, box = document.getElementById('reqs');
    if (box) box.innerHTML = requestRows();
    document.title = (n ? '(' + n + ') ' : '') + TITLE;
  }
  var TITLE = document.title, asked = 0;
  // New requests show up by themselves while the page is open.
  setInterval(function () {
    if (!data || document.hidden) return;
    var turn = ++asked;
    S.api('/v1/admin/coach').then(function (r) {
      if (!r || r.status !== 200 || turn !== asked) return;
      var had = requests().map(function (x) { return x.email; }).join();
      var before = data.requests || [];
      data.requests = r.body.requests;
      if (requests().map(function (x) { return x.email; }).join() === had) return;
      var fresh = requests().filter(function (x) { return !before.some(function (y) { return y.email === x.email; }); });
      showRequests();
      if (fresh.length) S.toast((fresh[0].name || fresh[0].email) + ' is asking to record.' + (document.getElementById('reqs') ? '' : ' Go to Coach admin to open it.'));
    });
  }, 10000);

  function homeView() {
    var sess = session();
    var q = (S.store('speakupfearless.coachSearch') || '').toLowerCase();
    main.innerHTML = '<div id="reqs" aria-live="polite">' + requestRows() + '</div>' +
      '<div><span class="eyebrow">Coach admin <span class="admin-chip">ADMIN</span></span><h1 class="page-title">Training with a coach</h1>' +
      '<p class="lead">Record each attendee, review the AI\'s voice feedback, then share it with them.</p></div>' +
      (data.storageReady ? '' : '<div class="tc-warn"><b>Video storage isn\'t set up yet.</b> You can add sessions and attendees, but recording stays off until the storage settings are added on the server.</div>') +
      '<div class="card"><div class="tc-h"><h2>Session</h2></div>' +
      '<select class="tc-sel" id="sessSel"><option value="">No session picked</option>' + (data.sessions || []).map(function (s) {
        return '<option value="' + s.id + '"' + (sess && sess.id === s.id ? ' selected' : '') + '>' + esc(s.title) + ' · ' + esc(s.heldOn) + '</option>';
      }).join('') + '</select>' +
      '<details style="margin-top:10px"><summary class="link">New session</summary><div class="tc-two"><label class="tc-field"><span>Name</span><input class="tc-in" id="sessTitle" placeholder="e.g. Mississauga evening group"></label>' +
      '<label class="tc-field"><span>Date</span><input class="tc-in" id="sessDate" type="date" value="' + today() + '"></label></div>' +
      '<button class="btn btn-primary btn-sm" style="margin-top:12px" type="button" id="sessAdd">Add session</button></details></div>' +
      '<div class="card"><div class="tc-h"><h2>Attendees</h2><span class="chip muted" id="tCount">' + (data.trainees || []).length + '</span></div>' +
      '<input class="tc-in tc-search" id="search" placeholder="Search by name or email" value="' + esc(q) + '">' +
      '<div id="tWrap">' + attendeeRows() + '</div></div>' +
      '<div class="card"><h2 class="tc-title">Add an attendee</h2>' +
      '<input class="tc-in" id="uSearch" type="search" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Search everyone with an account: name or email" aria-label="Search everyone with an account" aria-controls="uList">' +
      '<div id="uList" class="tc-found" aria-live="polite"></div>' +
      '<details id="byName" style="margin-top:12px"><summary class="link">No account? Add them by name</summary>' +
      '<div class="tc-two"><label class="tc-field"><span>First name</span><input class="tc-in" id="fn" autocomplete="off"></label>' +
      '<label class="tc-field"><span>Last name</span><input class="tc-in" id="ln" autocomplete="off"></label></div>' +
      '<button class="btn btn-primary" style="margin-top:14px" type="button" id="addT">Add attendee</button></details></div>' +
      '<div class="card"><h2 class="tc-title">Let someone record on their own phone</h2>' +
      '<p class="tc-empty" style="margin-bottom:12px">Pick them and recording opens on their account for 1 hour (3 recordings at most).</p>' +
      '<input class="tc-in" id="wSearch" type="search" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Start typing their name or email" aria-label="Who can record on their own phone" aria-controls="wList">' +
      '<div id="wList" class="tc-found" aria-live="polite"></div></div>';

    document.getElementById('sessSel').addEventListener('change', function (e) { S.store(SESSION_KEY, e.target.value || null); });
    document.getElementById('sessAdd').addEventListener('click', function () {
      var title = document.getElementById('sessTitle').value.trim(), date = document.getElementById('sessDate').value;
      if (!title) { S.toast('Give the session a name.'); return; }
      S.api('/v1/admin/coach/sessions', { method: 'POST', body: { title: title, heldOn: date } }).then(function (r) {
        if (!r || r.status !== 201) return fail(r);
        S.store(SESSION_KEY, String(r.body.id));
        S.toast('Session added.');
        load();
      });
    });
    var search = document.getElementById('search');
    // Filter the list in place, so typing never redraws the page.
    var filter = function () {
      var v = search.value.trim().toLowerCase(), shown = 0;
      S.store('speakupfearless.coachSearch', v || null);
      main.querySelectorAll('#tList > li').forEach(function (li) {
        var ok = !v || li.getAttribute('data-q').indexOf(v) >= 0;
        li.hidden = !ok;
        if (ok) shown++;
      });
      var nm = document.getElementById('noMatch');
      if (nm) nm.hidden = shown > 0 || !v;
    };
    search.addEventListener('input', filter);
    search.addEventListener('keydown', function (e) { if (e.key === 'Enter') e.preventDefault(); });
    filter();
    var refreshRows = function () {
      document.getElementById('tWrap').innerHTML = attendeeRows();
      document.getElementById('tCount').textContent = data.trainees.length;
      filter();
    };
    var openLink = function (id) { return '<a class="btn btn-ghost btn-sm" href="#t=' + id + '">Open</a>'; };
    bindUserSearch({
      input: 'uSearch', box: 'uList', none: 'No account matches that. You can add them by name below.',
      action: function (u) { return u.traineeId ? openLink(u.traineeId) : '<button class="btn btn-primary btn-sm" type="button" data-uid="' + esc(u.uid) + '">Add</button>'; },
      pick: function (u, b) {
        b.disabled = true;
        S.api('/v1/admin/coach/trainees', { method: 'POST', body: { uid: u.uid } }).then(function (r) {
          if (!r || r.status !== 201) { b.disabled = false; return fail(r); }
          keepTrainee(r.body, u.uid);
          b.outerHTML = openLink(r.body.id);
          S.toast(name(r.body) + ' is added.');
          refreshRows();
        });
      }
    });
    // Recording on their own phone: one click opens it for that person.
    var openChip = function (w) { return '<span class="chip ok">Open, ' + Math.max(1, Math.ceil((new Date(w.closesAt) - Date.now()) / 60000)) + ' min left</span>'; };
    var openFor = function (email, uid, b) {
      b.disabled = true;
      S.api('/v1/admin/coach/windows', { method: 'POST', body: { email: email } }).then(function (r) {
        if (!r || r.status !== 200) { b.disabled = false; return fail(r); }
        S.toast('Recording is open for ' + email + ' for 1 hour.');
        keepTrainee(r.body.trainee, uid);
        asked++; // a check already on its way would bring the request back
        data.requests = (data.requests || []).filter(function (x) { return x.email !== email; });
        if (b.dataset.uid) b.outerHTML = openChip(r.body.window);
        showRequests();
        refreshRows();
      });
    };
    bindUserSearch({
      input: 'wSearch', box: 'wList', none: 'No account matches that. They need to sign up first, then they show up here.',
      action: function (u) {
        var t = u.traineeId && trainee(u.traineeId), w = t && t.window;
        return w && w.open && new Date(w.closesAt) > Date.now() ? openChip(w) : '<button class="btn btn-primary btn-sm" type="button" data-uid="' + esc(u.uid) + '">Open 1 hour</button>';
      },
      pick: function (u, b) { openFor(u.email, u.uid, b); }
    });
    document.getElementById('addT').addEventListener('click', function () {
      var fn = document.getElementById('fn').value.trim(), ln = document.getElementById('ln').value.trim();
      if (!fn) { S.toast('Type a first name.'); return; }
      S.api('/v1/admin/coach/trainees', { method: 'POST', body: { firstName: fn, lastName: ln } }).then(function (r) {
        if (!r || r.status !== 201) return fail(r);
        data.trainees.push(r.body);
        location.hash = '#t=' + r.body.id;
      });
    });
    document.getElementById('reqs').addEventListener('click', function (e) {
      var b = e.target.closest('[data-open-email]');
      if (b && !b.disabled) openFor(b.dataset.openEmail, null, b);
    });
  }

  // ------------------------------------------------------------ attendee
  // Everyone, to switch between: a list on the left, or a menu on phones.
  function sideList(id) {
    return '<a class="tc-back" href="#" style="padding-top:0">' + ICON.back + 'Coach admin</a><h2 style="font-size:17px;margin:6px 0 8px 8px">Attendees</h2><ul class="tc-list">' + (data.trainees || []).map(function (x) {
      return '<li><a class="tc-item" href="#t=' + x.id + part() + '"' + (String(x.id) === String(id) ? ' aria-current="true"' : '') + '><span class="k">' + ICON.user + '</span><span class="t"><b>' + esc(name(x)) + '</b><small>' +
        (x.toReview ? x.toReview + ' to review' : x.recordings ? x.recordings + ' talk' + (x.recordings === 1 ? '' : 's') : 'No talks yet') + '</small></span></a></li>';
    }).join('') + '</ul>';
  }
  // A take that isn't sent yet would be lost by moving to someone else.
  function takeOpen() { var a = document.getElementById('recArea'); return !!(a && a.querySelector('.cr-rec, #keep')); }

  // Each attendee has two parts: Record (#t=1), which opens first, and History
  // (#t=1/history) with their progress, talks, AI feedback and details.
  function part() { return /\/history$/.test(location.hash) ? '/history' : ''; }
  function onPage(id) { var p = document.getElementById('pane'); return !!p && p.dataset.id === String(id); }
  function showPart(id) {
    var hist = !!part();
    document.getElementById('pRec').hidden = hist;
    document.getElementById('pHist').hidden = !hist;
    main.querySelectorAll('[data-part]').forEach(function (a) {
      if ((a.dataset.part === 'history') === hist) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    if (!hist) document.querySelectorAll('#pHist video, #pHist audio').forEach(function (m) { m.pause(); });
    main.querySelector('.tc-side').innerHTML = sideList(id);
  }
  function histCount(t) {
    var el = document.getElementById('histCount');
    if (el) el.innerHTML = t.toReview ? '<span class="chip wait">' + t.toReview + ' to review</span>' : t.recordings ? '<em>' + t.recordings + '</em>' : '';
  }

  function traineeView(id) {
    var t = trainee(id);
    if (!t) { location.hash = ''; return; }
    var sess = session();
    shown = null;
    clearTimeout(refreshTimer);
    if (!main.querySelector('.tc-split')) {
      main.innerHTML = '<div class="tc-split"><aside class="card tc-side"></aside><div class="stack" id="pane"></div></div>';
      main.querySelector('.tc-side').addEventListener('click', function (e) {
        if (e.target.closest('a') && takeOpen()) { e.preventDefault(); S.toast('Send or cancel this recording first.'); }
      });
    }
    main.querySelector('.tc-side').innerHTML = sideList(id);
    var pane = document.getElementById('pane');
    pane.dataset.id = id;
    pane.innerHTML = '<div class="tc-switch"><a class="tc-back" href="#">' + ICON.back + 'Coach admin</a>' +
      '<select class="tc-sel" id="pick" aria-label="Attendee">' + (data.trainees || []).map(function (x) {
        return '<option value="' + x.id + '"' + (x === t ? ' selected' : '') + '>' + esc(name(x)) + (x.toReview ? ' (' + x.toReview + ' to review)' : '') + '</option>';
      }).join('') + '</select></div>' +
      '<h1 class="page-title tc-name">' + esc(name(t)) + '</h1>' +
      '<nav class="tc-tabs two" aria-label="' + esc(name(t)) + '"><a data-part="record" href="#t=' + id + '">' + ICON.mic + '<span>Record</span></a>' +
      '<a data-part="history" href="#t=' + id + '/history">' + ICON.clock + '<span>History</span><span id="histCount"></span></a></nav>' +
      // Record: here, or on their own phone
      '<div class="stack" id="pRec">' +
      '<div class="card tc-rec" id="recCard"><h2 class="tc-title">Add a recording</h2>' +
      ((data.sessions || []).length ? '<label class="tc-field" style="margin-top:0"><span>Session</span><select class="tc-sel" id="recSess"><option value="">No session</option>' + data.sessions.map(function (x) {
        return '<option value="' + x.id + '"' + (sess && sess.id === x.id ? ' selected' : '') + '>' + esc(x.title) + ' · ' + esc(x.heldOn) + '</option>';
      }).join('') + '</select></label>' : '') +
      '<label class="tc-field"><span>Topic (optional)</span><input class="tc-in" id="topic" placeholder="What the talk is about"></label>' +
      '<div class="btn-row rec-row" style="margin-top:16px"><button class="btn btn-primary" type="button" data-rec="video">' + ICON.video + 'Record video</button>' +
      '<button class="btn btn-ghost" type="button" data-rec="audio">' + ICON.mic + 'Voice only</button>' +
      '<button class="btn btn-ghost" type="button" data-rec="file">' + ICON.up + 'Upload a file</button></div>' +
      '<div id="recArea"></div><div id="upList"></div></div>' +
      '<div class="card" id="acct"></div></div>' +
      // History
      '<div class="stack" id="pHist" hidden><div id="prog"></div>' +
      '<h2 class="tc-group">Talks and AI feedback</h2>' +
      '<div class="stack" id="recList"><div class="card center"><span class="tc-spin" style="display:inline-block"></span></div></div>' +
      '<h2 class="tc-group">Details</h2>' +
      '<div class="card"><div class="tc-meta" id="acctInfo"></div><div class="tc-two"><label class="tc-field"><span>First name</span><input class="tc-in" id="efn" value="' + esc(t.firstName) + '"></label>' +
      '<label class="tc-field"><span>Last name</span><input class="tc-in" id="eln" value="' + esc(t.lastName || '') + '"></label></div>' +
      '<div class="btn-row" style="justify-content:space-between;margin-top:14px"><button class="btn btn-primary btn-sm" type="button" id="save">Save</button>' +
      '<button class="btn btn-danger btn-sm" type="button" id="del">Delete attendee</button></div></div></div>';
    showPart(id);
    histCount(t);
    pane.querySelector('.tc-tabs').addEventListener('click', function (e) {
      if (e.target.closest('[data-part="history"]') && takeOpen()) { e.preventDefault(); S.toast('Send or cancel this recording first.'); }
    });
    var rs = document.getElementById('recSess');
    if (rs) rs.addEventListener('change', function () { S.store(SESSION_KEY, rs.value || null); });
    document.getElementById('pick').addEventListener('change', function () {
      if (takeOpen()) { this.value = t.id; S.toast('Send or cancel this recording first.'); return; }
      location.hash = '#t=' + this.value + part();
    });
    renderAccount(t);
    renderUploads(t.id);
    bindRecorder(t);
    loadRecordings(t.id);
    document.getElementById('save').addEventListener('click', function () {
      S.api('/v1/admin/coach/trainees/' + t.id, { method: 'PATCH', body: {
        firstName: document.getElementById('efn').value, lastName: document.getElementById('eln').value
      } }).then(function (r) {
        if (!r || r.status !== 200) return fail(r);
        Object.assign(t, r.body);
        S.toast('Saved.');
        traineeView(t.id);
      });
    });
    document.getElementById('del').addEventListener('click', function () {
      var b = this;
      if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again to delete ' + t.firstName + ' and all their talks'; return; }
      S.api('/v1/admin/coach/trainees/' + t.id, { method: 'DELETE' }).then(function (r) {
        if (!r || r.status !== 200) return fail(r);
        found = {};
        S.toast('Deleted.');
        location.hash = '';
        load();
      });
    });
  }

  function renderAccount(t) {
    var el = document.getElementById('acct');
    if (!el) return;
    var info = document.getElementById('acctInfo');
    if (!t.linked) {
      info.innerHTML = '<span class="chip muted">No account yet</span>';
      el.innerHTML = '<h2 class="tc-title">On their own phone</h2>' +
        '<p class="tc-empty">They need an account first. Send them this link to sign up or sign in: it also lets them see their talks and feedback. It works once, for 1 day.</p>' +
        '<div class="btn-row" style="justify-content:flex-start;margin-top:12px"><button class="btn btn-primary" type="button" id="inv">Copy invite link</button></div><div id="invOut"></div>';
      document.getElementById('inv').addEventListener('click', function () {
        S.api('/v1/admin/coach/trainees/' + t.id + '/invite', { method: 'POST' }).then(function (r) {
          if (!r || r.status !== 200) return fail(r);
          var url = r.body.url;
          var msg = 'Hi ' + t.firstName + '! Here are your talks and feedback from our public speaking session: ' + url;
          document.getElementById('invOut').innerHTML = '<div class="tc-copy"><input class="tc-in" readonly value="' + esc(url) + '"></div>' +
            '<div class="btn-row" style="justify-content:flex-start;margin-top:10px"><a class="btn btn-ghost btn-sm" target="_blank" rel="noopener" href="https://wa.me/?text=' + encodeURIComponent(msg) + '">Send on WhatsApp</a>' +
            (navigator.share ? '<button class="btn btn-ghost btn-sm" type="button" id="shareInv">Share...</button>' : '') + '</div>' +
            '<p class="cr-msg">Works until ' + esc(dateLabel(r.body.expiresAt)) + '.</p>';
          var copied = function () { S.toast('Link copied.'); };
          if (navigator.clipboard) navigator.clipboard.writeText(url).then(copied, function () {});
          var sh = document.getElementById('shareInv');
          if (sh) sh.addEventListener('click', function () { navigator.share({ text: msg }).catch(function () {}); });
        });
      });
      return;
    }
    var w = t.window;
    var open = w && w.open;
    info.innerHTML = '<span class="chip ok">Account linked</span>' + esc(t.email || '') + ' <button class="link" type="button" id="unlink">Unlink account</button>';
    el.innerHTML = '<h2 class="tc-title">On their own phone</h2>' +
      (open ? '<div class="tc-window">' + ICON.clock + '<span>' + esc(windowText(w)) + '</span></div>' : '<p class="tc-empty">Open recording for 1 hour and they can record or upload from their phone (3 recordings at most).</p>') +
      '<div class="btn-row" style="justify-content:flex-start;margin-top:12px">' +
      (open ? '<button class="btn btn-ghost btn-sm" type="button" data-win="extend">Add an hour</button><button class="btn btn-ghost btn-sm" type="button" data-win="close">Close now</button>'
            : '<button class="btn btn-primary btn-sm" type="button" data-win="open">Open 1 hour</button>') + '</div>';
    el.querySelectorAll('[data-win]').forEach(function (b) {
      b.addEventListener('click', function () {
        S.api('/v1/admin/coach/trainees/' + t.id + '/window', { method: 'POST', body: { action: b.dataset.win } }).then(function (r) {
          if (!r || r.status !== 200) return fail(r);
          t.window = r.body.window;
          renderAccount(t);
        });
      });
    });
    document.getElementById('unlink').addEventListener('click', function () {
      var b = this;
      if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again to unlink ' + (t.email || 'this account'); return; }
      S.api('/v1/admin/coach/trainees/' + t.id + '/unlink', { method: 'POST' }).then(function (r) {
        if (!r || r.status !== 200) return fail(r);
        found = {};
        t.linked = false; t.email = ''; t.window = null;
        renderAccount(t);
      });
    });
  }

  function bindRecorder(t) {
    var card = document.getElementById('recCard');
    var area = document.getElementById('recArea');
    var row = card.querySelector('.btn-row');
    card.querySelectorAll('[data-rec]').forEach(function (b) {
      b.addEventListener('click', function () {
        if (!data.storageReady) { S.toast("Video storage isn't set up yet."); return; }
        if (b.dataset.rec === 'file') {
          R.pickFile().then(function (f) { if (f) R.durationOf(f.blob).then(function (d) { f.duration = d; review(f); }); });
          return;
        }
        row.hidden = true;
        R.recorder(area, b.dataset.rec, { facing: 'environment', onDone: review, onCancel: function () { area.innerHTML = ''; row.hidden = false; } });
      });
    });
    // After a take: keep it or record again. Keeping uploads it in the
    // background so the next person can start.
    function review(take) {
      row.hidden = true;
      if (take.duration > R.MAX_SECONDS + 5) {
        area.innerHTML = '<p class="cr-err">That one is longer than 5 minutes. Pick a shorter recording.</p>';
        row.hidden = false;
        return;
      }
      var url = URL.createObjectURL(take.blob);
      area.innerHTML = '<div style="margin-top:12px">' + (take.kind === 'audio' ? T.voice(url, take.duration) : '<div class="tc-player"><video controls playsinline src="' + url + '"></video></div>') + '</div>' +
        '<div class="btn-row" style="justify-content:flex-start;margin-top:12px"><button class="btn btn-primary" type="button" id="keep">Keep and send to AI</button>' +
        '<button class="btn btn-ghost" type="button" id="redo">Record again</button></div>';
      document.getElementById('redo').addEventListener('click', function () { URL.revokeObjectURL(url); area.innerHTML = ''; row.hidden = false; });
      document.getElementById('keep').addEventListener('click', function () {
        URL.revokeObjectURL(url);
        area.innerHTML = '';
        row.hidden = false;
        startUpload(t, take, (document.getElementById('topic') || {}).value || '');
        var topic = document.getElementById('topic');
        if (topic) topic.value = '';
      });
    }
  }

  function startUpload(t, take, topic) {
    var sess = session();
    var item = { label: (take.kind === 'audio' ? 'Voice' : 'Video') + ' · ' + R.fmt(take.duration), pct: 0, state: 'up' };
    (uploads[t.id] = uploads[t.id] || []).unshift(item);
    pending++;
    renderUploads(t.id);
    R.send('/v1/admin/coach/recordings', function (id) { return '/v1/admin/coach/recordings/' + id + '/uploaded'; },
      { traineeId: t.id, sessionId: sess ? sess.id : 0, topic: topic }, take,
      function (f) { item.pct = f; renderUploads(t.id); })
      .then(function (res) {
        pending--;
        item.state = 'ai';
        renderUploads(t.id);
        refreshList(t.id);
        res.analysed.then(function (r) {
          item.id = r && r.status === 200 ? r.body.id : 0;
          item.state = r && r.status === 200 && r.body.status === 'review' ? 'done' : 'failed';
          if (item.state === 'failed') item.error = (r && r.body && r.body.error) || 'The AI could not review it.';
          renderUploads(t.id);
          refreshList(t.id);
          if (item.state === 'done') S.toast('AI feedback for ' + t.firstName + ' is ready to review.');
        });
      }).catch(function (e) {
        pending--;
        item.state = 'failed';
        item.error = e.message;
        renderUploads(t.id);
      });
  }

  function renderUploads(id) {
    var el = document.getElementById('upList');
    if (!el || !onPage(id)) return;
    var list = uploads[id] || [];
    el.innerHTML = list.map(function (u) {
      var label = u.state === 'up' ? 'Uploading ' + Math.round(u.pct * 100) + '%' : u.state === 'ai' ? 'AI is listening...' : u.state === 'done' ? 'Ready to review' : (u.error || 'Failed');
      var link = u.id ? ' <a class="btn btn-sm ' + (u.state === 'done' ? 'btn-primary' : 'btn-ghost') + '" style="margin-inline-start:auto" href="#r=' + u.id + '">' + (u.state === 'done' ? 'Review' : 'Open') + '</a>' : '';
      return '<div style="margin-top:12px"><div class="tc-meta">' + (u.state === 'up' || u.state === 'ai' ? '<span class="tc-spin"></span>' : '') + '<b>' + esc(u.label) + '</b> ' + esc(label) + link + '</div>' +
        (u.state === 'up' ? '<div class="tc-progress"><i style="width:' + Math.round(u.pct * 100) + '%"></i></div>' : '') + '</div>';
    }).join('');
  }

  // One talk: play it, the AI's numbers and the feedback, in one place.
  function talkCard(x, open) {
    var ready = x.status === 'review' || x.status === 'shared';
    return '<details class="card tc-talk" data-id="' + x.id + '"' + (open ? ' open' : '') + '>' +
      T.summary(x, statusChip(x), x.uploadedBy === 'trainee' ? 'from their phone' : '') +
      '<div class="in stack">' +
      (!x.playUrl ? '' : x.kind === 'audio' ? T.voice(x.playUrl, x.durationSeconds, 'none')
        : '<div class="tc-player"><video controls playsinline preload="none" src="' + esc(x.playUrl) + '"></video></div>') +
      (ready ? T.feedback(x, true) : '<p class="tc-empty">' + (x.status === 'failed' ? esc(x.error || 'The AI could not review this talk.') : x.status === 'uploading' ? 'Waiting for the upload to finish.' : 'The AI is listening. This takes about a minute.') + '</p>') +
      '<div class="btn-row" style="justify-content:flex-start"><a class="btn btn-sm ' + (x.status === 'shared' ? 'btn-ghost' : 'btn-primary') + '" href="#r=' + x.id + '">' +
      (x.status === 'review' ? 'Review and share' : x.status === 'shared' ? 'Edit feedback' : 'Open') + '</a></div></div></details>';
  }

  var shown = null; // what the talks list shows now, so a refresh that changes nothing leaves it alone
  function loadRecordings(id) {
    return S.api('/v1/admin/coach/trainees/' + id + '/recordings').then(function (r) {
      var el = document.getElementById('recList');
      if (!el || !onPage(id)) return;
      if (!r || r.status !== 200) { if (shown === null) el.innerHTML = '<div class="card"><p class="tc-empty">Couldn\'t load the talks.</p></div>'; return; }
      var t = trainee(id);
      if (t) { Object.assign(t, r.body.trainee); histCount(t); }
      var recs = r.body.recordings;
      // Keep the list fresh while the AI works.
      if (recs.some(function (x) { return x.status === 'analysing' || x.status === 'uploading'; })) refreshList(id, 8000);
      var sig = JSON.stringify(recs.map(function (x) { return [x.id, x.status]; }));
      if (sig === shown) return;
      // Don't cut off a talk that's playing.
      if (Array.prototype.some.call(el.querySelectorAll('video, audio'), function (m) { return !m.paused; })) { refreshList(id, 8000); return; }
      var titles = {};
      (data.sessions || []).forEach(function (s) { titles[s.id] = s.title; });
      recs.forEach(function (x) { x.sessionTitle = titles[x.sessionId] || ''; });
      var opened = {};
      el.querySelectorAll('details[open]').forEach(function (d) { opened[d.dataset.id] = true; });
      el.innerHTML = recs.length ? recs.map(function (x) { return talkCard(x, opened[x.id]); }).join('')
        : '<div class="card"><p class="tc-empty" style="margin:0">No talks yet. Add the first one under Record.</p></div>';
      shown = sig;
      window.CoachProgress.render(document.getElementById('prog'), recs.filter(function (x) { return x.score; }).map(function (x) {
        return Object.assign({}, x.score, { label: T.title(x) });
      }).reverse(), { coach: true });
      var side = main.querySelector('.tc-side');
      if (side) side.innerHTML = sideList(id);
    });
  }
  var refreshTimer = null;
  function refreshList(id, wait) {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(function () { if (onPage(id)) loadRecordings(id); }, wait || 600);
  }

  // ------------------------------------------------------------ review
  function reviewView(id) {
    Object.keys(uploads).forEach(function (k) { uploads[k] = uploads[k].filter(function (u) { return String(u.id) !== String(id); }); });
    main.innerHTML = '<div class="card center"><span class="tc-spin" style="display:inline-block"></span></div>';
    S.api('/v1/admin/coach/recordings/' + id).then(function (r) {
      if (!r || r.status !== 200) { main.innerHTML = '<a class="tc-back" href="#">' + ICON.back + 'Back</a><div class="card"><p class="tc-empty">Couldn\'t open this talk.</p></div>'; return; }
      var rec = r.body;
      var back = '<a class="tc-back" href="#t=' + rec.traineeId + '/history">' + ICON.back + esc(rec.traineeName || 'Attendee') + '</a>';
      var player = !rec.playUrl ? '' : rec.kind === 'audio' ? T.voice(rec.playUrl, rec.durationSeconds)
        : '<div class="tc-player"><video controls playsinline preload="metadata" src="' + esc(rec.playUrl) + '"></video></div>';
      var head = back + '<div><h1 class="page-title" style="font-size:26px">' + esc(rec.traineeName || 'Talk') + '</h1><div class="tc-meta">' +
        esc(dateLabel(rec.createdAt)) + (rec.durationSeconds ? ' · ' + R.fmt(rec.durationSeconds) : '') + ' ' + statusChip(rec) + (rec.topic ? ' · ' + esc(rec.topic) : '') + '</div></div>' + player;
      var del = '<div class="btn-row" style="justify-content:flex-end"><button class="btn btn-danger btn-sm" type="button" id="delRec">Delete this talk</button></div>';
      if (rec.status === 'uploading' || rec.status === 'analysing' || rec.status === 'failed') {
        main.innerHTML = head + '<div class="card">' + (rec.status === 'failed'
          ? '<p class="cr-err">' + esc(rec.error || 'The AI could not review this talk.') + '</p><button class="btn btn-primary" type="button" id="rerun" style="margin-top:12px">Run the AI again</button>'
          : '<div class="tc-meta"><span class="tc-spin"></span>' + (rec.status === 'uploading' ? 'Waiting for the upload to finish.' : 'The AI is listening. This takes about a minute.') + '</div>' +
            '<button class="btn btn-ghost btn-sm" type="button" id="rerun" style="margin-top:12px">Stuck? Run the AI again</button>') + '</div>' + del;
        document.getElementById('rerun').addEventListener('click', function () {
          this.disabled = true;
          main.querySelector('.card').insertAdjacentHTML('beforeend', '<div class="tc-meta" style="margin-top:10px"><span class="tc-spin"></span>The AI is listening...</div>');
          S.api('/v1/admin/coach/recordings/' + id + '/analyze', { method: 'POST', timeout: 300000 }).then(function () { reviewView(id); });
        });
        if (rec.status !== 'failed') setTimeout(function () { if (location.hash === '#r=' + id) reviewView(id); }, 8000);
        bindDelete(rec);
        return;
      }
      var fb = rec.feedback || { wentWell: [], workOn: [], nextStep: '' };
      var ai = rec.ai || {};
      var m = ai.metrics || {};
      var bullets = function (key, items) {
        return '<div data-list="' + key + '">' + (items.length ? items : ['']).map(function (x) {
          return '<div class="tc-bul"><textarea class="tc-ta" rows="2">' + esc(x) + '</textarea><button class="tc-x" type="button" aria-label="Remove">' + ICON.x + '</button></div>';
        }).join('') + '</div><button class="link tc-add" type="button" data-add="' + key + '">+ Add a point</button>';
      };
      var shared = rec.status === 'shared';
      main.innerHTML = head +
        '<section class="tc-said coach"><h3><span class="who">' + T.ICON.coach + '</span>Your review</h3>' +
        '<div class="tc-rate" role="group" aria-label="Your rating out of 10"><p>Your rating<b id="rateNow"></b></p><div>' + [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(function (n) { return '<button type="button" data-rate="' + n + '">' + n + '</button>'; }).join('') + '</div></div>' +
        '<textarea class="tc-ta" id="note" rows="3" aria-label="What you say to them" placeholder="Your own words to them. They see this first, under &quot;Coach review&quot;.">' + esc(rec.coachNote || '') + '</textarea></section>' +
        '<div class="card"><div class="tc-said"><h3><span class="who">' + T.ICON.ai + '</span>AI review</h3></div><span class="tc-badge">' + ICON.check + (shared ? 'Shared: the attendee sees "Made by AI, approved by your coach"' : 'AI draft: only you can see this') + '</span>' +
        (ai.scores ? '<div class="tc-scores" style="margin-top:14px"><div class="s"><b>' + ai.overall + '/10</b><span>Overall voice</span></div><div class="s"><b>' + (m.wordsPerMinute || 0) + '</b><span>Words per minute</span></div><div class="s"><b>' + (m.fillerCount || 0) + '</b><span>Filler words</span></div></div>' : '') +
        '<div class="tc-fb" style="margin-top:14px"><h3><span class="dot"></span>What went well</h3>' + bullets('wentWell', fb.wentWell || []) +
        '<h3><span class="dot work"></span>What to work on</h3>' + bullets('workOn', fb.workOn || []) +
        '<h3><span class="dot next"></span>Next step</h3><textarea class="tc-ta" id="nextStep" rows="2">' + esc(fb.nextStep || '') + '</textarea></div></div>' +
        (ai.transcript ? '<details class="card"><summary class="link">What the AI heard</summary><p style="margin:10px 0 0;white-space:pre-wrap">' + esc(ai.transcript.map(function (w) { return w.w || w.t || ''; }).join(' ')) + '</p></details>' : '') +
        '<div class="tc-sticky"><button class="btn btn-ghost" type="button" id="saveFb">Save</button>' +
        '<button class="btn btn-primary" type="button" id="shareFb">' + (shared ? 'Stop sharing' : 'Share with ' + esc((rec.traineeName || '').split(' ')[0] || 'them')) + '</button></div>' + del;

      // The coach's own rating. Tapping the chosen number again takes it off.
      var rate = rec.coachScore || 0;
      var showRate = function () {
        main.querySelectorAll('[data-rate]').forEach(function (b) { b.setAttribute('aria-pressed', +b.dataset.rate === rate); });
        document.getElementById('rateNow').textContent = rate ? rate + '/10' : 'Tap a number';
      };
      main.querySelector('.tc-rate').addEventListener('click', function (e) {
        var b = e.target.closest('[data-rate]');
        if (!b) return;
        rate = +b.dataset.rate === rate ? 0 : +b.dataset.rate;
        showRate();
      });
      showRate();

      // Text boxes grow to fit what's in them.
      var fit = function (ta) { ta.style.height = 'auto'; ta.style.height = (ta.scrollHeight + 4) + 'px'; };
      main.querySelectorAll('.tc-ta').forEach(fit);
      main.oninput = function (e) { if (e.target.classList.contains('tc-ta')) fit(e.target); };
      main.querySelectorAll('[data-add]').forEach(function (b) {
        b.addEventListener('click', function () {
          var box = main.querySelector('[data-list="' + b.dataset.add + '"]');
          box.insertAdjacentHTML('beforeend', '<div class="tc-bul"><textarea class="tc-ta" rows="2"></textarea><button class="tc-x" type="button" aria-label="Remove">' + ICON.x + '</button></div>');
          box.lastChild.querySelector('textarea').focus();
        });
      });
      main.onclick = function (e) {
        var x = e.target.closest('.tc-x');
        if (x) x.parentNode.remove();
      };
      var collect = function () {
        var read = function (k) { return Array.prototype.map.call(main.querySelectorAll('[data-list="' + k + '"] textarea'), function (t) { return t.value.trim(); }).filter(Boolean); };
        return { feedback: { wentWell: read('wentWell'), workOn: read('workOn'), nextStep: document.getElementById('nextStep').value.trim() }, coachNote: document.getElementById('note').value, coachScore: rate };
      };
      document.getElementById('saveFb').addEventListener('click', function () {
        S.api('/v1/admin/coach/recordings/' + id, { method: 'PATCH', body: collect() }).then(function (r2) {
          if (!r2 || r2.status !== 200) return fail(r2);
          S.toast(shared ? 'Saved. They see the new version.' : 'Saved.');
        });
      });
      document.getElementById('shareFb').addEventListener('click', function () {
        var body = collect();
        body.shared = !shared;
        S.api('/v1/admin/coach/recordings/' + id, { method: 'PATCH', body: body }).then(function (r2) {
          if (!r2 || r2.status !== 200) return fail(r2);
          var t = trainee(rec.traineeId);
          S.toast(shared ? 'Not shared anymore.' : (t && t.linked ? 'Shared. ' + t.firstName + ' can see it now.' : 'Shared. They\'ll see it once they use their invite link.'));
          reviewView(id);
        });
      });
      bindDelete(rec);
    });
  }
  function bindDelete(rec) {
    document.getElementById('delRec').addEventListener('click', function () {
      var b = this;
      if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again to delete it for good'; return; }
      S.api('/v1/admin/coach/recordings/' + rec.id, { method: 'DELETE' }).then(function (r) {
        if (!r || r.status !== 200) return fail(r);
        S.toast('Deleted.');
        location.hash = '#t=' + rec.traineeId + '/history';
      });
    });
  }

  // ------------------------------------------------------------ routing
  function render() {
    var m;
    if ((m = location.hash.match(/^#t=(\d+)(\/history)?$/))) {
      if (onPage(m[1])) return showPart(m[1]);
      return traineeView(m[1]);
    }
    if ((m = location.hash.match(/^#r=(\d+)$/))) return reviewView(m[1]);
    homeView();
  }
  function load() {
    return S.api('/v1/admin/coach').then(function (r) {
      if (r && r.status === 403) {
        main.innerHTML = '<div class="card center"><h2>Coach account only</h2><p class="lead" style="margin:8px auto 0">This page is for the coach. <a href="/training">Go to Training with a coach</a>.</p></div>';
        return;
      }
      if (!r || r.status !== 200) {
        main.innerHTML = '<div class="card"><p class="tc-empty">Couldn\'t load. Check the connection and try again.</p></div>';
        return;
      }
      data = r.body;
      render();
      showRequests();
      // Only the first view eases in: later changes just appear.
      setTimeout(function () { main.classList.add('still'); }, 700);
    });
  }
  window.addEventListener('hashchange', function () { if (data) render(); });
  window.addEventListener('beforeunload', function (e) { if (pending > 0) { e.preventDefault(); e.returnValue = ''; } });

  if (!S.user()) { S.signIn('/coach-admin'); return; }
  load();
})();

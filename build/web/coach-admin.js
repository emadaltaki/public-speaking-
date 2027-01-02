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
    go: '<svg class="go" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>',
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
  function session() { return sessionById(S.store(SESSION_KEY)); }
  function sessionById(id) { return (data.sessions || []).filter(function (s) { return String(s.id) === String(id); })[0] || null; }
  function day(ymd) { var p = ymd.split('-'); return new Intl.DateTimeFormat('en-CA', { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(+p[0], p[1] - 1, +p[2])); }
  function talks(n) { return n + ' talk' + (n === 1 ? '' : 's'); }
  // How this person did at one session, or null if they didn't come.
  function at(t, sid) { return (t.sessions || []).filter(function (s) { return String(s.id) === String(sid); })[0] || null; }
  function peopleAt(sid) { return (data.trainees || []).filter(function (t) { return at(t, sid); }); }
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

  // ------------------------------------------------------------ session picker
  // A menu of sessions that ends in "New session", made right there and
  // picked at once. o: {id, value, label, none: the first option's text,
  // skip(session), hideLabel}. on[id](value) runs after each pick.
  var on = {};
  function pickerOptions(value, none, skip) {
    return '<option value="">' + esc(none) + '</option>' + (data.sessions || []).filter(function (x) { return !skip || !skip(x); }).map(function (x) {
      return '<option value="' + x.id + '"' + (String(x.id) === String(value) ? ' selected' : '') + '>' + esc(x.title) + ' · ' + esc(day(x.heldOn)) + '</option>';
    }).join('') + '<option value="new">+ New session</option>';
  }
  function picker(o) {
    return '<div class="tc-pickbox"><label class="tc-field"><span' + (o.hideLabel ? ' class="sr-only"' : '') + '>' + esc(o.label) + '</span><select class="tc-sel" id="' + o.id + '" data-picker data-none="' + esc(o.none) + '" data-was="' + esc(o.value || '') + '">' +
      pickerOptions(o.value, o.none, o.skip) + '</select></label><div class="tc-newsess" hidden></div></div>';
  }
  function newSessionForm() {
    return '<div class="tc-two"><label class="tc-field"><span>Session name</span><input class="tc-in" data-ns="title" placeholder="e.g. Mississauga evening group" autocomplete="off"></label>' +
      '<label class="tc-field"><span>Date</span><input class="tc-in" data-ns="date" type="date" value="' + today() + '"></label></div>' +
      '<div class="btn-row" style="justify-content:flex-start;margin-top:12px"><button class="btn btn-primary btn-sm" type="button" data-ns="add">Create session</button><button class="btn btn-ghost btn-sm" type="button" data-ns="cancel">Cancel</button></div>';
  }
  // The new session, once it's saved and in the lists.
  function createSession(box, btn) {
    var title = box.querySelector('[data-ns="title"]').value.trim(), date = box.querySelector('[data-ns="date"]').value;
    if (!title) { S.toast('Give the session a name.'); return Promise.resolve(null); }
    if (!date) { S.toast('Pick a date.'); return Promise.resolve(null); }
    btn.disabled = true;
    return S.api('/v1/admin/coach/sessions', { method: 'POST', body: { title: title, heldOn: date } }).then(function (r) {
      btn.disabled = false;
      if (!r || r.status !== 201) { fail(r); return null; }
      data.sessions = (data.sessions || []).concat({ id: r.body.id, title: r.body.title || title, heldOn: r.body.heldOn || date });
      data.sessions.sort(function (a, b) { return a.heldOn === b.heldOn ? b.id - a.id : a.heldOn < b.heldOn ? 1 : -1; });
      return sessionById(r.body.id);
    });
  }
  function picked(sel, value) {
    sel.value = value;
    sel.dataset.was = value;
    if (on[sel.id]) on[sel.id](value);
  }
  main.addEventListener('change', function (e) {
    var sel = e.target;
    if (!sel.matches || !sel.matches('[data-picker]')) return;
    var form = sel.closest('.tc-pickbox').querySelector('.tc-newsess');
    form.hidden = sel.value !== 'new';
    form.innerHTML = form.hidden ? '' : newSessionForm();
    if (form.hidden) picked(sel, sel.value); else form.querySelector('input').focus();
  });
  main.addEventListener('click', function (e) {
    var b = e.target.closest('.tc-pickbox [data-ns="add"], .tc-pickbox [data-ns="cancel"]');
    if (!b) return;
    var box = b.closest('.tc-pickbox'), sel = box.querySelector('select'), form = box.querySelector('.tc-newsess');
    var shut = function () { form.hidden = true; form.innerHTML = ''; };
    if (b.dataset.ns === 'cancel') { sel.value = sel.dataset.was; return shut(); }
    createSession(form, b).then(function (x) {
      if (!x || !box.isConnected) return;
      shut();
      sel.innerHTML = pickerOptions(x.id, sel.dataset.none);
      picked(sel, String(x.id));
    });
  });
  main.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' || !e.target.closest('.tc-newsess') || e.target.tagName !== 'INPUT') return;
    e.preventDefault();
    e.target.closest('.tc-newsess').querySelector('[data-ns="add"]').click();
  });
  // Where the next recording goes. Every such menu on the page agrees.
  var GOES = ['recSess', 'reqSess', 'winSess'];
  function goesTo(id) {
    var x = session();
    return picker({ id: id, value: x ? x.id : '', label: 'Session', none: 'No session' });
  }
  function setSession(value) {
    S.store(SESSION_KEY, value ? String(value) : null);
    GOES.forEach(function (id) {
      var sel = document.getElementById(id);
      if (!sel || sel.value === 'new') return;
      sel.innerHTML = pickerOptions(value, 'No session');
      sel.dataset.was = value || '';
    });
  }
  on.reqSess = on.winSess = setSession;
  function sessionId() { var x = session(); return x ? x.id : 0; }
  function sessionName(id) { var x = sessionById(id); return x ? x.title : 'No session'; }

  // ------------------------------------------------------------ home
  function attendeeRows() {
    var all = data.trainees || [];
    return all.length ? '<ul class="tc-list" id="tList">' + all.map(function (t) {
      var up = (uploads[t.id] || []).filter(function (u) { return u.state === 'up'; }).length;
      var sub = t.linked ? (t.email || 'Account linked') : 'No account yet';
      return '<li data-q="' + esc((name(t) + ' ' + (t.email || '')).toLowerCase()) + '"><a class="tc-item" href="#t=' + t.id + '"><span class="k">' + ICON.user + '</span><span class="t"><b>' + esc(name(t)) + '</b><small>' + esc(windowText(t.window) || sub) + '</small></span>' +
        (up ? '<span class="chip muted">Uploading</span>' : t.toReview ? '<span class="chip wait">' + t.toReview + ' to review</span>' : t.recordings ? '<span class="chip muted">' + t.recordings + ' talk' + (t.recordings === 1 ? '' : 's') + '</span>' : '') + '</a></li>';
    }).join('') + '</ul><p class="tc-empty" id="noMatch" hidden>No attendee with that name yet.</p>' : '<p class="tc-empty">Add the first attendee below.</p>';
  }

  // Find anyone with an account as you type, without leaving the page. What
  // was already found narrows down at once while the server looks for more.
  var found = {}; // query -> accounts, for this visit
  // o: {input, box: ids, none: text when nobody matches, action(u): the
  // button's HTML, pick(u, btn): its click, extra(match): more people to list,
  // keep(u): who to list, head: a line above them, quiet: nothing to show
  // without a search or a match}.
  function bindUserSearch(o) {
    var input = document.getElementById(o.input), box = document.getElementById(o.box);
    var timer = null, latest = '';
    var matches = function (u, q) {
      var hay = (u.name + ' ' + u.email).toLowerCase();
      return q.split(' ').every(function (w) { return hay.indexOf(w) >= 0; });
    };
    var listed = [];
    var show = function (list, q, more) {
      if (o.keep) list = list.filter(o.keep);
      if (o.extra) list = o.extra(function (u) { return !q || matches(u, q); }).concat(list);
      listed = list;
      if (o.quiet && (!q || !list.length)) { box.innerHTML = ''; return; }
      box.innerHTML = list.length ? (o.head ? '<p class="tc-under">' + o.head + '</p>' : '') + '<ul class="tc-list">' + list.map(function (u) {
        return '<li><div class="tc-item" style="cursor:default"><span class="k">' + ICON.user + '</span><span class="t"><b>' + esc(u.name || u.email.split('@')[0]) + '</b><small>' + esc(u.email || 'No account yet') + '</small></span>' +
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
      var u = listed.filter(function (x) { return x.uid === b.dataset.uid; })[0];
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
    return requests().map(function (r) {
      return '<li><div class="tc-item" style="cursor:default"><span class="k">' + ICON.user + '</span><span class="t"><b>' + esc(r.name || r.email) + '</b><small>' + esc(r.email) + '</small></span>' +
        '<button class="btn btn-primary btn-sm" type="button" data-open-email="' + esc(r.email) + '">Open 1 hour</button></div></li>';
    }).join('');
  }
  function showRequests() {
    var n = requests().length, box = document.getElementById('reqs');
    if (box && !n) box.innerHTML = '';
    if (box && n) {
      if (!box.firstChild) box.innerHTML = '<div class="card tc-asks"><div class="tc-h"><h2>' + ICON.mic + 'Asking to record on their phone</h2><span class="chip"></span></div>' + goesTo('reqSess') + '<ul class="tc-list" style="margin-top:8px"></ul></div>';
      box.querySelector('.chip').textContent = n;
      box.querySelector('ul').innerHTML = requestRows();
    }
    document.title = (n ? '(' + n + ') ' : '') + TITLE;
  }
  // ------------------------------------------------------------ open for everyone
  // For some hours, everyone with an account gets a button to send a video.
  // It all goes to one session. fixed: that session, on its own page.
  function timeLeft(iso) {
    var m = Math.max(1, Math.ceil((new Date(iso) - Date.now()) / 60000));
    return m < 60 ? m + ' min left' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + m % 60 + ' min' : '') + ' left';
  }
  function showOpen() {
    var box = document.getElementById('everyone');
    if (!box) return;
    var o = data.open && new Date(data.open.closesAt) > Date.now() ? data.open : null, fixed = box.dataset.fixed;
    if (o) {
      box.innerHTML = '<div class="card tc-open-now"><div class="tc-h"><h2><i class="live"></i>Open for everyone</h2><span class="chip ok">' + esc(timeLeft(o.closesAt)) + '</span></div>' +
        '<p><b>' + o.received + '</b> in so far. They go to <b>' + esc(o.sessionTitle) + '</b>.</p>' +
        '<div class="btn-row">' + (String(o.sessionId) === fixed ? '' : '<a class="btn btn-primary btn-sm" href="#s=' + o.sessionId + '">See videos</a>') +
        '<button class="btn btn-ghost btn-sm" type="button" data-all="extend">Add an hour</button><button class="btn btn-danger btn-sm" type="button" data-all="close">Close now</button></div></div>';
      return;
    }
    if (box.querySelector('.tc-more')) return; // leave a form they're filling in
    var x = session();
    box.innerHTML = '<details class="card tc-more"><summary><h2>Open recording for everyone</h2></summary>' +
      '<p class="tc-empty">Everyone with an account gets a big button to send you a video, 3 at most.</p>' +
      (fixed ? '' : picker({ id: 'openSess', value: x ? x.id : '', label: 'Videos go to', none: 'Pick a session' })) +
      '<label class="tc-field"><span>For how long</span><select class="tc-sel" id="openHours">' + [1, 2, 3, 4, 5, 6, 8, 12, 24].map(function (h) { return '<option value="' + h + '">' + h + ' hour' + (h === 1 ? '' : 's') + '</option>'; }).join('') + '</select></label>' +
      '<button class="btn btn-primary" type="button" data-all="open" style="margin-top:14px">Open for everyone</button></details>';
  }
  main.addEventListener('click', function (e) {
    var b = e.target.closest('[data-all]');
    if (!b || b.disabled) return;
    var act = b.dataset.all, body = { action: act, hours: 1 };
    if (act === 'open') {
      var sel = document.getElementById('openSess');
      body.sessionId = +(sel ? sel.value : document.getElementById('everyone').dataset.fixed) || 0;
      body.hours = +document.getElementById('openHours').value;
      if (!body.sessionId) { S.toast('Pick a session first.'); return; }
    }
    b.disabled = true;
    S.api('/v1/admin/coach/open', { method: 'POST', body: body }).then(function (r) {
      b.disabled = false;
      if (!r || r.status !== 200) return fail(r);
      asked++; // a check already on its way is out of date
      data.open = r.body.open;
      S.toast(act === 'open' ? 'Open. Everyone gets the button now.' : act === 'close' ? 'Closed.' : 'One more hour added.', true);
      showOpen();
    });
  });
  var onFresh = null; // what the page on screen does with new numbers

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
      data.open = r.body.open;
      showOpen();
      if (onFresh && onFresh.box.isConnected) {
        data.trainees = r.body.trainees;
        data.sessions = r.body.sessions;
        onFresh.run();
      }
      if (requests().map(function (x) { return x.email; }).join() === had) return;
      var fresh = requests().filter(function (x) { return !before.some(function (y) { return y.email === x.email; }); });
      showRequests();
      if (fresh.length) S.toast((fresh[0].name || fresh[0].email) + ' is asking to record.' + (document.getElementById('reqs') ? '' : ' Go to Coach admin to open it.'));
    });
  }, 10000);

  function sessionRows() {
    var all = data.sessions || [];
    return all.length ? '<ul class="tc-list" id="sList">' + all.map(function (x) {
      var who = peopleAt(x.id), wait = who.reduce(function (n, t) { return n + at(t, x.id).toReview; }, 0);
      return '<li><a class="tc-item" href="#s=' + x.id + '"><span class="k">' + T.ICON.day + '</span><span class="t"><b>' + esc(x.title) + '</b><small>' + esc(day(x.heldOn)) + ' · ' + (who.length === 1 ? '1 person' : who.length + ' people') + '</small></span>' +
        (wait ? '<span class="chip wait">' + wait + ' to review</span>' : '') + '</a></li>';
    }).join('') + '</ul>' : '<p class="tc-empty">No sessions yet. Make the first one to start.</p>';
  }

  // Two tabs: Sessions (who came to each one) and Attendees (everyone).
  var HOME_KEY = 'speakupfearless.coachHome';
  function homeView() {
    main.innerHTML = '<div id="reqs" aria-live="polite"></div>' +
      '<h1 class="page-title">Coach admin</h1><div id="everyone"></div>' +
      (data.storageReady ? '' : '<div class="tc-warn"><b>Video storage isn\'t set up yet.</b> You can add sessions and attendees, but recording stays off until the storage settings are added on the server.</div>') +
      '<div class="tc-tabs two" role="tablist" aria-label="Coach admin"><button type="button" role="tab" data-home="sessions">' + T.ICON.day + 'Sessions</button><button type="button" role="tab" data-home="people">' + ICON.user + 'Attendees</button></div>' +
      '<div class="stack" data-pane="sessions"><div class="card"><div class="tc-h"><h2>Your sessions</h2><button class="btn btn-primary btn-sm" type="button" id="sessNew" aria-expanded="false">+ New session</button></div>' +
      '<div class="tc-newsess" id="homeNew" hidden></div>' + sessionRows() + '</div></div>' +
      '<div class="stack" data-pane="people"><div class="card"><div class="tc-h"><h2>Everyone</h2><span class="chip muted" id="tCount">' + (data.trainees || []).length + '</span></div>' +
      '<input class="tc-in tc-search" id="search" type="search" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Find or add: name or email" aria-label="Find or add someone" aria-controls="tWrap uList">' +
      '<div id="tWrap">' + attendeeRows() + '</div><div id="uList" class="tc-found" aria-live="polite"></div>' + byNameHTML('Add attendee') + '</div>' +
      '<details class="card tc-more"><summary><h2>Open recording on someone\'s phone</h2></summary>' +
      '<p class="tc-empty">They can record or upload for 1 hour, 3 recordings at most.</p>' + goesTo('winSess') +
      '<label class="tc-field"><span>Who</span><input class="tc-in" id="wSearch" type="search" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Start typing a name or email" aria-controls="wList"></label>' +
      '<div id="wList" class="tc-found" aria-live="polite"></div></details></div>';
    showRequests();
    showOpen();

    var showTab = function (k) {
      main.querySelectorAll('[data-home]').forEach(function (b) { b.setAttribute('aria-selected', b.dataset.home === k); });
      main.querySelectorAll('[data-pane]').forEach(function (d) { d.hidden = d.dataset.pane !== k; });
    };
    main.querySelectorAll('[data-home]').forEach(function (b) {
      b.addEventListener('click', function () { S.store(HOME_KEY, b.dataset.home); showTab(b.dataset.home); });
    });
    showTab(S.store(HOME_KEY) === 'people' ? 'people' : 'sessions');
    var form = document.getElementById('homeNew'), sessNew = document.getElementById('sessNew');
    var openForm = function (yes) {
      form.hidden = !yes;
      form.innerHTML = yes ? newSessionForm() : '';
      sessNew.setAttribute('aria-expanded', yes);
      if (yes) form.querySelector('input').focus();
    };
    sessNew.addEventListener('click', function () { openForm(form.hidden); });
    form.addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.ns === 'cancel') return openForm(false);
      createSession(form, b).then(function (x) { if (x) location.hash = '#s=' + x.id; });
    });
    var search = document.getElementById('search');
    // Filter the list in place, so typing never redraws the page.
    var filter = function () {
      var v = search.value.trim().toLowerCase(), shown = 0;
      main.querySelectorAll('#tList > li').forEach(function (li) {
        var ok = !v || li.getAttribute('data-q').indexOf(v) >= 0;
        li.hidden = !ok;
        if (ok) shown++;
      });
      var nm = document.getElementById('noMatch');
      if (nm) nm.hidden = shown > 0 || !v;
      if (!v) document.getElementById('uList').innerHTML = '';
    };
    search.addEventListener('input', filter);
    search.addEventListener('keydown', function (e) { if (e.key === 'Enter') e.preventDefault(); });
    filter();
    var refreshRows = function () {
      document.getElementById('tWrap').innerHTML = attendeeRows();
      document.getElementById('tCount').textContent = data.trainees.length;
      filter();
    };
    onFresh = { box: search, run: refreshRows };
    // The same box finds people who have an account but aren't attendees yet.
    bindUserSearch({
      input: 'search', box: 'uList', head: 'Has an account, not added yet', quiet: true,
      keep: function (u) { return !u.traineeId; },
      action: function (u) { return '<button class="btn btn-primary btn-sm" type="button" data-uid="' + esc(u.uid) + '">Add</button>'; },
      pick: function (u, b) {
        b.disabled = true;
        S.api('/v1/admin/coach/trainees', { method: 'POST', body: { uid: u.uid } }).then(function (r) {
          if (!r || r.status !== 201) { b.disabled = false; return fail(r); }
          keepTrainee(r.body, u.uid);
          if (!b.isConnected) return;
          refreshRows();
          search.dispatchEvent(new Event('input')); // moves from the lower list to the upper one
        });
      }
    });
    // Recording on their own phone: one click opens it for that person.
    var openChip = function (w) { return '<span class="chip ok">Open, ' + Math.max(1, Math.ceil((new Date(w.closesAt) - Date.now()) / 60000)) + ' min left</span>'; };
    var openFor = function (email, uid, b) {
      b.disabled = true;
      S.api('/v1/admin/coach/windows', { method: 'POST', body: { email: email, sessionId: sessionId() } }).then(function (r) {
        if (!r || r.status !== 200) { b.disabled = false; return fail(r); }
        S.toast('Open for 1 hour. Goes to: ' + sessionName(r.body.window.sessionId), true);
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
    bindByName(function (t) { location.hash = '#t=' + t.id; });
    document.getElementById('reqs').addEventListener('click', function (e) {
      var b = e.target.closest('[data-open-email]');
      if (b && !b.disabled) openFor(b.dataset.openEmail, null, b);
    });
  }

  // Someone without an account, added by name.
  function byNameHTML(label) {
    return '<details id="byName" style="margin-top:12px"><summary class="link">No account? Add them by name</summary>' +
      '<div class="tc-two"><label class="tc-field"><span>First name</span><input class="tc-in" id="fn" autocomplete="off"></label>' +
      '<label class="tc-field"><span>Last name</span><input class="tc-in" id="ln" autocomplete="off"></label></div>' +
      '<button class="btn btn-primary" style="margin-top:14px" type="button" id="addT">' + label + '</button></details>';
  }
  function bindByName(done) {
    var b = document.getElementById('addT'), f = document.getElementById('fn'), l = document.getElementById('ln');
    b.addEventListener('click', function () {
      if (!f.value.trim()) { S.toast('Type a first name.'); return; }
      b.disabled = true;
      S.api('/v1/admin/coach/trainees', { method: 'POST', body: { firstName: f.value.trim(), lastName: l.value.trim() } }).then(function (r) {
        b.disabled = false;
        if (!r || r.status !== 201) return fail(r);
        keepTrainee(r.body);
        f.value = l.value = '';
        done(r.body);
      });
    });
  }

  // ------------------------------------------------------------ session
  // Put someone on a session. who: {traineeId} or {uid}.
  function attend(sid, who) {
    return S.api('/v1/admin/coach/sessions/' + sid + '/attendees', { method: 'POST', body: who }).then(function (r) {
      if (!r || r.status !== 200) { fail(r); return null; }
      keepTrainee(r.body, who.uid);
      return trainee(r.body.id);
    });
  }

  // Every talk from a session as pictures with names, to find the person
  // behind a video. New ones join at the front; the rest stay put.
  var peek = window.IntersectionObserver && new IntersectionObserver(function (es) {
    es.forEach(function (e) {
      if (!e.isIntersecting) return;
      peek.unobserve(e.target);
      e.target.src = e.target.dataset.src;
    });
  }, { rootMargin: '300px' });
  function sessionVideos(sid) {
    S.api('/v1/admin/coach/sessions/' + sid + '/recordings').then(function (r) {
      var box = document.getElementById('sVids');
      if (!r || r.status !== 200 || !box || location.hash !== '#s=' + sid) return;
      var ul = box.querySelector('ul'), recs = r.body.recordings, input = document.getElementById('vSearch');
      box.hidden = !recs.length;
      box.querySelector('.chip').textContent = recs.length;
      input.hidden = recs.length < 5;
      var have = {};
      [].forEach.call(ul.children, function (li) { have[li.dataset.id] = li; });
      recs.slice().reverse().forEach(function (x) { // oldest first, each put in front
        var li = have[x.id];
        delete have[x.id];
        if (li && li.dataset.status === x.status) return;
        var fresh = document.createElement('li'), t = trainee(x.traineeId);
        fresh.dataset.id = x.id;
        fresh.dataset.status = x.status;
        fresh.dataset.q = (x.traineeName + ' ' + ((t && t.email) || '') + ' ' + x.topic).toLowerCase();
        fresh.innerHTML = '<a href="#r=' + x.id + '"><span class="pic' + (x.kind === 'audio' ? ' voice' : '') + '">' +
          (x.kind === 'audio' ? ICON.mic : x.playUrl ? '<video muted playsinline preload="metadata" tabindex="-1" data-src="' + esc(x.playUrl) + '#t=0.5"></video>' : ICON.video) +
          (x.durationSeconds ? '<i>' + R.fmt(x.durationSeconds) + '</i>' : '') + '</span><b>' + esc(x.traineeName) + '</b><small>' + esc(dateLabel(x.createdAt)) + '</small>' + statusChip(x) + '</a>';
        if (li) li.replaceWith(fresh); else ul.prepend(fresh);
        var v = fresh.querySelector('video');
        if (v) { if (peek) peek.observe(v); else v.src = v.dataset.src; }
      });
      Object.keys(have).forEach(function (k) { have[k].remove(); });
      var filter = input.oninput = function () {
        var q = input.value.trim().toLowerCase(), n = 0;
        [].forEach.call(ul.children, function (li) {
          var ok = q.split(/\s+/).every(function (w) { return li.dataset.q.indexOf(w) >= 0; });
          li.hidden = !ok;
          if (ok) n++;
        });
        document.getElementById('vNone').hidden = n > 0;
      };
      filter();
    });
  }

  // Who came to one session (#s=5). Tapping someone opens their talks from it.
  function sessionView(sid) {
    var x = sessionById(sid);
    if (!x) { location.hash = ''; return; }
    S.store(SESSION_KEY, String(sid)); // what gets recorded next belongs here
    main.innerHTML = '<div><a class="tc-back" href="#">' + ICON.back + 'All sessions</a><h1 class="page-title" style="font-size:28px">' + esc(x.title) + '</h1><div class="tc-meta">' + esc(day(x.heldOn)) + '</div></div>' +
      '<div id="everyone" data-fixed="' + sid + '"></div>' +
      '<div class="card" id="sVids" hidden><div class="tc-h"><h2>Videos</h2><span class="chip muted"></span></div>' +
      '<input class="tc-in" id="vSearch" type="search" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Find by name or topic" aria-label="Find a video by name or topic" hidden>' +
      '<ul class="tc-vids"></ul><p class="tc-empty" id="vNone" hidden>No video matches that.</p></div>' +
      '<div class="card"><div class="tc-h"><h2>Who came</h2><span class="chip muted" id="sCount"></span></div><div id="sWho"></div></div>' +
      '<div class="card"><h2 class="tc-title">Add people</h2>' +
      '<input class="tc-in" id="sSearch" type="search" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Start typing a name or email" aria-label="Add people to this session" aria-controls="sFound">' +
      '<div id="sFound" class="tc-found" aria-live="polite"></div>' + byNameHTML('Add to this session') + '</div>';
    var rows = function () {
      var who = peopleAt(sid);
      document.getElementById('sCount').textContent = who.length;
      document.getElementById('sWho').innerHTML = !who.length ? '<p class="tc-empty">Nobody yet. Add the people who came below.</p>' : '<ul class="tc-list">' + who.map(function (t) {
        var a = at(t, sid);
        return '<li class="tc-who"><a class="tc-item" href="#s=' + sid + '/t=' + t.id + '"><span class="k">' + ICON.user + '</span><span class="t"><b>' + esc(name(t)) + '</b><small>' + (a.talks ? talks(a.talks) : 'No talk yet') + '</small></span>' +
          (a.toReview ? '<span class="chip wait">' + a.toReview + ' to review</span>' : '') + '</a>' +
          (a.talks ? '' : '<button class="tc-x" type="button" data-off="' + t.id + '" aria-label="Take ' + esc(name(t)) + ' off this session">' + ICON.x + '</button>') + '</li>';
      }).join('') + '</ul>';
    };
    rows();
    showOpen();
    sessionVideos(sid);
    cameFrom = '#s=' + sid;
    onFresh = { box: document.getElementById('sWho'), run: function () { rows(); sessionVideos(sid); } };
    document.getElementById('sWho').addEventListener('click', function (e) {
      var b = e.target.closest('[data-off]');
      if (!b || b.disabled) return;
      b.disabled = true;
      S.api('/v1/admin/coach/sessions/' + sid + '/attendees/' + b.dataset.off, { method: 'DELETE' }).then(function (r) {
        if (!r || r.status !== 200) { b.disabled = false; return fail(r); }
        keepTrainee(r.body);
        if (document.getElementById('sWho') && b.isConnected) { rows(); search.dispatchEvent(new Event('input')); }
      });
    });
    var IN = '<span class="chip ok">Added</span>';
    var search = document.getElementById('sSearch');
    bindUserSearch({
      input: 'sSearch', box: 'sFound', none: 'No account matches that. You can add them by name below.',
      extra: function (match) {
        return data.trainees.filter(function (t) { return !t.linked; }).map(function (t) { return { uid: 't' + t.id, name: name(t), email: '', traineeId: t.id }; }).filter(match);
      },
      action: function (u) {
        var t = u.traineeId && trainee(u.traineeId);
        return t && at(t, sid) ? IN : '<button class="btn btn-primary btn-sm" type="button" data-uid="' + esc(u.uid) + '">Add</button>';
      },
      pick: function (u, b) {
        b.disabled = true;
        attend(sid, u.traineeId ? { traineeId: u.traineeId } : { uid: u.uid }).then(function (t) {
          if (!t) { b.disabled = false; return; }
          if (!b.isConnected) { if (document.getElementById('sWho')) rows(); return; }
          b.outerHTML = IN;
          rows();
        });
      }
    });
    bindByName(function (t) {
      attend(sid, { traineeId: t.id }).then(function (ok) {
        if (ok && document.getElementById('sWho')) rows();
      });
    });
  }

  // ------------------------------------------------------------ attendee
  // Everyone, to switch between: a list on the left, or a menu on phones.
  function sideList(id) {
    var sid = inSession();
    return backLink('padding-top:0') + '<h2 style="font-size:17px;margin:6px 0 8px 8px">' + (sid ? 'Who came' : 'Attendees') + '</h2><ul class="tc-list">' + around(id).map(function (x) {
      var n = sid ? at(x, sid) || { talks: 0, toReview: 0 } : { talks: x.recordings, toReview: x.toReview };
      return '<li><a class="tc-item" href="' + link(x.id, part()) + '"' + (String(x.id) === String(id) ? ' aria-current="true"' : '') + '><span class="k">' + ICON.user + '</span><span class="t"><b>' + esc(name(x)) + '</b><small>' +
        (n.toReview ? n.toReview + ' to review' : n.talks ? talks(n.talks) : 'No talks yet') + '</small></span></a></li>';
    }).join('') + '</ul>';
  }
  // A take that isn't sent yet would be lost by moving to someone else.
  function takeOpen() { var a = document.getElementById('recArea'); return !!(a && a.querySelector('.cr-rec, #keep')); }

  // Each attendee has two parts. Record (#t=1) opens first. History
  // (#t=1/history) is a list: all sessions, then each one they came to. Each
  // opens their ratings, progress and talks from it (#t=1/all, #t=1/s=5; s=0
  // is talks outside any session). Coming from a session's own page
  // (#s=5/t=1), that session shows first, and Record is #s=5/t=1/record.
  var PERSON = /^#(?:s=(\d+)\/)?t=(\d+)(?:\/(history|record|all|s=\d+))?$/;
  function where() { return location.hash.match(PERSON) || []; }
  function inSession() { return where()[1] || ''; }
  function part() { var sub = where()[3]; return sub === 'record' || (!sub && !inSession()) ? 'record' : 'history'; }
  // What History shows: 'list', 'all', or one session's id.
  function view() {
    var sub = where()[3];
    return sub === 'all' ? 'all' : sub && sub.indexOf('s=') === 0 ? sub.slice(2) : sub === 'history' ? 'list' : inSession() || 'list';
  }
  function link(id, p) {
    var sid = inSession();
    return sid ? '#s=' + sid + '/t=' + id + (p === 'record' ? '/record' : '') : '#t=' + id + (p === 'history' ? '/history' : '');
  }
  // Who to switch between: everyone, or who came to this session.
  function around(id) {
    var sid = inSession();
    return (data.trainees || []).filter(function (t) { return !sid || at(t, sid) || String(t.id) === String(id); });
  }
  function backLink(style) {
    var x = sessionById(inSession());
    return '<a class="tc-back" href="' + (x ? '#s=' + x.id : '#') + '"' + (style ? ' style="' + style + '"' : '') + '>' + ICON.back + esc(x ? x.title : 'Coach admin') + '</a>';
  }
  function onPage(id) { var p = document.getElementById('pane'); return !!p && p.dataset.id === String(id); }
  function showPart(id) {
    var hist = part() === 'history', sid = inSession(), t = trainee(id);
    cameFrom = location.hash;
    document.getElementById('pRec').hidden = hist;
    document.getElementById('pHist').hidden = !hist;
    main.querySelectorAll('[data-part]').forEach(function (a) {
      a.href = link(id, a.dataset.part);
      if (a.dataset.part === part()) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    if (!hist) document.querySelectorAll('#pHist video, #pHist audio').forEach(function (m) { m.pause(); });
    main.querySelector('.tc-side').innerHTML = sideList(id);
    main.querySelector('.tc-switch .tc-back').outerHTML = backLink();
    document.getElementById('pick').innerHTML = around(id).map(function (x) {
      return '<option value="' + x.id + '"' + (x === t ? ' selected' : '') + '>' + esc(name(x)) + (x.toReview ? ' (' + x.toReview + ' to review)' : '') + '</option>';
    }).join('');
    if (sid) setSession(sid);
    histCount(t);
    sessionPicks(t);
    showTalks();
    if (view() !== lastView) window.scrollTo(0, 0);
    lastView = view();
  }
  var lastView = '';
  // The top of History: the list of sessions, or the one that's open.
  function sessionPicks(t) {
    var box = document.getElementById('hSess'), v = view();
    if (!box) return;
    if (v !== 'list') {
      var x = sessionById(v);
      box.innerHTML = '<div class="tc-open"><a class="tc-back" href="#t=' + t.id + '/history">' + ICON.back + esc(t.firstName) + '\'s sessions</a>' +
        '<h2>' + (v === 'all' ? 'All sessions' : x ? esc(x.title) : 'No session') + '</h2>' + (x ? '<p>' + esc(day(x.heldOn)) + '</p>' : '') + '</div>';
      return;
    }
    var row = function (sub, icon, title, small, wait) {
      return '<li><a class="tc-go" href="#t=' + t.id + '/' + sub + '"><span class="k">' + icon + '</span><span class="t"><b>' + title + '</b><small>' + small + '</small>' +
        (wait ? '<span class="chip wait">' + wait + ' to review</span>' : '') + '</span>' + ICON.go + '</a></li>';
    };
    var came = (data.sessions || []).filter(function (x) { return at(t, x.id); });
    var loose = (t.recordings || 0) - came.reduce(function (n, x) { return n + at(t, x.id).talks; }, 0);
    box.innerHTML = '<div class="card"><ul class="tc-list" id="hList">' + row('all', T.ICON.said, 'All sessions', talks(t.recordings || 0) + ' together', t.toReview) + came.map(function (x) {
      var a = at(t, x.id);
      return row('s=' + x.id, T.ICON.day, esc(x.title), esc(day(x.heldOn)) + ' · ' + (a.talks ? talks(a.talks) : 'no talk yet'), a.toReview);
    }).join('') + (loose > 0 && came.length ? row('s=0', ICON.mic, 'No session', talks(loose)) : '') + '</ul></div>' +
      picker({ id: 'addSess', label: 'Add ' + t.firstName + ' to a session', hideLabel: true, none: '+ Add ' + t.firstName + ' to a session', skip: function (x) { return at(t, x.id); } });
  }
  // Under it: the talks and progress of what's open. The list has neither.
  var recsNow = []; // this attendee's talks
  function showTalks() {
    var v = view(), list = v === 'list', count = 0;
    var mine = function (sess) { return v === 'all' || String(sess || 0) === v; };
    document.getElementById('hInfo').hidden = !list;
    ['hTalks', 'recList'].forEach(function (k) { document.getElementById(k).hidden = list; });
    document.querySelectorAll('#recList .tc-talk').forEach(function (d) {
      d.hidden = list || !mine(d.dataset.sess);
      if (d.hidden) d.querySelectorAll('video, audio').forEach(function (m) { m.pause(); }); else count++;
    });
    var none = document.getElementById('noTalks');
    if (none) none.hidden = count > 0;
    if (none && !list) document.getElementById('hTalks').hidden = !count;
    var scored = recsNow.filter(function (x) { return x.score && mine(x.sessionId); }), prog = document.getElementById('prog'), t = trainee(where()[2]);
    prog.hidden = list || !scored.length;
    if (!prog.hidden) window.CoachProgress.render(prog, scored.map(function (x) {
      return Object.assign({}, x.score, { label: T.title(x), coachScore: x.coachScore });
    }).reverse(), { coach: true, name: t ? t.firstName : '' });
  }
  function histCount(t) {
    var el = document.getElementById('histCount');
    var n = inSession() ? at(t, inSession()) || {} : { talks: t.recordings, toReview: t.toReview };
    if (el) el.innerHTML = n.toReview ? '<span class="chip wait">' + n.toReview + ' to review</span>' : n.talks ? '<em>' + n.talks + '</em>' : '';
  }

  function traineeView(id) {
    var t = trainee(id);
    if (!t) { location.hash = ''; return; }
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
    recsNow = [];
    pane.innerHTML = '<div class="tc-switch"><a class="tc-back" href="#"></a><select class="tc-sel" id="pick" aria-label="Attendee"></select></div>' +
      '<h1 class="page-title tc-name">' + esc(name(t)) + '</h1>' +
      '<nav class="tc-tabs two" aria-label="' + esc(name(t)) + '"><a data-part="record" href="#">' + ICON.mic + '<span>Record</span></a>' +
      '<a data-part="history" href="#">' + ICON.clock + '<span>History</span><span id="histCount"></span></a></nav>' +
      // Record: here, or on their own phone
      '<div class="stack" id="pRec">' +
      '<div class="card tc-goes">' + goesTo('recSess') + '</div>' +
      '<div class="card tc-rec" id="recCard"><h2 class="tc-title">Record or upload here</h2>' +
      '<label class="tc-field"><span>Topic (optional)</span><input class="tc-in" id="topic" placeholder="What the talk is about"></label>' +
      '<div class="btn-row rec-row" style="margin-top:16px"><button class="btn btn-primary" type="button" data-rec="video">' + ICON.video + 'Record video</button>' +
      '<button class="btn btn-ghost" type="button" data-rec="audio">' + ICON.mic + 'Voice only</button>' +
      '<button class="btn btn-ghost" type="button" data-rec="file">' + ICON.up + 'Upload a file</button></div>' +
      '<div id="recArea"></div><div id="upList"></div></div>' +
      '<div class="card" id="acct"></div></div>' +
      // History
      '<div class="stack" id="pHist" hidden><div class="stack" id="hSess"></div><div id="prog"></div>' +
      '<h2 class="tc-group" id="hTalks">Talks</h2>' +
      '<div class="stack" id="recList"><div class="card center"><span class="tc-spin" style="display:inline-block"></span></div></div>' +
      '<details class="card tc-more" id="hInfo"><summary><h2>Name and account</h2></summary>' +
      '<div><div class="tc-meta" id="acctInfo"></div><div class="tc-two"><label class="tc-field"><span>First name</span><input class="tc-in" id="efn" value="' + esc(t.firstName) + '"></label>' +
      '<label class="tc-field"><span>Last name</span><input class="tc-in" id="eln" value="' + esc(t.lastName || '') + '"></label></div>' +
      '<div class="btn-row" style="justify-content:space-between;margin-top:14px"><button class="btn btn-primary btn-sm" type="button" id="save">Save</button>' +
      '<button class="btn btn-danger btn-sm" type="button" id="del">Delete attendee</button></div></div></details></div>';
    showPart(id);
    on.addSess = function (v) {
      if (v) attend(v, { traineeId: t.id }).then(function () { if (onPage(t.id)) sessionPicks(t); });
    };
    pane.querySelector('.tc-tabs').addEventListener('click', function (e) {
      if (e.target.closest('[data-part="history"]') && takeOpen()) { e.preventDefault(); S.toast('Send or cancel this recording first.'); }
    });
    // One menu for both ways to record. If their phone is already open, what
    // they send from now on moves along.
    on.recSess = function (v) {
      setSession(v);
      if (!t.window || !t.window.open || String(t.window.sessionId || '') === String(v)) return;
      setWindow(t, 'session');
    };
    document.getElementById('pick').addEventListener('change', function () {
      if (takeOpen()) { this.value = t.id; S.toast('Send or cancel this recording first.'); return; }
      location.hash = link(this.value, part());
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
        S.toast('Saved.', true);
        traineeView(t.id);
      });
    });
    document.getElementById('del').addEventListener('click', function () {
      var b = this;
      if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again to delete ' + t.firstName + ' and all their talks'; return; }
      S.api('/v1/admin/coach/trainees/' + t.id, { method: 'DELETE' }).then(function (r) {
        if (!r || r.status !== 200) return fail(r);
        found = {};
        S.toast('Deleted.', true);
        location.hash = '';
        load();
      });
    });
  }

  function setWindow(t, action) {
    S.api('/v1/admin/coach/trainees/' + t.id + '/window', { method: 'POST', body: { action: action, sessionId: sessionId() } }).then(function (r) {
      if (!r || r.status !== 200) fail(r);
      else {
        if (r.body.trainee) Object.assign(t, r.body.trainee);
        t.window = r.body.window;
      }
      if (onPage(t.id)) { renderAccount(t); sessionPicks(t); }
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
          var copied = function () { S.toast('Link copied.', true); };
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
      (open ? '<div class="tc-window">' + ICON.clock + '<span>' + esc(windowText(w)) + '<br>Goes to: ' + esc(sessionName(w.sessionId)) + '</span></div>' : '<p class="tc-empty">Open recording for 1 hour and they can record or upload from their phone (3 recordings at most).</p>') +
      '<div class="btn-row" style="justify-content:flex-start;margin-top:12px">' +
      (open ? '<button class="btn btn-ghost btn-sm" type="button" data-win="extend">Add an hour</button><button class="btn btn-ghost btn-sm" type="button" data-win="close">Close now</button>'
            : '<button class="btn btn-primary btn-sm" type="button" data-win="open">Open 1 hour</button>') + '</div>';
    el.querySelectorAll('[data-win]').forEach(function (b) {
      b.addEventListener('click', function () { b.disabled = true; setWindow(t, b.dataset.win); });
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
      area.innerHTML = '<div class="take" style="margin-top:12px">' + (take.kind === 'audio' ? T.voice(url, take.duration) : '<div class="tc-player"><video controls playsinline src="' + url + '"></video></div>') + R.warning(take) + '</div>' +
        '<div class="btn-row" id="keepRow" style="justify-content:flex-start;margin-top:12px"><button class="btn btn-primary" type="button" id="keep">Keep and send to AI</button>' +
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
    var sid = sessionId();
    var item = { label: (take.kind === 'audio' ? 'Voice' : 'Video') + ' · ' + R.fmt(take.duration), pct: 0, state: 'up' };
    (uploads[t.id] = uploads[t.id] || []).unshift(item);
    pending++;
    renderUploads(t.id);
    R.send('/v1/admin/coach/recordings', function (id) { return '/v1/admin/coach/recordings/' + id + '/uploaded'; },
      { traineeId: t.id, sessionId: sid, topic: topic }, take,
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
          if (item.state === 'done') S.toast('AI feedback for ' + t.firstName + ' is ready to review.', true);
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
    return '<details class="card tc-talk" data-id="' + x.id + '" data-sess="' + (x.sessionId || '') + '"' + (open ? ' open' : '') + '>' +
      T.summary(x, statusChip(x), x.uploadedBy === 'trainee' ? 'from their phone' : '') +
      '<div class="in stack">' +
      '<div class="btn-row tc-acts" style="justify-content:flex-start"><a class="btn btn-sm btn-ghost" href="#r=' + x.id + '">' + (ready ? 'Edit' : 'Open') + '</a>' +
      (x.status === 'review' ? '<button class="btn btn-sm btn-primary" type="button" data-share="' + x.id + '">Share</button>' : '') + '</div>' +
      (!x.playUrl ? '' : x.kind === 'audio' ? T.voice(x.playUrl, x.durationSeconds, 'none')
        : '<div class="tc-player"><video controls playsinline preload="none" src="' + esc(x.playUrl) + '"></video></div>') +
      (ready ? T.feedback(x, true) : '<p class="tc-empty">' + (x.status === 'failed' ? esc(x.error || 'The AI could not review this talk.') : x.status === 'uploading' ? 'Waiting for the upload to finish.' : 'The AI is listening. This takes about a minute.') + '</p>') + '</div></details>';
  }
  function sharedToast(t) { S.toast(t && t.linked ? 'Shared with ' + t.firstName : 'Shared. They\'ll see it once they use their invite link.', true); }
  // Share straight from the list: only this row changes, and a talk that's
  // playing keeps playing.
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-share]');
    if (!b) return;
    b.disabled = true;
    S.api('/v1/admin/coach/recordings/' + b.dataset.share, { method: 'PATCH', body: { shared: true } }).then(function (r) {
      if (!r || r.status !== 200) { b.disabled = false; return fail(r); }
      var row = b.closest('.tc-talk'), x = (recsNow || []).filter(function (q) { return String(q.id) === b.dataset.share; })[0];
      if (x) x.status = 'shared';
      if (row) {
        var chip = row.querySelector('summary .chip'), by = row.querySelector('.tc-said .by');
        if (chip) chip.outerHTML = statusChip({ status: 'shared' });
        if (by) by.textContent = 'Made by AI, approved by you';
      }
      b.remove();
      sharedToast(x && trainee(x.traineeId));
      refreshData();
    });
  });

  var shown = null; // what the talks list shows now, so a refresh that changes nothing leaves it alone
  function loadRecordings(id) {
    return S.api('/v1/admin/coach/trainees/' + id + '/recordings').then(function (r) {
      var el = document.getElementById('recList');
      if (!el || !onPage(id)) return;
      if (!r || r.status !== 200) { if (shown === null) el.innerHTML = '<div class="card"><p class="tc-empty">Couldn\'t load the talks.</p></div>'; return; }
      var t = trainee(id);
      if (t) { Object.assign(t, r.body.trainee); histCount(t); if (!document.querySelector('#hSess .tc-newsess:not([hidden])')) sessionPicks(t); }
      var recs = r.body.recordings;
      // Keep the list fresh while the AI works.
      if (recs.some(function (x) { return x.status === 'analysing' || x.status === 'uploading'; })) refreshList(id, 8000);
      var sig = JSON.stringify(recs.map(function (x) { return [x.id, x.status, x.sessionId, x.coachScore]; }));
      if (sig === shown) return;
      // Don't cut off a talk that's playing.
      if (Array.prototype.some.call(el.querySelectorAll('video, audio'), function (m) { return !m.paused; })) { refreshList(id, 8000); return; }
      var titles = {};
      (data.sessions || []).forEach(function (s) { titles[s.id] = s.title; });
      recs.forEach(function (x) { x.sessionTitle = titles[x.sessionId] || ''; });
      var opened = {};
      el.querySelectorAll('details[open]').forEach(function (d) { opened[d.dataset.id] = true; });
      el.innerHTML = recs.map(function (x) { return talkCard(x, opened[x.id]); }).join('') +
        '<div class="card" id="noTalks"><p class="tc-empty" style="margin:0">No talks yet. Add the first one under Record.</p></div>';
      recsNow = recs;
      showTalks();
      shown = sig;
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
  var cameFrom = ''; // the attendee page they opened this talk from
  function backTo(rec) {
    if (rec.sessionId && cameFrom === '#s=' + rec.sessionId) return cameFrom;
    var m = cameFrom.match(PERSON);
    return m && m[2] === String(rec.traineeId) ? cameFrom : '#t=' + rec.traineeId + '/history';
  }
  function reviewView(id) {
    Object.keys(uploads).forEach(function (k) { uploads[k] = uploads[k].filter(function (u) { return String(u.id) !== String(id); }); });
    main.innerHTML = '<div class="card center"><span class="tc-spin" style="display:inline-block"></span></div>';
    S.api('/v1/admin/coach/recordings/' + id).then(function (r) {
      if (!r || r.status !== 200) { main.innerHTML = '<a class="tc-back" href="#">' + ICON.back + 'Back</a><div class="card"><p class="tc-empty">Couldn\'t open this talk.</p></div>'; return; }
      var rec = r.body;
      var back = '<a class="tc-back" href="' + backTo(rec) + '">' + ICON.back + esc(/^#s=\d+$/.test(backTo(rec)) ? sessionName(rec.sessionId) : rec.traineeName || 'Attendee') + '</a>';
      var player = !rec.playUrl ? '' : rec.kind === 'audio' ? T.voice(rec.playUrl, rec.durationSeconds)
        : '<div class="tc-player"><video controls playsinline preload="metadata" src="' + esc(rec.playUrl) + '"></video></div>';
      var head = back + '<div><h1 class="page-title" style="font-size:26px">' + esc(rec.traineeName || 'Talk') + '</h1><div class="tc-meta">' +
        esc(dateLabel(rec.createdAt)) + (rec.durationSeconds ? ' · ' + R.fmt(rec.durationSeconds) : '') + ' <span id="recChip">' + statusChip(rec) + '</span>' + (rec.topic ? ' · ' + esc(rec.topic) : '') + ' · <a class="link" href="#t=' + rec.traineeId + '/history">All their talks</a></div></div>';
      var moved = '<div class="card tc-goes">' + picker({ id: 'recMove', value: rec.sessionId || '', label: 'Session', none: 'No session' }) + '</div>';
      var del = '<div class="btn-row" style="justify-content:flex-end"><button class="btn btn-danger btn-sm" type="button" id="delRec">Delete this talk</button></div>';
      if (rec.status === 'uploading' || rec.status === 'analysing' || rec.status === 'failed') {
        main.innerHTML = head + player + '<div class="card">' + (rec.status === 'failed'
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
      main.innerHTML = '<div class="stack tc-edit">' + head +
        '<div class="tc-sticky"><button class="btn" type="button" id="shareFb"></button><button class="btn" type="button" id="saveFb"></button></div>' +
        player + '<div class="tc-reviews">' + T.tabs(rec.coachScore, ai.overall) +
        '<section class="tc-said coach" role="tabpanel" data-panel="coach" aria-label="Coach review">' +
        '<div class="tc-rate" role="group" aria-label="Your rating out of 10"><p>Your rating<b id="rateNow"></b></p><div>' + [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(function (n) { return '<button type="button" data-rate="' + n + '">' + n + '</button>'; }).join('') + '</div></div>' +
        '<textarea class="tc-ta" id="note" rows="3" aria-label="What you say to them" placeholder="Your own words to them. They see this first.">' + esc(rec.coachNote || '') + '</textarea></section>' +
        '<section class="tc-said ai" role="tabpanel" data-panel="ai" aria-label="AI review" hidden><span class="tc-badge" id="aiBadge"></span>' +
        (ai.scores ? '<div class="tc-scores two" style="margin-top:14px"><div class="s"><b>' + (m.wordsPerMinute || 0) + '</b><span>Words per minute</span></div><div class="s"><b>' + (m.fillerCount || 0) + '</b><span>Filler words</span></div></div>' : '') +
        '<div class="tc-fb" style="margin-top:14px"><h3><span class="dot"></span>What went well</h3>' + bullets('wentWell', fb.wentWell || []) +
        '<h3><span class="dot work"></span>What to work on</h3>' + bullets('workOn', fb.workOn || []) +
        '<h3><span class="dot next"></span>Next step</h3><textarea class="tc-ta" id="nextStep" rows="2">' + esc(fb.nextStep || '') + '</textarea></div>' +
        (ai.transcript ? '<details style="margin-top:14px"><summary class="link">What the AI heard</summary><p style="margin:10px 0 0;white-space:pre-wrap">' + esc(ai.transcript.map(function (w) { return w.w || w.t || ''; }).join(' ')) + '</p></details>' : '') +
        '</section></div>' + moved + del + '</div>';

      // Moving the talk to another session saves right away.
      var mv = document.getElementById('recMove');
      on.recMove = function (v) {
        if (+v === (rec.sessionId || 0)) return;
        mv.disabled = true;
        S.api('/v1/admin/coach/recordings/' + id, { method: 'PATCH', body: { sessionId: +v } }).then(function (r2) {
          mv.disabled = false;
          if (!r2 || r2.status !== 200) { mv.value = rec.sessionId || ''; return fail(r2); }
          rec.sessionId = +v;
          S.toast(rec.sessionId ? 'Moved to ' + sessionName(rec.sessionId) + '.' : 'Not in a session anymore.', true);
          refreshData();
        });
      };

      // The coach's own rating. Tapping the chosen number again takes it off.
      var rate = rec.coachScore || 0;
      var showRate = function () {
        main.querySelectorAll('[data-rate]').forEach(function (b) { b.setAttribute('aria-pressed', +b.dataset.rate === rate); });
        document.getElementById('rateNow').textContent = rate ? rate + '/10' : 'Tap a number';
        main.querySelector('.tc-rtabs .coach b').innerHTML = rate ? rate + '<i>/10</i>' : '<i>No rating</i>';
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
      // Boxes in the tab that was closed have no height until it opens.
      main.querySelector('.tc-rtabs').addEventListener('click', function () { setTimeout(function () { main.querySelectorAll('.tc-ta').forEach(fit); }, 0); });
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
      var saveB = document.getElementById('saveFb'), shareB = document.getElementById('shareFb');
      // Before sharing: Save, then Share. After: Stop sharing, then Save.
      var showShared = function () {
        document.getElementById('recChip').innerHTML = statusChip({ status: shared ? 'shared' : 'review' });
        document.getElementById('aiBadge').innerHTML = ICON.check + (shared ? 'Shared: the attendee sees "Made by AI, approved by your coach"' : 'AI draft: only you can see this');
        shareB.textContent = shared ? 'Stop sharing' : 'Share';
        saveB.textContent = shared ? 'Save changes' : 'Save';
        shareB.className = 'btn ' + (shared ? 'btn-ghost' : 'btn-primary');
        saveB.className = 'btn ' + (shared ? 'btn-primary' : 'btn-ghost');
        saveB.style.order = shared ? 1 : 0;
        shareB.style.order = shared ? 0 : 1;
      };
      showShared();
      var send = function (body, ok) {
        saveB.disabled = shareB.disabled = true;
        S.api('/v1/admin/coach/recordings/' + id, { method: 'PATCH', body: body }).then(function (r2) {
          saveB.disabled = shareB.disabled = false;
          if (!r2 || r2.status !== 200) return fail(r2);
          ok();
        });
      };
      saveB.addEventListener('click', function () {
        send(collect(), function () { S.toast(shared ? 'Saved. They see the new version.' : 'Saved.', true); });
      });
      shareB.addEventListener('click', function () {
        var body = collect();
        body.shared = !shared;
        send(body, function () {
          shared = body.shared;
          showShared();
          var t = trainee(rec.traineeId);
          if (!shared) S.toast('Not shared anymore.', true);
          else sharedToast(t);
          refreshData();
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
        S.toast('Deleted.', true);
        refreshData().then(function () { location.hash = backTo(rec); });
      });
    });
  }

  // ------------------------------------------------------------ routing
  function render() {
    var m;
    if ((m = location.hash.match(PERSON))) {
      if ((m[1] && !sessionById(m[1])) || (m[3] && m[3].indexOf('s=') === 0 && m[3] !== 's=0' && !sessionById(m[3].slice(2)))) { location.hash = '#t=' + m[2] + '/history'; return; }
      if (onPage(m[2])) return showPart(m[2]);
      return traineeView(m[2]);
    }
    if ((m = location.hash.match(/^#s=(\d+)$/))) return sessionView(m[1]);
    if ((m = location.hash.match(/^#r=(\d+)$/))) return reviewView(m[1]);
    homeView();
  }
  // New counts after a talk moved, was reviewed or was deleted.
  function refreshData() {
    return S.api('/v1/admin/coach').then(function (r) {
      if (r && r.status === 200) { data.trainees = r.body.trainees; data.sessions = r.body.sessions; }
    });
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

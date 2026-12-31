// Training with a coach, the coach's side (/coach-admin, admin account only).
// Sessions and attendees, recording or uploading each talk (video or voice
// only), reviewing the AI's voice feedback, sharing it, invite links and
// 1-hour upload windows for attendees' own phones.
(function () {
  'use strict';
  var S = window.SUF, R = window.CoachRec, esc = S.esc;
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
  function homeView() {
    var sess = session();
    var mine = (S.user().email || '').toLowerCase(); // not the coach's own account
    var reqs = (data.requests || []).filter(function (r) { return (r.email || '').toLowerCase() !== mine; });
    var q = (S.store('speakupfearless.coachSearch') || '').toLowerCase();
    var all = data.trainees || [];
    var hay = function (t) { return (name(t) + ' ' + (t.email || '')).toLowerCase(); };
    var list = all;
    main.innerHTML =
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
      (reqs.length ? '<div class="card"><div class="tc-h"><h2>Asking to record on their phone</h2><span class="chip wait">' + reqs.length + '</span></div><ul class="tc-list">' +
        reqs.map(function (r) {
          return '<li><div class="tc-item" style="cursor:default"><span class="k">' + ICON.user + '</span><span class="t"><b>' + esc(r.name || r.email) + '</b><small>' + esc(r.email) + '</small></span>' +
            '<button class="btn btn-primary btn-sm" type="button" data-open-email="' + esc(r.email) + '">Open 1 hour</button></div></li>';
        }).join('') + '</ul></div>' : '') +
      '<div class="card"><div class="tc-h"><h2>Attendees</h2><span class="chip muted">' + (data.trainees || []).length + '</span></div>' +
      '<input class="tc-in tc-search" id="search" placeholder="Search by name or email" value="' + esc(q) + '">' +
      (all.length ? '<ul class="tc-list" id="tList">' + list.map(function (t) {
        var up = (uploads[t.id] || []).filter(function (u) { return u.state === 'up'; }).length;
        var sub = t.linked ? (t.email || 'Account linked') : 'No account yet';
        var w = windowText(t.window);
        return '<li data-q="' + esc(hay(t)) + '"' + (q && hay(t).indexOf(q) < 0 ? ' hidden' : '') + '><a class="tc-item" href="#t=' + t.id + '"><span class="k">' + ICON.user + '</span><span class="t"><b>' + esc(name(t)) + '</b><small>' + esc(w || sub) + '</small></span>' +
          (up ? '<span class="chip muted">Uploading</span>' : t.toReview ? '<span class="chip wait">' + t.toReview + ' to review</span>' : t.recordings ? '<span class="chip muted">' + t.recordings + '</span>' : '') + '</a></li>';
      }).join('') + '</ul><p class="tc-empty" id="noMatch" hidden>Nobody matches that search.</p>' : '<p class="tc-empty">Add the first attendee below.</p>') + '</div>' +
      '<div class="card"><h2 style="font-size:19px">Add an attendee</h2>' +
      '<div class="tc-two"><label class="tc-field"><span>First name</span><input class="tc-in" id="fn" autocomplete="off"></label>' +
      '<label class="tc-field"><span>Last name</span><input class="tc-in" id="ln" autocomplete="off"></label></div>' +
      '<label class="tc-check"><input type="checkbox" id="consent"> Agreed to be recorded</label>' +
      '<button class="btn btn-primary" style="margin-top:14px" type="button" id="addT">Add attendee</button></div>' +
      '<div class="card"><h2 style="font-size:19px">Let someone record on their own phone</h2>' +
      '<p class="tc-empty">They need an account. Type the email they sign in with, and recording opens for them for 1 hour (3 recordings). It also unlocks their section.</p>' +
      '<div class="tc-copy"><input class="tc-in" id="winEmail" type="email" placeholder="their@email.com"><button class="btn btn-primary btn-sm" type="button" id="winOpen">Open 1 hour</button></div></div>';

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
    document.getElementById('addT').addEventListener('click', function () {
      var fn = document.getElementById('fn').value.trim(), ln = document.getElementById('ln').value.trim();
      if (!fn) { S.toast('Type a first name.'); return; }
      S.api('/v1/admin/coach/trainees', { method: 'POST', body: { firstName: fn, lastName: ln, consent: document.getElementById('consent').checked } }).then(function (r) {
        if (!r || r.status !== 201) return fail(r);
        data.trainees.push(r.body);
        location.hash = '#t=' + r.body.id;
      });
    });
    var openFor = function (email, btn) {
      if (!email) { S.toast('Type their email.'); return; }
      btn.disabled = true;
      S.api('/v1/admin/coach/windows', { method: 'POST', body: { email: email } }).then(function (r) {
        btn.disabled = false;
        if (!r || r.status !== 200) return fail(r);
        S.toast('Recording is open for ' + email + ' for 1 hour.');
        load();
      });
    };
    document.getElementById('winOpen').addEventListener('click', function (e) { openFor(document.getElementById('winEmail').value.trim(), e.currentTarget); });
    main.querySelectorAll('[data-open-email]').forEach(function (b) { b.addEventListener('click', function () { openFor(b.dataset.openEmail, b); }); });
  }

  // ------------------------------------------------------------ attendee
  function traineeView(id) {
    var t = trainee(id);
    if (!t) { location.hash = ''; return; }
    var sess = session();
    main.innerHTML = '<a class="tc-back" href="#">' + ICON.back + 'All attendees</a>' +
      '<div><h1 class="page-title" style="font-size:28px">' + esc(name(t)) + '</h1>' +
      '<div class="tc-meta">' + (t.linked ? '<span class="chip ok">Account linked</span>' + esc(t.email || '') : '<span class="chip muted">No account yet</span>') + '</div></div>' +
      // Recording
      '<div class="card tc-rec" id="recCard"><div class="tc-h"><h2>Record a talk</h2></div>' +
      '<p class="tc-empty" style="margin-bottom:10px">' + (sess ? 'Goes into <b>' + esc(sess.title) + '</b> (' + esc(sess.heldOn) + ').' : 'No session picked: pick one on the first screen to group talks by session.') + '</p>' +
      '<label class="tc-field" style="margin-top:0"><span>Topic (optional)</span><input class="tc-in" id="topic" placeholder="What the talk is about"></label>' +
      (t.consentAt ? '' : '<label class="tc-check"><input type="checkbox" id="consentNow"> Agreed to be recorded</label>') +
      '<div class="btn-row rec-row" style="margin-top:14px"><button class="btn btn-primary" type="button" data-rec="video">' + ICON.video + 'Record video</button>' +
      '<button class="btn btn-ghost" type="button" data-rec="audio">' + ICON.mic + 'Voice only</button>' +
      '<button class="btn btn-ghost" type="button" data-rec="file">' + ICON.up + 'Upload a file</button></div>' +
      '<div id="recArea"></div><div id="upList"></div></div>' +
      // Recordings
      '<div class="card"><div class="tc-h"><h2>Talks</h2></div><div id="recList"><span class="tc-spin" style="display:inline-block"></span></div></div>' +
      // Account
      '<div class="card" id="acct"></div>' +
      '<div class="card"><h2 style="font-size:19px">Details</h2><div class="tc-two"><label class="tc-field"><span>First name</span><input class="tc-in" id="efn" value="' + esc(t.firstName) + '"></label>' +
      '<label class="tc-field"><span>Last name</span><input class="tc-in" id="eln" value="' + esc(t.lastName || '') + '"></label></div>' +
      '<label class="tc-check"><input type="checkbox" id="econsent"' + (t.consentAt ? ' checked' : '') + '> Agreed to be recorded</label>' +
      '<div class="btn-row" style="justify-content:space-between;margin-top:14px"><button class="btn btn-primary btn-sm" type="button" id="save">Save</button>' +
      '<button class="btn btn-danger btn-sm" type="button" id="del">Delete attendee</button></div></div>';
    renderAccount(t);
    renderUploads(t.id);
    bindRecorder(t);
    loadRecordings(t.id);
    document.getElementById('save').addEventListener('click', function () {
      S.api('/v1/admin/coach/trainees/' + t.id, { method: 'PATCH', body: {
        firstName: document.getElementById('efn').value, lastName: document.getElementById('eln').value, consent: document.getElementById('econsent').checked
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
        S.toast('Deleted.');
        location.hash = '';
        load();
      });
    });
  }

  function renderAccount(t) {
    var el = document.getElementById('acct');
    if (!el) return;
    if (!t.linked) {
      el.innerHTML = '<h2 style="font-size:19px">Send their link</h2>' +
        '<p class="tc-empty">The link lets them create an account (or sign in) and see their talks and feedback. It works once, for 1 day.</p>' +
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
    el.innerHTML = '<h2 style="font-size:19px">Recording on their own phone</h2>' +
      (open ? '<div class="tc-window">' + ICON.clock + '<span>' + esc(windowText(w)) + '</span></div>' : '<p class="tc-empty">Closed. Open it for an hour so they can record or upload from their phone (3 recordings at most).</p>') +
      '<div class="btn-row" style="justify-content:flex-start;margin-top:12px">' +
      (open ? '<button class="btn btn-ghost btn-sm" type="button" data-win="extend">Add an hour</button><button class="btn btn-ghost btn-sm" type="button" data-win="close">Close now</button>'
            : '<button class="btn btn-primary btn-sm" type="button" data-win="open">Open 1 hour</button>') +
      '<button class="btn btn-ghost btn-sm" type="button" id="unlink">Unlink account</button></div>';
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
        var c = document.getElementById('consentNow');
        if (c && !c.checked) { S.toast('Tick "Agreed to be recorded" first.'); return; }
        var go = function () {
          if (b.dataset.rec === 'file') {
            R.pickFile().then(function (f) { if (f) R.durationOf(f.blob).then(function (d) { f.duration = d; review(f); }); });
            return;
          }
          row.hidden = true;
          R.recorder(area, b.dataset.rec, { facing: 'environment', onDone: review, onCancel: function () { area.innerHTML = ''; row.hidden = false; } });
        };
        if (c) {
          S.api('/v1/admin/coach/trainees/' + t.id, { method: 'PATCH', body: { consent: true } }).then(function (r) {
            if (!r || r.status !== 200) return fail(r);
            t.consentAt = r.body.consentAt;
            c.closest('label').remove();
            go();
          });
        } else go();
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
      area.innerHTML = '<div class="tc-player' + (take.kind === 'audio' ? ' audio' : '') + '" style="margin-top:12px">' +
        (take.kind === 'audio' ? '<div class="voice-card">' + ICON.mic + '<b>Voice only</b></div><audio controls src="' + url + '"></audio>' : '<video controls playsinline src="' + url + '"></video>') + '</div>' +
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
          item.state = r && r.status === 200 && r.body.status === 'review' ? 'done' : 'failed';
          if (item.state === 'failed') item.error = (r && r.body && r.body.error) || 'The AI could not review it.';
          renderUploads(t.id);
          refreshList(t.id);
          if (item.state === 'done') S.toast('AI feedback for ' + t.firstName + ' is ready to review.');
          setTimeout(function () { uploads[t.id] = (uploads[t.id] || []).filter(function (x) { return x !== item; }); renderUploads(t.id); }, 8000);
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
    if (!el || location.hash !== '#t=' + id) return;
    var list = uploads[id] || [];
    el.innerHTML = list.map(function (u) {
      var label = u.state === 'up' ? 'Uploading ' + Math.round(u.pct * 100) + '%' : u.state === 'ai' ? 'AI is listening...' : u.state === 'done' ? 'Ready to review' : (u.error || 'Failed');
      return '<div style="margin-top:12px"><div class="tc-meta">' + (u.state === 'up' || u.state === 'ai' ? '<span class="tc-spin"></span>' : '') + '<b>' + esc(u.label) + '</b> ' + esc(label) + '</div>' +
        (u.state === 'up' ? '<div class="tc-progress"><i style="width:' + Math.round(u.pct * 100) + '%"></i></div>' : '') + '</div>';
    }).join('');
  }

  function loadRecordings(id) {
    return S.api('/v1/admin/coach/trainees/' + id + '/recordings').then(function (r) {
      var el = document.getElementById('recList');
      if (!el || location.hash !== '#t=' + id) return;
      if (!r || r.status !== 200) { el.innerHTML = '<p class="tc-empty">Couldn\'t load the talks.</p>'; return; }
      var t = trainee(id);
      if (t) Object.assign(t, r.body.trainee);
      var titles = {};
      (data.sessions || []).forEach(function (s) { titles[s.id] = s.title; });
      var recs = r.body.recordings;
      el.innerHTML = recs.length ? '<ul class="tc-list">' + recs.map(function (x) {
        return '<li><a class="tc-item" href="#r=' + x.id + '"><span class="k">' + (x.kind === 'audio' ? ICON.mic : ICON.video) + '</span>' +
          '<span class="t"><b>' + esc((x.sessionId && titles[x.sessionId]) || x.topic || (x.kind === 'audio' ? 'Voice recording' : 'Video')) + '</b>' +
          '<small>' + esc(dateLabel(x.createdAt)) + (x.durationSeconds ? ' · ' + R.fmt(x.durationSeconds) : '') + (x.uploadedBy === 'trainee' ? ' · from their phone' : '') + '</small></span>' +
          statusChip(x) + '</a></li>';
      }).join('') + '</ul>' : '<p class="tc-empty">No talks yet.</p>';
      // Keep the list fresh while the AI works.
      if (recs.some(function (x) { return x.status === 'analysing' || x.status === 'uploading'; })) refreshList(id, 8000);
    });
  }
  var refreshTimer = null;
  function refreshList(id, wait) {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(function () { if (location.hash === '#t=' + id) loadRecordings(id); }, wait || 600);
  }

  // ------------------------------------------------------------ review
  function reviewView(id) {
    main.innerHTML = '<div class="card center"><span class="tc-spin" style="display:inline-block"></span></div>';
    S.api('/v1/admin/coach/recordings/' + id).then(function (r) {
      if (!r || r.status !== 200) { main.innerHTML = '<a class="tc-back" href="#">' + ICON.back + 'Back</a><div class="card"><p class="tc-empty">Couldn\'t open this talk.</p></div>'; return; }
      var rec = r.body;
      var back = '<a class="tc-back" href="#t=' + rec.traineeId + '">' + ICON.back + esc(rec.traineeName || 'Attendee') + '</a>';
      var player = rec.playUrl ? '<div class="tc-player' + (rec.kind === 'audio' ? ' audio' : '') + '">' +
        (rec.kind === 'audio' ? '<div class="voice-card">' + ICON.mic + '<b>Voice only</b></div><audio controls preload="metadata" src="' + esc(rec.playUrl) + '"></audio>'
          : '<video controls playsinline preload="metadata" src="' + esc(rec.playUrl) + '"></video>') + '</div>' : '';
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
        (ai.scores ? '<div class="tc-scores"><div class="s"><b>' + ai.overall + '/10</b><span>Overall voice</span></div><div class="s"><b>' + (m.wordsPerMinute || 0) + '</b><span>Words per minute</span></div><div class="s"><b>' + (m.fillerCount || 0) + '</b><span>Filler words</span></div></div>' : '') +
        '<div class="card"><span class="tc-badge">' + ICON.check + (shared ? 'Shared: the attendee sees "Made by AI, approved by your coach"' : 'AI draft: only you can see this') + '</span>' +
        '<div class="tc-fb" style="margin-top:14px"><h3><span class="dot"></span>What went well</h3>' + bullets('wentWell', fb.wentWell || []) +
        '<h3><span class="dot work"></span>What to work on</h3>' + bullets('workOn', fb.workOn || []) +
        '<h3><span class="dot next"></span>Next step</h3><textarea class="tc-ta" id="nextStep" rows="2">' + esc(fb.nextStep || '') + '</textarea>' +
        '<h3>Your note to them</h3><textarea class="tc-ta" id="note" rows="3" placeholder="Something personal from you (optional)">' + esc(rec.coachNote || '') + '</textarea></div></div>' +
        (ai.transcript ? '<details class="card"><summary class="link">What the AI heard</summary><p style="margin:10px 0 0;white-space:pre-wrap">' + esc(ai.transcript.map(function (w) { return w.w || w.t || ''; }).join(' ')) + '</p></details>' : '') +
        '<div class="tc-sticky"><button class="btn btn-ghost" type="button" id="saveFb">Save</button>' +
        '<button class="btn btn-primary" type="button" id="shareFb">' + (shared ? 'Stop sharing' : 'Share with ' + esc((rec.traineeName || '').split(' ')[0] || 'them')) + '</button></div>' + del;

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
        return { feedback: { wentWell: read('wentWell'), workOn: read('workOn'), nextStep: document.getElementById('nextStep').value.trim() }, coachNote: document.getElementById('note').value };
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
        location.hash = '#t=' + rec.traineeId;
      });
    });
  }

  // ------------------------------------------------------------ routing
  function render() {
    var m;
    if ((m = location.hash.match(/^#t=(\d+)$/))) return traineeView(m[1]);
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
    });
  }
  window.addEventListener('hashchange', function () { if (data) render(); });
  window.addEventListener('beforeunload', function (e) { if (pending > 0) { e.preventDefault(); e.returnValue = ''; } });

  if (!S.user()) { S.signIn('/coach-admin'); return; }
  load();
})();

// One recorded talk, as the attendee (/training) and the coach (/coach-admin)
// both see it: a closed row with the session, day, time and length, which
// opens to the recording and two tabs: the coach's review and the AI's.
(function () {
  'use strict';
  var S = window.SUF, R = window.CoachRec, esc = S.esc;
  function svg(d) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>'; }
  var ICON = {
    play: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.2v13.6a1 1 0 0 0 1.5.86l11-6.8a1 1 0 0 0 0-1.72l-11-6.8A1 1 0 0 0 8 5.2z"/></svg>',
    pause: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4.4" height="14" rx="1.4"/><rect x="13.6" y="5" width="4.4" height="14" rx="1.4"/></svg>',
    mic: svg('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>'),
    day: svg('<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>'),
    clock: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
    coach: svg('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'),
    said: svg('<path d="M21 12a8 8 0 0 1-8 8H4l1.8-3.2A8 8 0 1 1 21 12z"/><path d="M9 10.5h7M9 14h4"/>'),
    ai: svg('<path d="M11 4l1.8 5.2L18 11l-5.2 1.8L11 18l-1.8-5.2L4 11l5.2-1.8z"/><path d="M19 3v4M17 5h4M19 17v4M17 19h4"/>'),
    eye: svg('<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>')
  };
  function fmt(iso, o) { return new Intl.DateTimeFormat('en-CA', o).format(new Date(iso)); }

  // The name: the session, or the topic when it wasn't part of one.
  function title(x) { return x.sessionTitle || x.topic || (x.kind === 'audio' ? 'Voice recording' : 'Video talk'); }

  function summary(x, chip, extra) {
    var audio = x.kind === 'audio';
    return '<summary><span class="k' + (audio ? ' voice' : '') + '">' + (audio ? ICON.mic : ICON.play) + '<i>' + (audio ? 'Voice' : 'Video') + '</i></span>' +
      '<span class="t"><b>' + esc(title(x)) + '</b>' + (x.sessionTitle && x.topic ? '<span class="topic">' + esc(x.topic) + '</span>' : '') +
      '<span class="when"><span>' + ICON.day + esc(fmt(x.createdAt, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })) + '</span>' +
      '<span>' + ICON.clock + esc(fmt(x.createdAt, { hour: 'numeric', minute: '2-digit' })) + '</span>' +
      (x.durationSeconds ? '<span>' + esc(R.fmt(x.durationSeconds)) + ' long</span>' : '') + (extra ? '<span>' + esc(extra) + '</span>' : '') + '</span>' + chip + '</span></summary>';
  }

  function list(head, dot, items) {
    return items && items.length ? '<h4><span class="dot ' + dot + '"></span>' + head + '</h4><ul>' + items.map(function (i) { return '<li>' + esc(i) + '</li>'; }).join('') + '</ul>' : '';
  }

  // Two tabs, the coach's review and the AI's, each with its own rating.
  // coach: this is the coach reading their own page.
  function tab(kind, icon, name, rating, on) {
    return '<button type="button" role="tab" class="' + kind + '" data-review="' + kind + '" aria-selected="' + on + '"' + (on ? '' : ' tabindex="-1"') + '><span class="who">' + icon + '</span>' +
      '<span class="n">' + name + '</span><b>' + (rating ? rating + '<i>/10</i>' : '<i>No rating</i>') + '</b></button>';
  }
  function tabs(coachScore, aiScore) {
    return '<div class="tc-rtabs" role="tablist" aria-label="Reviews">' + tab('coach', ICON.said, 'Coach review', coachScore, true) + tab('ai', ICON.ai, 'AI review', aiScore, false) + '</div>';
  }
  function feedback(x, coach) {
    var fb = x.feedback || {}, sc = x.score;
    return '<div class="tc-reviews">' + tabs(x.coachScore, sc && sc.overall) +
      '<section class="tc-said coach" role="tabpanel" data-panel="coach" aria-label="Coach review">' +
      (x.coachNote ? '<p class="say">' + esc(x.coachNote).replace(/\n/g, '<br>') + '</p>'
        : '<p class="tc-empty">' + (coach ? 'No words yet. Add them when you review this talk.' : 'No note this time.') + '</p>') + '</section>' +
      '<section class="tc-said ai" role="tabpanel" data-panel="ai" aria-label="AI review" hidden>' +
      '<p class="by">' + (x.status === 'shared' ? 'Made by AI, approved by ' + (coach ? 'you' : 'your coach') : 'AI draft. Only you can see it until you share it') + '</p>' +
      (sc ? '<div class="tc-scores two"><div class="s"><b>' + sc.wordsPerMinute + '</b><span>Words per minute</span></div><div class="s"><b>' + sc.fillerCount + '</b><span>Filler words</span></div></div>' : '') +
      '<div class="tc-fb">' + list('What went well', '', fb.wentWell) + list('What to work on', 'work', fb.workOn) +
      (fb.nextStep ? '<h4><span class="dot next"></span>Next step</h4><p>' + esc(fb.nextStep) + '</p>' : '') + '</div>' +
      (coach ? '' : '<div class="tc-soon">' + ICON.eye + '<span>AI feedback on your video (body language) is coming soon.</span></div>') + '</section></div>';
  }
  function pick(b, focus) {
    b.parentNode.querySelectorAll('[data-review]').forEach(function (t) {
      var on = t === b;
      t.setAttribute('aria-selected', on);
      t.tabIndex = on ? 0 : -1;
    });
    b.closest('.tc-reviews').querySelectorAll('[data-panel]').forEach(function (s) { s.hidden = s.dataset.panel !== b.dataset.review; });
    if (focus) b.focus();
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-review]');
    if (b) pick(b);
  });
  document.addEventListener('keydown', function (e) {
    var b = (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && e.target.closest && e.target.closest('[data-review]');
    if (b) pick(b.nextElementSibling || b.previousElementSibling, true);
  });

  // A voice recording: our own player, since each phone's built-in one has its
  // own size. seconds is the length we saved; phones often can't tell it.
  function voice(src, seconds, preload) {
    var len = Math.max(0, seconds || 0);
    return '<div class="vp" data-len="' + len + '"><button type="button" class="vp-btn" aria-label="Play">' + ICON.play + ICON.pause + '</button>' +
      '<div class="vp-main"><input type="range" class="vp-bar" min="0" max="1000" value="0" step="1" aria-label="Position in the recording">' +
      '<div class="vp-time"><span class="now">0:00</span><span class="len">' + (len ? R.fmt(len) : '') + '</span></div></div>' +
      '<audio preload="' + (preload || 'metadata') + '" src="' + esc(src) + '"></audio></div>';
  }
  function vpLen(box, a) { return isFinite(a.duration) && a.duration > 0 ? a.duration : +box.dataset.len || 0; }
  function vpShow(box) {
    var a = box.querySelector('audio'), bar = box.querySelector('.vp-bar'), len = vpLen(box, a), at = Math.min(a.currentTime, len || a.currentTime);
    var part = len ? Math.min(1, at / len) : 0;
    if (!box.dataset.drag) bar.value = Math.round(part * 1000);
    bar.style.setProperty('--p', bar.value / 10 + '%');
    bar.setAttribute('aria-valuetext', R.fmt(at) + ' of ' + R.fmt(len));
    box.querySelector('.now').textContent = R.fmt(at);
    if (len) box.querySelector('.len').textContent = R.fmt(len);
    box.classList.toggle('on', !a.paused);
    box.querySelector('.vp-btn').setAttribute('aria-label', a.paused ? 'Play' : 'Pause');
  }
  ['play', 'pause', 'timeupdate', 'durationchange', 'seeked', 'ended'].forEach(function (ev) {
    document.addEventListener(ev, function (e) {
      var box = e.target.closest && e.target.closest('.vp');
      if (!box) return;
      if (ev === 'ended') e.target.currentTime = 0;
      vpShow(box);
    }, true);
  });
  document.addEventListener('error', function (e) {
    var box = e.target.closest && e.target.closest('.vp');
    if (box) box.querySelector('.vp-time').textContent = "Couldn't play this. Refresh the page and try again.";
  }, true);
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.vp-btn');
    if (!b) return;
    var a = b.parentNode.querySelector('audio');
    if (a.paused) { var p = a.play(); if (p && p.catch) p.catch(function () {}); } else a.pause();
  });
  document.addEventListener('input', function (e) {
    if (!e.target.classList || !e.target.classList.contains('vp-bar')) return;
    var box = e.target.closest('.vp'), a = box.querySelector('audio'), at = e.target.value / 1000 * vpLen(box, a);
    box.dataset.drag = '1';
    e.target.style.setProperty('--p', e.target.value / 10 + '%');
    box.querySelector('.now').textContent = R.fmt(at);
  });
  document.addEventListener('change', function (e) {
    if (!e.target.classList || !e.target.classList.contains('vp-bar')) return;
    var box = e.target.closest('.vp'), a = box.querySelector('audio'), at = e.target.value / 1000 * vpLen(box, a);
    delete box.dataset.drag;
    // Not loaded yet: load it, then go there.
    if (a.readyState) a.currentTime = at;
    else { a.addEventListener('loadedmetadata', function () { a.currentTime = at; }, { once: true }); a.preload = 'metadata'; a.load(); }
  });

  // Only one talk plays at a time, and closing a talk stops it.
  document.addEventListener('play', function (e) {
    document.querySelectorAll('.tc-talk video, .tc-talk audio').forEach(function (m) { if (m !== e.target) m.pause(); });
  }, true);
  document.addEventListener('toggle', function (e) {
    if (e.target.matches && e.target.matches('.tc-talk') && !e.target.open) e.target.querySelectorAll('video, audio').forEach(function (m) { m.pause(); });
  }, true);

  window.CoachTalk = { title: title, summary: summary, feedback: feedback, tabs: tabs, voice: voice, ICON: ICON };
})();

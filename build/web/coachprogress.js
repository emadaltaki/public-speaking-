// Training with a coach: the progress card, shared by the attendee's page and
// the coach's page. One question at a time (score, filler words or pace), one
// column per talk, then the latest talk skill by skill.
(function () {
  'use strict';
  var esc = window.SUF.esc;
  var MAX = 8; // latest talks shown as columns
  var METRICS = {
    score: { tab: 'Ratings' },
    fillers: { tab: 'Filler words', unit: 'per minute', note: 'Counted by the AI: words like "um" and "you know". Fewer is better.', better: -1,
      value: function (x) { return x.durationSeconds ? Math.round(x.fillerCount / (x.durationSeconds / 60) * 10) / 10 : x.fillerCount; } },
    pace: { tab: 'Pace', unit: 'words a minute', note: 'Measured by the AI. The shaded band, 130 to 160, is comfortable to listen to.', better: 0, band: [130, 160],
      value: function (x) { return x.wordsPerMinute; } }
  };
  // Who gave the rating, in the same order and colours as the two reviews.
  var RATERS = [
    { k: 'coach', icon: 'said', name: function (coach) { return coach ? 'Your rating' : 'Coach rating'; }, value: function (x) { return x.coachScore || 0; } },
    { k: 'ai', icon: 'ai', name: function () { return 'AI rating'; }, value: function (x) { return x.overall || 0; } }
  ];
  var SKILLS = [['clarity', 'Clarity'], ['flow', 'Flow'], ['pace', 'Pace'], ['pauses', 'Pauses'], ['fillers', 'Few filler words']];

  function day(iso) { return new Intl.DateTimeFormat('en-CA', { month: 'short', day: 'numeric' }).format(new Date(iso)); }
  function round(n) { return Math.round(n * 10) / 10; }

  // What changed, in words. who: 'your' or 'their'.
  function sentence(key, list, who) {
    var M = METRICS[key], b = M.value(list[list.length - 1]);
    if (list.length < 2) return 'First talk. The next one will show the change.';
    var a = M.value(list[0]), d = round(b - a);
    if (key === 'pace') {
      var inBand = b >= M.band[0] && b <= M.band[1];
      return inBand ? 'In the comfortable range.' : b > M.band[1] ? 'A little fast. Slowing down helps people follow.' : 'A little slow. Some more energy would help.';
    }
    if (!d) return 'Same as ' + who + ' first talk.';
    var good = d * M.better > 0;
    return '<em class="' + (good ? 'up' : 'down') + '">' + (d > 0 ? 'Up ' : 'Down ') + Math.abs(d) + '</em> since ' + who + ' first talk' + (good && who === 'your' ? '. Nice work.' : '.');
  }

  function columns(key, list) {
    var M = METRICS[key], shown = list.slice(-MAX);
    var vals = shown.map(M.value);
    var top = Math.max(M.band ? 200 : 4, Math.max.apply(null, vals)) * 1.05;
    var pct = function (v) { return Math.max(0, Math.min(100, v / top * 100)); };
    return '<div class="pg-plot">' +
      (M.band ? '<div class="pg-band" style="bottom:' + pct(M.band[0]) + '%;height:' + (pct(M.band[1]) - pct(M.band[0])) + '%"></div>' : '') +
      shown.map(function (x, i) {
        var last = i === shown.length - 1, title = (x.label ? x.label + ', ' : '') + day(x.at);
        return '<a class="pg-col' + (last ? ' last' : '') + '" href="#r=' + esc(x.id) + '" title="' + esc(title + ': ' + vals[i]) + '" aria-label="' + esc(title + ': ' + vals[i] + '. Open this talk') + '">' +
          '<span class="pg-bar" style="height:' + pct(vals[i]) + '%"><b>' + vals[i] + '</b></span></a>';
      }).join('') + '</div><div class="pg-days" aria-hidden="true">' + shown.map(function (x) { return '<span>' + esc(day(x.at)) + '</span>'; }).join('') + '</div>' +
      (list.length > MAX ? '<p class="pg-note">Showing the latest ' + MAX + ' of ' + list.length + ' talks.</p>' : '');
  }

  // Both ratings of the latest talk. They name the chart's colours too.
  function raters(list, coach) {
    return '<div class="pg-raters">' + RATERS.map(function (R) {
      var now = R.value(list[list.length - 1]), rated = list.filter(R.value), d = now && rated.length > 1 ? now - R.value(rated[0]) : 0;
      return '<div class="' + R.k + '"><span class="who">' + window.CoachTalk.ICON[R.icon] + '</span><span class="n">' + R.name(coach) + '</span><b>' + (now ? now + '<i>/10</i>' : '<i>Not rated</i>') + '</b>' +
        '<small>' + (!now ? 'latest talk' : rated.length < 2 ? 'first one' : d ? '<em class="' + (d > 0 ? 'up' : 'down') + '">' + (d > 0 ? 'Up ' : 'Down ') + Math.abs(d) + '</em> since the first' : 'same as the first') + '</small></div>';
    }).join('') + '</div>';
  }
  // Each talk is a pair of bars: the coach's rating, then the AI's.
  function pairs(list, coach) {
    var shown = list.slice(-MAX);
    return '<div class="pg-plot">' + shown.map(function (x) {
      var says = RATERS.map(function (R) { return R.name(coach) + ' ' + (R.value(x) || 'not given'); }).join(', ');
      var title = (x.label ? x.label + ', ' : '') + day(x.at) + ': ' + says;
      return '<a class="pg-col pair" href="#r=' + esc(x.id) + '" title="' + esc(title) + '" aria-label="' + esc(title + '. Open this talk') + '">' + RATERS.map(function (R) {
        var v = R.value(x);
        return '<span class="pg-bar ' + R.k + (v ? '' : ' none') + '" style="height:' + v * 10 + '%"><b>' + (v || '–') + '</b></span>';
      }).join('') + '</a>';
    }).join('') + '</div><div class="pg-days" aria-hidden="true">' + shown.map(function (x) { return '<span>' + esc(day(x.at)) + '</span>'; }).join('') + '</div>' +
      '<p class="pg-note">' + (list.length > MAX ? 'The latest ' + MAX + ' of ' + list.length + ' talks. ' : '') + 'Tap a talk to open it.</p>';
  }

  function skills(list) {
    var now = list[list.length - 1].scores, prev = list.length > 1 ? list[list.length - 2].scores : null;
    if (!now) return '';
    var rows = SKILLS.filter(function (s) { return now[s[0]] && now[s[0]].score; }).map(function (s) {
      var v = now[s[0]].score, d = prev && prev[s[0]] && prev[s[0]].score ? v - prev[s[0]].score : 0;
      return { name: s[1], v: v, d: d };
    });
    if (!rows.length) return '';
    var low = Math.min.apply(null, rows.map(function (r) { return r.v; })), marked = false;
    return '<h3 class="pg-h3">What the AI heard in the latest talk</h3><ul class="pg-skills">' + rows.map(function (r) {
      var focus = !marked && r.v === low && low < 9;
      if (focus) marked = true;
      return '<li><span class="n">' + r.name + (focus ? '<i>Focus next</i>' : '') + '</span><span class="m" aria-hidden="true"><s style="width:' + r.v * 10 + '%"></s></span>' +
        '<span class="v"><b>' + r.v + '</b>/10' + (r.d ? '<em class="' + (r.d > 0 ? 'up' : 'down') + '" title="Since the talk before">' + (r.d > 0 ? '+' : '−') + Math.abs(r.d) + '</em>' : '') + '</span></li>';
    }).join('') + '</ul>' + (prev ? '<p class="pg-note">+ and − compare with the talk before.</p>' : '');
  }

  // list: oldest first, {id, at, label, overall, coachScore, scores, wordsPerMinute, fillerCount, durationSeconds}
  function render(el, list, opts) {
    opts = opts || {};
    var who = opts.coach ? 'their' : 'your', title = opts.coach ? (opts.name ? opts.name + '\'s progress' : 'Progress') : 'Your progress';
    if (!list.length) {
      el.innerHTML = '<div class="card"><h2 class="tc-title">' + esc(title) + '</h2><p class="tc-empty">' + (opts.coach ? 'Shows up after the AI has listened to their first talk.' : 'Shows up here after your coach shares your first feedback.') + '</p></div>';
      return;
    }
    var key = 'score';
    el.innerHTML = '<div class="card pg"><div class="tc-h"><h2>' + esc(title) + '</h2><span class="chip muted">' + list.length + ' talk' + (list.length === 1 ? '' : 's') + '</span></div>' +
      (list.length > 1 ? '<p class="pg-about">Every talk on its own, oldest to newest. Not an average.</p>' : '') + '<div class="pg-pick" role="group" aria-label="What to show">' + Object.keys(METRICS).map(function (k) { return '<button type="button" data-pg="' + k + '">' + METRICS[k].tab + '</button>'; }).join('') + '</div>' +
      '<div class="pg-body" aria-live="polite"></div>' + skills(list) + '</div>';
    var body = el.querySelector('.pg-body');
    var draw = function () {
      var M = METRICS[key];
      el.querySelectorAll('[data-pg]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.pg === key)); });
      if (key === 'score') { body.innerHTML = '<h3 class="pg-h">Latest talk</h3>' + raters(list, opts.coach) + pairs(list, opts.coach); return; }
      body.innerHTML = '<h3 class="pg-h">Latest talk</h3><div class="pg-now"><b>' + M.value(list[list.length - 1]) + '<small> ' + M.unit + '</small>' + '</b><span>' + sentence(key, list, who) + '</span></div>' +
        columns(key, list) + '<p class="pg-note">' + esc(M.note) + '</p>';
    };
    el.querySelectorAll('[data-pg]').forEach(function (b) { b.addEventListener('click', function () { key = b.dataset.pg; draw(); }); });
    draw();
  }
  window.CoachProgress = { render: render };
})();

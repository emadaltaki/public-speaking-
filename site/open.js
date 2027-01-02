// "Your coach is recording": while the coach has recording open for everyone,
// a big button sits at the bottom of every page and leads to /training. Runs
// on its own (the home page doesn't load app.js). Exposes window.CoachOpen and
// sends a "coachopen" event whenever it opens or closes.
(function () {
  'use strict';
  if (window.CoachOpen) return;
  var IS_DEV = /^dev\.|^speakup-dev-fbb4b\./.test(location.hostname);
  var API = window.SUF ? window.SUF.API : IS_DEV ? 'https://public-speaking-backend-git-dev-emad-altakis-projects.vercel.app' : 'https://public-speaking-backend.vercel.app';
  var here = location.pathname.replace(/\/$|\.html$/, '');
  if (here === '/login' || here === '/coach-admin') return;
  var O = window.CoachOpen = { now: null }; // {closesAt, sessionTitle} while it's open
  var bar = null;

  function isCoach() {
    try { return !!JSON.parse(localStorage.getItem('speakupfearless.me') || 'null').isAdmin; } catch (_) { return false; }
  }
  function left() {
    var m = Math.max(1, Math.ceil((new Date(O.now.closesAt) - Date.now()) / 60000));
    return m < 60 ? m + ' min left' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + m % 60 + ' min' : '') + ' left';
  }
  var CSS = '.co-bar{position:fixed;z-index:46;left:12px;right:12px;bottom:calc(env(safe-area-inset-bottom) + 84px);display:flex;align-items:center;gap:12px;padding:12px 12px 12px 18px;border-radius:24px;background:#24483B;color:#fff;text-decoration:none;box-shadow:0 18px 40px -12px rgba(20,40,32,.6);font-family:var(--body);animation:co-in .35s ease both}' +
    '.co-bar .dot{flex:none;width:14px;height:14px;border-radius:50%;background:#FF5A4F;animation:co-dot 1.6s infinite}' +
    '.co-bar .t{flex:1;min-width:0;display:grid;line-height:1.25}.co-bar .t b{font-family:var(--head);font-size:17px;font-weight:800;color:#fff}.co-bar .t small{font-size:14px;color:rgba(255,255,255,.85)}' +
    '.co-bar .go{flex:none;display:grid;place-items:center;min-height:52px;padding:0 20px;border-radius:18px;background:#fff;color:#24483B;font-size:17px;font-weight:800}' +
    '.co-bar:hover .go{background:#F1F7F3}.co-bar:focus-visible{outline:3px solid #D49A4E;outline-offset:3px}' +
    '@media(min-width:700px){.co-bar{left:50%;right:auto;bottom:24px;width:480px;margin-left:-240px}}' +
    // Nothing else may sit under it, and it stays out of the way of a game.
    'html.co-on body{padding-bottom:calc(env(safe-area-inset-bottom) + 168px)}@media(min-width:700px){html.co-on body{padding-bottom:110px}}' +
    'html.co-on .sticky-cta{display:none!important}body:has(.stage) .co-bar{display:none}' +
    '@keyframes co-in{from{transform:translateY(30px);opacity:0}}@keyframes co-dot{0%{box-shadow:0 0 0 0 rgba(255,90,79,.7)}70%{box-shadow:0 0 0 12px rgba(255,90,79,0)}100%{box-shadow:0 0 0 0 rgba(255,90,79,0)}}' +
    '@media(prefers-reduced-motion:reduce){.co-bar,.co-bar .dot{animation:none}}';

  function draw() {
    var show = !!O.now && here !== '/training' && !isCoach(); // /training has the record buttons themselves
    document.documentElement.classList.toggle('co-on', show);
    if (!show) { if (bar) { bar.remove(); bar = null; } return; }
    if (!bar) {
      if (!document.getElementById('coCss')) {
        var st = document.createElement('style');
        st.id = 'coCss';
        st.textContent = CSS;
        document.head.appendChild(st);
      }
      bar = document.createElement('a');
      bar.className = 'co-bar';
      bar.href = '/training';
      bar.dir = 'ltr';
      bar.innerHTML = '<span class="dot" aria-hidden="true"></span><span class="t"><b>Send your video</b><small></small></span><span class="go">Take part</span>';
      document.body.appendChild(bar);
    }
    bar.querySelector('small').textContent = 'Open now, ' + left();
  }
  function set(now) {
    var was = !!O.now;
    O.now = now;
    draw();
    if (was !== !!now) document.dispatchEvent(new CustomEvent('coachopen', { detail: { open: !!now } }));
  }
  var last = 0;
  function check() {
    last = Date.now();
    fetch(API + '/v1/coach/open').then(function (r) { return r.ok ? r.json() : null; }).then(function (b) {
      if (b) set(b.open ? b : null);
    }).catch(function () {});
  }
  check();
  // Look again every half minute while the page is being looked at, and right
  // away when they come back to it.
  setInterval(function () {
    if (document.hidden) return;
    if (O.now && new Date(O.now.closesAt) <= Date.now()) set(null);
    if (Date.now() - last >= 29000) check(); else draw();
  }, 15000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden && Date.now() - last > 5000) check(); });
})();

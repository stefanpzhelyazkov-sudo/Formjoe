/* FormJoe embed: <script src="https://formjoe.com/embed.js" data-venue="your-slug" async></script> */
(function () {
  var s = document.currentScript || document.querySelector('script[data-venue][src*="embed.js"]');
  if (!s) return;
  var venue = s.getAttribute('data-venue');
  var target = document.getElementById(s.getAttribute('data-target') || 'formjoe');
  if (!target) { target = document.createElement('div'); s.parentNode.insertBefore(target, s); }
  var origin = new URL(s.src).origin;
  var lang = s.getAttribute('data-lang') || (navigator.language || '').slice(0, 2);
  var f = document.createElement('iframe');
  f.src = origin + '/' + encodeURIComponent(venue) + '?embed=1' + (lang ? '&lang=' + lang : '');
  f.title = 'Event booking';
  f.style.cssText = 'width:100%;border:0;min-height:640px;display:block;background:transparent';
  f.setAttribute('allow', 'clipboard-write');
  target.appendChild(f);
  window.addEventListener('message', function (e) {
    if (e.origin !== origin || !e.data || e.data.type !== 'formjoe:height') return;
    f.style.height = Math.max(640, e.data.height) + 'px';
  });
})();

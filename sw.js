/* Akshar Vidya Griha - service worker
   1) Keeps a copy of the app so it opens without internet.
   2) Shows phone notifications sent by the push worker.
   Change VERSION only if you want every phone to throw away its old saved copy. */
var VERSION = 'avg-v1';
var SHELL = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) {
    return Promise.all(SHELL.map(function (u) { return c.add(u).catch(function () {}); }));
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== VERSION && k.indexOf('avg-') === 0; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

function live(u) {
  /* Never cache the database, Firebase or the push worker: these must always be fresh. */
  return /firebasedatabase\.app|firebaseio\.com|googleapis\.com\/(v1|iid)|fcmregistrations|workers\.dev|gstatic\.com\/firebasejs/.test(u);
}

self.addEventListener('fetch', function (e) {
  var r = e.request;
  if (r.method !== 'GET' || live(r.url)) return;
  var url = new URL(r.url);

  /* The app page: try the internet first (to get updates), fall back to the saved copy after 4 seconds or when offline. */
  if (r.mode === 'navigate' || (url.origin === location.origin && /\/(index\.html)?$/.test(url.pathname))) {
    e.respondWith(new Promise(function (res) {
      var done = false;
      var fromCache = function () {
        return caches.match('./index.html').then(function (m) { return m || caches.match('./'); });
      };
      var t = setTimeout(function () {
        fromCache().then(function (m) { if (m && !done) { done = true; res(m); } });
      }, 4000);
      fetch(r).then(function (n) {
        if (n && n.ok) { var cp = n.clone(); caches.open(VERSION).then(function (c) { c.put('./index.html', cp); }); }
        if (!done) { done = true; clearTimeout(t); res(n); }
      }).catch(function () {
        clearTimeout(t);
        fromCache().then(function (m) {
          if (!done) { done = true; res(m || new Response('<h3 style="font-family:sans-serif;padding:24px">No internet. Open the app once with internet so it can work offline.</h3>', { headers: { 'Content-Type': 'text/html' } })); }
        });
      });
    }));
    return;
  }

  /* Fonts and the app's own files: use the saved copy, refresh it in the background. */
  if (/fonts\.(googleapis|gstatic)\.com/.test(r.url) || url.origin === location.origin) {
    e.respondWith(caches.open(VERSION).then(function (c) {
      return c.match(r).then(function (m) {
        var n = fetch(r).then(function (x) { if (x && (x.ok || x.type === 'opaque')) c.put(r, x.clone()); return x; }).catch(function () { return m; });
        return m || n;
      });
    }));
  }
});

/* ---------- phone notifications ---------- */
self.addEventListener('push', function (e) {
  var j = {};
  try { j = e.data ? e.data.json() : {}; } catch (x) { j = { data: { body: e.data && e.data.text() } }; }
  var d = j.data || j.notification || j;
  var title = d.title || 'Akshar Vidya Griha';
  e.waitUntil(self.registration.showNotification(title, {
    body: d.body || '',
    icon: 'icon-192.png',
    badge: 'icon-192.png',
    tag: d.tag || undefined,
    renotify: !!d.tag,
    vibrate: [80, 40, 80],
    data: { go: d.go || '' }
  }));
});

self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var go = (e.notification.data && e.notification.data.go) || '';
  var target = './' + (go ? '#go=' + go : '');
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (l) {
    for (var i = 0; i < l.length; i++) {
      if ('focus' in l[i]) { l[i].postMessage({ go: go }); return l[i].focus(); }
    }
    return self.clients.openWindow(target);
  }));
});

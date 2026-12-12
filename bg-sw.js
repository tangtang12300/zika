/* 梦女小手机 · 后台通知 Service Worker
   只负责在网页切到后台/锁屏时显示系统通知。
   真正的消息、朋友圈、评论逻辑仍然在网页里运行。 */
self.addEventListener('install', () => { self.skipWaiting(); });
self.addEventListener('activate', event => { event.waitUntil(self.clients.claim()); });

self.addEventListener('message', event => {
  const d = event.data || {};
  if (d.type !== 'notify') return;
  const title = String(d.title || '梦女小手机');
  const body = String(d.body || '');
  const options = {
    body,
    tag: d.tag || 'mengnv',
    renotify: false,
    data: { url: d.url || './' },
  };
  if (d.icon) options.icon = d.icon;
  event.waitUntil(self.registration.showNotification(title, options).catch(() => {}));
});

/* Web Push：服务器在手机息屏 / 网页关闭时发来的通知 */
self.addEventListener('push', event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (_) {}
  const title = String(data.title || data.name || '梦女小手机');
  const body = String(data.body || data.text || 'Ta 发来一条消息');
  const tag = data.tag || data.id || ('mengnv-push-' + Date.now());
  const cid = data.cid || '';
  const url = './' + (cid ? '?openChat=' + encodeURIComponent(cid) : '');
  event.waitUntil((async () => {
    try {
      await self.registration.showNotification(title, {
        body,
        tag,
        renotify: true,
        data: { url, cid, id: data.id || '' },
        icon: 'icon-192.png',
        badge: 'icon-192.png',
      });
    } catch (_) {}
    try {
      const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      list.forEach(c => { try { c.postMessage({ type: 'pushArrived' }); } catch (_) {} });
    } catch (_) {}
  })());
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const data = event.notification.data || {};
  const url = data.url || './';
  const cid = data.cid || '';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        if ('focus' in c) {
          try { if (cid && c.postMessage) c.postMessage({ type: 'openChat', cid }); } catch (_) {}
          return c.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(url);
    })
  );
});

/* 有 fetch 处理器的 Service Worker 才满足「安装到桌面」的条件。
   这里用网络优先，不缓存大文件，避免更新后一直看到旧页面。 */
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  try {
    const url = new URL(req.url);
    if (url.origin !== self.location.origin) return;
  } catch (_) { return; }
  event.respondWith(fetch(req).catch(() => new Response('', { status: 504, statusText: 'Offline' })));
});

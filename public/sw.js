// 净图 — offline-capable service worker (hand-rolled, 照 gaoqian 模式).
// 规则:
//  1) HTML/navigation network-first —— 绝不给 stale index.html(redeploy 白屏坑)。
//  2) /models/ 与 /ort/ 大文件 —— 纯 cache-first,命中即返回、不后台回源
//     (26.8MB 模型如果沿用"后台 revalidate"会每次访问偷偷重下)。
//  3) 其余 hashed assets —— cache-first + 后台 revalidate。
const CACHE = 'jingtu-v1'
const APP_SHELL = ['./', './index.html', './manifest.webmanifest', './icon.svg']

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(APP_SHELL)).catch(() => {}))
  self.skipWaiting()
})

self.addEventListener('activate', (e) => {
  // 清旧版本缓存;放过 worker 自管的模型缓存(jingtu-model-*)
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE && !k.startsWith('jingtu-model-')).map((k) => caches.delete(k))),
      ),
  )
  self.clients.claim()
})

self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== location.origin) return

  const isDoc =
    req.mode === 'navigate' || req.destination === 'document' || url.pathname.endsWith('/') || url.pathname.endsWith('index.html')

  if (isDoc) {
    e.respondWith(
      fetch(req)
        .then((res) => {
          caches.open(CACHE).then((c) => c.put('./index.html', res.clone())).catch(() => {})
          return res
        })
        .catch(() => caches.match(req).then((c) => c || caches.match('./index.html'))),
    )
    return
  }

  // 大文件桶:模型与 ort 运行时 —— 命中即终,不回源
  if (url.pathname.includes('/models/') || url.pathname.includes('/ort/')) {
    e.respondWith(
      caches.match(req).then(
        (cached) =>
          cached ||
          fetch(req).then((res) => {
            if (res && res.status === 200) caches.open(CACHE).then((c) => c.put(req, res.clone())).catch(() => {})
            return res
          }),
      ),
    )
    return
  }

  // hashed assets:cache-first + 后台 revalidate
  e.respondWith(
    caches.match(req).then((cached) => {
      const net = fetch(req)
        .then((res) => {
          if (res && res.status === 200 && res.type === 'basic') caches.open(CACHE).then((c) => c.put(req, res.clone())).catch(() => {})
          return res
        })
        .catch(() => cached)
      return cached || net
    }),
  )
})

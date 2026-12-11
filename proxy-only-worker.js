/*
 * 梦女小手机 · 独立代理 Worker（纯代码，不需要静态资源）
 * ------------------------------------------------------------
 * 用法：
 *   1. Cloudflare → Workers & Pages → Create → Worker
 *   2. 名称例如 zika-api → Deploy
 *   3. Edit code → 用本文件覆盖 → Deploy
 *   4. 打开 https://zika-api.xxx.workers.dev/mq/health
 *      看到 {"ok":true,...} 就成功
 *   5. 静态网页用：
 *      https://zika2.loveforever123.workers.dev/?v=6&api=https://zika-api.xxx.workers.dev
 *
 * 这个 Worker 只做代理，不提供网页。
 * 如果需要换服务器端口：
 *   Settings → Variables → 增加 MEDIA_ORIGIN=http://121.41.5.231:8080
 */

const DEFAULT_MEDIA_ORIGIN = 'http://121.41.5.231.sslip.io:3212';
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, X-QQ-Session, X-Bili-Cookie, X-Netease-Cookie, X-Weread-Api-Key, X-Xhs-Cookie, Authorization',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS, DELETE',
  'Access-Control-Expose-Headers': 'Content-Range, Content-Length, Accept-Ranges, Content-Type, X-QQ-Session',
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/mq' || url.pathname.startsWith('/mq/')) {
      return proxyRequest(request, url, env.MEDIA_ORIGIN || DEFAULT_MEDIA_ORIGIN);
    }
    return new Response(JSON.stringify({ ok: true, service: 'mengnv-mq-proxy' }), {
      headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS_HEADERS },
    });
  },
};

async function proxyRequest(request, url, origin) {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
  const rest = url.pathname.replace(/^\/mq/, '') || '/';
  if (rest === '/proxy') {
    return proxyMedia(request, url.searchParams.get('url') || '');
  }
  let target;
  try {
    target = new URL(rest + url.search, origin);
  } catch (_) {
    return new Response('bad target', { status: 400, headers: CORS_HEADERS });
  }
  return forward(request, target.toString());
}

async function proxyMedia(request, raw) {
  let target;
  try {
    target = new URL(raw);
  } catch (_) {
    return new Response('bad url', { status: 400, headers: CORS_HEADERS });
  }
  if (!/^https?:$/.test(target.protocol)) {
    return new Response('bad protocol', { status: 400, headers: CORS_HEADERS });
  }
  if (isPrivateHost(target.hostname)) {
    return new Response('blocked host', { status: 403, headers: CORS_HEADERS });
  }
  return forward(request, target.toString());
}

function isPrivateHost(host) {
  const h = String(host || '').toLowerCase();
  if (!h || h === 'localhost' || h.endsWith('.localhost')) return true;
  if (/^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h) || /^169\.254\./.test(h)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(h)) return true;
  if (h === '[::1]' || h === '::1' || h === '0.0.0.0') return true;
  return false;
}

async function forward(request, target) {
  const headers = new Headers(request.headers);
  headers.delete('host');
  headers.delete('cf-connecting-ip');
  headers.delete('cf-ipcountry');
  headers.delete('cf-ray');
  headers.delete('cf-visitor');
  headers.delete('x-forwarded-for');
  headers.delete('x-forwarded-proto');
  const init = {
    method: request.method,
    headers,
    redirect: 'follow',
  };
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    init.body = await request.arrayBuffer();
  }
  let resp;
  try {
    resp = await fetch(target, init);
  } catch (e) {
    /* 把真正的连接错误返回成 JSON，避免 Cloudflare 只显示 520 / 1101 */
    return new Response(JSON.stringify({
      ok: false,
      service: 'mengnv-mq-proxy',
      error: String((e && e.message) || e || 'fetch failed'),
      target: target,
      hint: '代理连不上后端：检查 3212 是否启动、阿里云安全组是否放行 3212、Windows 防火墙、以及 MEDIA_ORIGIN 是否填对',
    }), {
      status: 502,
      headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8' }, CORS_HEADERS),
    });
  }
  const out = new Headers(resp.headers);
  Object.keys(CORS_HEADERS).forEach(k => out.set(k, CORS_HEADERS[k]));
  return new Response(resp.body, {
    status: resp.status,
    statusText: resp.statusText,
    headers: out,
  });
}

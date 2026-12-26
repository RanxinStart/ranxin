const base = import.meta.dir;
Bun.serve({ hostname: '127.0.0.1', port: 4388, async fetch(request) {
  const url = new URL(request.url);
  if (url.pathname === '/api/posts') {
    const upstream = new URL('https://yande.re/post.json');
    upstream.searchParams.set('tags', (url.searchParams.get('tags') || '').slice(0, 300));
    upstream.searchParams.set('limit', String(Math.min(100, Math.max(1, Number(url.searchParams.get('limit')) || 20))));
    upstream.searchParams.set('page', String(Math.min(10000, Math.max(1, Number(url.searchParams.get('page')) || 1))));
    try {
      const res = await fetch(upstream, { signal: AbortSignal.timeout(15000), headers: { 'User-Agent': 'RanxinWorkbenchGallery/1.0' } });
      return new Response(res.body, { status: res.status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
    } catch { return Response.json({ error: '无法连接 yande.re，请检查网络后重试。' }, { status: 502 }); }
  }
  if (url.pathname === '/' || url.pathname === '/index.html') return new Response(Bun.file(`${base}/Yande图集浏览器-搜索与分页.html`));
  return new Response('Not found', { status: 404 });
}});
console.log('Yande 图集浏览器：http://127.0.0.1:4388');

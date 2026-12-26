// 本地独立预览：只提供沙盒页面，不暴露工作台或其他文件。
import { readFile } from 'node:fs/promises';
Bun.serve({hostname:'127.0.0.1', port:4333, async fetch(request) {
  const url = new URL(request.url);
  if (url.pathname !== '/') return new Response('Not found', {status:404});
  return new Response(await readFile(new URL('./方块沙盒-第一人称.html', import.meta.url)), {headers:{'content-type':'text/html; charset=utf-8','x-content-type-options':'nosniff'}});
}});
console.log('方块沙盒：http://127.0.0.1:4333/');

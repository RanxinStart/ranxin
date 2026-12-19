function text(value: unknown, label: string, max: number): string {
  if (typeof value !== "string" || !value.trim() || value.length > max) {
    throw new Error(label + "不能为空，也不能超过 " + max + " 字。");
  }
  return value.trim().replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

export function render(input: { title: unknown; revision: unknown; note: unknown; steps: unknown }) {
  const title = text(input.title, "标题", 48);
  const revision = text(input.revision, "版本", 20);
  const note = text(input.note, "说明", 140);
  if (!Array.isArray(input.steps) || input.steps.length < 1 || input.steps.length > 8) {
    throw new Error("清单必须包含 1 至 8 项。");
  }
  const rows = input.steps.map((step: unknown) =>
    '<li><label><input type="checkbox"><span>' + text(step, "清单项", 56) + '</span></label></li>'
  ).join("");
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<style>
:root{color-scheme:light dark;font:15px/1.6 system-ui,sans-serif}
body{margin:0;padding:clamp(14px,5vw,32px);background:Canvas;color:CanvasText}
main{max-width:36rem;margin:auto} header{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
h1{font-size:1.5rem;margin:0} p{margin:6px 0 18px}
small,li{border:1px solid color-mix(in srgb,CanvasText 16%,Canvas);border-radius:10px}
small{padding:2px 8px} ul{margin:0;padding:0;list-style:none;display:grid;gap:6px}
label{padding:8px 10px;display:flex;align-items:center;gap:9px;cursor:pointer;overflow-wrap:anywhere}
input{width:18px;height:18px;flex:none;margin:0}
input:checked+span{text-decoration:line-through;color:GrayText}
</style></head>
<body><main><header><h1>${title}</h1><small>${revision}</small></header><p>${note}</p><ul>${rows}</ul></main></body></html>
`;
}
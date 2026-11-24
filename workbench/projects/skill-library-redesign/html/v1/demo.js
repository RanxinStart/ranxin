const el = id => document.getElementById(id);
const records = [
  ["改动审查","review-diff","共享","按风险浏览差异并整理评审意见。",["开发","质量"],["1.4.0","1.3.0"],"✳"],
  ["发布说明","release-notes","共享","从提交记录整理发布说明。",["文档","发布"],["2.1.0","2.0.0"],"✦"],
  ["接口核对","api-contract","共享","对照契约检查请求和响应字段。",["开发","质量"],["1.0.1"],"⬡"],
  ["故障复盘","incident-summary","Control","整理故障时间线、影响和处置记录。",["运维","文档"],["1.2.0","1.1.0"],"☷"],
  ["网关校验","gateway-check","Control","对照路由清单复核网关配置。",["运维","质量"],["1.3.0"],"◇"],
  ["技能打包","skill-pack","技能库","检查资源清单并准备技能包。",["开发","发布"],["1.2.0","1.1.0"],"▣"]
].map(([title,name,folder,summary,tags,versions,symbol]) => ({title,name,folder,summary,tags,versions,symbol}));
const drafts = [{...records[0],versions:["1.5.0"]},{...records[5],versions:["1.3.0"]}];
const detail = el("detail");
const album = detail instanceof HTMLDialogElement;
const folders = ["全部技能","共享","Control","技能库"];
const tags = ["开发","质量","文档","发布","运维"];
let group = folders[0], drafting = false, selected;
const filters = new Set();

function button(label, handler, pressed) {
  const node = document.createElement("button");
  node.type = "button";
  node.textContent = label;
  if (pressed !== undefined) node.setAttribute("aria-pressed", String(pressed));
  node.addEventListener("click", handler);
  return node;
}
function show(item) {
  selected = item;
  const content = el("content");
  if (!item) {
    content.innerHTML = "<h2>技能详情</h2><p>选择一个技能查看版本。</p>";
    return;
  }
  content.innerHTML = `<small>${item.folder}</small><h2>${item.title}</h2><code>${item.name}</code><p>${item.summary}</p><h3>${drafting ? "待发布版本" : "版本历史"}</h3><ul class="versions"></ul><p id="notice" role="status"></p>`;
  item.versions.forEach((version,index) => {
    const row = document.createElement("li");
    row.innerHTML = `<strong>${version}</strong>${index === 0 && !drafting ? '<span class="chip">默认</span>' : ""}`;
    const action = drafting ? "发布" : "下载 .skill";
    row.append(button(action, () => {
      el("notice").textContent = `演示：${action} ${item.name} ${version}`;
    }));
    content.querySelector("ul").append(row);
  });
}
function render() {
  const source = drafting ? drafts : records;
  const query = el("query").value.trim().toLowerCase();
  const visible = source.filter(item => (group === folders[0] || item.folder === group)
    && [...filters].every(tag => item.tags.includes(tag))
    && [item.title,item.name,item.summary].some(value => value.toLowerCase().includes(query)));
  el("folders").replaceChildren(...folders.map((folder,index) => button(
    folder + " · " + source.filter(item => index === 0 || item.folder === folder).length,
    () => { group = folder; selected = undefined; render(); el("folders").children[index].focus(); }, folder === group
  )));
  el("tags").replaceChildren(...tags.map((tag,index) => button(tag, () => {
    if (filters.has(tag)) filters.delete(tag);
    else filters.add(tag);
    render();
    el("tags").children[index].focus();
  }, filters.has(tag))));
  el("folder").textContent = group + (drafting ? " / 草稿" : "");
  el("count").textContent = visible.length + " 项";
  if (!visible.includes(selected)) selected = album ? undefined : visible[0];
  const results = el("results");
  results.replaceChildren(...visible.map(item => {
    const entry = button("", () => {
      for (const node of results.children) node.setAttribute("aria-pressed", String(node === entry));
      show(item);
      if (album) detail.showModal();
    }, item === selected);
    entry.className = "entry";
    entry.innerHTML = (album ? `<span class="mark" aria-hidden="true">${item.symbol}</span>` : "")
      + `<strong>${album ? item.title : item.name}</strong><p>${item.summary}</p><span class="meta">${item.tags.map(tag => `<span class="chip">${tag}</span>`).join("")}${item.versions[0]}</span>`;
    return entry;
  }));
  if (!visible.length) results.textContent = "没有匹配的技能。";
  show(selected);
}
const tabs = document.querySelectorAll("[data-tab]");
tabs.forEach(tab => tab.addEventListener("click", () => {
  drafting = tab.dataset.tab === "1";
  for (const node of tabs) node.setAttribute("aria-pressed", String(node === tab));
  filters.clear();
  selected = undefined;
  el("query").value = "";
  render();
}));
el("query").addEventListener("input", render);
el("close")?.addEventListener("click", () => detail.close());
render();

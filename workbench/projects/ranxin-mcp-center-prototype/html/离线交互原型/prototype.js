'use strict';
(() => {
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const paths = {
    layers:'m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5',
    dashboard:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    folder:'M3 7V5a1 1 0 0 1 1-1h6l2 3h8a1 1 0 0 1 1 1v11H3V7Z',
    sliders:'M5 3v5m0 4v9M12 3v11m0 4v3M19 3v2m0 4v12M2 8h6m1 6h6m1-9h6',
    activity:'M2 12h5l3-8 4 16 3-8h5',
    scan:'M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5M7 12h10',
    boxes:'m12 3 8 4v10l-8 4-8-4V7l8-4Zm-8 4 8 4 8-4m-8 4v10M8 5l8 4',
    branch:'M6 3v12a4 4 0 0 0 4 4h4m4-14v5a4 4 0 0 1-4 4h-4M4 3h4v4H4zM16 3h4v4h-4zM16 17h4v4h-4z',
    shield:'m12 3 8 3v6c0 5-8 9-8 9S4 17 4 12V6l8-3Zm-4 9 3 3 5-6',
    key:'M15 3a6 6 0 1 1-4 10l-7 7H2v-3l8-8a6 6 0 0 1 5-6Zm2 4h.01',
    users:'M16 21v-3a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v3M9 10a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm8-7a4 4 0 0 1 0 8m5 10v-3a4 4 0 0 0-3-4',
    list:'M8 5h13M8 12h13M8 19h13M3 5h.01M3 12h.01M3 19h.01',
    reset:'M3 10a9 9 0 1 1 1 8M3 3v7h7',
    play:'m8 5 11 7-11 7V5Z', info:'M12 8h.01M12 11v6M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
    arrow:'M4 12h16m-6-6 6 6-6 6',lock:'M5 10h14v11H5zM8 10V6a4 4 0 0 1 8 0v4',
    search:'M21 21l-5-5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z',plus:'M12 5v14M5 12h14',
    close:'m6 6 12 12M6 18 18 6',doc:'M14 2H4v20h16V8l-6-6Zm0 0v6h6M8 12h8m-8 4h6',
    image:'M3 3h18v18H3zM3 17l5-5 4 4 4-6 5 7M8 7h.01',memory:'M9 3H7L4 6v4l-2 2 2 2v4l3 3h2M15 3h2l3 3v4l2 2-2 2v4l-3 3h-2M9 7v10m6-10v10M9 12h6',
    tool:'m14 6 4 4 4-4a7 7 0 0 1-9 9l-7 7-4-4 7-7a7 7 0 0 1 9-9l-4 4Z',
    copy:'M8 8h13v13H8zM16 4V2H2v14h2',check:'m5 12 4 4L19 6',clock:'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
    code:'m8 5-6 7 6 7m8-14 6 7-6 7m-3-17-2 20',menu:'M3 6h18M3 12h18M3 18h18',download:'M12 3v12m-5-5 5 5 5-5M3 16v5h18v-5',
    route:'M4 4h6v6H4zM14 14h6v6h-6zM10 7h7v7M7 10v7h7',external:'M14 3h7v7m0-7L10 14M10 3H3v18h18v-7',
  };
  const icon = (name, extra = '') => `<svg ${extra} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name] || paths.boxes}"/></svg>`;
  const hydrate = root => $$('[data-icon]', root || document).forEach(el => { el.innerHTML = icon(el.dataset.icon); el.removeAttribute('data-icon'); });
  const badge = (text, color = '') => `<span class="badge ${color}">${escape(text)}</span>`;
  const json = obj => escape(JSON.stringify(obj, null, 2));
  const ns = tool => `${tool.service}.${tool.name}`;
  const initialServices = [
    {id:'blog',name:'博客文档',project:'ranxin-view',endpoint:'https://ranxin.cc/mcp/',target:'doc',resource:'https://ranxin.cc/mcp/',status:'ready',symbol:'doc',origin:'既有服务示例',credential:'control / blog-service',synced:'14:32',description:'围绕文档的检索、阅读与内容维护。保留默认工具集和既有客户端接入方式。'},
    {id:'photo',name:'照片日记',project:'ranxin-view',endpoint:'https://ranxin.cc/mcp/',target:'photo',resource:'https://ranxin.cc/mcp/',status:'auth',symbol:'image',origin:'既有服务示例',credential:'control / photo-service',synced:'昨日 18:04',description:'照片与日记工具集，与博客共享入口，通过 target: photo 分流。此处模拟同步凭证失效，旧工具快照仍可查看。'},
    {id:'memory',name:'记忆中枢',project:'ranxin-agent-memory',endpoint:'https://memory.ranxin.cc/mcp/',target:'',resource:'https://memory.ranxin.cc/mcp/',status:'ready',symbol:'memory',origin:'既有服务示例',credential:'control / memory-service',synced:'14:31',description:'管理用户记忆与项目知识。调用者身份需要跨 MCP 与后端 API 保持可追溯。'},
    {id:'layerize',name:'图像分层',project:'ranxin-tools',endpoint:'https://tools.ranxin.cc/mcp/',target:'layerize',resource:'https://tools.ranxin.cc/mcp/',status:'planned',symbol:'layers',origin:'规划服务示例',credential:'尚未绑定',synced:'尚未同步',description:'用于演示未来图片工具的注册流程。该地址、工具定义与部署状态均为规划样例。'},
  ];
  const schema = props => ({type:'object',properties:props,required:Object.keys(props).slice(0,1),additionalProperties:false});
  const str = description => ({type:'string',description});
  const tool = (service,name,title,scope,description,properties,example) => ({id:`${service}:${name}`,service,name,title,scope,write:scope.endsWith(':write'),description,schema:schema(properties),example});
  const tools = [
    tool('blog','list_documents','文档列表','blog:read','浏览文档目录与分类。',{category:str('可选的文档分类')},{category:'工程笔记'}),
    tool('blog','search_documents','搜索文档','blog:read','按关键词检索博客文档。',{keyword:str('搜索关键词')},{keyword:'MCP 架构'}),
    tool('blog','read_document','阅读文档','blog:read','读取指定文档的 Markdown 正文。',{slug:str('文档标识')},{slug:'mcp-design-notes'}),
    tool('blog','create_document','新建文档','blog:write','创建一篇新的博客文档。',{title:str('文档标题'),content:str('Markdown 正文')},{title:'MCP 设计笔记',content:'# 示例文档\n本地演示内容。'}),
    tool('blog','update_document','更新文档','blog:write','修改文档内容并保留版本。',{slug:str('文档标识'),content:str('更新后的正文')},{slug:'mcp-design-notes',content:'本地演示更新内容'}),
    tool('blog','delete_document','删除文档','blog:write','将指定文档移入回收站。',{slug:str('文档标识')},{slug:'demo-document'}),
    tool('photo','list_photo_diaries','照片日记列表','photo:read','浏览照片日记与图像元数据。',{query:str('可选的检索词')},{query:'秋天'}),
    tool('photo','create_photo_upload','申请上传地址','photo:write','申请文件直传地址，不经模型传输图片。',{filename:str('文件名')},{filename:'demo-landscape.png'}),
    tool('photo','register_photo_diary','登记照片日记','photo:write','将已上传的对象与日记文案关联。',{object_key:str('已上传对象的 key'),caption:str('日记文案')},{object_key:'demo/landscape.png',caption:'一段关于秋天的记忆。'}),
    tool('photo','delete_photo_diary','删除照片日记','photo:write','删除指定照片日记。',{id:str('照片日记标识')},{id:'demo-photo-001'}),
    tool('memory','search_user_memory','检索用户记忆','memory:read','检索已保存的用户偏好与事实。',{query:str('检索语句')},{query:'我的前端开发偏好'}),
    tool('memory','list_memories','浏览记忆','memory:read','列出当前可访问的记忆。',{category:str('记忆分类')},{category:'preference'}),
    tool('memory','search_project_knowledge','检索项目知识','memory:read','按项目查询已有知识。',{project_id:str('实际项目 ID'),query:str('检索语句')},{project_id:'ranxin',query:'架构边界'}),
    tool('memory','remember_user_fact','保存用户事实','memory:write','保存一条经用户确认的事实。',{content:str('需要保存的事实')},{content:'示例：偏好简洁的控制台界面。'}),
    tool('memory','delete_memories','删除记忆','memory:write','删除指定的记忆条目。',{memory_id:str('记忆标识')},{memory_id:'demo-memory-001'}),
    tool('layerize','layerize_image','图像分层','image:write','规划示例：拆分图像中的可编辑图层。',{object_key:str('图像对象 key')},{object_key:'demo/illustration.png'}),
    tool('layerize','inspect_image','分析图像','image:read','规划示例：读取图像尺寸与图层信息。',{object_key:str('图像对象 key')},{object_key:'demo/illustration.png'}),
    tool('layerize','export_layers','导出图层','image:write','规划示例：导出图层文件包。',{task_id:str('分层任务标识')},{task_id:'demo-layer-task'}),
  ];
  const initialProfiles = [
    {id:'knowledge',name:'知识助手',slug:'knowledge',description:'阅读博客、检索记忆，也可按授权整理内容。',tools:['blog:search_documents','blog:read_document','blog:create_document','memory:search_user_memory','memory:remember_user_fact']},
    {id:'design',name:'创作工作室',slug:'design',description:'组织照片、查找创作参考，预留图像分层能力。',tools:['photo:list_photo_diaries','photo:create_photo_upload','photo:register_photo_diary','memory:search_user_memory','layerize:layerize_image']},
  ];
  const initialCalls = [
    {id:'demo-0142',time:'14:33:08',name:'memory.search_user_memory',profile:'knowledge',caller:'只读 Agent',result:'success',duration:183,reason:'授权通过，工具返回演示结果。'},
    {id:'demo-0141',time:'14:32:46',name:'blog.create_document',profile:'knowledge',caller:'只读 Agent',result:'denied',duration:24,reason:'缺少 blog:write，执行未开始。'},
    {id:'demo-0140',time:'14:30:12',name:'photo.list_photo_diaries',profile:'design',caller:'内容编辑 Agent',result:'failed',duration:902,reason:'授权已通过，下游服务响应超时（模拟）。'},
  ];
  const initialKeys = [
    {id:'key-01',name:'日常知识检索',prefix:'rx_demo_r01',status:'active',scopes:['blog:read','memory:read'],services:['blog','memory'],expiry:'2027-01-31',lastUsed:'今天 14:33',created:'2026-11-01',profile:'knowledge'},
    {id:'key-02',name:'内容编辑工作流',prefix:'rx_demo_w02',status:'active',scopes:['blog:read','blog:write','memory:read','memory:write'],services:['blog','memory'],expiry:'2026-12-02',lastUsed:'今天 14:20',created:'2026-11-02',profile:'knowledge'},
    {id:'key-03',name:'旧版客户端',prefix:'rx_demo_old',status:'revoked',scopes:['blog:read'],services:['blog'],expiry:'2026-11-30',lastUsed:'10 月 28 日',created:'2026-10-01',profile:''},
  ];
  const initialGrants=[{id:'grant-01',name:'知识助手客户端',client:'demo-agent-reader',resource:'https://memory.ranxin.cc/mcp/',scopes:['memory:read'],status:'active'},{id:'grant-02',name:'博客编辑客户端',client:'demo-agent-editor',resource:'https://ranxin.cc/mcp/',scopes:['blog:read','blog:write'],status:'active'}];
  let services = structuredClone(initialServices), profiles = structuredClone(initialProfiles), calls = structuredClone(initialCalls), apiKeys=structuredClone(initialKeys), grants=structuredClone(initialGrants);
  let activeTab = 'services', selectedProfile = 'knowledge', help = true, previewCaller = 'reader', selectedPhase = 1, tourStep = 0, serviceFilter = {q:'',project:'all',status:'all'},toolFilter={q:'',service:'all',permission:'all'},callFilter={q:'',result:'all'};
  let toastTimer, syncing = false, requestSequence = 143, groupDirty = false, runPending = false, credentialView='keys', keyFilter={q:'',status:'all'}, modalRevision=0, stateGeneration=0;
  const tabs = [['services','服务注册','boxes'],['tools','工具目录','tool'],['profiles','工具组','layers'],['credentials','访问凭证','key'],['calls','调用记录','activity'],['architecture','架构说明','route']];
  const statusNames = {ready:['可用','green'],auth:['授权待检查','amber'],planned:['待接入',''],pending:['待检测','blue']};
  const serviceOf = id => services.find(service => service.id === id);
  const toolOf = id => tools.find(item => item.id === id);
  const profileOf = id => profiles.find(profile => profile.id === id);
  const serviceStatus = service => badge(...(statusNames[service.status] || statusNames.pending));
  const toast = message => { clearTimeout(toastTimer); $('#toast').textContent=message; $('#toast').classList.add('visible'); toastTimer=setTimeout(()=>$('#toast').classList.remove('visible'),3400); };
  const now = () => new Date().toLocaleTimeString('zh-CN',{hour12:false});
  const closeDialogs = () => { $('#modal').close(); $('#drawer').close(); };
  const showModal = (title,subtitle,body,footer='',type='') => {
    modalRevision++;
    $('#modal').innerHTML=`<div class="dialog-head"><div><p class="eyebrow">RANXIN / ${escape(type || 'INTERACTION PROTOTYPE')}</p><h2 id="modal-title">${escape(title)}</h2>${subtitle?`<p>${escape(subtitle)}</p>`:''}</div><button class="icon-btn" data-action="close-modal" aria-label="关闭弹窗">${icon('close')}</button></div><div class="dialog-body">${body}</div>${footer?`<div class="dialog-footer">${footer}</div>`:''}`;
    if(!$('#modal').open) $('#modal').showModal(); hydrate($('#modal'));
  };
  const showDrawer = (title,subtitle,body,footer='') => {
    $('#drawer').innerHTML=`<div class="dialog-head"><div><p class="eyebrow">MCP / DETAIL</p><h2 id="drawer-title">${escape(title)}</h2><p>${escape(subtitle)}</p></div><button class="icon-btn" data-action="close-drawer" aria-label="关闭详情">${icon('close')}</button></div><div class="dialog-body">${body}</div>${footer?`<div class="dialog-footer">${footer}</div>`:''}`;
    if(!$('#drawer').open) $('#drawer').showModal(); hydrate($('#drawer'));
  };
  const info = text => `<div class="info-strip">${icon('info')}<p>${text}</p></div>`;
  const empty = text => `<div class="empty">${icon('search')}<p>${escape(text)}</p></div>`;
  const noteData = {
    services:{title:'从“项目存在”到“能力可用”',intro:'服务发现负责找到项目；MCP 注册表进一步描述入口、工具与访问要求。',items:[['点开服务名称','在抽屉中查看协议、授权、同步三层状态，不把容器运行等同于 MCP 可用。'],['试试“同步全部”','博客与记忆同步成功，照片模拟授权失败，规划服务被跳过。'],['注册一个示例服务','保存项目归属与入口元数据。不会创建容器，也不会自动修改 Entry 路由。']],callout:'照片与博客共享一个 OAuth resource，target 只负责选择工具集。',link:'查看资源与授权边界',action:'policy'},
    tools:{title:'目录是快照，权限是约束',intro:'看清工具做什么、接受什么参数，以及调用它需要哪些权限。',items:[['点击工具名称','查看输入 Schema、调用示例和明确维护的 scope 映射。'],['筛选只读或写入工具','范围标签来自服务的权限约定，不能从工具名称自动推断。'],['运行一次模拟调用','比较只读 Agent 与内容编辑 Agent 的结果；所有输入仅留在页面中。']],callout:'注册表快照用于展示。真正执行时仍需重新验证调用者、目标与权限。',link:'试一次权限判定',action:'simulate'},
    profiles:{title:'工具组组织能力，不扩大权限',intro:'同一组工具，对不同调用者可以呈现不同的可见集合。聚合入口属于后续阶段。',items:[['切换左侧工具组','知识助手与创作工作室拥有不同的工具范围。'],['勾选工具并切换身份','绿色代表权限交集中的工具，划线项会被过滤。写入工具不会因为被勾选就获得授权。'],['保存草稿，生成接入配置','仅更新当前页面样例；聚合地址不可作为已部署入口使用。']],callout:'实际执行权限 = 用户权限 ∩ 客户端获授范围 ∩ 工具组范围 ∩ 下游权限。',link:'了解独立聚合 Runtime',action:'architecture'},
    calls:{title:'把“获准”与“完成”分开看',intro:'同一次请求应串起客户端、调用者、工具组、下游与执行结果。',items:[['点击请求编号','查看每一层的判定与原始调用者、代理执行者。'],['比较拒绝与执行失败','权限拒绝不会执行工具；下游失败也不能记作成功调用。'],['新跑一次模拟','模拟结果会出现在列表顶部，方便回看整个交互闭环。']],callout:'默认只记录必要元数据，不记录原始 token、完整输入和工具返回正文。',link:'运行新的调用模拟',action:'simulate'},
    credentials:{title:'凭证跟着能力走，管理集中在这里',intro:'把原来的独立 API Key 页面收进 MCP 中心，同时保留统一身份与 OAuth 管理边界。',items:[['创建一个演示 Key','选择服务、scope 和有效期。组内有写入工具，也必须显式授予对应权限。'],['点开 Key 名称','查看资源范围、接入配置、最近使用情况；试试轮换或撤销的确认流程。'],['区分三类凭证','API Key 用于客户端接入；OAuth 展示用户授权关系；服务凭证只保留受控引用。']],callout:'Root Key 不进入日常客户端列表。资源与 scope 限制、有效期和委托机制均为建议能力，尚未修改业务实现。',link:'在模拟器里验证授权范围',action:'simulate'},
    architecture:{title:'保持已有边界，逐步增加能力',intro:'管理、协议执行与项目业务分工明确。现有客户端可以继续直连原入口。',items:[['沿着图示查看流向','Host/Gateway 继续按域名分发；/mcp 路由留在 Project Entry。'],['区分 Control 与 Runtime','注册与授权留在 Control；聚合调用运行在独立、低权限容器中。'],['切换下方实施阶段','先统一目录，再补权限与兼容，最后试点聚合。']],callout:'图示描述建议架构，不代表已部署。新版无状态协议也不免除授权委托与旧版兼容工作。',link:'回到服务注册',action:'home'},
  };
  function renderStats(){
    $('#stats').innerHTML=[['注册服务',services.length,'个'],['工具快照',tools.length,'项'],['待处理',services.filter(s=>s.status!=='ready').length,'项'],['工具组草稿',profiles.length,'组']].map(([label,value,unit])=>`<div class="stat"><span class="stat-label">${label}</span><strong class="stat-number">${value}<span>${unit}</span></strong></div>`).join('');
  }
  function renderNotes(){
    const note=noteData[activeTab];
    $('#notes').innerHTML=`<div class="note-kicker">${icon('info')}PROTOTYPE NOTES</div><div><h2>${note.title}</h2><p>${note.intro}</p></div><div class="note-list">${note.items.map(([title,body],i)=>`<div class="note-item"><span class="note-num">${i+1}</span><div><strong>${title}</strong><p>${body}</p></div></div>`).join('')}</div><div class="note-divider"></div><div class="note-callout">${note.callout}</div><button class="note-link" data-action="${note.action}">${note.link}${icon('arrow')}</button>`;
    $('#notes').hidden=!help;$('#content-grid').classList.toggle('no-notes',!help);$('#help-toggle').setAttribute('aria-pressed',String(help));$('#help-toggle').innerHTML=`${icon('info')}说明${help?'已开启':'已关闭'}`;
  }
  function render(){
    renderStats();
    $('#tabs').innerHTML=tabs.map(([id,title,symbol])=>`<button class="tab" role="tab" id="tab-${id}" aria-controls="content" aria-selected="${activeTab===id}" tabindex="${activeTab===id?'0':'-1'}" data-tab="${id}">${icon(symbol)}${title}</button>`).join('');
    $('#content').setAttribute('aria-labelledby',`tab-${activeTab}`);
    ({services:renderServices,tools:renderTools,profiles:renderProfiles,credentials:renderCredentials,calls:renderCalls,architecture:renderArchitecture}[activeTab])();renderNotes();hydrate();
  }
  function navigate(tab){
    if(!tabs.some(([id])=>id===tab)) return;
    activeTab=tab;history.replaceState(null,'',`#${tab}`);$('#sidebar').classList.remove('open');$('#mobile-shade').classList.remove('open');render();$(`#tab-${tab}`).focus({preventScroll:true});
  }
  function renderServices(){
    $('#content').innerHTML=`<div class="toolbar"><div><h2 class="section-title">服务注册表</h2><p class="section-description">每个服务保留项目归属、独立入口和授权要求。</p></div><div class="toolbar-actions"><button class="btn" data-action="sync-all">${icon('reset')}同步全部</button><button class="btn primary" data-action="register">${icon('plus')}注册服务</button></div></div><div class="filters"><label class="search">${icon('search')}<input id="service-search" aria-label="搜索 MCP 服务" placeholder="搜索服务、项目或入口…" value="${escape(serviceFilter.q)}"><kbd>/</kbd></label><select class="filter-select" id="service-project" aria-label="按项目筛选"><option value="all">全部项目</option>${[...new Set(services.map(s=>s.project))].map(p=>`<option ${p===serviceFilter.project?'selected':''}>${escape(p)}</option>`).join('')}</select><select class="filter-select" id="service-status" aria-label="按状态筛选"><option value="all">全部状态</option>${Object.entries(statusNames).map(([key,[name]])=>`<option value="${key}" ${serviceFilter.status===key?'selected':''}>${name}</option>`).join('')}</select></div><div class="panel" id="service-table"></div>${info('这里展示的是<strong>演示注册数据</strong>。图像分层是规划服务；“可用”和“授权待检查”均为原型状态，不代表真实运行情况。')}`;renderServiceTable();
  }
  function renderServiceTable(){
    const filtered=services.filter(s=>`${s.name} ${s.project} ${s.endpoint} ${s.target}`.toLowerCase().includes(serviceFilter.q.toLowerCase())&&(serviceFilter.project==='all'||s.project===serviceFilter.project)&&(serviceFilter.status==='all'||s.status===serviceFilter.status));
    $('#service-table').innerHTML=`<div class="table-scroll"><table><thead><tr><th>MCP 服务</th><th>归属项目</th><th>工具</th><th>状态</th><th>操作</th></tr></thead><tbody>${filtered.map(s=>`<tr><td><div class="service-name"><span class="service-symbol ${s.id}">${icon(s.symbol)}</span><div><button class="cell-title" data-service="${s.id}">${escape(s.name)}</button><span class="cell-sub">${escape(new URL(s.endpoint).host)}${s.target?` · target: ${escape(s.target)}`:''}</span></div></div></td><td><span class="project-chip">${escape(s.project.replace('ranxin-',''))}</span><span class="cell-sub">${escape(s.origin)}</span></td><td><span class="mono">${tools.filter(t=>t.service===s.id).length}</span><span class="cell-sub">${s.status==='planned'?'规划定义':'目录快照'}</span></td><td>${serviceStatus(s)}<span class="cell-sub">${escape(s.synced)}</span></td><td><div class="row-actions"><button class="link-btn" data-service="${s.id}">详情</button><button class="icon-btn" data-config="${s.id}" aria-label="${escape(s.name)}接入配置" title="客户端接入配置">${icon('code')}</button></div></td></tr>`).join('')}</tbody></table></div>${!filtered.length?empty('没有匹配的服务，试试其他筛选条件。'):''}<div class="table-foot"><span>显示 ${filtered.length} / ${services.length} 个服务</span><span>${icon('shield')} 元数据不包含明文凭证</span></div>`;
  }
  function renderTools(){
    $('#content').innerHTML=`<div class="toolbar"><div><h2 class="section-title">工具目录</h2><p class="section-description">按能力检索工具，查看参数结构与访问范围。</p></div><button class="btn primary" data-action="simulate">${icon('play')}模拟调用</button></div><div class="filters"><label class="search">${icon('search')}<input id="tool-search" aria-label="搜索工具" placeholder="搜索工具名称、说明或 scope…" value="${escape(toolFilter.q)}"><kbd>/</kbd></label><select class="filter-select" id="tool-service" aria-label="按服务筛选"><option value="all">全部服务</option>${services.map(s=>`<option value="${s.id}" ${toolFilter.service===s.id?'selected':''}>${escape(s.name)}</option>`).join('')}</select><select class="filter-select" id="tool-permission" aria-label="按读写筛选"><option value="all" ${toolFilter.permission==='all'?'selected':''}>全部权限</option><option value="read" ${toolFilter.permission==='read'?'selected':''}>只读工具</option><option value="write" ${toolFilter.permission==='write'?'selected':''}>写入工具</option></select></div><div class="panel" id="tool-table"></div>${info('点击工具名称查看 Schema；工具参数为<strong>精简示意</strong>，不作为现有接口契约。灰色“规划”工具尚未接入。')}`;renderToolTable();
  }
  function renderToolTable(){
    const filtered=tools.filter(t=>`${t.name} ${t.title} ${t.scope} ${t.description}`.toLowerCase().includes(toolFilter.q.toLowerCase())&&(toolFilter.service==='all'||t.service===toolFilter.service)&&(toolFilter.permission==='all'||t.write===(toolFilter.permission==='write')));
    $('#tool-table').innerHTML=`<div class="table-scroll"><table><thead><tr><th>工具 / 用途</th><th>来源服务</th><th>所需 scope</th><th>行为</th><th></th></tr></thead><tbody>${filtered.map(t=>`<tr><td><button class="tool-name" data-tool="${t.id}">${t.name}</button><span class="tool-desc">${t.description}</span></td><td>${escape(serviceOf(t.service).name)}${t.service==='layerize'?`<span class="cell-sub">规划示例</span>`:''}</td><td><span class="scope">${t.scope}</span></td><td>${badge(t.write?'写入':'只读',t.write?'amber':'green')}</td><td><button class="icon-btn" data-simulate="${t.id}" aria-label="模拟调用 ${t.name}" title="模拟调用">${icon('play')}</button></td></tr>`).join('')}</tbody></table></div>${!filtered.length?empty('没有匹配的工具。'):''}<div class="table-foot"><span>显示 ${filtered.length} / ${tools.length} 项工具定义</span><span>scope 映射由服务明确维护</span></div>`;
  }
  function allowedByCaller(t,caller){return caller==='editor'||(!t.write&&caller==='reader');}
  function renderProfiles(){
    const p=profileOf(selectedProfile)||profiles[0];selectedProfile=p.id;
    $('#content').innerHTML=`<div class="toolbar"><div><h2 class="section-title">工具组</h2><p class="section-description">为不同任务组织入口，并预览调用者可见范围。</p></div><button class="btn" data-action="new-profile">${icon('plus')}新建工具组</button></div><div class="two-columns"><div class="profile-list">${profiles.map(item=>`<button class="profile-card ${item.id===p.id?'selected':''}" data-profile="${item.id}" aria-pressed="${item.id===p.id}"><span class="mono">PROFILE / ${escape(item.slug).toUpperCase()}</span><strong>${escape(item.name)}</strong><p>${escape(item.description)}</p><span class="profile-count"><span>${item.tools.length} 项工具</span>${badge('草稿','blue')}</span></button>`).join('')}</div><div class="panel profile-editor"><div class="editor-heading"><div><h3>${escape(p.name)}</h3><p>${escape(p.description)}</p></div>${badge('后续能力','amber')}</div><div class="endpoint-box">${icon('route')}<code>control.ranxin.cc/mcp/profiles/${escape(p.slug)}</code><button class="icon-btn" data-profile-config="${p.id}" aria-label="工具组接入配置">${icon('code')}</button></div><div class="subheading"><span>选择工具</span><span class="count-label">共 <b id="selected-count">${p.tools.length}</b> 项</span></div><div>${tools.map(t=>`<label class="tool-check"><input type="checkbox" data-membership="${t.id}" ${p.tools.includes(t.id)?'checked':''}><span><strong>${ns(t)}</strong><small>${escape(t.title)}${t.service==='layerize'?' · 规划工具':''}</small></span><span class="scope">${t.scope}</span></label>`).join('')}</div><div class="access-preview"><div class="access-top"><strong>调用者可见性预览</strong><select id="preview-caller" class="filter-select" aria-label="预览调用者权限"><option value="reader" ${previewCaller==='reader'?'selected':''}>只读 Agent</option><option value="editor" ${previewCaller==='editor'?'selected':''}>内容编辑 Agent</option></select></div><div id="access-preview-body"></div></div><div class="editor-foot"><span id="profile-save-state">${groupDirty?'有未保存的演示修改':'当前为演示草稿'}</span><button class="btn primary small" data-action="save-profile">保存草稿</button></div></div></div>${info('工具组入口<strong>尚未部署</strong>。注册表与授权中心可以先上线，聚合 Runtime 在后续阶段独立实施。')}`;renderAccessPreview();
  }
  function renderAccessPreview(){
    const p=profileOf(selectedProfile),selected=p.tools.map(toolOf).filter(Boolean),allowed=selected.filter(t=>allowedByCaller(t,previewCaller)&&serviceOf(t.service).status!=='planned');
    $('#access-preview-body').innerHTML=`<p><strong>${allowed.length}</strong> / ${selected.length} 项可见。${previewCaller==='reader'?'只读授权会过滤写入工具。':'已获授示例读写权限。'}规划工具暂不暴露。</p><div class="access-chips">${selected.length?selected.map(t=>`<span class="access-chip ${allowed.includes(t)?'':'denied'}" title="${allowed.includes(t)?'在演示权限范围内':serviceOf(t.service).status==='planned'?'服务尚未接入':'未获授所需写入权限'}">${ns(t)}</span>`).join(''):'<span class="muted tiny">尚未选择工具</span>'}</div>`;
  }
  function renderCalls(){
    $('#content').innerHTML=`<div class="toolbar"><div><h2 class="section-title">调用记录</h2><p class="section-description">区分权限判定、下游执行与最终结果。</p></div><button class="btn primary" data-action="simulate">${icon('play')}运行模拟</button></div><div class="filters"><label class="search">${icon('search')}<input id="call-search" aria-label="搜索调用记录" placeholder="搜索请求编号、工具或调用者…" value="${escape(callFilter.q)}"><kbd>/</kbd></label><select id="call-result" class="filter-select" aria-label="按调用结果筛选"><option value="all">全部结果</option><option value="success" ${callFilter.result==='success'?'selected':''}>执行成功</option><option value="denied" ${callFilter.result==='denied'?'selected':''}>权限拒绝</option><option value="failed" ${callFilter.result==='failed'?'selected':''}>执行失败</option></select></div><div class="panel" id="call-table"></div>${info('记录中只有请求元数据。<strong>“授权通过”不等于“执行成功”</strong>；点击请求编号查看分阶段结果。')}`;renderCallTable();
  }
  function renderCallTable(){
    const filtered=calls.filter(c=>`${c.id} ${c.name} ${c.caller}`.toLowerCase().includes(callFilter.q.toLowerCase())&&(callFilter.result==='all'||c.result===callFilter.result));
    $('#call-table').innerHTML=`<div class="table-scroll"><table><thead><tr><th>请求 / 时间</th><th>工具 / 工具组</th><th>调用者</th><th>结果</th><th>耗时</th></tr></thead><tbody>${filtered.map(c=>`<tr><td><button class="trace-id" data-call="${c.id}">${c.id}</button><span class="cell-sub mono">${c.time}</span></td><td><span class="mono tiny">${escape(c.name)}</span><span class="cell-sub">${escape(profileOf(c.profile)?.name || c.profile)}</span></td><td>${escape(c.caller)}<span class="cell-sub">demo-agent</span></td><td>${badge(...({success:['执行成功','green'],denied:['权限拒绝','red'],failed:['执行失败','amber']}[c.result]))}</td><td class="mono">${c.duration} <small class="muted">ms</small></td></tr>`).join('')}</tbody></table></div>${!filtered.length?empty('暂无匹配的调用记录。'):''}<div class="table-foot"><span>${filtered.length} 条演示记录 · 本地模拟结果自动加入此列表</span><span>默认不记录输入与返回正文</span></div>`;
  }
  const phases={
    1:{title:'先让能力可见：MCP 注册与目录',body:'复用项目归属与现有授权中心，统一 MCP 元数据和客户端接入示例。此阶段不需要聚合服务。',items:['注册表替代前端常量与重复清单，保存服务和工具快照。','同步根据实际协议走发现或初始化，遍历 tools/list 分页。','状态拆分为协议可达、授权检查和目录同步，保留最后成功快照。']},
    2:{title:'让权限一致：授权、别名与调用上下文',body:'把直接接入和未来聚合接入的权限边界对齐，再考虑一个入口调用全部服务。',items:['为 API Key 补充资源与 scope 范围，验证撤销与越权拒绝。','可选路径别名在项目内解析；明确 canonical resource，拒绝 target 冲突。','显式携带调用者与代理执行者；记录执行结果、耗时及关联请求 ID。']},
    3:{title:'小范围聚合：独立 MCP Runtime',body:'先选择一个有明确需求的工具组试点。注册与授权留在 Control，协议执行进入独立容器。',items:['由 control-entry 路由到 Runtime；不挂载 Docker socket 和可写项目目录。','使用限定下游资源、scope 和有效期的委托凭证，不跨受众透传 token。','验证工具重命名、Header/Body 一致性、JSON/SSE、协议兼容与部分故障；写操作不自动重复执行。']},
  };
  function renderArchitecture(){
    const phase=phases[selectedPhase];
    $('#content').innerHTML=`<div class="panel architecture-panel"><p class="eyebrow">ARCHITECTURE / PROPOSED</p><h2>统一管理，边界保持清晰。</h2><p>建议架构 · 原有 MCP 地址继续可用，聚合入口按需增加。</p><div class="architecture-flow"><div class="flow-row"><div class="flow-node"><strong>AI 客户端</strong><small>Agent / MCP Client</small></div><span class="flow-arrow">→</span><div class="flow-node"><strong>Host → Gateway</strong><small>仅域名级分发</small></div><span class="flow-arrow">→</span><div class="flow-node highlight"><strong>Control Entry</strong><small>项目内 /mcp 路由</small></div></div><div class="flow-down">↓</div><div class="flow-row"><div class="flow-node"><strong>Control 管理与授权</strong><small>注册表 · 工具组 · OAuth</small></div><span class="flow-arrow">⇢</span><div class="flow-node highlight"><strong>独立 MCP Runtime</strong><small>权限交集 · 协议适配 · 委托</small></div></div><div class="flow-down">↓</div><div class="flow-row"><div class="flow-node"><strong>View Entry</strong><small>文档 / 照片 MCP</small></div><div class="flow-node"><strong>Memory Entry</strong><small>记忆 MCP</small></div><div class="flow-node"><strong>Tools Entry</strong><small>规划 MCP</small></div></div><p class="flow-caption">经授权的内部 MCP 调用 · 项目 Entry 继续负责内部路由<br>现有客户端也可经 Host → Gateway → 对应项目 Entry 直连原 MCP</p></div><div class="architecture-pair"><div class="boundary"><h3>${icon('shield')}复用统一身份</h3><p>OAuth、用户和 API Key 由 Control 管理。工具组限制范围，不新增账号体系，也不自动授权工具。</p></div><div class="boundary"><h3>${icon('boxes')}隔离协议执行</h3><p>Runtime 使用独立、低权限容器；不持有 Docker socket、项目写权限或控制台管理权限。</p></div></div><div class="phase-tabs" role="group" aria-label="查看实施阶段">${[1,2,3].map(n=>`<button class="phase-btn ${n===selectedPhase?'selected':''}" aria-pressed="${n===selectedPhase}" data-phase="${n}">0${n} / ${['','服务与目录','授权与兼容','聚合试点'][n]}</button>`).join('')}</div><div class="phase-detail"><strong>${phase.title}</strong><p>${phase.body}</p><ul>${phase.items.map(item=>`<li>${item}</li>`).join('')}</ul></div></div>`;
  }

  const keyIsActive=key=>key.status==='active'&&key.expiry>='2026-11-02';
  const keyStatus=key=>key.status==='revoked'?badge('已撤销',''):key.expiry<'2026-11-02'?badge('已过期','amber'):badge('有效','green');
  function renderCredentials(){
    $('#content').innerHTML=`<div class="toolbar"><div><h2 class="section-title">访问凭证</h2><p class="section-description">API Key 的日常管理集中于 MCP 中心，继续复用统一授权体系。</p></div>${credentialView==='keys'?`<button class="btn primary" data-action="create-key">${icon('plus')}创建 API Key</button>`:''}</div><div class="credential-switch" role="group" aria-label="凭证类型">${[['keys','客户端 API Key'],['oauth','OAuth 授权关系'],['service','服务凭证引用']].map(([id,label])=>`<button class="${id===credentialView?'selected':''}" aria-pressed="${id===credentialView}" data-credential-view="${id}">${label}</button>`).join('')}</div><div id="credential-content"></div>`;
    if(credentialView==='keys'){
      $('#credential-content').innerHTML=`<div class="credential-summary"><strong>${apiKeys.filter(keyIsActive).length}</strong><span>个有效客户端 Key<br><small>限定服务与 scope · 演示有效期 · 明文仅在创建时展示一次</small></span></div><div class="filters"><label class="search">${icon('search')}<input id="key-search" aria-label="搜索 API Key" placeholder="搜索客户端名称或 Key 前缀…" value="${escape(keyFilter.q)}"></label><select id="key-status" class="filter-select" aria-label="按 Key 状态筛选"><option value="all">全部状态</option><option value="active" ${keyFilter.status==='active'?'selected':''}>有效</option><option value="revoked" ${keyFilter.status==='revoked'?'selected':''}>已撤销</option></select></div><div class="panel" id="key-table"></div>${info('以下均为 <strong>DEMO / 不可用凭证</strong>。服务、scope 和有效期限制是本原型建议新增的能力，尚未改动现有鉴权实现。')}`;renderKeyTable();
    }else if(credentialView==='oauth'){
      $('#credential-content').innerHTML=`<div class="panel"><div class="table-scroll"><table><thead><tr><th>客户端</th><th>资源与授权范围</th><th>状态</th><th>操作</th></tr></thead><tbody>${grants.map(g=>`<tr><td><strong class="cell-title">${g.name}</strong><span class="cell-sub mono">${g.client}</span></td><td><code>${g.resource}</code><div class="scope-wrap" style="margin-top:7px">${g.scopes.map(scope=>`<span class="scope">${scope}</span>`).join('')}</div></td><td>${badge(g.status==='active'?'有效授权':'已撤销',g.status==='active'?'green':'')}</td><td><button class="link-btn" data-revoke-grant="${g.id}" ${g.status==='active'?'':'disabled'}>撤销授权</button></td></tr>`).join('')}</tbody></table></div></div>${info('这里集中查看 MCP 客户端授权关系；登录、用户管理和 OAuth 签发仍属于统一认证中心。撤销只改变原型数据。')}`;
    }else{
      $('#credential-content').innerHTML=`<div class="credential-reference">${services.filter(s=>s.status!=='planned'&&s.status!=='pending').map(s=>`<div class="reference-row"><i>${icon('key')}</i><div><strong>${escape(s.credential)}</strong><p>${escape(s.name)} · 用于目录同步或既有后端 API 服务调用<br>凭证只以引用展示，不显示明文，不等同于终端调用者身份。</p></div>${badge('服务身份','blue')}</div>`).join('')}<div class="reference-row"><i>${icon('lock')}</i><div><strong>内部 Root Key</strong><p>继续使用现有全局管理机制。日常 MCP 中心仅展示其存在与用途；不提供创建、复制、明文回显或轮换入口。</p></div>${badge('受控管理','amber')}</div></div>${info('收拢的是日常 MCP 凭证管理。根级管理权限与服务部署凭证保留单独边界，避免误当作普通客户端 Key 分发。')}`;
    }
  }
  function renderKeyTable(){
    const filtered=apiKeys.filter(k=>`${k.name} ${k.prefix}`.toLowerCase().includes(keyFilter.q.toLowerCase())&&(keyFilter.status==='all'||(keyFilter.status==='active'?keyIsActive(k):k.status==='revoked')));
    $('#key-table').innerHTML=`<div class="table-scroll"><table><thead><tr><th>客户端 / Key 前缀</th><th>授权范围</th><th>状态 / 有效期</th><th>最近使用</th><th>操作</th></tr></thead><tbody>${filtered.map(k=>`<tr><td><button class="cell-title" data-key="${k.id}">${escape(k.name)}</button><span class="cell-sub mono">${k.prefix}…</span></td><td><div class="scope-wrap">${k.scopes.map(scope=>`<span class="scope">${scope}</span>`).join('')}</div><span class="cell-sub">${k.services.map(id=>escape(serviceOf(id)?.name||id)).join(' · ')}</span></td><td>${keyStatus(k)}<span class="cell-sub mono">${k.expiry}</span></td><td>${escape(k.lastUsed)}<span class="cell-sub">演示使用记录</span></td><td><div class="row-actions"><button class="link-btn" data-key="${k.id}">详情</button>${keyIsActive(k)?`<button class="link-btn" data-revoke-key="${k.id}" style="color:var(--red)">撤销</button>`:''}</div></td></tr>`).join('')}</tbody></table></div>${!filtered.length?empty('没有匹配的客户端 Key。'):''}<div class="table-foot"><span>${filtered.length} / ${apiKeys.length} 个演示 Key</span><span>列表不提供明文回显</span></div>`;
  }
  function openKey(id){
    const key=apiKeys.find(k=>k.id===id);if(!key)return;
    showDrawer(key.name,'MCP 中心 / 客户端 API Key',`${keyStatus(key)}<div class="detail-section"><dl class="key-values"><dt>Key 前缀</dt><dd><code>${key.prefix}…</code><span class="cell-sub">DEMO 占位符，不能用于认证。</span></dd><dt>创建时间</dt><dd>${key.created}</dd><dt>到期日期</dt><dd>${key.expiry}</dd><dt>最近使用</dt><dd>${escape(key.lastUsed)} · 演示记录</dd><dt>工具组参考</dt><dd>${escape(profileOf(key.profile)?.name || '未绑定特定工具组')}<span class="cell-sub">权限仍受服务与 scope 限制，不因工具组变化自动扩大。</span></dd></dl></div><div class="detail-section"><h3>可访问的服务与资源</h3>${key.services.map(id=>{const s=serviceOf(id);return `<div class="endpoint-box"><span>${escape(s?.name||id)}</span><code>${escape(s?.resource||'')}</code></div>`;}).join('')}</div><div class="detail-section"><h3>显式授予的 scope</h3><div class="permission-row">${key.scopes.map(scope=>`<span class="scope">${scope}</span>`).join('')}</div></div>${info('新建与轮换后只展示一次演示明文。此处不回显 Key；丢失时通过轮换获得新的凭证。实际接入前必须实现同等粒度的后端权限校验。')}`,`<button class="btn" data-key-config="${key.id}" ${keyIsActive(key)?'':'disabled'}>${icon('code')}接入配置</button><button class="btn" data-rotate-key="${key.id}" ${keyIsActive(key)?'':'disabled'}>${icon('reset')}轮换</button><button class="btn danger" data-revoke-key="${key.id}" ${keyIsActive(key)?'':'disabled'}>撤销 Key</button>`);
  }
  function openCreateKey(){
    closeDialogs();const available=services.filter(s=>s.status!=='planned'&&tools.some(t=>t.service===s.id));
    showModal('创建客户端 API Key','选择最小访问范围，再生成演示凭证。',`<form id="key-form"><div class="form-grid"><div class="field"><label for="key-name">客户端名称 *</label><input id="key-name" name="name" placeholder="例如：个人开发助手" maxlength="50" required></div><div class="field"><label for="key-expiry">有效期至 *</label><input id="key-expiry" name="expiry" type="date" value="2026-12-02" min="2026-11-03" max="2027-11-02" required></div><div class="field full"><label for="key-profile">工具组参考</label><select id="key-profile" name="profile"><option value="">不绑定工具组</option>${profiles.map(p=>`<option value="${p.id}">${escape(p.name)}</option>`).join('')}</select><small>记录使用场景；不会根据组内工具自动授予新权限。</small></div></div><h3 class="subheading">限定服务与 scope</h3>${available.map(s=>{const scopes=[...new Set(tools.filter(t=>t.service===s.id).map(t=>t.scope))];return `<div class="key-scope-service"><label><input type="checkbox" name="services" value="${s.id}" data-key-service="${s.id}">${escape(s.name)} <span class="muted tiny mono">${escape(s.target||'default')}</span></label><div class="key-scope-options">${scopes.map(scope=>`<label><input type="checkbox" name="scopes" value="${scope}" data-key-scope-service="${s.id}" disabled><code>${scope}</code></label>`).join('')}</div></div>`;}).join('')}<div class="error-box" id="key-form-error" role="alert" hidden></div></form>${info('只会生成明显标记的 <strong>DEMO_ONLY</strong> 占位文本。只读 scope 默认推荐，写入 scope 必须单独勾选。')}`,`<small>资源、scope 与有效期为建议实现的限制。</small><button class="btn" data-action="close-modal">取消</button><button class="btn primary" type="submit" form="key-form">生成演示 Key</button>`,'CLIENT API KEY');
  }
  function saveKey(form){
    const data=new FormData(form),name=String(data.get('name')).trim(),selectedServices=data.getAll('services'),scopes=[...new Set(data.getAll('scopes'))];
    const missing=selectedServices.some(id=>!tools.filter(t=>t.service===id).some(t=>scopes.includes(t.scope)));
    if(!name||!selectedServices.length||missing){$('#key-form-error').hidden=false;$('#key-form-error').textContent='请输入客户端名称，并为每个所选服务至少授予一个 scope。';return;}
    const key={id:`key-${Date.now()}`,name,prefix:`rx_demo_${apiKeys.length+1}`,status:'active',services:selectedServices,scopes,expiry:String(data.get('expiry')),created:'2026-11-02',lastUsed:'尚未使用',profile:String(data.get('profile'))};apiKeys.unshift(key);closeDialogs();credentialView='keys';navigate('credentials');showCreatedKey(key,false);
  }
  function showCreatedKey(key,rotated){
    showModal(rotated?'演示 Key 已轮换':'演示 Key 已创建','此处只展示一次；关闭后不能从列表再次查看。',`<div class="success-box">${rotated?'原演示 Key 已撤销，新 Key 继承原来的服务、scope 与有效期。':'已按选择的服务与 scope 创建页面内演示条目。'}</div><div class="demo-secret" id="new-demo-key">DEMO_ONLY_NOT_A_VALID_CREDENTIAL_${escape(key.prefix)}</div><p class="tiny muted">该文本是不可用占位符，不是生产密钥，不能用来连接任何服务。</p><div class="detail-section"><h3>授权范围 · ${escape(key.name)}</h3><div class="permission-row">${key.scopes.map(scope=>`<span class="scope">${scope}</span>`).join('')}</div><p class="tiny muted" style="margin-top:10px">有效期至 ${key.expiry} · 明文不写入列表与调用记录。</p></div>`,`<button class="btn" data-action="copy-new-key">${icon('copy')}复制演示文本</button><button class="btn primary" data-action="close-modal">已了解，关闭</button>`,'DEMO CREDENTIAL / ONCE');
  }
  function confirmKeyAction(id,rotate=false){
    const key=apiKeys.find(k=>k.id===id);if(!key||!keyIsActive(key))return;
    closeDialogs();showModal(rotate?'轮换客户端 Key？':'撤销客户端 Key？',key.name,`<p class="detail-intro">${rotate?'演示中将立即撤销原 Key，并生成权限范围相同的新条目。不会扩展服务范围、scope 或有效期。':'演示中此 Key 将立即变为已撤销，后续在模拟器中选择它将被拒绝。已有调用记录会保留。'}</p><div class="permission-row" style="margin-top:16px">${key.scopes.map(scope=>`<span class="scope">${scope}</span>`).join('')}</div>`,`<small>仅操作本地演示凭证。</small><button class="btn" data-action="close-modal">取消</button><button class="btn ${rotate?'primary':'danger'}" data-confirm-key="${id}" data-rotate="${rotate}">${rotate?'确认轮换演示 Key':'确认撤销演示 Key'}</button>`,'CREDENTIAL CHANGE');
  }
  function applyKeyAction(id,rotate){
    const old=apiKeys.find(k=>k.id===id);if(!old||!keyIsActive(old))return;old.status='revoked';closeDialogs();
    if(rotate){const next={...structuredClone(old),id:`key-${Date.now()}`,prefix:`rx_demo_${apiKeys.length+1}`,status:'active',created:'2026-11-02',lastUsed:'尚未使用'};apiKeys.unshift(next);navigate('credentials');showCreatedKey(next,true);}else{navigate('credentials');toast('已撤销演示 Key；后续模拟调用会拒绝该凭证。');}
  }
  function openKeyConfig(id){
    const key=apiKeys.find(k=>k.id===id);if(!key||!keyIsActive(key))return;
    const configs={};key.services.forEach(id=>{const s=serviceOf(id);if(!s)return;const headers={'X-API-Key':'<你的有效客户端 API Key>'};if(s.target&&s.target!=='doc')headers.target=s.target;configs[`ranxin-${s.id}`]={type:'http',url:s.endpoint,headers};});
    showModal('客户端配置',`${key.name} · 按已授予的服务生成接入项`,`<div class="code-label">MCP CLIENT CONFIG<button class="link-btn" data-action="copy-config">${icon('copy')}复制 JSON</button></div><pre class="code-block" id="config-json">${json({mcpServers:configs})}</pre>${info('保留原项目入口和 target。此配置不包含明文 Key；资源和 scope 限制需要在真正的服务端实施。')}`,`<button class="btn" data-action="download-config">${icon('download')}导出演示 JSON</button><button class="btn primary" data-action="close-modal">完成</button>`,'KEY CONNECTION');
  }
  function confirmGrant(id){const grant=grants.find(g=>g.id===id);if(!grant||grant.status!=='active')return;showModal('撤销 OAuth 授权？',grant.name,`<p class="detail-intro">撤销此演示客户端在 <code>${grant.resource}</code> 上的授权关系。不会影响其他客户端或服务。</p>`,`<button class="btn" data-action="close-modal">取消</button><button class="btn danger" data-confirm-grant="${grant.id}">确认撤销演示授权</button>`,'OAUTH GRANT');}
  function openService(id){
    const s=serviceOf(id);if(!s)return;
    const serviceTools=tools.filter(t=>t.service===id),ready=s.status==='ready',planned=s.status==='planned',auth=s.status==='auth';
    showDrawer(s.name,`${s.project} · ${s.origin}`,`<div class="detail-title"><span class="service-symbol ${s.id}">${icon(s.symbol)}</span><div>${serviceStatus(s)}<span class="cell-sub">Streamable HTTP · 状态均为模拟</span></div></div><p class="detail-intro" style="margin-top:16px">${escape(s.description)}</p><div class="detail-stats"><div class="health-cell"><span>01 / 协议可达</span><strong style="color:var(--${planned?'muted':'green'})">${planned?'未检测':'可达'}</strong><small>${planned?'尚未部署':'探测 / 初始化成功'}</small></div><div class="health-cell"><span>02 / 授权校验</span><strong style="color:var(--${auth?'amber':ready?'green':'muted'})">${auth?'凭证失效':ready?'通过':'待检查'}</strong><small>${auth?'模拟 401 invalid_token':ready?'仅用于目录同步':'尚未绑定访问凭证'}</small></div><div class="health-cell"><span>03 / 目录同步</span><strong style="color:var(--${ready?'green':'muted'})">${ready?'已同步':auth?'保留旧快照':'未同步'}</strong><small>${escape(s.synced)}</small></div></div><div class="detail-section"><h3>接入与资源身份<button class="link-btn" data-config="${s.id}">生成客户端配置</button></h3><dl class="key-values"><dt>公开入口</dt><dd><code>${escape(s.endpoint)}</code></dd><dt>target Header</dt><dd><code>${escape(s.target || '不需要')}</code></dd><dt>OAuth resource</dt><dd><code>${escape(s.resource)}</code></dd><dt>同步凭证引用</dt><dd>${escape(s.credential)}<span class="cell-sub">仅引用现有凭证，不在注册表保存明文 Key。</span></dd><dt>传输与版本</dt><dd>Streamable HTTP<span class="cell-sub">真实版本须探测 SDK 与目标客户端；这里不宣称已完成兼容验证。</span></dd></dl></div><div class="detail-section"><h3>工具快照 <span class="muted tiny">${serviceTools.length} 项${planned?'规划定义':''}</span></h3><div class="panel"><table><tbody>${serviceTools.map(t=>`<tr><td><button class="tool-name" data-tool="${t.id}">${t.name}</button><span class="cell-sub">${t.title}</span></td><td style="text-align:right"><span class="scope">${t.scope}</span></td></tr>`).join('')||'<tr><td class="muted">注册后等待工具同步。</td></tr>'}</tbody></table></div></div>${info(auth?'授权失败不会被误报为“服务宕机”。目录继续展示最后成功快照；调用仍须重新鉴权。':planned?'规划服务只展示接入设想。注册元数据不会自动启动容器或创建业务路由。':'服务健康、授权有效与工具执行成功是三个不同结论。')}`,`<button class="btn" data-config="${s.id}">${icon('code')}接入配置</button><button class="btn primary" data-sync="${s.id}">${icon('reset')}模拟同步</button>`);
  }
  function openTool(id,view='schema'){
    const t=toolOf(id);if(!t)return;const s=serviceOf(t.service);
    const content=view==='schema'?`<p class="tiny muted" style="margin-bottom:12px">用于原型展示的精简 Schema，不是线上工具契约。</p><pre class="code-block">${json(t.schema)}</pre>`:view==='example'?`<div class="code-label">JSON-RPC / TOOL CALL</div><pre class="code-block">${json({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:t.name,arguments:t.example}})}</pre><p class="tiny muted" style="margin-top:10px">此处展示调用语义。实际报文需由协议版本适配层补充必要元数据与 Header。</p>`:`<dl class="key-values"><dt>所属资源</dt><dd><code>${escape(s.resource)}</code></dd><dt>所需 scope</dt><dd><span class="scope">${t.scope}</span></dd><dt>行为</dt><dd>${t.write?'写入操作':'只读操作'}</dd><dt>聚合工具名</dt><dd><code>${ns(t)}</code></dd></dl>${info('scope 由服务明确声明并经管理端维护。工具注解和名称不能作为自动授予权限的依据。')}`;
    showDrawer(t.title,`${s.name} / ${t.name}`,`<div class="permission-row">${badge(t.write?'写入':'只读',t.write?'amber':'green')}${badge(s.origin,'plain')}${serviceStatus(s)}</div><p class="detail-intro" style="margin-top:14px">${t.description}</p><div class="subtabs" role="group" aria-label="工具详情内容">${[['schema','输入 Schema'],['example','调用示例'],['access','权限与路由']].map(([key,label])=>`<button class="${key===view?'selected':''}" aria-pressed="${key===view}" data-tool-view="${key}" data-tool-id="${id}">${label}</button>`).join('')}</div>${content}`,`<small>参数和结果均为演示，不执行真实工具。</small><button class="btn primary" data-simulate="${t.id}">${icon('play')}模拟调用</button>`);
  }
  const projects={'ranxin-view':'ranxin.cc','ranxin-agent-memory':'memory.ranxin.cc','ranxin-tools':'tools.ranxin.cc','ranxin-data':'data.ranxin.cc'};
  function openRegister(){
    showModal('注册 MCP 服务','先登记能力入口，再检测授权与同步工具。',`<div class="prompt-note"><strong>服务归属于已有项目。</strong>注册只增加目录元数据；容器部署和 Entry 路由由所属项目管理。</div><form id="register-form"><div class="form-grid"><div class="field"><label for="reg-name">服务名称 *</label><input id="reg-name" name="name" placeholder="例如：SVG 编辑" maxlength="50" required></div><div class="field"><label for="reg-project">归属项目 *</label><select id="reg-project" name="project">${Object.keys(projects).map(key=>`<option ${key==='ranxin-tools'?'selected':''}>${key}</option>`).join('')}</select></div><div class="field full"><label for="reg-endpoint">MCP Endpoint *</label><input id="reg-endpoint" name="endpoint" type="url" value="https://tools.ranxin.cc/mcp/" required><small>使用所属项目的公开 Entry；演示表单仅接受所选项目域名的 HTTPS 地址。</small></div><div class="field"><label for="reg-target">target Header</label><input id="reg-target" name="target" placeholder="例如：svg（可选）" maxlength="32" pattern="[a-z0-9-]*"><small>只选择工具集，不提供授权。</small></div><div class="field"><label for="reg-credential">同步凭证引用</label><select id="reg-credential" name="credential"><option>稍后绑定</option><option>control / tools-catalog（示例引用）</option></select><small>这里不会创建或读取 API Key。</small></div><div class="field full"><label for="reg-resource">Canonical OAuth resource *</label><input id="reg-resource" name="resource" type="url" value="https://tools.ranxin.cc/mcp/" required><small>资源身份由服务定义，不能仅根据 target 自动拼接。</small></div></div><div class="error-box" id="register-error" role="alert" hidden></div></form>`,`<small>只添加当前页面内的演示条目。</small><button class="btn" data-action="close-modal">取消</button><button class="btn primary" type="submit" form="register-form">登记服务</button>`,'SERVICE REGISTRY');
  }
  function saveRegistration(form){
    const data=Object.fromEntries(new FormData(form));
    const fail=message=>{ $('#register-error').hidden=false;$('#register-error').textContent=message; };
    if(!data.name.trim())return fail('请输入服务名称。');
    let endpoint,resource;try{endpoint=new URL(data.endpoint);resource=new URL(data.resource);}catch{return fail('Endpoint 和 OAuth resource 必须是有效的绝对 URL。');}
    if(endpoint.protocol!=='https:'||endpoint.hostname!==projects[data.project]||endpoint.username||endpoint.password||endpoint.search||endpoint.hash||endpoint.port)return fail('Endpoint 需要使用所选项目的标准 HTTPS 域名，不带端口、凭证、查询参数或片段。');
    if(!/^\/mcp(?:\/|$)/.test(endpoint.pathname))return fail('本原型按项目内 /mcp 路由登记，请使用 /mcp 或其子路径。');
    if(resource.protocol!=='https:'||resource.hostname!==projects[data.project]||resource.username||resource.password||resource.search||resource.hash||resource.port)return fail('OAuth resource 需要使用所属项目的 HTTPS 域名，且不带凭证或查询参数。');
    const target=data.target.trim();if(services.some(s=>s.endpoint.replace(/\/$/,'')===endpoint.href.replace(/\/$/,'')&&s.target===target))return fail('这个 Endpoint 与 target 组合已登记，请使用不同的工具集标识。');
    services.push({id:`custom-${services.length+1}`,name:data.name.trim(),project:data.project,endpoint:endpoint.href,target,resource:resource.href,status:'pending',symbol:'boxes',origin:'本次注册示例',credential:data.credential,synced:'等待首次同步',description:'刚刚通过原型登记的演示服务。未请求该地址，也未创建任何真实服务。'});
    closeDialogs();serviceFilter={q:'',project:'all',status:'all'};navigate('services');toast('已登记演示服务；部署、授权与工具同步仍待完成。');
  }
  let configContext=null,configMode='key';
  function openConfig(id,profile=false,mode='key'){
    configContext={id,profile};configMode=mode;const item=profile?profileOf(id):serviceOf(id);if(!item)return;
    const endpoint=profile?`https://control.ranxin.cc/mcp/profiles/${item.slug}`:item.endpoint;
    const headers={'X-API-Key':'<control 签发的、限定权限的 API Key>'};if(!profile&&item.target&&item.target!=='doc')headers.target=item.target;
    const config={mcpServers:{[profile?`ranxin-${item.slug}`:`ranxin-${item.id}`]:{type:'http',url:endpoint,...(mode==='key'?{headers}:{})}}};
    const note=profile?'规划聚合地址尚未部署。此配置用于评审入口形态，不能直接连接真实服务。':'示例不含真实凭证。API Key 的资源 / scope 权限控制属于实施计划，需要同步扩展现有模型。';
    showModal(`${item.name} · 接入配置`,profile?'工具组聚合入口 · 后续能力':'保留现有项目入口与 target 约定',`<div class="segmented" role="group" aria-label="接入方式"><button class="${mode==='key'?'selected':''}" data-config-mode="key">API Key / Header</button><button class="${mode==='oauth'?'selected':''}" data-config-mode="oauth">OAuth / 客户端发现</button></div><div class="prompt-note">${note}</div><div class="code-label">MCP CLIENT CONFIG <button class="link-btn" data-action="copy-config">${icon('copy')}复制 JSON</button></div><pre class="code-block" id="config-json">${json(config)}</pre>${mode==='oauth'?info('在支持远程 OAuth 的客户端中配置服务 URL，由客户端执行授权发现。<strong>client 配置字段因客户端而异</strong>，此处仅示意地址，不能替代特定客户端说明。'):''}<div class="detail-section"><h3>资源与路由约定</h3><dl class="key-values"><dt>OAuth resource</dt><dd><code>${escape(profile?endpoint:item.resource)}</code></dd><dt>路径别名</dt><dd>${profile?'按工具组组织入口。':'可选后续能力；新增前先确认是否共享原有 resource。'}</dd><dt>授权约束</dt><dd>工具组与 target 都不能扩大 token 或 API Key 已获授的范围。</dd></dl></div>`,`<small>未连接客户端，也未创建凭证。</small><button class="btn" data-action="download-config">${icon('download')}导出演示 JSON</button><button class="btn primary" data-action="close-modal">完成</button>`,'CLIENT CONFIG');
  }
  async function copyConfig(){
    const content=$('#config-json')?.textContent;if(!content)return;
    try{await navigator.clipboard.writeText(content);toast('已复制演示 JSON。');}catch{toast('浏览器未开放剪贴板权限，请使用“导出演示 JSON”。');}
  }
  function downloadConfig(){
    const content=$('#config-json')?.textContent;if(!content)return;const url=URL.createObjectURL(new Blob([content],{type:'application/json;charset=utf-8'}));const anchor=document.createElement('a');anchor.href=url;anchor.download='ranxin-mcp-demo-config.json';anchor.click();setTimeout(()=>URL.revokeObjectURL(url),2000);toast('已导出演示配置，内容不含真实凭证。');
  }
  async function openSync(id){
    if(syncing)return;closeDialogs();syncing=true;
    const targets=id?[serviceOf(id)]:services.slice();let expectedRevision=0;
    const paint=(index,completed=false)=>{
      showModal('同步工具目录','模拟协议探测 → 授权检查 → tools/list → 保存工具快照',`<div class="steps-inline"><span>01 协议适配</span><span>02 验证同步凭证</span><span>03 拉取工具定义</span><span>04 更新目录快照</span></div><div class="sync-list">${targets.map((s,i)=>{const done=i<index||completed,current=i===index&&!completed,success=s.status==='ready',skip=['planned','pending'].includes(s.status);return `<div class="sync-item"><i>${icon(current?'reset':done?(success?'check':skip?'clock':'shield'):'clock',current?'class="spinner"':'')}</i><div><strong>${escape(s.name)}</strong><p>${done?(success?'演示快照已更新':skip?'尚未接入实际服务，本次跳过':'授权失败，保留上次成功快照'):current?'正在模拟协议与权限检查…':'等待同步'}</p></div>${badge(done?(success?'已同步':skip?'已跳过':'401 拒绝'):current?'同步中':'等待',done?(success?'green':skip?'':'amber'):current?'blue':'')}</div>`;}).join('')}</div>${completed?info('此次同步没有发送网络请求。照片服务模拟凭证失效；规划与新注册服务不会被伪装为已接入。'):''}`,completed?'<button class="btn primary" data-action="close-modal">完成</button>':'<small>原型动画正在运行，可以随时关闭。</small>','CATALOG SYNC');
    };
    paint(0);expectedRevision=modalRevision;for(let index=0;index<targets.length;index++){await new Promise(resolve=>setTimeout(resolve,420));if(!$('#modal').open||modalRevision!==expectedRevision){syncing=false;render();return;}if(targets[index].status==='ready')targets[index].synced=`模拟 ${now().slice(0,5)}`;paint(index+1,index===targets.length-1);expectedRevision=modalRevision;}syncing=false;render();
  }
  function openNewProfile(){
    showModal('新建工具组','先组织任务范围，再由调用者授权决定实际可见工具。',`<form id="profile-form"><div class="form-grid"><div class="field"><label for="profile-name">工具组名称 *</label><input id="profile-name" name="name" placeholder="例如：开发助手" maxlength="40" required></div><div class="field"><label for="profile-slug">入口标识 *</label><input id="profile-slug" name="slug" placeholder="development" maxlength="32" pattern="[a-z][a-z0-9-]*" required><small>小写字母开头，可包含数字和连字符。</small></div><div class="field full"><label for="profile-description">用途说明</label><input id="profile-description" name="description" placeholder="这个工具组服务于什么任务？" maxlength="100"></div></div><div id="profile-error" class="error-box" role="alert" hidden></div></form>`,`<small>仅创建页面内草稿。</small><button class="btn" data-action="close-modal">取消</button><button class="btn primary" type="submit" form="profile-form">创建草稿</button>`,'TOOL PROFILE');
  }
  function saveNewProfile(form){
    const data=Object.fromEntries(new FormData(form));
    if(!data.name.trim()||profiles.some(p=>p.slug===data.slug)){$('#profile-error').hidden=false;$('#profile-error').textContent='名称不能为空，入口标识也不能与现有工具组重复。';return;}
    profiles.push({id:data.slug,name:data.name.trim(),slug:data.slug,description:data.description.trim()||'新建的演示工具组，等待选择工具。',tools:[]});selectedProfile=data.slug;groupDirty=false;closeDialogs();navigate('profiles');toast('工具组草稿已创建，请选择需要的工具。');
  }
  function openPolicy(){
    showModal('MCP 授权边界','继续复用 Control 的身份与授权体系。',`<p class="detail-intro">OAuth 确定客户端代表谁、获授哪些访问范围；工具组组织能力，项目服务负责执行。每一次调用都需要验证权限交集。</p><div class="policy-equation">用户权限 ∩ 客户端获授范围 ∩ 工具组范围 ∩ 下游权限</div><ul class="description-list"><li><strong>target 选择工具集</strong>同一 URL 可以共享一个 resource，通过 blog:read、photo:write 等 scope 区分能力。target 不是授权凭证。</li><li><strong>工具组不会授予额外权限</strong>只读 Agent 即使进入包含写入工具的组，仍然不能创建、修改或删除内容；直接猜工具名也应被执行层拒绝。</li><li><strong>聚合需要下游委托</strong>发给 Control 聚合入口的 token，不能忽略受众直接转发给 Memory 等下游。需由现有授权中心提供限定资源和 scope 的委托凭证。</li><li><strong>API Key 需要补齐权限粒度</strong>仓库现有 Key 校验以有效性为主。这里演示的资源、scope 限制属于待实现能力。</li></ul>`,`<button class="btn" data-action="close-modal">知道了</button><button class="btn primary" data-action="simulate">${icon('play')}试一次权限判定</button>`,'ACCESS GOVERNANCE');
  }
  function openKeys(){
    showModal('复用 API Key 管理','MCP 注册表引用凭证，不创建第二套密钥体系。',`<div class="prompt-note">当前仓库已经具备 API Key 创建、校验与撤销能力。MCP 中心只保存凭证引用；本原型不会读取或生成真实 Key。</div><dl class="key-values"><dt>调用者凭证</dt><dd>来自客户端，标识被授权的客户端主体。</dd><dt>同步服务凭证</dt><dd>仅用于受控的目录同步，不代表终端用户已通过授权。</dd><dt>下游委托凭证</dt><dd>建议新增：短期有效，限定下游 resource、scope，保留原调用者与代理身份。</dd><dt>待补齐能力</dt><dd>API Key 的资源 / scope 范围，撤销传播与直接接入权限一致性。</dd></dl>`,`<button class="btn primary" data-action="close-modal">返回原型</button>`,'CREDENTIAL REFERENCES');
  }
  const tour=[
    {tab:'services',title:'先找到能力，再判断它是否可用。',body:'服务注册表继承项目归属，补充 MCP 入口、target 与资源身份。点开“照片日记”，可以看到授权失败和保留旧快照两个不同状态。',nodes:['项目归属','MCP 服务','工具快照']},
    {tab:'tools',title:'每个工具都带着清晰的输入和权限。',body:'在工具目录里点击名称，查看 Schema、调用示例和 scope。点击播放按钮，直接进入这个工具的调用模拟。',nodes:['工具定义','所需 scope','调用示例']},
    {tab:'profiles',title:'你整理工具，权限决定可见范围。',body:'编辑工具组，再切换“只读 Agent”和“内容编辑 Agent”。绿色工具属于权限交集；划线工具会被过滤，勾选它也不会扩大授权。',nodes:['工具组选择','权限交集','可见工具']},
    {tab:'credentials',title:'API Key 的日常管理，收进 MCP 中心。',body:'进入访问凭证，创建演示 Key，为它选择服务、scope 和有效期。点击名称查看配置，试试轮换或撤销；内部 Root Key 只保留只读引用。',nodes:['限定服务','显式 scope','凭证生命周期']},
    {tab:'calls',title:'允许调用，和执行成功，是两件事。',body:'运行一次模拟：可以尝试写入权限不足、下游受众不匹配或执行超时。结果会加入调用列表，点击请求编号回看各阶段。',nodes:['身份验证','授权判定','执行结果']},
    {tab:'architecture',title:'逐步实施，每一步都能独立交付。',body:'先做目录，再补授权和兼容，最后试点独立 Runtime。整个原型只使用页面内数据，刷新即可还原；已有 MCP 客户端无需迁移。',nodes:['注册与目录','授权与兼容','聚合试点']},
  ];
  function openTour(step=0){
    tourStep=Math.max(0,Math.min(tour.length-1,step));const item=tour[tourStep];
    showModal('MCP 中心 · 交互导览','六个场景，走一遍管理与调用闭环。',`<p class="tour-counter">0${tourStep+1} / 0${tour.length}</p><div class="tour-visual">${item.nodes.map((node,i)=>`${i?'<span class="flow-arrow">→</span>':''}<div class="flow-node"><strong>${node}</strong></div>`).join('')}</div><div class="tour-copy"><h3>${item.title}</h3><p>${item.body}</p></div>`,`<div class="tour-dots">${tour.map((_,i)=>`<button class="${i===tourStep?'selected':''}" data-tour-step="${i}" aria-label="第 ${i+1} 步" aria-pressed="${i===tourStep}"></button>`).join('')}</div>${tourStep?'<button class="btn" data-action="tour-prev">上一步</button>':''}<button class="btn" data-tour-go="${item.tab}">前往体验</button><button class="btn primary" data-action="tour-next">${tourStep===tour.length-1?'完成导览':'下一步'}${icon('arrow')}</button>`,'GUIDED TOUR');
  }
  function openSimulator(toolId){
    closeDialogs();const selected=toolOf(toolId)||toolOf('blog:read_document');
    const profile=profiles.find(p=>p.tools.includes(selected.id))||profiles[0];
    showModal('模拟一次工具调用','观察身份、工具组、委托和执行如何共同决定结果。',`<div class="simulation-grid"><form id="simulation-form" class="simulation-form"><div class="field"><label for="sim-profile">聚合工具组</label><select id="sim-profile" name="profile">${profiles.map(p=>`<option value="${p.id}" ${p.id===profile.id?'selected':''}>${escape(p.name)} / ${escape(p.slug)}</option>`).join('')}</select></div><div class="field"><label for="sim-tool">目标工具</label><select id="sim-tool" name="tool">${tools.map(t=>`<option value="${t.id}" ${t.id===selected.id?'selected':''}>${ns(t)}${t.write?' · 写入':''}${t.service==='layerize'?' · 规划':''}</option>`).join('')}</select><small>允许选择组外工具，以演示执行层拒绝越权的行为。</small></div><div class="field"><label for="sim-key">接入凭证</label><select id="sim-key" name="key"><option value="oauth">OAuth / 使用下方客户端授权</option>${apiKeys.map(k=>`<option value="${k.id}">API Key · ${escape(k.name)}${keyIsActive(k)?'':' · 已失效'}</option>`).join('')}</select></div><div class="field"><label for="sim-caller">调用者与客户端授权</label><select id="sim-caller" name="caller"><option value="reader">只读 Agent · 用户与客户端均仅获授 :read</option><option value="editor">内容编辑 Agent · 获授示例读写权限</option><option value="revoked">已撤销 Agent · token 失效</option></select></div><div class="field"><label for="sim-scenario">下游场景</label><select id="sim-scenario" name="scenario"><option value="normal">正常 · 签发限定资源的委托凭证</option><option value="audience">受众错误 · 将聚合 token 直接交给下游</option><option value="timeout">执行失败 · 下游超时</option></select></div><div class="field"><label for="sim-arguments">调用参数（JSON 示例）</label><textarea id="sim-arguments" name="arguments" rows="4" spellcheck="false">${json(selected.example)}</textarea><small>只验证 JSON 结构，模拟器不会执行这些参数。</small></div><div id="simulation-error" class="error-box" role="alert" hidden></div><button id="run-simulation" class="btn primary" type="submit">${icon('play')}运行本地模拟</button></form><div class="trace-pane" id="simulation-trace" aria-live="polite"><h3>调用链判定</h3><div class="trace-placeholder">${icon('route')}<p style="margin-top:10px">配置左侧条件，点击运行。<br>这里将逐层展示允许或拒绝的原因。</p></div></div></div>`,`<small>这是建议行为的交互演示，未实现真实授权与工具执行。</small><button class="btn" data-action="close-modal">关闭</button>`,'CALL SIMULATOR');
  }
  function evaluateCall(data){
    const t=toolOf(data.tool),s=serviceOf(t.service),p=profileOf(data.profile),steps=[];
    const add=(title,body,ok=true)=>steps.push({title,body,state:ok?'pass':'fail'});
    let result='success',reason='授权通过，工具返回演示结果。';
    const key=data.key&&data.key!=='oauth'?apiKeys.find(k=>k.id===data.key):null;
    if(data.caller==='revoked'||(key&&!keyIsActive(key))){add('验证入站身份',key?'API Key 已撤销或过期，拒绝请求。':'token 已撤销，拒绝请求。',false);result='denied';reason='凭证失效，工具执行未开始。';}
    else{
      add('验证入站身份',`调用者 ${data.caller==='reader'?'demo-user-reader':'demo-user-editor'}；${key?`API Key：${key.name}`:'OAuth 客户端 demo-agent'}。`);
      if(!allowedByCaller(t,data.caller)||(key&&(!key.services.includes(t.service)||!key.scopes.includes(t.scope)))){add('检查用户与客户端授权',`用户、客户端或 Key 未获授目标服务与 ${t.scope}，拒绝执行。`,false);result='denied';reason=`缺少目标服务或 ${t.scope} 授权，执行未开始。`;}
      else{
        add('检查用户与客户端授权',`用户与客户端授权均包含 ${t.scope}。`);
        if(!p.tools.includes(t.id)){add('检查工具组范围',`${p.name} 不包含 ${ns(t)}；猜测工具名也不能绕过限制。`,false);result='denied';reason='目标工具不在该工具组范围内。';}
        else{
          add('检查工具组范围',`${ns(t)} 属于工具组 ${p.slug}。`);
          if(data.scenario==='audience'){add('验证下游委托',`token 面向 Control 聚合入口，下游要求 ${s.resource}，受众不匹配。`,false);result='denied';reason='下游拒绝了面向其他资源的 token。';}
          else{
            add('验证下游委托',`模拟签发 60 秒委托凭证，aud=${s.resource}，scope=${t.scope}；保留原调用者。`);
            if(s.status==='planned'||s.status==='pending'){add('执行目标工具','服务尚未接入，没有发起实际执行。',false);result='failed';reason='服务未就绪，执行失败。';}
            else if(data.scenario==='timeout'){add('执行目标工具','授权已通过，但下游在演示超时阈值内未返回。',false);result='failed';reason='下游执行超时；写操作不会自动重试。';}
            else{add('执行目标工具','返回可渲染的演示文本结果，没有调用真实接口。');}
          }
        }
      }
    }
    const allTitles=['验证入站身份','检查用户与客户端授权','检查工具组范围','验证下游委托','执行目标工具'];while(steps.length<allTitles.length)steps.push({title:allTitles[steps.length],body:'前置条件未满足，跳过。',state:'skip'});
    return {steps,result,reason};
  }
  const renderTrace = steps => steps.map((s,i)=>`<div class="trace-step"><span class="trace-state ${s.state==='fail'?'failed':s.state==='skip'?'skipped':''}">${s.state==='pass'?'✓':s.state==='fail'?'×':i+1}</span><div><strong>${s.title}</strong><p>${escape(s.body)}</p></div></div>`).join('');
  async function runSimulation(form){
    if(runPending)return;
    const data=Object.fromEntries(new FormData(form)),error=$('#simulation-error');
    try{const params=JSON.parse(data.arguments);if(!params||typeof params!=='object'||Array.isArray(params))throw new Error('object required');}catch{error.hidden=false;error.textContent='参数必须是有效的 JSON 对象。';return;}
    error.hidden=true;runPending=true;const button=$('#run-simulation');button.disabled=true;button.innerHTML=`${icon('reset','class="spinner"')}正在模拟判定…`;$('#simulation-trace').innerHTML='<h3>调用链判定</h3><div class="trace-placeholder">正在模拟身份与权限检查…</div>';
    const outcome=evaluateCall(data),id=`demo-${String(requestSequence++).padStart(4,'0')}`,t=toolOf(data.tool),revision=modalRevision,generation=stateGeneration;
    const call={id,time:now(),name:ns(t),profile:data.profile,caller:{reader:'只读 Agent',editor:'内容编辑 Agent',revoked:'已撤销 Agent'}[data.caller],result:outcome.result,duration:outcome.result==='denied'?28:data.scenario==='timeout'?1200:186,reason:outcome.reason,steps:outcome.steps};
    await new Promise(resolve=>setTimeout(resolve,550));runPending=false;if(generation!==stateGeneration)return;calls.unshift(call);calls=calls.slice(0,50);
    if($('#modal').open&&modalRevision===revision&&$('#simulation-trace')){$('#simulation-trace').innerHTML=`<h3>调用链判定 <span class="count-label">${id}</span></h3>${renderTrace(outcome.steps)}<div class="result-card ${outcome.result==='success'?'':'failed'}"><strong>${{success:'模拟执行成功',denied:'请求被拒绝',failed:'执行失败'}[outcome.result]}</strong><p>${escape(outcome.reason)}</p><p>本次结果已加入调用记录；输入与返回正文不进入列表。</p><button class="link-btn" data-show-call="${id}" style="margin-top:8px">查看记录详情 ${icon('arrow')}</button></div>`;button.disabled=false;button.innerHTML=`${icon('play')}再次运行模拟`;}
    if(activeTab==='calls')renderCallTable();
  }
  function openCall(id){
    const c=calls.find(call=>call.id===id);if(!c)return;closeDialogs();
    const steps=c.steps||[
      {title:'验证入站身份',body:`调用者 ${c.caller}；客户端 demo-agent。`,state:'pass'},
      {title:'检查用户与客户端授权',body:c.result==='denied'?c.reason:'所需 scope 已获授。',state:c.result==='denied'?'fail':'pass'},
      {title:'检查工具组范围',body:c.result==='denied'?'前置条件不满足，跳过。':'目标工具位于已选工具组中。',state:c.result==='denied'?'skip':'pass'},
      {title:'验证下游委托',body:c.result==='denied'?'前置条件不满足，跳过。':'演示委托限定下游资源和 scope。',state:c.result==='denied'?'skip':'pass'},
      {title:'执行目标工具',body:c.reason,state:c.result==='denied'?'skip':c.result==='failed'?'fail':'pass'},
    ];
    showDrawer('调用详情',`${c.id} · ${c.time} · 演示记录`,`<div class="permission-row">${badge(...({success:['执行成功','green'],denied:['权限拒绝','red'],failed:['执行失败','amber']}[c.result]))}${badge(`${c.duration} ms`,'plain')}</div><div class="detail-section"><dl class="key-values"><dt>目标工具</dt><dd><code>${escape(c.name)}</code></dd><dt>工具组</dt><dd>${escape(profileOf(c.profile)?.name || c.profile)}</dd><dt>原调用者</dt><dd>${escape(c.caller)}<span class="cell-sub">demo-user · 演示身份</span></dd><dt>客户端</dt><dd><code>demo-agent</code></dd><dt>代理执行者</dt><dd><code>mcp-runtime-demo</code></dd><dt>输入与结果正文</dt><dd>不记录，仅保留必要的判定与执行元数据。</dd></dl></div><div class="detail-section"><h3>逐层判定</h3><div class="trace-pane">${renderTrace(steps)}</div></div>${info('审计同时保留原调用者与代理执行者。授权成功和工具执行成功应记录为不同阶段。')}`,`<button class="btn" data-action="close-drawer">关闭</button><button class="btn primary" data-action="new-simulation">${icon('play')}再试一次</button>`);
  }
  function openReset(){showModal('重置本地演示','恢复初始服务、工具组和调用记录。','<p class="detail-intro">本次页面内新增的服务、工具组修改与模拟调用记录将被还原。所有数据均为本地演示，刷新页面也会恢复初始状态。</p>','<button class="btn" data-action="close-modal">取消</button><button class="btn primary" data-action="confirm-reset">重置演示</button>','RESET DEMO');}
  document.addEventListener('click',event=>{
    const target=event.target.closest('button,a');if(!target)return;
    if(target.dataset.credentialView){credentialView=target.dataset.credentialView;renderCredentials();return;}
    if(target.dataset.key){openKey(target.dataset.key);return;}
    if(target.dataset.keyConfig){openKeyConfig(target.dataset.keyConfig);return;}
    if(target.dataset.revokeKey){confirmKeyAction(target.dataset.revokeKey);return;}
    if(target.dataset.rotateKey){confirmKeyAction(target.dataset.rotateKey,true);return;}
    if(target.dataset.confirmKey){applyKeyAction(target.dataset.confirmKey,target.dataset.rotate==='true');return;}
    if(target.dataset.revokeGrant){confirmGrant(target.dataset.revokeGrant);return;}
    if(target.dataset.confirmGrant){const g=grants.find(item=>item.id===target.dataset.confirmGrant);if(g)g.status='revoked';closeDialogs();renderCredentials();toast('演示 OAuth 授权已撤销。');return;}
    if(target.dataset.tab){navigate(target.dataset.tab);return;}
    if(target.dataset.service){openService(target.dataset.service);return;}
    if(target.dataset.tool){openTool(target.dataset.tool);return;}
    if(target.dataset.config){openConfig(target.dataset.config);return;}
    if(target.dataset.profileConfig){openConfig(target.dataset.profileConfig,true);return;}
    if(target.dataset.configMode){if(configContext)openConfig(configContext.id,configContext.profile,target.dataset.configMode);return;}
    if(target.dataset.sync){openSync(target.dataset.sync);return;}
    if(target.dataset.profile){selectedProfile=target.dataset.profile;renderProfiles();return;}
    if(target.dataset.simulate){openSimulator(target.dataset.simulate);return;}
    if(target.dataset.toolView){openTool(target.dataset.toolId,target.dataset.toolView);return;}
    if(target.dataset.call){openCall(target.dataset.call);return;}
    if(target.dataset.showCall){navigate('calls');openCall(target.dataset.showCall);return;}
    if(target.dataset.tourStep!==undefined){openTour(Number(target.dataset.tourStep));return;}
    if(target.dataset.tourGo){closeDialogs();navigate(target.dataset.tourGo);toast('按右侧说明体验这个场景，随时可以重新打开导览。');return;}
    if(target.dataset.phase){selectedPhase=Number(target.dataset.phase);renderArchitecture();return;}
    if(target.dataset.shell){showModal(`${target.dataset.shell} · 现有模块`,'此原型聚焦新增的 MCP 中心。',`<p class="detail-intro">${escape(target.dataset.shell)}继续由现有控制台提供。此处保留导航位置，方便评估 MCP 中心如何融入整体界面。</p>`,'<button class="btn primary" data-action="close-modal">返回 MCP 中心</button>');return;}
    const action=target.dataset.action;
    if(action==='home')navigate('services');
    if(action==='logs'){closeDialogs();navigate('calls');}
    if(action==='architecture'){closeDialogs();navigate('architecture');}
    if(action==='help'){help=!help;renderNotes();}
    if(action==='menu'){$('#sidebar').classList.add('open');$('#mobile-shade').classList.add('open');}
    if(action==='close-modal')$('#modal').close();
    if(action==='close-drawer')$('#drawer').close();
    if(action==='register')openRegister();
    if(action==='create-key')openCreateKey();
    if(action==='copy-new-key'){const text=$('#new-demo-key')?.textContent;if(text)navigator.clipboard.writeText(text).then(()=>toast('已复制不可用的演示凭证文本。')).catch(()=>toast('浏览器未开放剪贴板权限，可手动选择演示文本。'));}
    if(action==='sync-all')openSync();
    if(action==='new-profile')openNewProfile();
    if(action==='save-profile'){groupDirty=false;$('#profile-save-state').textContent='草稿已保存到当前页面';toast('已保存页面内的工具组草稿，刷新后还原。');}
    if(action==='policy')openPolicy();
    if(action==='keys'){closeDialogs();credentialView='keys';navigate('credentials');}
    if(action==='simulate'||action==='new-simulation')openSimulator();
    if(action==='copy-config')copyConfig();
    if(action==='download-config')downloadConfig();
    if(action==='tour')openTour();
    if(action==='tour-prev')openTour(tourStep-1);
    if(action==='tour-next'){if(tourStep===tour.length-1){closeDialogs();navigate('architecture');}else openTour(tourStep+1);}
    if(action==='reset')openReset();
    if(action==='confirm-reset'){services=structuredClone(initialServices);profiles=structuredClone(initialProfiles);calls=structuredClone(initialCalls);apiKeys=structuredClone(initialKeys);grants=structuredClone(initialGrants);credentialView='keys';keyFilter={q:'',status:'all'};stateGeneration++;selectedProfile='knowledge';groupDirty=false;requestSequence=143;serviceFilter={q:'',project:'all',status:'all'};toolFilter={q:'',service:'all',permission:'all'};callFilter={q:'',result:'all'};closeDialogs();navigate('services');toast('已恢复初始演示数据。');}
  });
  document.addEventListener('input',event=>{
    const input=event.target;
    if(input.id==='service-search'){serviceFilter.q=input.value;renderServiceTable();}
    if(input.id==='tool-search'){toolFilter.q=input.value;renderToolTable();}
    if(input.id==='call-search'){callFilter.q=input.value;renderCallTable();}
    if(input.id==='key-search'){keyFilter.q=input.value;renderKeyTable();}
  });
  document.addEventListener('change',event=>{
    const input=event.target;
    if(input.id==='key-status'){keyFilter.status=input.value;renderKeyTable();}
    if(input.dataset.keyService){$$(`[data-key-scope-service="${input.dataset.keyService}"]`).forEach(box=>{box.disabled=!input.checked;box.checked=input.checked&&box.value.endsWith(':read');});}
    if(input.id==='service-project'){serviceFilter.project=input.value;renderServiceTable();}
    if(input.id==='service-status'){serviceFilter.status=input.value;renderServiceTable();}
    if(input.id==='tool-service'){toolFilter.service=input.value;renderToolTable();}
    if(input.id==='tool-permission'){toolFilter.permission=input.value;renderToolTable();}
    if(input.id==='call-result'){callFilter.result=input.value;renderCallTable();}
    if(input.id==='preview-caller'){previewCaller=input.value;renderAccessPreview();}
    if(input.dataset.membership){const p=profileOf(selectedProfile);if(input.checked&&!p.tools.includes(input.dataset.membership))p.tools.push(input.dataset.membership);if(!input.checked)p.tools=p.tools.filter(id=>id!==input.dataset.membership);groupDirty=true;$('#profile-save-state').textContent='有未保存的演示修改';$('#selected-count').textContent=p.tools.length;renderAccessPreview();renderStats();}
    if(input.id==='sim-tool')$('#sim-arguments').value=JSON.stringify(toolOf(input.value).example,null,2);
    if(input.id==='reg-project'){const endpoint=`https://${projects[input.value]}/mcp/`;$('#reg-endpoint').value=endpoint;$('#reg-resource').value=endpoint;}
  });
  document.addEventListener('submit',event=>{
    if(event.target.id==='register-form'){event.preventDefault();saveRegistration(event.target);}
    if(event.target.id==='profile-form'){event.preventDefault();saveNewProfile(event.target);}
    if(event.target.id==='simulation-form'){event.preventDefault();runSimulation(event.target);}
    if(event.target.id==='key-form'){event.preventDefault();saveKey(event.target);}
  });
  document.addEventListener('keydown',event=>{
    if(event.key==='/'&&!['INPUT','TEXTAREA','SELECT'].includes(document.activeElement.tagName)&&!$('#modal').open&&!$('#drawer').open){event.preventDefault();$('.search input')?.focus();}
    if(event.key==='Escape'){$('#sidebar').classList.remove('open');$('#mobile-shade').classList.remove('open');}
    if(event.target.matches('[role="tab"]')&&['ArrowLeft','ArrowRight','Home','End'].includes(event.key)){event.preventDefault();const index=tabs.findIndex(([id])=>id===activeTab);const next=event.key==='Home'?0:event.key==='End'?tabs.length-1:(index+(event.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;navigate(tabs[next][0]);$(`#tab-${tabs[next][0]}`).focus();}
  });
  $('#mobile-shade').addEventListener('click',()=>{$('#sidebar').classList.remove('open');$('#mobile-shade').classList.remove('open');});
  $('#modal').addEventListener('close',()=>{const secret=$('#new-demo-key');if(secret&&!$('#modal').open)secret.textContent='';});
  window.addEventListener('hashchange',()=>{const tab=location.hash.slice(1);if(tabs.some(([id])=>id===tab)){activeTab=tab;render();}});
  const initialHash=location.hash.slice(1);if(tabs.some(([id])=>id===initialHash))activeTab=initialHash;
  render();
})();

function validateExploration(value,documentIds) {
  const nonempty=text=>typeof text==='string'&&text.trim().length>0;
  const list=items=>Array.isArray(items)&&items.length>0&&items.every(nonempty);
  if(!value||value.schemaVersion!==1||!Array.isArray(value.groups)||!value.groups.length||!Array.isArray(value.topics)||!value.topics.length)throw new Error('Invalid exploration guide');
  const groups=new Set(),topics=new Set(),anchors=new Set(['explore','explore-search','explore-all','explore-count','explore-empty','explore-custom','explore-copy-status','explore-group-context','prompt-custom']);
  for(const group of value.groups){
    if(!/^[a-z][a-z0-9-]*$/.test(group.id)||groups.has(group.id)||anchors.has('explore-group-'+group.id)||!nonempty(group.title)||!nonempty(group.description))throw new Error('Invalid/duplicate exploration group');
    groups.add(group.id);anchors.add('explore-group-'+group.id);
  }
  for(const topic of value.topics){
    const anchor='explore-'+topic.id;
    if(!/^[a-z][a-z0-9-]*$/.test(topic.id)||topics.has(topic.id)||anchors.has(anchor)||!groups.has(topic.group)||!nonempty(topic.title)||!nonempty(topic.intro)||!list(topic.angles)||!list(topic.questions)||!nonempty(topic.research)||(topic.references!==undefined&&(!Array.isArray(topic.references)||topic.references.some(id=>!documentIds.has(id))))||!/^docs\/(?!.*(?:\.\.|\\))[^\0]+\.md$/.test(topic.suggestedSource))throw new Error('Invalid exploration topic or related document: '+topic.id);
    topics.add(topic.id);anchors.add(anchor);anchors.add('prompt-'+topic.id);
  }
  return anchors;
}

function buildPrompt(topic,group,related,guideSource) {
  return [
    '我想为当前项目探索「'+topic.title+'」这类 AI 规则。请先做调研与建议，本轮不修改规则，也不把候选建议视为已经启用。',
    '',
    '【方向与上下文】',
    group.title+'：'+group.description,
    topic.intro,
    '重点比较：'+topic.angles.join('；')+'。',
    '',
    '【先看当前项目】',
    '读取根 AGENTS.md，并按任务读取局部规则、相关标准和必要的依赖清单；不读取无关凭证或生产数据。',
    '探索指南：'+guideSource+'。若提示词来自旧版本页面，先核对最新指南与规则正文。',
    ...(related.length?['可先核对这些相关文档；关联仅表示可能有关，不代表主题已被完整约定：',...related.map(row=>'- '+row.source+'（v'+row.version+'；'+row.status+'）')]:['页面尚未关联现有文档；仍须在项目中检索相近约定，不要据此断言没有规则。']),
    '',
    '【资料与时效】',
    topic.research,
    '对于会变化的技术、工具或实践，按本次实际调研日期联网核验，优先官方文档、维护者说明和原始资料；给出来源链接、适用版本及资料时间。区分当前事实、个人偏好和你的推断。',
    '若无法联网，明确标记未核验项，不把记忆内容称作最新。稳定的表达或协作偏好先梳理取舍，不为追新而引入工具或升级现有项目。',
    '',
    '【请交付这些内容】',
    '1. 简述现有约定、可补充之处与潜在冲突；先判断应该补现有文档还是新建完整文档。',
    '2. 提出少量有实际区别的候选方案，说明收益、代价、适用场景、与现有规则的关系；可以建议维持现状，不需要把所有方向都写成规则。',
    '3. 为值得考虑的方案给出完整规则提纲和具体行为示例，包含触发条件、理念、行动、例外、验证方法；避免只有一句口号。',
    '4. 列出必须由我决定的取舍；已有明确偏好则沿用，只询问真正影响方案的缺失信息。',
    '',
    '【可用来讨论的问题】',
    ...topic.questions.map(question=>'- '+question),
    '',
    '【选定后如何落地】',
    '可讨论的归属位置：'+topic.suggestedSource+'；先检查是否应合并已有文档。',
    '等我选定方案或明确要求写入后，维护完整 Markdown、分类与启用/备用关系，在目录登记中复核所有相关探索主题；没有适用主题时记录具体原因。关联入口从同一登记生成，同步语义可视化和独立 HTML，按项目规则自动归档版本，运行 rules:check，并交付最新链接与相关锚点。'
  ].join('\n');
}

const customTopic={
  id:'custom',title:'尚未分类的新想法',intro:'我会在发送这段提示词时补充想改变的事情；若还没有具体想法，请先给出少量可探索方向。',
  angles:['希望改变的 AI 行为或开发结果','适用的项目、任务与人','判断约定是否有用的证据'],
  questions:['我希望 AI 在什么场景下改变现在的做法？','当前最想减少哪类反复沟通、实现偏差或维护成本？'],
  research:'先把我的描述映射为可能的规则主题，也允许创建新的主题；只有涉及会变化的事实时才调研相应资料。',
  suggestedSource:'docs/preferences/new-direction.md'
};
module.exports={validateExploration,buildPrompt,customTopic};

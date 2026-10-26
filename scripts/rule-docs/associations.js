function validateAssociations(catalog,inputs) {
  if(catalog.associationPolicy===undefined)return {enabled:false,documents:0,edges:0,excluded:0};
  if(catalog.associationPolicy!==1)throw new Error('Unknown document association policy');
  const guide=inputs.get(catalog.explorationDocument);
  if(!guide||guide.visual.kind!=='exploration')throw new Error('Association policy requires a registered exploration guide');
  const topics=new Set(guide.visual.exploration.topics.map(topic=>topic.id));
  for(const topic of guide.visual.exploration.topics)if(topic.references!==undefined)throw new Error('Topic references must derive from document associations, not a second list: '+topic.id);
  let edges=0,excluded=0;
  for(const doc of catalog.documents){
    const links=doc.associations;
    if(!links||!Array.isArray(links.topics))throw new Error('Document association review missing: '+doc.source);
    if(links.reviewedSourceHash!==inputs.get(doc.id).sourceHash)throw new Error('Document associations need review after content changed: '+doc.source);
    if(new Set(links.topics).size!==links.topics.length||links.topics.some(id=>!topics.has(id)))throw new Error('Unknown/duplicate associated exploration topic: '+doc.source);
    const reason=typeof links.notApplicableReason==='string'&&links.notApplicableReason.trim();
    if(!links.topics.length&&!reason)throw new Error('Document needs relevant topics or an explicit reason for no topic: '+doc.source);
    if(links.topics.length&&links.notApplicableReason!==undefined)throw new Error('Associated documents cannot also claim no applicable topic: '+doc.source);
    edges+=links.topics.length;if(!links.topics.length)excluded++;
  }
  return {enabled:true,documents:catalog.documents.length,edges,excluded};
}
module.exports={validateAssociations};

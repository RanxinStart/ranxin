const crypto=require('node:crypto');

// Classification belongs to the catalog, so another project can replace the
// outline without changing browser code or the presentation template.
function classify(catalog) {
  const nodes=new Map(),byDocument=new Map(),ordered=[];
  const explicit=catalog.categories!==undefined;
  if(explicit&&(!Array.isArray(catalog.categories)||!catalog.categories.length))throw new Error('Rule categories must be a non-empty outline');
  const roots=explicit?catalog.categories:[...new Set(catalog.documents.map(d=>d.category))].map(title=>({
    id:'category-'+crypto.createHash('sha1').update(title).digest('hex').slice(0,10),title,description:''
  }));
  function visit(items,parent=null,trail=[]) {
    return items.map(item=>{
      if(!item||!/^[a-z][a-z0-9-]*$/.test(item.id)||nodes.has(item.id)||typeof item.title!=='string'||!item.title.trim()||(item.description!==undefined&&typeof item.description!=='string')||(item.children!==undefined&&!Array.isArray(item.children)))throw new Error('Invalid or duplicate rule category: '+(item&&item.id));
      const node={id:item.id,title:item.title,description:item.description||'',parentId:parent&&parent.id,rootId:parent?parent.rootId:item.id,trail:[...trail,item.id],order:ordered.length};
      nodes.set(node.id,node);ordered.push(node);
      node.children=visit(item.children||[],node,node.trail);return node;
    });
  }
  const tree=visit(roots);
  for(const doc of catalog.documents){
    const node=explicit?nodes.get(doc.categoryId):ordered.find(n=>n.title===doc.category);
    if(!node)throw new Error('Document has no known rule category: '+doc.id+' ('+doc.categoryId+')');
    byDocument.set(doc.id,{categoryId:node.id,rootId:node.rootId,categoryIds:node.trail,categoryPath:node.trail.map(id=>nodes.get(id).title),categoryOrder:node.order});
  }
  return {tree,nodes,byDocument};
}
module.exports={classify};

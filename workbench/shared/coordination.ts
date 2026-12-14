export const states={todo:"待办",active:"进行中",blocked:"阻塞",review:"待验收",done:"已完成",cancelled:"已取消"}
export type State=keyof typeof states
export const moves:Record<State,State[]>={todo:["active","cancelled"],active:["blocked","review","cancelled"],blocked:["active","cancelled"],review:["done","active","cancelled"],done:["active"],cancelled:["todo"]}
export interface Draft {
 project:string
 goal:string
 owner:string
 acceptance:string
 paths:string
 evidence:string
 next:string
 reviewer:string
 state:State
}
export interface RecordDto extends Draft{
 id:string
 revision:number
 at:string
 baseline:string
 head:string
 branch:string
}
export function overlaps(row:RecordDto,rows:RecordDto[]){
 const active=(t:RecordDto)=>["active","review","blocked"].includes(t.state)
 if(!active(row))return []
 const entries=(item:RecordDto)=>item.paths.split("\n").filter(Boolean).map(path=>({path,key:(item.project+"/"+path).toLowerCase()}))
 const files=new Set(entries(row).map(e=>e.key))
 return rows.filter(other=>other.id!==row.id&&active(other)).flatMap(other=>{
 const hits=entries(other).filter(e=>files.has(e.key)).map(e=>e.path)
 return hits.length?[{other,hits}]:[]
 })
}
export function protectedText(text:string){
 return text.replace(/[^\n]*(?:bearer\s+|authorization\s*:|(?:secret|password|token|access[_-]?key|api[_-]?key|密码|口令|令牌)\s*[:=：]|-----BEGIN .*PRIVATE KEY|\bsk-[\w-]{12,}|gh[pousr]_[\w-]{12,}|[a-z]:[\\/]|\/Users\/|\/home\/|\.env\b)[^\n]*/gi,"[已隐藏]")
}

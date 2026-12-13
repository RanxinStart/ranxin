export interface Location { path: string; line: number }
export type Layer = "route"|"api"|"auth"|"database"|"mcp"|"network"|"import"|"call"|"foreign-key"|"page";
export type Confidence = "declared"|"inferred"|"unknown";
export interface InsightNode extends Location {
  id:string; project:string; label:string;
  kind:"host"|"gateway"|"entry"|"service"|"database"|"network"|"file"|"page"|"api"|"mcp"|"table"|"migration"|"handler";
  detail:string; fields?:string[];
}
export interface InsightEdge extends Location {
  from:string; to:string; layer:Layer; label:string; confidence:Confidence;
}
export interface Finding extends Location {
  project:string; severity:"error"|"warning"|"info"; confidence:Confidence;
  title:string; detail:string; fix:string; rule:string;
}
export interface InsightProject {
  dir:string; files:string[]; dependencies:{name:string;version:string;path:string}[];
  hotspots:(Location & {complexity:number;imports:number;dependents:number})[];
}
export interface Insights {
  nodes:InsightNode[]; edges:InsightEdge[]; findings:Finding[]; projects:InsightProject[];
  coverage:{scanned:number;skipped:number;cached:number;limits:string[];engine:string;generatedAt:string};
}
export interface InsightSource {path:string;start:number;lines:string[];total:number}

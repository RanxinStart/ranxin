export type RegistryState="active"|"paused"|"archived";
export interface Entry {
 dir:string;
 name:string;
 category:string;
 priority:number;
 state:RegistryState;
 description:string;
 domain:string;
 deployable:boolean;
 todos:string[];
}
export interface Registry {
 revision:string;
 entries:Entry[];
 candidates:string[];
}
export type Action="create"|"register"|"edit";

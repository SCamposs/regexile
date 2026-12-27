// Keep only navigation state on this origin. Character data remains in the host.
const prefix="regexile:workspace:";
export function recall<T>(profile:string,key:string,validate:(value:unknown)=>value is T):T|undefined {
  try {
    const value=JSON.parse(localStorage.getItem(prefix+profile+":"+key)??"null");
    if(validate(value)) return value;
  } catch { /* Storage can be unavailable in a restricted WebView. */ }
}

export function remember(profile:string,key:string,value:unknown) {
  try { localStorage.setItem(prefix+profile+":"+key,JSON.stringify(value)); } catch { /* Best effort. */ }
}

export function forget(profile:string) {
  try {
    for(const key of Object.keys(localStorage)) if(key.startsWith(prefix+profile+":")) localStorage.removeItem(key);
  } catch { /* Best effort. */ }
}

export type SetupTab="general"|"pob"|"mcp";
export type BuildDestination={tab:"overview"|"tree"|"gear"|"history"|"economy";slot?:string;node?:number};

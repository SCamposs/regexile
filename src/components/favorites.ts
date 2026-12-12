import { useSyncExternalStore } from "react";
const key = "regexile.favorites.1";
function current() {
  try { return localStorage.getItem(key) ?? ""; } catch { return ""; }
}
function subscribe(notify:()=>void) {
  window.addEventListener("storage",notify);
  window.addEventListener("favorites",notify);
  return ()=>{
    window.removeEventListener("storage",notify);
    window.removeEventListener("favorites",notify);
  };
}
export function useFavorites() {
  const value = useSyncExternalStore(subscribe,current,()=>"");
  return value.split(",").filter(Boolean);
}
export function toggleFavorite(id:string) {
  try {
    const set = new Set((localStorage.getItem(key) ?? "").split(",").filter(Boolean));
    if(set.has(id)) set.delete(id); else set.add(id);
    localStorage.setItem(key,[...set].join(","));
    window.dispatchEvent(new Event("favorites"));
    return true;
  } catch { return false; }
}

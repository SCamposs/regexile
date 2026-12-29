import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";

export function dataHome() {
  // Older Linux MCP configurations pass an explicit LOCALAPPDATA override.
  if(process.platform!=="linux" || process.env.LOCALAPPDATA) return process.env.LOCALAPPDATA;
  const xdg=process.env.XDG_DATA_HOME;
  return xdg && isAbsolute(xdg) ? xdg : join(homedir(),".local","share");
}

import { contextBridge, ipcRenderer } from "electron";
import type { Bridge } from "./shared";
const invoke: Bridge = (cmd) => {
  if (
    cmd?.op === "save" &&
    cmd.resume &&
    cmd.resume.bytes?.byteLength > 8000000
  )
    return Promise.reject(Error("Attachment too large"));
  return ipcRenderer.invoke("interview", cmd);
};
contextBridge.exposeInMainWorld("interview", invoke);

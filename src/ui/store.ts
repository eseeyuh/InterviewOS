import { create } from "zustand";
import type { Bridge, Command, State } from "../shared";
declare global {
  interface Window {
    interview: Bridge;
  }
}
export const useApp = create<{ data?: State; flash: string; pending: boolean }>(
  () => ({ flash: "", pending: false }),
);
let serial = 0;
export async function send(c: Command) {
  const tick = ++serial;
  if (c.op === "login") useApp.setState({ pending: true });
  try {
    const r = await window.interview(c);
    if (tick === serial || c.op !== "read")
      useApp.setState({
        data: r.state,
        ...(c.op === "read" ? {} : { flash: r.error || r.message || "" }),
      });
    return r.error ? undefined : r;
  } catch {
    useApp.setState({ flash: "Failed to contact the desktop service." });
  } finally {
    if (c.op === "login") useApp.setState({ pending: false });
  }
}
export const useData = () => useApp((s) => s.data!);
export function lookup(id?: string) {
  return useApp.getState().data?.items.find((x) => x.id === id);
}

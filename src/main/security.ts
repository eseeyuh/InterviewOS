import { randomUUID } from "node:crypto";
import {
  writeFileSync,
  renameSync,
  unlinkSync,
  existsSync,
  readFileSync,
} from "node:fs";
import { isAbsolute } from "node:path";
export function trusted(
  sender: unknown,
  expected: unknown,
  frame: unknown,
  main: unknown,
  location: string,
  html: string,
) {
  return (
    !!frame &&
    sender === expected &&
    frame === main &&
    location.split("#")[0] === html
  );
}
export function requireStore(available: boolean, backend: string) {
  if (!available || ["basic_text", "unknown"].includes(backend))
    throw Error("Unlock the OS credential store first.");
}
export function installId(file: string) {
  if (!existsSync(file))
    writeFileSync(file, "urn:uuid:" + randomUUID(), {
      flag: "wx",
      mode: 0o600,
    });
  const id = readFileSync(file, "utf8");
  if (!/^urn:uuid:[a-f0-9-]{36}$/.test(id))
    throw Error("Invalid installation identity.");
  return id;
}
export function replaceVault(file: string, bytes: Buffer) {
  const temp = file + "." + randomUUID() + ".tmp";
  writeFileSync(temp, bytes, { flag: "wx", mode: 0o600 });
  try {
    renameSync(temp, file);
  } catch (e) {
    unlinkSync(temp);
    throw e;
  }
}
export function exportRecord(file: string, record: unknown) {
  if (
    !isAbsolute(file) ||
    !file.toLowerCase().endsWith(".json") ||
    /^(?:\\\\|\/\/)|[:\x00-\x1f]/.test(file.replace(/^[a-z]:/i, ""))
  )
    throw Error("Choose a new local JSON file.");
  writeFileSync(file, JSON.stringify(record, null, 2), {
    mode: 0o600,
    flag: "wx",
  });
}
export function userError(e: unknown) {
  if (e instanceof Error && "code" in e && e.code === "EEXIST")
    return "Choose a new filename. Existing files are protected.";
  if (
    e instanceof Error &&
    e.name === "Error" &&
    /^(Cannot extract résumé text\. Use a readable PDF, DOCX or UTF-8 TXT\.|Cannot read this posting\. Check the public URL or paste the job description manually\.|Cannot unlock credential store\.|Unlock the OS credential store first\.|Choose a new local JSON file\.|Sign-in declined\. No code exchanged\.|Sign-in cancelled or timed out\.|Different ChatGPT account returned\.|Connect an eligible ChatGPT account in Settings\.|Add a company, job title, posting URL or description\.|Could not verify OpenAI identity\. Check your connection and try again\.|Grant expired or revoked\. Reconnect in Settings\.)$/.test(
      e.message,
    )
  )
    return e.message;
  return "Operation failed. Check your connection, file and account access.";
}

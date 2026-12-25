import { fromBuffer } from "yauzl";
import { Parser } from "htmlparser2";
// Inspect metadata first. No extraction to disk, relationships or embedded objects.
export function word(bytes: Uint8Array) {
  return new Promise<string>((resolve, reject) => {
    fromBuffer(
      Buffer.from(bytes),
      { lazyEntries: true, strictFileNames: true, validateEntrySizes: true },
      (error, zip) => {
        if (error || !zip || zip.entryCount > 512)
          return reject(Error("Invalid archive"));
        let size = 0,
          result = "";
        const fail = () => {
          zip.close();
          reject(Error("Invalid document"));
        };
        zip.on("error", fail);
        zip.on("end", () => (result.trim() ? resolve(result) : fail()));
        zip.on("entry", (entry) => {
          size += entry.uncompressedSize;
          if (
            size > 32000000 ||
            entry.isEncrypted() ||
            entry.uncompressedSize >
              Math.max(512000, entry.compressedSize * 150) ||
            /vbaProject\.bin$/i.test(entry.fileName)
          )
            return fail();
          if (entry.fileName !== "word/document.xml") return zip.readEntry();
          if (result || entry.uncompressedSize > 4000000) return fail();
          zip.openReadStream(entry, (err, stream) => {
            if (err || !stream) return fail();
            const chunks: Buffer[] = [];
            let total = 0;
            stream.on("error", fail);
            stream.on("data", (chunk) => {
              if ((total += chunk.length) > 4000000) {
                stream.destroy();
                return fail();
              }
              chunks.push(chunk);
            });
            stream.on("end", () => {
              try {
                const xml = new TextDecoder("utf8", { fatal: true }).decode(
                  Buffer.concat(chunks),
                );
                if (
                  /<!DOCTYPE|<!ENTITY/i.test(xml) ||
                  !xml.includes("</w:document>")
                )
                  return fail();
                let inText = false,
                  depth = 0;
                new Parser(
                  {
                    onopentag(tag) {
                      if (++depth > 100) throw Error();
                      inText = tag === "w:t";
                    },
                    ontext(text) {
                      if (inText && result.length < 30000) result += text;
                    },
                    onclosetag(tag) {
                      depth--;
                      inText = false;
                      if (tag === "w:p" && result.length < 30000)
                        result += "\n";
                    },
                  },
                  { xmlMode: true },
                ).end(xml);
                zip.readEntry();
              } catch {
                fail();
              }
            });
          });
        });
        zip.readEntry();
      },
    );
  });
}
export async function pdfText(bytes: Uint8Array) {
  const pdf = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = pdf.getDocument({
    data: bytes,
    useSystemFonts: false,
    disableFontFace: true,
    useWasm: false,
    stopAtErrors: true,
    disableAutoFetch: true,
    disableStream: true,
  });
  let body = "";
  try {
    const doc = await task.promise;
    for (
      let i = 1;
      i <= Math.min(20, doc.numPages) && body.length < 30000;
      i++
    ) {
      const page = await doc.getPage(i);
      for await (const part of page.streamTextContent() as unknown as AsyncIterable<{
        items: { str?: string }[];
      }>) {
        for (const item of part.items) if (item.str) body += item.str + " ";
        if (body.length >= 30000) break;
      }
      page.cleanup();
      body += "\n";
    }
    return body.slice(0, 30000);
  } finally {
    await task.destroy();
  }
}

import { parentPort, workerData } from "node:worker_threads";
import { word, pdfText } from "./documents";
globalThis.fetch = async () => {
  throw Error("Document network access disabled");
};
const { pdf, bytes } = workerData;
void (pdf ? pdfText : word)(bytes).then(
  (text) => parentPort?.postMessage(text.slice(0, 30000)),
  () => parentPort?.postMessage(""),
);

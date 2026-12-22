import { get } from "node:http";
import { WORKBENCH_APP_PORTS } from "../../../../shared/ports.ts";
import { AppError } from "../../error.ts";

export type Endpoint = { id: string; label: string; url: string; requireOk?: boolean };
export type Probe = Endpoint & { ok: boolean; status: number | null };
export function localUrl(input: unknown, workbenchPort?: number) {
  const invalid = () =>
    new AppError(400, "健康地址仅支持 http://127.0.0.1:端口/路径，不允许凭证、查询或片段");
  if (
    typeof input !== "string" ||
    input.length > 1024 ||
    !/^http:\/\/(?:127\.0\.0\.1|localhost):[0-9]{1,5}(?:\/[\w./~%+-]*)?$/i.test(input)
  )
    throw invalid();
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw invalid();
  }
  if (
    !url.port ||
    Number(url.port) < 1024 ||
    Number(url.port) === workbenchPort ||
    WORKBENCH_APP_PORTS.includes(Number(url.port))
  )
    throw invalid();
  url.hostname = "127.0.0.1";
  return url;
}
// No redirects, proxy, cookies or response logging. Bound time and JSON size.
export async function probe(endpoint: Endpoint, workbenchPort?: number): Promise<Probe> {
  let url: URL;
  try {
    url = localUrl(endpoint.url, workbenchPort);
  } catch {
    // A previously registered port may now serve this workbench. Never probe
    // our own /api/services recursively, or break unrelated service rows.
    return { ...endpoint, url: "", status: null, ok: false };
  }
  return new Promise((resolve) => {
    let done = false;
    const finish = (status: number | null, ok = false) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve({ ...endpoint, status, ok });
      req.destroy();
    };
    const timer = setTimeout(() => finish(null), 2000);
    const req = get(
      url,
      { agent: false, headers: { accept: endpoint.requireOk ? "application/json" : "*/*" } },
      (res) => {
        const status = res.statusCode ?? null;
        if (status !== 200 || !endpoint.requireOk) {
          finish(status, status === 200);
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > 65536) {
            finish(status);
            return;
          }
          chunks.push(chunk);
        });
        res.once("error", () => finish(status));
        res.once("end", () => {
          try {
            finish(status, JSON.parse(Buffer.concat(chunks).toString("utf8"))?.status === "ok");
          } catch {
            finish(status);
          }
        });
      },
    );
    req.once("error", () => finish(null));
  });
}

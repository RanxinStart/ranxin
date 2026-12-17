// The trusted module runs as a separate, non-elevated process, not a sandbox.
import { lstatSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const [, , rawPort, dir, entry, ready] = process.argv;
const port = Number(rawPort);
const hostname = "127.0.0.1";
const host = `${hostname}:${port}`;
const origin = `http://${host}`;
if (!Number.isInteger(port) || port < 1024 || port > 65535 || !/^index\.(ts|js)$/.test(entry))
  process.exit(1);

let server;
function stop() {
  server?.stop(true);
  process.exit(0);
}
process.stdin.on("data", stop);
process.stdin.once("end", stop);
process.stdin.once("error", stop);
process.once("SIGTERM", stop);
process.once("SIGINT", stop);

try {
  const file = join(dir, entry);
  const stat = lstatSync(file);
  if (realpathSync.native(dir) !== dir || !stat.isFile() || stat.nlink !== 1) process.exit(1);
  process.chdir(dir);
  process.env.HOST = hostname;
  process.env.PORT = rawPort;
  const app = (await import(pathToFileURL(file).href)).default;
  if (typeof app?.fetch !== "function") process.exit(1);
  server = Bun.serve({
    hostname,
    port,
    development: false,
    fetch(req) {
      const source = req.headers.get("origin");
      const site = req.headers.get("sec-fetch-site");
      // Allow opening the service UI from the workbench but not embedding it or calling its API.
      const navigation =
        req.method === "GET" &&
        req.headers.get("sec-fetch-mode") === "navigate" &&
        req.headers.get("sec-fetch-dest") === "document";
      if (
        req.headers.get("host") !== host ||
        (source !== null && source !== origin) ||
        ((site === "cross-site" || site === "same-site") && !navigation)
      )
        return new Response("Forbidden", { status: 403 });
      return app.fetch(req);
    },
    error() {
      return new Response("Service error", { status: 500 });
    },
  });
  if (server.hostname !== hostname || server.port !== port) process.exit(1);
  process.stdout.write(`\n${ready}\n`);
} catch {
  process.exit(1);
}

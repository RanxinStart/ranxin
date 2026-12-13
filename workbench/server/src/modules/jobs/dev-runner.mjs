// Run the trusted frontend's Vite API directly. The parent owns the input pipe.
// EOF also closes the service if the workbench itself exits unexpectedly.
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const root = process.cwd();
const host = "127.0.0.1";
const port = Number(process.argv[2]);
if (!Number.isInteger(port) || port < 4531 || port > 4536) process.exit(1);
let stopping = false;
let server;
async function stop() {
  if (stopping) return;
  stopping = true;
  // A plugin may hang during initialization. Only this dedicated runner can exit.
  setTimeout(() => process.exit(1), 10000).unref();
  if (!server) return;
  try {
    await server.close();
    process.exit(0);
  } catch {
    process.exit(1);
  }
}
process.stdin.on("data", stop);
process.stdin.once("end", stop);
process.stdin.once("error", stop);
process.once("SIGTERM", stop);
process.once("SIGINT", stop);
try {
  const { createServer } = await import(
    pathToFileURL(join(root, "node_modules/vite/dist/node/index.js")).href
  );
  server = await createServer({
    root,
    configFile: join(root, "vite.config.ts"),
    envFile: false,
    envDir: false,
    logLevel: "silent",
    server: {
      host,
      port,
      strictPort: true,
      open: false,
      cors: false,
      fs: { strict: true, allow: [root] },
    },
    plugins: [
      {
        name: "ranxin-local-preview",
        enforce: "post",
        configResolved(config) {
          // Some checked-in configs proxy to production. Never inherit those here.
          config.server.proxy = undefined;
          if (
            config.server.host !== host ||
            config.server.port !== port ||
            config.server.strictPort !== true ||
            config.server.https ||
            config.server.open
          )
            throw Error("unsafe preview config");
        },
      },
    ],
  });
  if (stopping) {
    await server.close();
    process.exit(0);
  }
  await server.listen();
  const address = server.httpServer?.address();
  if (!address || address.address !== host || address.port !== port || server.config.server.proxy)
    throw Error("unexpected listener");
  process.stdout.write("RANXIN_READY\n");
} catch {
  await server?.close().catch(() => {});
  process.exit(1);
}

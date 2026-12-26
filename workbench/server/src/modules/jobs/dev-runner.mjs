// Run the trusted frontend's Vite API directly. The parent owns the input pipe.
// EOF also closes the service if the workbench itself exits unexpectedly.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { connect } from "node:net";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const root = process.cwd();
const host = "127.0.0.1";
const port = Number(process.argv[2]);
if (!Number.isInteger(port) || port < 1024 || port > 65535) process.exit(1);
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
if (process.argv[3] === "python") {
  const venv = join(
    root,
    ".venv",
    process.platform === "win32" ? "Scripts/python.exe" : "bin/python",
  );
  const child = spawn(existsSync(venv) ? venv : "python", ["-u", process.argv[4]], {
    cwd: root,
    stdio: "ignore",
    windowsHide: true,
    env: { ...process.env, HOST: host, PORT: String(port), ENVIRONMENT: "development" },
  });
  child.once("error", () => process.exit(1));
  child.once("exit", () => process.exit(stopping ? 0 : 1));
  server = {
    close: () =>
      new Promise((resolve) => {
        child.once("exit", resolve);
        if (process.platform === "win32")
          spawn(
            join(process.env.SystemRoot, "System32", "taskkill.exe"),
            ["/T", "/F", "/PID", String(child.pid)],
            { windowsHide: true, stdio: "ignore" },
          ).on("error", () => child.kill());
        else child.kill();
      }),
  };
  const timer = setInterval(() => {
    const socket = connect(port, host);
    socket.once("error", () => socket.destroy());
    socket.once("connect", () => {
      socket.destroy();
      clearInterval(timer);
      process.stdout.write("RANXIN_READY\n");
    });
  }, 400);
} else
  try {
    const viteEntry = createRequire(join(root, "package.json")).resolve("vite");
    const { createServer } = await import(pathToFileURL(viteEntry).href);
    server = await createServer({
      root,
      configFile: existsSync(join(root, "vite.config.ts"))
        ? join(root, "vite.config.ts")
        : undefined,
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

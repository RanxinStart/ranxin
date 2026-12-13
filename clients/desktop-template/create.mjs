import { spawnSync } from "node:child_process";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, sep } from "node:path";
import { fileURLToPath } from "node:url";

const template = realpathSync(fileURLToPath(new URL(".", import.meta.url)));
const clients = dirname(template);
// Deliberately do not copy from the working tree recursively. Only template inputs belong in a new app.
const inputs = [
  ".gitattributes",
  ".gitignore",
  "biome.json",
  "bun.lock",
  "bunfig.toml",
  "env.d.ts",
  "index.html",
  "package.json",
  "tsconfig.app.json",
  "tsconfig.base.json",
  "tsconfig.json",
  "tsconfig.tools.json",
  "vite.config.ts",
  "src/main.ts",
  "src/api.ts",
  "src/AppRoot.vue",
  "src/style.css",
  "src/router.ts",
  "src/types/runtime.ts",
  "src/composables/useAppearance.ts",
  "src/views/RuntimeView.vue",
  "src/views/SettingsView.vue",
  "src-tauri/build.rs",
  "src-tauri/Cargo.toml",
  "src-tauri/Cargo.lock",
  "src-tauri/tauri.conf.json",
  "src-tauri/src/main.rs",
  "src-tauri/src/runtime.rs",
  "src-tauri/capabilities/main.json",
  "src-tauri/icons/icon.png",
  "src-tauri/icons/icon.ico",
  "tests/runtime.test.ts",
];

function choosePort(base, requested) {
  const used = new Set([1420, 1430]);
  for (const child of readdirSync(base, { withFileTypes: true })) {
    if (!child.isDirectory() || child.name.startsWith(".")) continue;
    const path = join(base, child.name, "src-tauri", "tauri.conf.json");
    if (!existsSync(path) || !realpathSync(path).startsWith(base + sep)) continue;
    try {
      used.add(Number(new URL(JSON.parse(readFileSync(path, "utf8")).build.devUrl).port));
    } catch {
      // Not all sibling apps use a JSON devUrl. Vite still requires a free port on startup.
    }
  }
  if (requested !== undefined) {
    if (
      !/^\d{4,5}$/.test(requested) ||
      Number(requested) < 1024 ||
      Number(requested) > 65535 ||
      used.has(Number(requested))
    ) {
      throw new Error("开发端口必须为未登记的 1024–65535 整数");
    }
    return Number(requested);
  }
  for (let port = 1431; port <= 65535; port++) if (!used.has(port)) return port;
  throw new Error("没有可用的开发端口");
}

function render(file, slug, title, port) {
  const path = join(template, file);
  if (!lstatSync(path).isFile() || !realpathSync(path).startsWith(template + sep))
    throw new Error("模板源文件不可用");
  const bytes = readFileSync(path);
  if (file === "src-tauri/tauri.conf.json") {
    // Keep the source formatting and only substitute the four identity fields.
    const values = {
      productName: title,
      title,
      identifier: `cc.ranxin.${slug}`,
      devUrl: `http://127.0.0.1:${port}`,
    };
    const config = bytes
      .toString()
      .replace(
        /"(productName|title|identifier|devUrl)":\s*"[^"]*"/g,
        (_, key) => `"${key}": ${JSON.stringify(values[key])}`,
      );
    const rendered = JSON.parse(config);
    if (
      rendered.productName !== title ||
      rendered.app.windows[0].title !== title ||
      rendered.identifier !== values.identifier ||
      rendered.build.devUrl !== values.devUrl
    )
      throw new Error("模板身份配置不完整");
    return config;
  }
  if (["package.json", "bun.lock", "src-tauri/Cargo.toml", "src-tauri/Cargo.lock"].includes(file)) {
    const contents = bytes.toString();
    if (!contents.includes('"desktop-template"')) throw new Error(`模板标识缺失，检查 ${file}`);
    if (file.endsWith("Cargo.lock") && contents.includes(`name = "${slug}"`))
      throw new Error("项目名与已有 Rust 依赖重名");
    return contents.replace('"desktop-template"', `"${slug}"`);
  }
  return bytes;
}

export function createClient(slug, title = slug, requested, base = clients) {
  if (
    !slug ||
    !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(slug) ||
    slug.length > 48 ||
    /^(con|prn|aux|nul|com\d|lpt\d|build|deps|examples|incremental|desktop-template|target|dist)$/i.test(
      slug,
    )
  ) {
    throw new Error("项目名请用小写字母开头的短横线名称，最长 48 位，不能使用保留名称");
  }
  if (!/^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,59}$/u.test(title) || /[ .]$/.test(title))
    throw new Error(
      "显示名须为 1–60 个字母、汉字、数字、空格、点、下划线或短横线，结尾不能有空格或点",
    );
  const parent = realpathSync(base);
  const destination = join(parent, slug);
  if (existsSync(destination)) throw new Error("目标目录已存在，原内容不变");
  const port = choosePort(parent, requested);
  const files = inputs.map((file) => [file, render(file, slug, title, port)]);
  // Exclusive creation prevents a parallel call from replacing an existing client.
  mkdirSync(destination);
  for (const [file, bytes] of files) {
    const out = join(destination, file);
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, bytes, { flag: "wx" });
  }
  return { destination, port };
}

if (import.meta.main) {
  try {
    const args = process.argv.slice(2);
    if (args.length === 0 || args.length > 3)
      throw new Error("用法 bun clients/desktop-template/create.mjs <项目名> [显示名] [开发端口]");
    const { destination, port } = createClient(args[0], args[1], args[2]);
    console.log("已创建", destination, "· 开发端口", port);
    const dir = `clients/${args[0]}`;
    const name = args[1] ?? args[0];
    const registry = join(dirname(clients), "scripts", "workspace.ts");
    const registration = spawnSync(process.execPath, [registry, "register", dir, name], {
      cwd: dirname(clients),
      stdio: "inherit",
      shell: false,
    });
    if (registration.status !== 0) {
      throw new Error(`已保留客户端，请在根目录重试 bun run project:register ${dir} "${name}"`);
    }
    console.log("进入新目录后执行 bun install --frozen-lockfile 和 bun run desktop:dev");
  } catch (error) {
    console.error(error instanceof Error ? error.message : "创建客户端失败");
    process.exitCode = 1;
  }
}

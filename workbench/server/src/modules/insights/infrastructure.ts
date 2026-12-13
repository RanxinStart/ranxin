import { legacyPath } from "../../../../../scripts/layout.mjs";
import type { InsightNode } from "../../../../shared/insights.ts";
import type { Source } from "./files.ts";
import { type Graph, object, runtime } from "./graph.ts";

type Role = "gateway" | "entry" | "database" | "web" | "server" | "mcp";
interface Unit {
  project: string;
  id: string;
  service: string;
  role: Role;
}
const names = (o: unknown) => (Array.isArray(o) ? o.map(String) : Object.keys(object(o)));

function compose(graph: Graph, file: Source, units: Unit[]) {
  const root = file.project === ".";
  const project = root ? graph.directory("nginx-gateway") : file.project;
  let config: Record<string, unknown>;
  try {
    config = file.remember("compose", () => object(runtime.YAML.parse(file.text)));
  } catch {
    graph.issue(
      project,
      file.at(),
      "docker-standard",
      "Compose 无法解析",
      "静态配置未纳入拓扑",
      "检查 YAML 语法及展开形式",
      "warning",
      "unknown",
    );
    return;
  }
  const nets = object(config.networks);
  const shared = Object.keys(nets).filter(
    (key) => (object(nets[key]).name ?? key) === "ranxin-network",
  );
  if (!root && !shared.some((key) => object(nets[key]).external === true)) {
    graph.issue(
      project,
      file.find("networks:"),
      "docker-standard",
      "未声明外部共享网络",
      "未识别到 external: true",
      "核对 ranxin-network 的名称和引用",
      "error",
    );
  }
  const services = object(config.services);
  for (const [service, value] of Object.entries(services)) {
    const data = object(value);
    const container = String(data.container_name ?? "");
    const loc = file.find(container || service);
    if (!/^[\w.-]+$/.test(container)) {
      graph.issue(
        project,
        loc,
        "docker-standard",
        "未识别唯一容器名",
        service,
        "使用稳定唯一的 container_name 或网络别名",
      );
      continue;
    }
    const role: Role = root
      ? "gateway"
      : container.endsWith("-entry")
        ? "entry"
        : container.includes("postgres")
          ? "database"
          : container.includes("mcp")
            ? "mcp"
            : container.endsWith("web")
              ? "web"
              : "server";
    const kind: InsightNode["kind"] =
      role === "web" || role === "server" || role === "mcp" ? "service" : role;
    const id = graph.node(
      `${project}:${container}`,
      kind,
      container,
      project,
      loc,
      `Compose · ${service}`,
    );
    if (units.some((u) => u.id.endsWith(`:${container}`))) {
      graph.issue(
        project,
        loc,
        "docker-standard",
        "容器名重复",
        container,
        "为共享网络服务分配唯一名称",
        "error",
        "declared",
      );
    }
    units.push({ id, service, project, role });
    const attached = names(data.networks ?? ["default"]);
    if (shared.some((net) => attached.includes(net))) {
      const network = graph.node(
        "network:ranxin-network",
        "network",
        "ranxin-network",
        graph.directory("nginx-gateway"),
        file.find("ranxin-network"),
        "Compose 共享网络",
      );
      graph.edge(id, network, "network", "加入网络", loc);
    } else if (!root)
      graph.issue(
        project,
        loc,
        "docker-standard",
        "服务未加入共享网络",
        service,
        "核对服务的 networks 配置",
      );
    if (root) continue;
    if (names(data.ports).length)
      graph.issue(
        project,
        loc,
        "docker-standard",
        "业务容器发布了主机端口",
        container,
        "检查端口映射是否符合入口层约定",
      );
    if (role !== "database" && names(data.expose).some((p) => p !== "80" && p !== "80/tcp")) {
      graph.issue(
        project,
        loc,
        "docker-standard",
        "内部暴露端口不是 80",
        container,
        "核对 HTTP 端口及协议",
      );
    }
    for (const dependency of names(data.depends_on)) {
      if (!Object.hasOwn(services, dependency)) {
        graph.issue(
          project,
          loc,
          "docker-standard",
          "依赖未在本项目声明",
          `${service} → ${dependency}`,
          "跨项目依赖使用就绪探测与有界重试，合并配置需核对最终清单",
        );
        continue;
      }
      const target = object(services[dependency]);
      const healthy = object(object(data.depends_on)[dependency]).condition === "service_healthy";
      if (
        healthy &&
        (!target.healthcheck ||
          object(target.healthcheck).disable === true ||
          names(object(target.healthcheck).test)[0] === "NONE")
      )
        graph.issue(
          project,
          loc,
          "docker-standard",
          "健康依赖未找到有效检查定义",
          `${service} → ${dependency}`,
          "确认镜像自带 HEALTHCHECK 或定义 healthcheck",
        );
      if (!healthy && /postgres|redis|mysql/i.test(dependency + String(target.image))) {
        graph.issue(
          project,
          loc,
          "docker-standard",
          "状态依赖未等待健康",
          `${service} → ${dependency}`,
          "增加健康检查和 service_healthy",
          "warning",
          "declared",
        );
      }
    }
  }
}

function nginx(graph: Graph, file: Source, units: Unit[]) {
  const gateway = legacyPath(file.project) === "nginx-gateway";
  const source = units.find(
    (u) => u.project === file.project && u.role === (gateway ? "gateway" : "entry"),
  );
  if (!source) return;
  const conf = file.text.replace(/#[^\n]*/g, (m) => " ".repeat(m.length));
  const domain = conf.match(/\bserver_name\s+([\w.\s-]+);/)?.[1]?.trim();
  const vars = new Map<string, string>();
  let location = "/";
  for (const m of conf.matchAll(
    /\blocation\s+(?:[=~*^]+\s+)?([^\s{]+)|\bset\s+(\$\w+)\s+http:\/\/([\w.-]+)|\bproxy_pass\s+(\$\w+|http:\/\/[\w.-]+)/g,
  )) {
    const loc = file.at(m.index);
    if (m[1]) {
      location = m[1];
      if (gateway && /^\/(?:api|mcp|ws)(?:\/|$)/.test(location)) {
        graph.issue(
          file.project,
          loc,
          "architecture",
          "网关出现业务路径",
          location,
          "移至项目 Entry",
          "error",
          "declared",
        );
      }
      continue;
    }
    if (m[2] && m[3]) {
      vars.set(m[2], m[3]);
      continue;
    }
    const token = m[4] ?? "";
    const host = vars.get(token) ?? token.replace(/^http:\/\//, "");
    const target =
      units.find((u) => u.id.endsWith(`:${host}`)) ??
      units.find((u) => u.project === file.project && u.service === host);
    if (!target) {
      graph.issue(
        file.project,
        loc,
        "architecture",
        "代理目标未解析",
        host,
        "核对服务别名及动态配置",
        "info",
        "unknown",
      );
      continue;
    }
    if (
      gateway ? target.role !== "entry" : target.project !== file.project || target.role === "entry"
    ) {
      graph.issue(
        file.project,
        loc,
        "architecture",
        "代理目标跨越分层边界",
        host,
        "Gateway 指向项目入口，Entry 只代理本项目服务",
        "error",
        "declared",
      );
    }
    graph.edge(
      source.id,
      target.id,
      target.role === "mcp" ? "mcp" : "route",
      gateway ? (domain ?? "域名路由") : location,
      loc,
    );
    if (!gateway && /^(\/api|\/ws)(\/|$)/.test(location) && target.role === "web") {
      graph.issue(
        file.project,
        loc,
        "architecture",
        "业务请求指向 Web 容器",
        location,
        "确认静态资源与 API 路由边界",
      );
    }
  }
}

export function infrastructure(graph: Graph) {
  const units: Unit[] = [];
  for (const file of graph.files.values()) {
    if (/^(?:ranxin-[\w-]+\/)?docker-compose\.ya?ml$/.test(legacyPath(file.path)))
      compose(graph, file, units);
  }
  const contract = graph.files.get("docs/standards/architecture.md");
  if (contract) {
    const loc = contract.find("Host Nginx");
    const host = graph.node(
      "host",
      "host",
      "Host Nginx",
      graph.directory("nginx-gateway"),
      loc,
      "架构约定 · TLS 终结",
    );
    graph.edge(
      host,
      units.find((u) => u.role === "gateway")?.id,
      "route",
      "域名转发 · 架构约定",
      loc,
    );
  }
  for (const file of graph.files.values()) {
    if (/^(?:nginx-gateway\/conf\.d|ranxin-[\w-]+\/nginx)\/.*\.conf$/.test(legacyPath(file.path)))
      nginx(graph, file, units);
    if (!file.path.endsWith("/src/config.rs")) continue;
    const role = file.path.includes("/mcp-") ? "mcp" : "server";
    const unit = units.find((u) => u.project === file.project && u.role === role);
    if (!unit) continue;
    const code = file.text.replace(/^\s*\/\/[^\n]*/gm, (m) => " ".repeat(m.length));
    for (const m of code.matchAll(/http:\/\/([\w.-]+):80\b/g)) {
      const host = m[1];
      const dest =
        units.find((u) => u.id.endsWith(`:${host}`)) ??
        units.find((u) => u.project === file.project && u.service === host);
      if (!dest || dest === unit) continue;
      const auth = legacyPath(dest.project) === "ranxin-control" && dest.role === "server";
      graph.edge(
        unit.id,
        dest.id,
        auth ? "auth" : "api",
        auth ? "统一认证" : "内部 API",
        file.at(m.index),
        "inferred",
      );
      if (host === "server")
        graph.issue(
          file.project,
          file.at(m.index),
          "docker-standard",
          "共享网络中出现裸服务名",
          "server 默认值可能被运行配置覆盖",
          "确认使用唯一容器名",
        );
    }
    const database = code.match(/\b(?:DATABASE_URL|postgres_host)\b/);
    if (database) {
      graph.edge(
        unit.id,
        units.find((u) => u.role === "database")?.id,
        "database",
        "数据库连接配置",
        file.at(database.index),
        "inferred",
      );
    }
    if (role === "server" && legacyPath(file.project) !== "ranxin-control") {
      const control = code.match(/"CONTROL_URL"[^;]{0,130}?"(https?:\/\/[^"\n]+)"/);
      if (control && control[1] !== "http://ranxin-control-server:80")
        graph.issue(
          file.project,
          file.at(control.index),
          "auth",
          "统一认证默认地址与规范不一致",
          "仅核对代码默认值，未读取运行环境",
          "核对唯一容器名、HTTP 协议及内部端口",
        );
      if (/\bCONTROL_URL\b/.test(code) && !/"JWT_SECRET"/.test(code))
        graph.issue(
          file.project,
          file.find("CONTROL_URL"),
          "auth",
          "未识别共享签名配置",
          "检查范围限于服务配置模块",
          "确认此服务的鉴权方案与共享配置来源",
          "info",
          "unknown",
        );
    }
    if (
      role === "server" &&
      legacyPath(file.project) !== "ranxin-control" &&
      !/\bCONTROL_URL\b/.test(code)
    ) {
      graph.issue(
        file.project,
        file.at(),
        "auth",
        "未识别统一认证地址",
        "配置可能由其他模块加载",
        "确认登录代理与 CONTROL_URL 来源",
        "info",
        "unknown",
      );
    }
  }
  for (const unit of units.filter((u) => u.role === "entry")) {
    const loc = graph.nodes.get(unit.id);
    if (!loc) continue;
    if (!graph.edges.some((e) => e.to === unit.id && e.layer === "route")) {
      graph.issue(
        unit.project,
        { path: loc.path, line: loc.line },
        "architecture",
        "未匹配静态网关路由",
        loc.label,
        "检查是否采用动态路由或暂未发布",
        "info",
        "unknown",
      );
    }
  }
}

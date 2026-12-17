import { lstatSync, readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import type { ServiceEnvironment } from "../../../../shared/external-service-panel.ts";

const profiles = [
  { id: "local", label: "本机", file: "backend.env" },
  { id: "uat", label: "UAT 配置", file: "backend.env.uat" },
  { id: "server", label: "服务器配置", file: "backend.env.server" },
] as const;
const hosts = [
  ["后端监听", "HOST", "PORT"],
  ["数据库", "DB_HOST", "DB_PORT"],
] as const;
const endpoints = [
  ["ESB", "APEX_ESB_URL"],
  ["附件服务", "APEX_LiveBOS_MEDIA_URL"],
  ["公共能力", "CENTRAL_REFERENCE_BASE_URL"],
  ["集中见证", "CENTRALIZED_WA_BASE_URL"],
  ["身份证识别", "CICC_ICR_ID_CARD_URL"],
  ["短信服务", "SCZQ_SMS_URL"],
  ["CRM", "SCZQ_CRM_LIVEBOS_URL"],
] as const;
const brokers = [
  ["A2 / TBAS", "APEX_TBAS_ADDRESSES"],
  ["CIF / TBAS", "APEX_CIF_TBAS_ADDRESSES"],
  ["信用 / TBAS", "APEX_CREDIT_TBAS_ADDRESSES"],
] as const;
const allowed = new Set<string>([
  "ENVIRONMENT",
  "APEX_MOCK_ONLY",
  ...hosts.flatMap(([, host, port]) => [host, port]),
  ...endpoints.map(([, key]) => key),
  ...brokers.map(([, key]) => key),
]);

function webOrigin(value: string) {
  try {
    const url = new URL(value);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return "";
    // 不输出查询、片段和路径（可能包含凭证）。此处从不访问这些地址。
    return url.origin;
  } catch {
    return "";
  }
}
function authority(value: string) {
  if (!/^(?:[a-z\d][a-z\d.-]{0,126}|\[[a-f\d:]+\]):\d{1,5}$/i.test(value)) return "";
  const port = Number(value.slice(value.lastIndexOf(":") + 1));
  return port > 0 && port <= 65535 ? value : "";
}

export function readAddressFields(
  source: string,
): Pick<ServiceEnvironment, "mode" | "mock" | "addresses"> {
  const values = new Map<string, string>();
  for (const line of source.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const key = /^\s*(?:export\s+)?([A-Za-z0-9_]+)\s*=/.exec(line);
    if (!key?.[1] || !allowed.has(key[1])) continue;
    const rest = line.slice(key[0].length).trim();
    const value = /^(?:"([^"]*)"|'([^']*)'|([^\s#]*))\s*(?:#.*)?$/.exec(rest);
    const parsed = value?.[1] ?? value?.[2] ?? value?.[3] ?? "";
    if (parsed.length <= 512 && !parsed.includes("$")) values.set(key[1], parsed);
  }
  const addresses: ServiceEnvironment["addresses"] = [];
  for (const [label, host, port] of hosts) {
    const value = authority(`${values.get(host) ?? ""}:${values.get(port) ?? ""}`);
    if (value) addresses.push({ label, value });
  }
  for (const [label, key] of brokers) {
    const value = (values.get(key) ?? "")
      .split(/[,;\s]+/)
      .map(authority)
      .filter(Boolean)
      .slice(0, 8)
      .join(" · ");
    if (value) addresses.push({ label, value });
  }
  for (const [label, key] of endpoints) {
    const value = webOrigin(values.get(key) ?? "");
    if (value) addresses.push({ label, value });
  }
  const mode = values.get("ENVIRONMENT")?.toLowerCase() ?? "";
  const mock = values.get("APEX_MOCK_ONLY")?.toLowerCase();
  return {
    mode: /^(development|test|uat|staging|prod|production|mock)$/.test(mode) ? mode : "",
    mock: mock === "true" || mock === "false" ? mock === "true" : undefined,
    addresses,
  };
}

export function sczqEnvironments(project: string): ServiceEnvironment[] {
  return profiles.map((profile) => {
    const file = join(project, "backend", profile.file);
    try {
      const info = lstatSync(file, { throwIfNoEntry: false });
      if (!info?.isFile() || info.size > 65536 || realpathSync.native(file) !== file)
        return { ...profile, available: false, mode: "", addresses: [] };
      return { ...profile, available: true, ...readAddressFields(readFileSync(file, "utf8")) };
    } catch {
      return { ...profile, available: false, mode: "", addresses: [] };
    }
  });
}

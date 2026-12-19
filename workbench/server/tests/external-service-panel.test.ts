import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { parseExternalPanel } from "../src/modules/jobs/external-panel.ts";
import { classifySczqBatch } from "../src/modules/jobs/sczq-batch.ts";
import { readAddressFields } from "../src/modules/jobs/sczq-environments.ts";

test("环境摘要只保留环境标记及允许的地址，URL 不泄漏路径或凭证", () => {
  const input = [
    "ENVIRONMENT=test",
    "APEX_MOCK_ONLY=false",
    "DB_HOST=database.local",
    "DB_PORT=5432",
    "DB_PASSWORD=do-not-echo",
    "APEX_TBAS_ADDRESSES=127.0.0.1:4100,user:pass@host:42,127.0.0.1:99999",
    "APEX_ESB_URL=https://esb.local:8443/private-path?secret=do-not-echo",
    "SCZQ_SMS_URL=https://user:do-not-echo@provider.local/api",
    "CENTRAL_REFERENCE_BASE_URL=file:///secret",
    "APEX_CREDIT_TBAS_ADDRESSES=NOT_AN_ADDRESS",
  ].join("\n");
  expect(readAddressFields(input)).toEqual({
    mode: "test",
    mock: false,
    addresses: [
      { label: "数据库", value: "database.local:5432" },
      { label: "A2 / TBAS", value: "127.0.0.1:4100" },
      { label: "ESB", value: "https://esb.local:8443" },
    ],
  });
});

const manifest = {
  version: 1,
  entries: [{ id: "admin", label: "业务中台", url: "http://127.0.0.1:3258/bizhub/admin" }],
  serviceTitle: "服务检查",
  batch: {
    title: "跑批检查",
    option: "启动时包含跑批",
    description: "只检查进程",
    monitorEntry: "admin",
  },
};
describe("外部项目试点声明", () => {
  test("项目可声明入口和跑批显示，未声明功能不强塞", () => {
    expect(parseExternalPanel(manifest, [3258]).batch?.monitorEntry).toBe("admin");
    expect(parseExternalPanel({ ...manifest, batch: undefined }, [3258]).batch).toBeUndefined();
  });

  test("服务检查可由项目排序和命名，但不能换地址、跳过或重复检查", () => {
    const serviceChecks = [
      { id: "backend", label: "后端服务" },
      { id: "frontend", label: "页面入口" },
    ];
    const approved = ["frontend", "backend"];
    expect(
      parseExternalPanel({ ...manifest, serviceChecks }, [3258], approved).serviceChecks,
    ).toEqual(serviceChecks);
    for (const invalid of [
      [],
      [serviceChecks[0], serviceChecks[0]],
      [serviceChecks[0], { id: "elsewhere", label: "其他" }],
      [serviceChecks[0], { ...serviceChecks[1], url: "http://127.0.0.1:3258/other" }],
    ]) {
      expect(() =>
        parseExternalPanel({ ...manifest, serviceChecks: invalid }, [3258], approved),
      ).toThrow();
    }
  });

  test("不接受命令、远程地址、未登记端口、含凭证参数或未知入口", () => {
    expect(() => parseExternalPanel({ ...manifest, command: "powershell" }, [3258])).toThrow();
    for (const url of [
      "http://example.com:3258/test",
      "http://127.0.0.1:8058/test",
      "http://127.0.0.1:3258/test?credential=x",
      "javascript:alert(1)",
    ]) {
      expect(() =>
        parseExternalPanel({ ...manifest, entries: [{ ...manifest.entries[0], url }] }, [3258]),
      ).toThrow();
    }
    expect(() => parseExternalPanel({ ...manifest, entries: [] }, [3258])).toThrow();
  });
});

test("跑批检查不把其他进程、重用 PID 或服务进程当成跑批", () => {
  const project = join("tmp", "sczq");
  const python = join(project, "backend", ".venv", "Scripts", "python.exe");
  const owned = [{ id: 42, created: 1234567890 }];
  const row = {
    ProcessId: 42,
    ExecutablePath: python,
    CommandLine: `"${python}" -u sczq_batch.py`,
    ticks: "1234567890",
  };
  expect(classifySczqBatch(project, owned, [row])).toBe("running");
  expect(classifySczqBatch(project, owned, [{ ...row, ticks: "1234567000" }])).toBe("stopped");
  expect(
    classifySczqBatch(project, owned, [{ ...row, CommandLine: `"${python}" -u sczq_main.py` }]),
  ).toBe("stopped");
  expect(classifySczqBatch(project, owned, [{ ...row, ExecutablePath: "/other/python" }])).toBe(
    "stopped",
  );
  expect(classifySczqBatch(project, owned, [{ ...row, ExecutablePath: null }])).toBe("unknown");
});

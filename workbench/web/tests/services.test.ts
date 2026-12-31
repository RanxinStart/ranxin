import { expect, test } from "bun:test";
import { type Service, serviceEditRequest } from "../src/components/services/api";

const externalService: Service = {
  dir: "external:thinkive-axios",
  name: "thinkive-axios",
  path: "D:\\GS-Project\\thinkive-axios",
  project: "",
  externalName: "外部前端",
  kind: "vite",
  port: 5178,
  busy: false,
  manual: true,
  state: "occupied",
};

test("external edit requests target the current registration and ask for a workbench launch", () => {
  const request = serviceEditRequest(externalService);
  expect(request).toContain("让我能在工作台点击「启动」");
  expect(request).toContain("外部项目：外部前端");
  expect(request).toContain("ID：external:thinkive-axios");
  expect(request).toContain(externalService.path);
  expect(request).toContain("当前端口：5178");
  expect(request).toContain("修改这条按需登记");
  expect(request).toContain("当前端口已被其他进程占用");
});

test("internal edit requests point to the existing project configuration", () => {
  const request = serviceEditRequest({
    ...externalService,
    project: "projects/demo",
    manual: false,
    state: "idle",
  });
  expect(request).toContain("让我能在工作台点击「启动」");
  expect(request).toContain("仓内项目：projects/demo");
  expect(request).toContain("自动发现的项目配置");
  expect(request).not.toContain("外部项目");
  expect(request).not.toContain("端口已被其他进程占用");
});

import { expect, test } from "bun:test";
import {
  isPreferenceValue,
  localModelFolderKey,
  rememberWindowBox,
  savedWindowBox,
  type WindowGeometry,
  windowGeometryKey,
} from "../../shared/preferences";
import { desktopApps } from "../src/components/desktop/desktopApps";
import { visibleWindowBox } from "../src/lib/windowLayout";

const box = { x: -140, y: 45, w: 930, h: 515 };

test("图片和视频各记一个普通框，允许固定；不保存媒体来源、窗口状态或网页地址", () => {
  const saved: WindowGeometry = {};
  const frame = {
    ...box,
    id: "/images",
    path: "/images?token=secret",
    mode: "full",
    minimized: true,
  };
  rememberWindowBox(saved, frame);
  rememberWindowBox(saved, { ...box, id: "/video", x: 200 });
  rememberWindowBox(saved, { ...box, id: "/images", x: 18.6 });
  rememberWindowBox(saved, { ...box, id: "/images?url=secret" });
  const value = JSON.stringify(saved);
  expect(JSON.parse(value)).toEqual({
    "/images": [19, 45, 930, 515],
    "/video": [200, 45, 930, 515],
  });
  expect(isPreferenceValue(windowGeometryKey, value)).toBe(true);
  expect(isPreferenceValue("ranxin:v5:desktop:pins:1", '["/images","/video"]')).toBe(true);
  expect(savedWindowBox(JSON.parse(value), "/video")).toEqual({ ...box, x: 200 });
  expect(savedWindowBox(saved, "/rules")).toBeUndefined();
});

test("创作空间项目独立记忆，HTML 只共享布局，不保存项目路径和预览会话", () => {
  const saved: WindowGeometry = {};
  rememberWindowBox(saved, { ...box, id: "/projects/one" });
  rememberWindowBox(saved, { ...box, id: "/projects/two", w: 740 });
  rememberWindowBox(saved, { ...box, id: `/html/${"a".repeat(32)}`, h: 427 });
  const value = JSON.stringify(saved);
  expect(value).not.toContain("/projects");
  expect(value).not.toContain("a".repeat(32));
  expect(isPreferenceValue(windowGeometryKey, value)).toBe(true);
  expect(savedWindowBox(saved, "/projects/one")).toEqual(box);
  expect(savedWindowBox(saved, "/projects/two")).toEqual({ ...box, w: 740 });
  expect(savedWindowBox(saved, `/html/${"b".repeat(32)}`)).toEqual({ ...box, h: 427 });
});

test("窄屏上标题栏仍可拖动，切回大屏保留原来的尺寸和位置", () => {
  const saved: WindowGeometry = {};
  const normal = { ...box, x: 1300, y: 771 };
  rememberWindowBox(saved, { ...normal, id: "/browser" });
  const restored = savedWindowBox(saved, "/browser");
  if (!restored) throw new Error("missing browser geometry");
  expect(visibleWindowBox(restored, { w: 900, h: 480 })).toEqual({
    x: 788,
    y: 432,
    w: 876,
    h: 515,
  });
  expect(visibleWindowBox(restored, { w: 2560, h: 1440 })).toEqual(normal);
  expect(savedWindowBox(saved, "/browser")).toEqual(normal);
});

test("拒绝窗口记录、非法键、额外字段、异常尺寸和伪造路径", () => {
  for (const value of [
    "[]",
    "null",
    '{"__proto__":[1,2,3,4]}',
    '{"/projects/private":[1,2,3,4]}',
    '{"/studio":[1,2,3,4]}',
    '{"/html/session":[1,2,3,4]}',
    '{"/video":[1,2,3,4,"file"]}',
    '{"/video":[1,-2,3,4]}',
    '{"/video":[1,2,3,0]}',
    '{"/video":[1,2,3.5,4]}',
    '{"/video":[1,2,3,65536]}',
    '{"/video":[1,2,3,4],"/video":[2,3,4,5]}',
    '{"/images":{"url":"secret"}}',
  ])
    expect(isPreferenceValue(windowGeometryKey, value)).toBe(false);
});

test("二级窗口只保留最近 64 个，全部应用与所有偏好一起转义后不超过 8 KiB", () => {
  const saved: WindowGeometry = {};
  const max = { x: -65535, y: 65535, w: 65535, h: 65535 };
  const paths = desktopApps.map(({ path }) => path);
  for (const id of [...paths, `/html/${"c".repeat(32)}`]) rememberWindowBox(saved, { ...max, id });
  for (let i = 0; i < 64; i++) rememberWindowBox(saved, { ...max, id: `/projects/p-${i}` });
  rememberWindowBox(saved, { ...max, id: "/projects/p-0" });
  rememberWindowBox(saved, { ...max, id: "/projects/p-64" });
  expect(savedWindowBox(saved, "/projects/p-0")).toEqual(max);
  expect(savedWindowBox(saved, "/projects/p-1")).toBeUndefined();
  expect(savedWindowBox(saved, "/video")).toEqual(max);
  expect(savedWindowBox(saved, "/local-models")).toEqual(max);
  expect(Object.keys(saved)).toHaveLength(paths.length + 64);
  const preferences = {
    [windowGeometryKey]: JSON.stringify(saved),
    "ranxin:theme": "light",
    "ranxin:v5:desktop:pins:1": JSON.stringify(paths),
    "ranxin:v5:dock:pins:1": JSON.stringify(paths),
    "ranxin:v5:desktop:position:1": "center",
    "ranxin:v5:desktop:illustration": "false",
    "ranxin:v5:git:split": "false",
    "ranxin:v5:git:tree": "false",
    "ranxin:v5:overview:grid": "false",
    "ranxin:v5:services:density": "56",
    "ranxin:v5:studio:sort:1": "updatedAt",
    [localModelFolderKey]: `D:/${"m".repeat(509)}`,
  };
  for (const [key, value] of Object.entries(preferences))
    expect(isPreferenceValue(key, value)).toBe(true);
  expect(Buffer.byteLength(JSON.stringify({ preferences }, null, 2))).toBeLessThan(8 * 1024);
});

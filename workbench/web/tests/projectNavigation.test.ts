import { describe, expect, test } from "bun:test";
import { rememberWindowBox, savedWindowBox, type WindowGeometry } from "@shared/preferences";
import { desktopApps, findApp, findWindowApp, validPins } from "@/components/desktop/desktopApps";
import { canonicalProjectPath, combinedDirectory } from "@/lib/projectNavigation";
import type { MapNode } from "@/types/map";

describe("single project directory", () => {
  test("legacy paths keep detail/filter and route global dependencies to map", () => {
    expect(canonicalProjectPath("/registry")).toBe("/overview");
    expect(canonicalProjectPath("/registry?project=workbench&filter=todos")).toBe(
      "/overview?project=workbench&filter=todos",
    );
    expect(canonicalProjectPath("/registry?dependencies=1&project=workbench")).toBe(
      "/map?project=workbench&view=dependencies",
    );
    expect(canonicalProjectPath("/map?project=workbench&view=deps")).toBe(
      "/map?project=workbench&view=deps",
    );
    expect(desktopApps.some((app) => app.path === "/registry")).toBe(false);
    expect(findApp("/registry")?.path).toBe("/overview");
    expect(findWindowApp("/registry?dependencies=1")?.path).toBe("/map");
    expect(validPins(["/registry", "/overview", "/git"])).toEqual(["/overview", "/git"]);
  });
  test("legacy layout is reusable without duplicate window geometry", () => {
    const geometry: WindowGeometry = { "/registry": [5, 6, 700, 500] };
    expect(savedWindowBox(geometry, "/overview")).toEqual({ x: 5, y: 6, w: 700, h: 500 });
    rememberWindowBox(geometry, { id: "/overview", x: 8, y: 9, w: 900, h: 600 });
    expect(geometry).toEqual({ "/overview": [8, 9, 900, 600] });
  });
  test("registration overrides stale metadata, preserving observed changes and adding candidates", () => {
    const node: MapNode = {
      dir: "workbench",
      name: "old",
      category: "old",
      state: "active",
      priority: 2,
      stack: ["Vue"],
      changes: 7,
      files: [],
      containers: [],
      routes: [],
    };
    const nodes = combinedDirectory([node], {
      revision: "1",
      candidates: ["new-app"],
      entries: [
        {
          dir: "workbench",
          name: "new title",
          category: "development",
          priority: 1,
          state: "archived",
          description: "desc",
          domain: "",
          deployable: false,
          todos: ["task"],
        },
      ],
    });
    expect(nodes).toHaveLength(2);
    expect(nodes[0]).toMatchObject({
      dir: "workbench",
      name: "new title",
      state: "archived",
      changes: 7,
      stack: ["Vue"],
      metadata: { todos: ["task"] },
    });
    expect(nodes[1]).toMatchObject({ dir: "new-app", state: "discovered" });
    expect(node.name).toBe("old");
  });
});

import { expect, test } from "bun:test";
import { projectSites } from "../src/lib/projectSites";

test("registration precedes gateway aliases and excludes local or duplicate entries", () => {
  expect(
    projectSites({
      metadata: { domain: "RANXIN.CC" },
      routes: [
        { entry: "web", source: "gateway", domains: ["ranxin.cc", "blog.ranxin.cc", "localhost"] },
      ],
    }),
  ).toEqual([
    { host: "ranxin.cc", url: "https://ranxin.cc/" },
    { host: "blog.ranxin.cc", url: "https://blog.ranxin.cc/" },
  ]);
});

test("only configured HTTPS host names make desktop links", () => {
  expect(
    projectSites({
      routes: [
        {
          entry: "web",
          source: "gateway",
          domains: [
            "*.ranxin.cc",
            "localhost.local",
            "127.0.0.1",
            "app.localhost",
            "https://user@ranxin.cc",
            "https://ranxin.cc/private",
            "ranxin.cc:80",
            "https://ranxin.cc/?x=y",
            "file://ranxin.cc",
            "http://ranxin.cc",
          ],
        },
      ],
    }),
  ).toEqual([]);
  expect(projectSites(undefined)).toEqual([]);
});

import { lstat, readFile, realpath } from "node:fs/promises";
import { resolve } from "node:path";
import { parseCaseCatalog } from "../../../../shared/reference-cases.ts";
import { AppError } from "../../error.ts";
import { jsonResult } from "../../http/response.ts";
import type { Route } from "../../router.ts";

export function referenceCaseRoutes(root: string): Route[] {
  return [
    {
      method: "GET",
      segments: ["api", "reference-cases"],
      handler: async () => {
        const canonical = await realpath(root);
        const directory = resolve(canonical, "cases");
        const path = resolve(directory, "catalog.json");
        try {
          const stat = await lstat(path);
          if (
            !stat.isFile() ||
            stat.isSymbolicLink() ||
            stat.nlink !== 1 ||
            stat.size > 512 * 1024 ||
            (await realpath(directory)) !== directory ||
            (await realpath(path)) !== path
          )
            throw new Error("案例清单不符合本地文件约束");
          return jsonResult(parseCaseCatalog(JSON.parse(await readFile(path, "utf8"))));
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code === "ENOENT") return jsonResult([]);
          throw new AppError(422, "案例清单无法读取，请检查登记文件");
        }
      },
    },
  ];
}

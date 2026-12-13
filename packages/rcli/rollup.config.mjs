import esbuild from "rollup-plugin-esbuild";
// import dts from "rollup-plugin-dts";
import alias from "rollup-plugin-alias";
import commonjs from "@rollup/plugin-commonjs";
import nodeResolve from "@rollup/plugin-node-resolve";
import json from "@rollup/plugin-json";
import path from "path";

export default [
  {
    // 主入口
    input: {
      rcli: "./src/rcli.ts",
      commands: "./src/commands.ts",
    },
    // external配置用于忽略特定依赖打包,可以是数组、对象或函数
    external: ["clipboardy"],
    output: {
      dir: `./dist/`,
      format: "cjs",
      sourcemap: false,
      banner: (entryInfo) => {
        if (entryInfo.name === "rcli") return "#!/usr/bin/env node";
      },
      manualChunks: {
        ["lib/oclif"]: ["@oclif/core"],
        // ["lib/clipboardy"]: ["clipboardy"],
        ["lib/enquirer"]: ["enquirer"],
      },
      // entryFileNames: (entryInfo) => {
      //   const { facadeModuleId, name } = entryInfo;
      //   // console.log(facadeModuleId);
      //   const commandsReg = /rcli[\\\/][\\\/]?src[\\\/][\\\/]?commands/;
      //   if (commandsReg.test(facadeModuleId)) {
      //     const sp = facadeModuleId.split(commandsReg);
      //     return `commands/${sp[1]}`.replace(/.ts$/, ".js");
      //   }
      //   // 其他入口输出到 dist 根目录（如 git-diff-get.js、rcli.js）
      //   return `${name}.js`;
      // },
    },
    plugins: [
      alias({
        resolve: [".js", ".ts"],
        entries: [
          {
            find: "@",
            replacement: path.resolve(import.meta.dirname, "src"),
          },
        ],
      }),
      json(),
      nodeResolve(),
      commonjs({
        // dynamicRequireTargets: [
        //   getResolvedPath('dist/commands*-.js')
        // ],
        ignoreDynamicRequires: true,
      }),
      esbuild({
        minify: true,
        target: "esnext",
        platform: "node",
      }),
    ],
  },
];

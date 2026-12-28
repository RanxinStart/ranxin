import esbuild from "rollup-plugin-esbuild";
import commonjs from "@rollup/plugin-commonjs";
import nodeResolve from "@rollup/plugin-node-resolve";
import json from "@rollup/plugin-json";

export default {
  input: { rcli: "./src/rcli.ts", commands: "./src/commands.ts" },
  output: {
    dir: "./dist",
    format: "cjs",
    banner: (chunk) => (chunk.name === "rcli" ? "#!/usr/bin/env node" : ""),
    manualChunks: { "lib/oclif": ["@oclif/core"], "lib/enquirer": ["enquirer"] },
  },
  plugins: [
    json(),
    nodeResolve(),
    commonjs({ ignoreDynamicRequires: true }),
    esbuild({ minify: true, target: "node22", platform: "node" }),
  ],
};

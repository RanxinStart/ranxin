export default {
  cacheConfigFile: ".rcli/rcli.config.json",
  defaultCache: {
    git: {
      log: {
        repos: [] as string[],
        lastOptions: {
          timeRangeArr: ["近一周", "近一月", "今天~周一", "上周"] as const,
          timeRange: "近一周",
          authorArr: ["当前用户", "所有用户", "其他用户"] as const,
          author: "当前用户",
          authorCustom: "",
          messagePrefix: "",
        },
      },
    },
    memory: {
      items: [] as { key: string; value: string }[],
    },
    test: {
      field: "value",
    },
  },
};

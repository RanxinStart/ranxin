export const parsers = (
  globalThis as unknown as {
    Bun: {
      JSONC: { parse: (source: string) => unknown };
      YAML: { parse: (source: string) => unknown };
      TOML: { parse: (source: string) => unknown };
    };
  }
).Bun;

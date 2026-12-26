declare module "virtual:component-usage" {
  const index: {
    files: string[];
    edges: { from: string; to: string }[];
    routes: { path: string; file: string }[];
    unresolvedDynamicImports: number;
  };
  export default index;
}

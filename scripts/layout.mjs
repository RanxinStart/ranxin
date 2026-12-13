// Repository paths change independently of Compose names and public identifiers.
export function canonicalPath(path) {
  return path
    .replace(/^(ranxin-(?:control|tools|view|agent-memory|skill))(?=\/|$)/, "apps/$1")
    .replace(/^(ranxin-data|nginx-gateway)(?=\/|$)/, "infra/$1");
}
export function legacyPath(path) {
  const short = path.replace(/^(apps|infra)\//, "");
  return canonicalPath(short) === path ? short : path;
}

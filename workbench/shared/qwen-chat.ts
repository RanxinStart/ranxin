export function splitQwenOutput(raw: string) {
  if (!raw.startsWith("<think>")) return { thinking: "", response: raw };
  const end = raw.indexOf("</think>");
  if (end < 0) return { thinking: raw.slice(7), response: "" };
  return { thinking: raw.slice(7, end).trim(), response: raw.slice(end + 8).trimStart() };
}

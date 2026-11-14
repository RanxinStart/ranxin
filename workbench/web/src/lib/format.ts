const dateTime = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const day = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai",
  month: "2-digit",
  day: "2-digit",
});

export function formatDateTime(value: string): string {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return "—";
  return dateTime.format(date).replace(/\//g, "-");
}

export function formatDay(value: string): string {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return "—";
  return day.format(date).replace(/\//g, ".");
}

export function compareVersionKeys(a: string, b: string): number {
  if (a === b) return 0;
  if (a === "base") return 1;
  if (b === "base") return -1;
  const left = /^v(\d+)(?:\.(\d+))?$/.exec(a);
  const right = /^v(\d+)(?:\.(\d+))?$/.exec(b);
  if (!left || !right) return a.localeCompare(b);
  const major = Number(left[1]) - Number(right[1]);
  return major !== 0 ? major : Number(left[2] ?? 0) - Number(right[2] ?? 0);
}

export function plural(count: number, unit: string): string {
  return `${count} ${unit}`;
}

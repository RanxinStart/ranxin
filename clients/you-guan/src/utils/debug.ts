export async function debugPath() {
  const path = await import("@tauri-apps/api/path");
  const table: AnyObject = {};
  for (const [key, value] of Object.entries(path)) {
    if (typeof value === "function") {
      try {
        table[key] = await value(".");
      } catch (error) {
        table[key] = `!!${error}`;
      }
    }
  }
  console.table(table);
}

export async function debugPermission() {
  const fs = await import("@tauri-apps/plugin-fs");
  const table: AnyObject = {};
  for (const [key, value] of Object.entries(fs)) {
    if (typeof value === "function") {
      try {
        table[key] = value;
      } catch (error) {
        table[key] = `!!${error}`;
      }
    }
  }
  console.table(table);
}

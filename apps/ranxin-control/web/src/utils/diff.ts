export type DiffLineType = "context" | "add" | "del";

export interface DiffLine {
  type: DiffLineType;
  text: string;
}

function buildLcsTable(a: string[], b: string[]): Uint32Array {
  const m = a.length;
  const n = b.length;
  const rowSize = n + 1;
  const table = new Uint32Array((m + 1) * rowSize);
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) {
        table[i * rowSize + j] = (table[(i + 1) * rowSize + (j + 1)] ?? 0) + 1;
      } else {
        table[i * rowSize + j] = Math.max(
          table[(i + 1) * rowSize + j] ?? 0,
          table[i * rowSize + (j + 1)] ?? 0,
        );
      }
    }
  }
  return table;
}

export function diffLines(oldText: string, newText: string): DiffLine[] {
  const a = oldText === "" ? [] : oldText.split("\n");
  const b = newText === "" ? [] : newText.split("\n");

  let prefix = 0;
  while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) {
    prefix++;
  }

  let suffix = 0;
  while (
    suffix < a.length - prefix &&
    suffix < b.length - prefix &&
    a[a.length - 1 - suffix] === b[b.length - 1 - suffix]
  ) {
    suffix++;
  }

  const midA = a.slice(prefix, a.length - suffix);
  const midB = b.slice(prefix, b.length - suffix);

  const result: DiffLine[] = [];
  for (let i = 0; i < prefix; i++) {
    result.push({ type: "context", text: a[i] ?? "" });
  }

  if (midA.length * midB.length > 4_000_000) {
    for (const text of midA) {
      result.push({ type: "del", text });
    }
    for (const text of midB) {
      result.push({ type: "add", text });
    }
  } else {
    const m = midA.length;
    const n = midB.length;
    const rowSize = n + 1;
    const table = buildLcsTable(midA, midB);
    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (midA[i] === midB[j]) {
        result.push({ type: "context", text: midA[i] ?? "" });
        i++;
        j++;
      } else if ((table[(i + 1) * rowSize + j] ?? 0) >= (table[i * rowSize + (j + 1)] ?? 0)) {
        result.push({ type: "del", text: midA[i] ?? "" });
        i++;
      } else {
        result.push({ type: "add", text: midB[j] ?? "" });
        j++;
      }
    }
    while (i < m) {
      result.push({ type: "del", text: midA[i] ?? "" });
      i++;
    }
    while (j < n) {
      result.push({ type: "add", text: midB[j] ?? "" });
      j++;
    }
  }

  for (let k = a.length - suffix; k < a.length; k++) {
    result.push({ type: "context", text: a[k] ?? "" });
  }

  return result;
}

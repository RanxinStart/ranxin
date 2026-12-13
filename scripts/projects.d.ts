export function inventory(
  root: string,
  catalog: unknown,
  status: string,
  detailed: true,
): {
  rows: Array<{
    dir: string;
    priority: number;
    name: string;
    metadata?: { description?: string; domain?: string; deployable?: boolean; todos?: string[] };
    changes: number;
    category: string;
    state: string;
    stack: string[];
    files: Array<{ path: string; status: string }>;
  }>;
  errors: string[];
};

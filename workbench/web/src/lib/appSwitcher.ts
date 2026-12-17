import { ref } from "vue";

export function hasSwitchTarget(ids: readonly string[]) {
  return ids.length > 0;
}

export function switchOrder(dock: readonly string[], recent: readonly string[]) {
  const eligible = new Set(dock);
  return [...new Set([...recent, ...dock].filter((id) => eligible.has(id)))];
}

export function advanceSwitch(
  ids: readonly string[],
  current: string | undefined,
  reverse: boolean,
) {
  if (!ids.length) return;
  const index = current === undefined ? -1 : ids.indexOf(current);
  if (index < 0) return reverse ? ids.at(-1) : ids[0];
  return ids[(index + (reverse ? -1 : 1) + ids.length) % ids.length];
}

// 固定一次切换的候选顺序；仅确认时切窗，失效的候选不会被打开。
export function useSwitchSession(
  order: () => readonly string[],
  current: () => string | undefined,
  activate: (id: string) => void,
) {
  const selected = ref<string>();
  const candidates = ref<readonly string[]>([]);
  function cancel() {
    selected.value = undefined;
    candidates.value = [];
  }
  function step(reverse: boolean) {
    const live = order();
    const ids = selected.value ? candidates.value.filter((id) => live.includes(id)) : live;
    const next = advanceSwitch(ids, selected.value ?? current(), reverse);
    if (!next) {
      cancel();
      return false;
    }
    candidates.value = [...ids];
    selected.value = next;
    return true;
  }
  function selectSwitch(id: string) {
    if (selected.value && candidates.value.includes(id) && order().includes(id))
      selected.value = id;
  }
  function commitSwitch(id = selected.value) {
    if (!selected.value) return;
    const valid = id && candidates.value.includes(id) && order().includes(id);
    cancel();
    if (valid) activate(id);
  }
  function syncOpenItems() {
    if (!selected.value) return;
    const live = order();
    if (!live.includes(selected.value)) {
      cancel();
      return;
    }
    candidates.value = switchOrder(live, candidates.value);
  }
  return { selected, candidates, step, selectSwitch, commitSwitch, cancel, syncOpenItems };
}

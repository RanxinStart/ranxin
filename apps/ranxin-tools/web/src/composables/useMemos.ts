import { ref } from "vue";
import { apiClient } from "@/composables/useApi";

/** 备忘录条目：与后端 Memo 模型一致，时间为 ISO 字符串 */
export interface Memo {
  id: string;
  title: string;
  content: string;
  created_at: string;
  updated_at: string;
}

/**
 * 备忘录数据：模块级单例，桌面多个窗口共享同一份列表。
 * 数据经 /api/memos 持久化到数据库，刷新页面后仍可读取。
 *
 * 注意：apiClient 的响应拦截器已剥掉 response.data 外层，
 * 但 axios 类型签名未反映此行为，故调用处用 `as unknown as T` 转换。
 */
const memos = ref<Memo[]>([]);
const loading = ref(false);
const error = ref<string | null>(null);
let loaded = false;

/** 拉取全部备忘录（时间倒序） */
async function refresh(): Promise<boolean> {
  loading.value = true;
  error.value = null;
  try {
    const data = (await apiClient.get("/memos")) as unknown as Memo[];
    memos.value = data;
    loaded = true;
    return true;
  } catch (e) {
    console.error("拉取备忘录失败:", e);
    error.value = (e as Error).message;
    return false;
  } finally {
    loading.value = false;
  }
}

/** 首次打开时加载一次，避免每个窗口重复请求 */
async function ensureLoaded(): Promise<void> {
  if (!loaded) await refresh();
}

/** 新增备忘录，成功后插入列表头部并返回新对象 */
async function add(title: string, content: string): Promise<Memo | null> {
  error.value = null;
  try {
    const created = (await apiClient.post("/memos", { title, content })) as unknown as Memo;
    memos.value.unshift(created);
    loaded = true;
    return created;
  } catch (e) {
    console.error("新增备忘录失败:", e);
    error.value = (e as Error).message;
    return null;
  }
}

/** 更新备忘录，成功后替换列表中同 id 项 */
async function update(id: string, title: string, content: string): Promise<boolean> {
  error.value = null;
  try {
    const updated = (await apiClient.put(`/memos/${id}`, { title, content })) as unknown as Memo;
    memos.value = memos.value.map((item) => (item.id === id ? updated : item));
    return true;
  } catch (e) {
    console.error("更新备忘录失败:", e);
    error.value = (e as Error).message;
    return false;
  }
}

/** 删除备忘录，成功后从列表中移除 */
async function remove(id: string): Promise<boolean> {
  error.value = null;
  try {
    await apiClient.delete(`/memos/${id}`);
    memos.value = memos.value.filter((item) => item.id !== id);
    return true;
  } catch (e) {
    console.error("删除备忘录失败:", e);
    error.value = (e as Error).message;
    return false;
  }
}

export function useMemos() {
  return { memos, loading, error, refresh, ensureLoaded, add, update, remove };
}

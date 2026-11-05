import { type Ref, ref } from "vue";
import { apiClient } from "@/composables/useApi";

/** 玩家记录 */
export interface Player {
  id: string;
  nickname: string;
  notes: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

/** 创建玩家入参 */
export interface CreatePlayerPayload {
  nickname: string;
  notes?: string | null;
}

/** 更新玩家入参 */
export interface UpdatePlayerPayload {
  nickname?: string;
  notes?: string | null;
  sort_order?: number;
}

/**
 * DNF 玩家库 composable
 * 封装玩家库的增删改查 API 调用，维护本地 players 列表状态
 *
 * 注意：apiClient 的响应拦截器已剥掉 response.data 外层，
 * 但 axios 类型签名未反映此行为，需在调用处用 `as unknown as T` 转换。
 */
export function usePlayers() {
  const players: Ref<Player[]> = ref([]);
  const loading = ref(false);
  const error = ref<string | null>(null);

  /** 拉取全部玩家列表 */
  async function refresh() {
    loading.value = true;
    error.value = null;
    try {
      const data = (await apiClient.get("/players")) as unknown as Player[];
      players.value = data;
    } catch (e) {
      console.error("拉取玩家列表失败:", e);
      error.value = (e as Error).message;
    } finally {
      loading.value = false;
    }
  }

  /** 创建玩家，成功后追加到列表末尾并返回新对象，失败返回 null */
  async function create(payload: CreatePlayerPayload): Promise<Player | null> {
    error.value = null;
    try {
      const newPlayer = (await apiClient.post("/players", payload)) as unknown as Player;
      players.value.push(newPlayer);
      return newPlayer;
    } catch (e) {
      console.error("创建玩家失败:", e);
      error.value = (e as Error).message;
      return null;
    }
  }

  /** 更新指定玩家，成功后替换列表中同 id 项并返回更新后的对象，失败返回 null */
  async function update(id: string, payload: UpdatePlayerPayload): Promise<Player | null> {
    error.value = null;
    try {
      const updated = (await apiClient.put(`/players/${id}`, payload)) as unknown as Player;
      players.value = players.value.map((p) => (p.id === id ? updated : p));
      return updated;
    } catch (e) {
      console.error("更新玩家失败:", e);
      error.value = (e as Error).message;
      return null;
    }
  }

  /** 删除指定玩家，成功后从列表中移除并返回 true，失败返回 false */
  async function remove(id: string): Promise<boolean> {
    error.value = null;
    try {
      await apiClient.delete(`/players/${id}`);
      players.value = players.value.filter((p) => p.id !== id);
      return true;
    } catch (e) {
      console.error("删除玩家失败:", e);
      error.value = (e as Error).message;
      return false;
    }
  }

  return { players, loading, error, refresh, create, update, remove };
}

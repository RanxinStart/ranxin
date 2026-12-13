import { useLocalStorage } from "@vueuse/core";
import { GameItem } from "./GameItem";
import { remove, orderBy } from "lodash-es";
import { normalizeTimestamp } from "@/utils/time";

// 排序类型
export enum GameSortType {
  NAME = "name",
  RUN_TIME = "runTime",
  LAST_RUN_TIME = "lastRunTime",
  RUN_COUNT = "runCount",
  CREATED_TIME = "createdTime",
}

// 排序选项接口
interface GameSortOption {
  type: GameSortType;
}

const sortType = useLocalStorage<GameSortType>(
  "GAME_SORT_TYPE",
  GameSortType.NAME,
);

export class GameList {
  private _originGameItemsRef: Ref<GameItem[]> = ref([]);
  private _gameItemsRef: Ref<GameItem[]> = ref([]);
  private _sortOption: GameSortOption = {
    type: sortType.value,
  };
  private _keyword: string = "";

  constructor(initialItems: GameItem[] = []) {
    this._originGameItemsRef.value = initialItems;
    this.sort();
  }

  /**
   * 获取响应式的游戏项列表
   */
  get itemsRef(): ComputedRef<GameItem[]> {
    return computed(() => {
      return this._gameItemsRef.value;
    });
  }

  /**
   * 获取游戏项列表
   */
  get items(): GameItem[] {
    return unref(this._originGameItemsRef);
  }

  /**
   * 获取游戏项索引
   * @param gameItem 游戏项
   * @returns 索引或-1（如果未找到）
   */
  getIndex(gameItem: GameItem): number {
    return this._originGameItemsRef.value.indexOf(gameItem);
  }

  /**
   * 添加游戏项
   * @param gameItem 游戏项
   */
  addItem(gameItem: GameItem): void {
    this._originGameItemsRef.value.push(gameItem);
    this.sort();
  }

  /**
   * 批量添加游戏项
   * @param gameItems 游戏项数组
   */
  addItems(gameItems: GameItem[]): void {
    this._originGameItemsRef.value.push(...gameItems);
    this.sort();
  }

  /**
   * 删除游戏项
   * @param gameItem 游戏项
   */
  removeItem(gameItem: GameItem): void {
    const removed = remove(
      this._originGameItemsRef.value,
      (item) => item === gameItem,
    );
    if (removed.length > 0) {
      this.sort();
    }
  }

  /**
   * 根据索引删除游戏项
   * @param index 索引
   */
  removeItemByIndex(index: number): void {
    if (index >= 0 && index < this._originGameItemsRef.value.length) {
      this._originGameItemsRef.value.splice(index, 1);
      this.sort();
    }
  }

  /**
   * 清空游戏项列表
   */
  clear(): void {
    this._originGameItemsRef.value = [];
  }

  /**
   * 设置排序选项并执行排序
   * @param sortOption 排序选项
   */
  setSortOption(sortOption: GameSortOption): void {
    this._sortOption = sortOption;
    this.sort();
  }

  /**
   * 设置搜索关键词
   * @param keyword 搜索关键词
   */
  setKeyword(keyword: string): void {
    this._keyword = keyword;
    this.sort();
  }

  /**
   * 清空搜索关键词
   */
  clearKeyword(): void {
    this._keyword = "";
    this.sort();
  }

  itemIsKeyword(item: GameItem): boolean {
    if (!this._keyword) {
      return false;
    }
    const keyword = this._keyword.toLowerCase();
    const list = [
      item.origin.name?.toLowerCase() || "",
      item.origin.originName?.toLowerCase() || "",
      // item.origin.systemInfo.folderPath?.toLowerCase() || "",
    ];
    return list.some((item) => item.includes(keyword));
  }

  /**
   * 获取当前搜索关键词
   */
  get keyword(): string {
    return this._keyword;
  }

  /**
   * 执行排序和过滤
   */
  private sort(): void {
    // 先应用搜索过滤
    let originList = this._originGameItemsRef.value;

    /** 新添加的游戏项（initPromise 是 Promise） */
    const newItems: GameItem[] = [];
    /** 旧游戏项（initPromise 不是 Promise） */
    const oldItems: GameItem[] = [];
    /** 符合关键词的游戏项 */
    const keywordItems: GameItem[] = [];
    originList.forEach((item) => {
      if (item.initPromise instanceof Promise) {
        newItems.push(item);
      } else if (this.itemIsKeyword(item)) {
        item.setIsKeyword(true);
        keywordItems.push(item);
      } else {
        item.setIsKeyword(false);
        oldItems.push(item);
      }
    });

    const sortOldItems = (items: GameItem[]): GameItem[] => {
      switch (this._sortOption.type) {
        case GameSortType.NAME:
          return orderBy(
            items,
            [
              (item) =>
                (
                  item.origin.name ||
                  item.origin.originName ||
                  ""
                ).toLowerCase(),
            ],
            ["asc"],
          );
        case GameSortType.RUN_TIME:
          return orderBy(
            items,
            [(item) => item.origin.runInfo.runTime || 0],
            ["desc"],
          );
        case GameSortType.LAST_RUN_TIME:
          return orderBy(
            items,
            [
              (item) =>
                normalizeTimestamp(item.origin.runInfo.lastRunTime || 0),
            ],
            ["desc"],
          );
        case GameSortType.RUN_COUNT:
          return orderBy(
            items,
            [(item) => item.origin.runInfo.runCount || 0],
            ["desc"],
          );
        case GameSortType.CREATED_TIME:
          return orderBy(
            items,
            [
              (item) =>
                normalizeTimestamp(item.origin.systemInfo.createTime || 0),
            ],
            ["desc"],
          );
        default:
          return items;
      }
    };

    // 对旧项目执行排序
    const sortedOldItems = sortOldItems(oldItems);
    const sortedKeywordItems = sortOldItems(keywordItems);

    // 将新项目插入到最前面
    const sortedItems = [...newItems, ...sortedKeywordItems, ...sortedOldItems];

    let filteredItems = sortedItems;
    // 应用自定义过滤
    this._customFilters.values().forEach((filter) => {
      filteredItems = filteredItems.filter(filter);
    });

    this._gameItemsRef.value = filteredItems;
  }

  /**
   * 获取游戏项数量
   */
  get length(): number {
    return this._originGameItemsRef.value.length;
  }

  /**
   * 根据索引获取游戏项
   * @param index 索引
   */
  getItemByIndex(index: number): GameItem | undefined {
    return this._originGameItemsRef.value[index];
  }

  /**
   * 根据文件夹路径查找游戏项
   * @param folderPath 文件夹路径
   */
  findItemByFolderPath(folderPath: string): GameItem | undefined {
    return this._originGameItemsRef.value.find(
      (item) => item.folderPath === folderPath,
    );
  }

  private _customFilters: Map<string, (item: GameItem) => boolean> = new Map();
  setCustomFilter(key: string, filter: (item: GameItem) => boolean) {
    this._customFilters.set(key, filter);
    this.sort();
  }
  clearCustomFilter(key: string) {
    this._customFilters.delete(key);
    this.sort();
  }
}

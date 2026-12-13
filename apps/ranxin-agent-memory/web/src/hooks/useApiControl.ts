import { ref, onUnmounted, type Ref } from 'vue'

/* ──────────────── Types ──────────────── */

type CancellablePromise<T> = Promise<T> & { cancel?: () => void }

interface PaginationData {
  list: unknown[]
  total: number
}

interface UsePaginationOptions<TResponse> {
  defaultPageSize?: number
  defaultPage?: number
  field?: string
  parse?: (response: TResponse) => PaginationData
  paramKeys?: {
    page?: string
    pageSize?: string
  }
}

interface UsePaginationReturn<
  TParams extends Record<string, any>,
  TResponse,
> {
  loading: Ref<boolean>
  error: Ref<Error | null>
  list: Ref<unknown[]>
  page: Ref<number>
  pageSize: Ref<number>
  total: Ref<number>
  totalPage: Ref<number>
  finished: Ref<boolean>

  /** 首次请求 / 重置后请求 */
  run: (params: TParams) => Promise<TResponse>
  /** 下一页（替换模式） */
  next: (params?: TParams) => Promise<TResponse | null>
  /** 上一页（替换模式） */
  prev: (params?: TParams) => Promise<TResponse | null>
  /** 跳转到指定页（替换模式） */
  jumpPage: (target: number, params?: TParams) => Promise<TResponse | null>
  /** 下一页追加到列表末尾（无限滚动） */
  loadMore: (params?: TParams) => Promise<TResponse | null>
  /** 用上次的参数重新请求当前页 */
  reload: () => Promise<TResponse | null>
  cancel: () => void
  reset: () => void
}

/* ──────────────── Implementation ──────────────── */

export function usePagination<
  TParams extends Record<string, any>,
  TResponse,
>(
  fetcher: (params: TParams) => CancellablePromise<TResponse>,
  options: UsePaginationOptions<TResponse> = {},
): UsePaginationReturn<TParams, TResponse> {
  const {
    defaultPageSize = 10,
    defaultPage = 1,
    field,
    parse,
    paramKeys: {
      page: pageKey = 'page',
      pageSize: pageSizeKey = 'pageSize',
    } = {},
  } = options

  /* ── reactive state ── */
  const page = ref(defaultPage)
  const pageSize = ref(defaultPageSize)
  const loading = ref(false)
  const error = ref<Error | null>(null)
  const list = ref<unknown[]>([])
  const total = ref(0)
  const totalPage = ref(0)
  const finished = ref(false)

  /* ── internal ── */
  let pending: CancellablePromise<TResponse> | null = null
  let lastParams: TParams | null = null
  let lastMode: 'replace' | 'append' = 'replace'

  function calcTotalPage() {
    totalPage.value =
      total.value > 0 ? Math.ceil(total.value / pageSize.value) : 0
  }

  function extractData(response: TResponse): PaginationData {
    if (parse) return parse(response)
    const raw =
      field != null
        ? (response as Record<string, any>)[field]
        : response
    return {
      list: raw?.list ?? raw?.records ?? raw?.items ?? [],
      total: raw?.total ?? raw?.totalCount ?? 0,
    }
  }

  function cancel() {
    pending?.cancel?.()
    pending = null
    loading.value = false
  }

  function clampPage(target: number): number {
    const tp = totalPage.value
    if (tp <= 0) return Math.max(1, target)
    return Math.max(1, Math.min(target, tp))
  }

  function updateFinished(mode: 'replace' | 'append') {
    if (total.value <= 0) {
      finished.value = false
      return
    }
    if (mode === 'append') {
      finished.value = list.value.length >= total.value
    } else {
      finished.value = page.value >= totalPage.value
    }
  }

  async function doFetch(
    params: TParams,
    mode: 'replace' | 'append',
  ): Promise<TResponse> {
    cancel()

    const merged = {
      ...params,
      [pageKey]: page.value,
      [pageSizeKey]: pageSize.value,
    } as TParams

    lastParams = params
    lastMode = mode
    loading.value = true
    error.value = null

    const request = fetcher(merged)
    pending = request

    try {
      const response = await request
      const { list: items, total: t } = extractData(response)

      total.value = t
      calcTotalPage()

      if (mode === 'append') {
        list.value = [...list.value, ...items]
      } else {
        list.value = items
      }

      updateFinished(mode)

      return response
    } catch (e) {
      const err = e instanceof Error ? e : new Error(String(e))
      error.value = err
      throw err
    } finally {
      loading.value = false
      if (pending === request) pending = null
    }
  }

  /* ── public API ── */

  async function run(params: TParams): Promise<TResponse> {
    page.value = defaultPage
    finished.value = false
    return doFetch(params, 'replace')
  }

  async function next(
    params?: TParams,
  ): Promise<TResponse | null> {
    if (loading.value) return null
    if (
      totalPage.value > 0 &&
      page.value >= totalPage.value
    )
      return null

    const prevPage = page.value
    page.value++

    try {
      return await doFetch(params ?? lastParams!, 'replace')
    } catch (e) {
      page.value = prevPage
      throw e
    }
  }

  async function prev(
    params?: TParams,
  ): Promise<TResponse | null> {
    if (loading.value) return null
    if (page.value <= 1) return null

    const prevPage = page.value
    page.value--

    try {
      return await doFetch(params ?? lastParams!, 'replace')
    } catch (e) {
      page.value = prevPage
      throw e
    }
  }

  async function jumpPage(
    target: number,
    params?: TParams,
  ): Promise<TResponse | null> {
    if (loading.value) return null

    const clamped = clampPage(target)
    if (clamped === page.value) return null

    const prevPage = page.value
    page.value = clamped

    try {
      return await doFetch(params ?? lastParams!, 'replace')
    } catch (e) {
      page.value = prevPage
      throw e
    }
  }

  async function loadMore(
    params?: TParams,
  ): Promise<TResponse | null> {
    if (loading.value || finished.value) return null

    const prevPage = page.value
    page.value++

    try {
      return await doFetch(params ?? lastParams!, 'append')
    } catch (e) {
      page.value = prevPage
      throw e
    }
  }

  async function reload(): Promise<TResponse | null> {
    if (!lastParams) return null
    return doFetch(lastParams, lastMode)
  }

  function reset() {
    cancel()
    page.value = defaultPage
    pageSize.value = defaultPageSize
    list.value = []
    total.value = 0
    totalPage.value = 0
    finished.value = false
    error.value = null
    lastParams = null
    lastMode = 'replace'
  }

  onUnmounted(cancel)

  return {
    loading,
    error,
    list,
    page,
    pageSize,
    total,
    totalPage,
    finished,
    run,
    next,
    prev,
    jumpPage,
    loadMore,
    reload,
    cancel,
    reset,
  }
}

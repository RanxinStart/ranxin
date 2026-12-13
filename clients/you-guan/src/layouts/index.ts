export const layouts = {
  EmptyLayout: defineAsyncComponent(() => import("@/layouts/EmptyLayout.vue")),
  IndexLayout: defineAsyncComponent(() => import("@/layouts/IndexLayout.vue")),
} as const;

export type TLayoutKey = keyof typeof layouts;

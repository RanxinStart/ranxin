<script setup lang="ts">
import { ArrowRight, Search } from "@lucide/vue";
import RuleCatalogFilters from "@/components/rules/RuleCatalogFilters.vue";
import type { useRuleFilter } from "@/components/rules/useRuleFilter";

const props = defineProps<{ filter: ReturnType<typeof useRuleFilter> }>();
const emit = defineEmits<{ browse: [id: string]; reset: [] }>();
const { groups, categoryLabel } = props.filter;
</script>

<template>
  <section class="px-3 pb-4 @min-[650px]:px-5" data-rules-home>
    <div class="sticky top-0 z-1 border-b border-line bg-surface py-2.5">
      <RuleCatalogFilters
        :filter="filter"
        @browse="emit('browse', $event)"
        @reset="emit('reset')"
      />
    </div>
    <div v-if="!groups.length" class="py-10 text-center text-sm text-ink-soft">
      <Search :size="24" class="mx-auto mb-3" aria-hidden="true" />
      <p>没有匹配的规则。</p>
      <button type="button" class="btn-quiet mt-3" @click="emit('reset')">清除筛选</button>
    </div>
    <section v-for="group in groups" :key="group.id" :data-rules-home-group="group.id" class="mt-4">
      <h3 class="flex items-baseline gap-2 text-base font-semibold">
        {{ group.title }}
        <span class="text-xs font-normal text-ink-soft">{{ group.documents.length }}</span>
      </h3>
      <p class="mb-2 mt-0.5 text-xs leading-5 text-ink-soft">{{ group.description }}</p>
      <div
        :class="
          group.id === 'decisions-boundaries'
            ? 'grid gap-2 @min-[590px]:grid-cols-2 @min-[1100px]:grid-cols-3'
            : 'divide-y divide-line rounded-xl border border-line bg-surface/65'
        "
      >
        <RouterLink
          v-for="doc in group.documents"
          :key="doc.id"
          :to="'/rules/' + doc.id"
          :class="
            group.id === 'decisions-boundaries'
              ? 'rounded-lg border border-line bg-paper/40 p-3'
              : 'px-3 py-2'
          "
          class="group flex min-w-0 items-start justify-between gap-3 hover:bg-accent-soft/55 focus-visible:outline-offset-[-2px]"
        >
          <span class="min-w-0 [overflow-wrap:anywhere]">
            <span
              v-if="group.id === 'decisions-boundaries'"
              class="mb-1 block text-[11px] font-medium text-accent"
              >{{
                categoryLabel(doc)
              }}</span
            >
            <span class="block text-sm font-semibold">{{ doc.title }}</span>
            <span class="mt-1 block text-xs leading-5 text-ink-soft">{{ doc.purpose }}</span>
          </span>
          <ArrowRight
            :size="14"
            class="mt-1 shrink-0 text-ink-soft group-hover:text-accent"
            aria-hidden="true"
          />
        </RouterLink>
      </div>
    </section>
  </section>
</template>

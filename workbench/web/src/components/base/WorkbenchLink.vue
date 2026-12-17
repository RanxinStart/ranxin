<script setup lang="ts">
import { computed } from "vue";
import { embeddedBridge } from "@/composables/useEmbeddedBrowser";
import { useWindowCommands } from "@/composables/useWindowCommands";
import { browserRequest, filePreview, requestPreview } from "@/lib/webTargets";

const props = defineProps<{
  href: string | null | undefined;
  external?: boolean;
  label?: string;
}>();
const requestWindow = useWindowCommands();
const target = computed(() => {
  if (!props.href) return;
  let url: URL;
  try {
    url = new URL(props.href, location.origin);
  } catch {
    return;
  }
  if (filePreview(url, location.origin)) return { kind: "preview", url } as const;
  if (
    embeddedBridge &&
    url.origin !== location.origin &&
    ["http:", "https:"].includes(url.protocol) &&
    !url.username &&
    !url.password
  )
    return { kind: "browser", url } as const;
});

function open() {
  const entry = target.value;
  if (!entry) return;
  if (entry.kind === "preview") {
    const preview = requestPreview(entry.url, location.origin);
    if (preview) requestWindow({ type: "open", target: preview.path });
  } else {
    browserRequest.value = new URL(entry.url.href);
    requestWindow({ type: "open", target: "/browser" });
  }
}
</script>
<template>
  <button v-if="target" type="button" :data-open-web="target.kind" @click="open">
    <slot>{{ label }}</slot>
  </button>
  <a
    v-else
    :href="href ?? undefined"
    :target="external ? '_blank' : undefined"
    :rel="external ? 'noopener noreferrer' : undefined"
    ><slot>{{ label }}</slot></a
  >
</template>

import { useTimeoutFn } from "@vueuse/core";
import type { Ref } from "vue";
import { ref } from "vue";
import { copyText } from "@/lib/clipboard";
import { buildInstallPrompt, buildUseSkillPrompt } from "@/lib/skillPrompt";
import type { ReleaseDto } from "@/types/skill";

export function useSkillCopy(notice: Ref<string>) {
  const copiedKey = ref("");
  const copiedInstall = ref(false);
  const manualCopy = ref("");
  const copyTimer = useTimeoutFn(
    () => {
      copiedKey.value = "";
      copiedInstall.value = false;
    },
    2300,
    { immediate: false },
  );

  async function deliver(text: string): Promise<boolean> {
    if (await copyText(text)) return true;
    manualCopy.value = text;
    return false;
  }

  async function copySkill(release: ReleaseDto) {
    const prompt = buildUseSkillPrompt(release, window.location.origin);
    if (await deliver(prompt)) {
      copiedKey.value = `${release.name}@${release.version}`;
      copyTimer.start();
      notice.value = `已复制「${release.name} ${release.version}」使用指令，粘贴给 Agent 即可调用。`;
    }
  }

  async function copyInstall() {
    if (await deliver(buildInstallPrompt(window.location.origin))) {
      copiedInstall.value = true;
      copyTimer.start();
      notice.value = "主技能安装指令已复制，粘贴给 Agent 即可安装或更新。";
    }
  }

  return { copiedKey, copiedInstall, manualCopy, copySkill, copyInstall };
}

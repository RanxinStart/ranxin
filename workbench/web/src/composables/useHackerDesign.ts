import type { CSSProperties, Ref } from "vue";
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import type { RuleDesign } from "@/types/rules";

export function useHackerDesign(design: Readonly<Ref<RuleDesign>>) {
  const theme = ref<"green" | "amber">("green");
  const paused = ref(false);
  const reducedMotion = ref(false);
  const busy = ref(false);
  const selectedChoice = ref<number | null>(null);
  const reply = ref("REM 选择一个叙事分支；仅为文案示意。");
  const selectedArtwork = ref(0);
  const selectedArtworkName = ref("LOCK");
  const artwork = ref(
    [
      "     .------.\n     | .--. |\n  .--'-'--'--'--.\n  |  ##  ##  |\n  |  ##()##  |\n  |  ######  |\n  '----------'",
      "     _..-----.._\n  .-'   .--.    '-.\n (     ( @@ )      )\n  '-..__'--'__..-'",
      " .-------------------.\n | READY.            |\n | LOAD \"GHOST\",8,1   |\n | > _               |\n '-------------------'\n      /_________\\",
    ][0],
  );
  const loadMessage = ref('LOAD "LOCK",8,1');
  const bootLines = [
    "LOADING GHOST.SYS ...",
    "MEMORY CHECK .......... 64K OK",
    "CARRIER SIGNAL ........ FOUND",
    "[####################] 100%",
    "",
    "READY.",
  ];
  const bootText = ref(bootLines.join("\n"));
  const decodedText = ref("GH0ST-L1NE-84");
  const decodeProgress = ref("[####################] 100%");
  const grantedDialog = ref<HTMLDialogElement | null>(null);
  const deniedDialog = ref<HTMLDialogElement | null>(null);
  const mediaQuery = ref<MediaQueryList | null>(null);

  interface Sequence {
    frame: number;
    frames: number;
    interval: number;
    draw: (frame: number) => void;
    finish: () => void;
  }

  let sequence: Sequence | null = null;
  let sequenceTimer: number | undefined;

  const samples = computed(() => design.value.gallery?.samples ?? []);
  const typography = computed(() => design.value.typography ?? []);
  const themeStyle = computed(
    () =>
      ({
        "--gh-transition": `${design.value.gallery?.motion.transitionMs ?? 180}ms`,
      }) as CSSProperties,
  );
  const previewCards = computed(() => {
    const items = design.value.workflow ?? design.value.views;
    return items?.map((item) => ({
      title: item.title ?? "",
      body: item.body ?? item.note ?? "",
    }));
  });

  function clearTimer() {
    if (sequenceTimer !== undefined) {
      window.clearTimeout(sequenceTimer);
      sequenceTimer = undefined;
    }
  }

  function completeSequence() {
    clearTimer();
    const active = sequence;
    sequence = null;
    busy.value = false;
    active?.finish();
  }

  function scheduleFrame() {
    if (paused.value || !sequence) return;
    clearTimer();
    sequenceTimer = window.setTimeout(() => {
      if (!sequence || paused.value) return;
      sequence.draw(sequence.frame);
      if (sequence.frame >= sequence.frames) {
        completeSequence();
        return;
      }
      sequence.frame += 1;
      scheduleFrame();
    }, sequence.interval);
  }

  function runSequence(
    frames: number,
    interval: number,
    draw: Sequence["draw"],
    finish: () => void,
  ) {
    completeSequence();
    paused.value = false;
    if (reducedMotion.value) {
      draw(frames);
      finish();
      return;
    }
    sequence = { frame: 0, frames, interval, draw, finish };
    busy.value = true;
    scheduleFrame();
  }

  function replayBoot() {
    bootText.value = "";
    runSequence(
      bootLines.length,
      240,
      (frame) => {
        bootText.value = bootLines.slice(0, frame).join("\n");
      },
      () => {
        bootText.value = bootLines.join("\n");
      },
    );
  }

  function runDecode() {
    decodedText.value = "";
    decodeProgress.value = "[--------------------] 0%";
    const target = "GH0ST-L1NE-84";
    runSequence(
      40,
      40,
      (frame) => {
        const count = Math.floor((target.length * frame) / 40);
        decodedText.value = `${target.slice(0, count)}${"?#01".repeat(4).slice(0, target.length - count)}`;
        const bars = Math.round(frame / 2);
        decodeProgress.value = `[${"#".repeat(bars)}${"-".repeat(20 - bars)}] ${Math.round(frame * 2.5)}%`;
      },
      () => {
        decodedText.value = target;
        decodeProgress.value = "[####################] 100%";
      },
    );
  }

  function selectArtwork(index: number) {
    completeSequence();
    const names = ["LOCK", "EYE", "TERMINAL"];
    const pictures = [
      "     .------.\n     | .--. |\n  .--'-'--'--'--.\n  |  ##  ##  |\n  |  ##()##  |\n  |  ######  |\n  '----------'",
      "     _..-----.._\n  .-'   .--.    '-.\n (     ( @@ )      )\n  '-..__'--'__..-'",
      " .-------------------.\n | READY.            |\n | LOAD \"GHOST\",8,1   |\n | > _               |\n '-------------------'\n      /_________\\",
    ];
    const artworkIndex = Math.max(0, Math.min(index, names.length - 1));
    const pictureName = names[artworkIndex] ?? "LOCK";
    const picture = pictures[artworkIndex] ?? pictures[0] ?? "";
    selectedArtwork.value = artworkIndex;
    selectedArtworkName.value = pictureName;
    loadMessage.value = `LOAD "${selectedArtworkName.value}",8,1`;
    artwork.value = "";
    const lines = picture.split("\n");
    runSequence(
      lines.length,
      40,
      (frame) => {
        artwork.value = lines.slice(0, frame).join("\n");
      },
      () => {
        artwork.value = picture;
      },
    );
  }

  function chooseReply(index: number) {
    completeSequence();
    const replies = [
      '100 PRINT "暗号正确。线路已接通。" · 虚构示意',
      "200 REM 对面没有声音，只有轻轻的电流声。 · 虚构示意",
      "300 END / READY. · 虚构示意",
    ];
    selectedChoice.value = index;
    reply.value = replies[index] ?? "REM 选择一个叙事分支；仅为文案示意。";
  }

  function skipMotion() {
    completeSequence();
  }

  function togglePause() {
    paused.value = !paused.value;
    if (paused.value) {
      clearTimer();
    } else {
      scheduleFrame();
    }
  }

  function syncReducedMotion(event: MediaQueryList | MediaQueryListEvent) {
    reducedMotion.value = event.matches;
    if (event.matches) completeSequence();
  }

  function openDialog(dialog: HTMLDialogElement | null) {
    if (dialog && !dialog.open) dialog.showModal();
  }

  function closeDialog(dialog: HTMLDialogElement | null) {
    if (dialog?.open) dialog.close();
  }

  onMounted(() => {
    mediaQuery.value = window.matchMedia("(prefers-reduced-motion: reduce)");
    syncReducedMotion(mediaQuery.value);
    mediaQuery.value.addEventListener("change", syncReducedMotion);
  });

  onBeforeUnmount(() => {
    clearTimer();
    sequence = null;
    mediaQuery.value?.removeEventListener("change", syncReducedMotion);
  });

  return {
    theme,
    paused,
    busy,
    selectedChoice,
    reply,
    selectedArtwork,
    selectedArtworkName,
    artwork,
    loadMessage,
    bootText,
    decodedText,
    decodeProgress,
    grantedDialog,
    deniedDialog,
    samples,
    typography,
    themeStyle,
    previewCards,
    replayBoot,
    runDecode,
    selectArtwork,
    chooseReply,
    skipMotion,
    togglePause,
    openDialog,
    closeDialog,
  };
}

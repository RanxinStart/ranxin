import { type DesktopPortraitId, desktopPortraitIds } from "@shared/preferences";
import { usePreference } from "@/lib/desktopPreferences";
import silver from "./desktop-character.png";
import reader from "./desktop-reader.png";

export const portraits = {
  silver: {
    label: "银枝叠裾",
    src: silver,
    ratio: 4 / 3,
    focus: "64%",
    orbit: "57%",
  },
  reader: {
    label: "春日读书",
    src: reader,
    ratio: 3 / 2,
    focus: "72%",
    orbit: "70%",
  },
} satisfies Record<
  DesktopPortraitId,
  {
    label: string;
    src: string;
    ratio: number;
    focus: string;
    orbit: string;
  }
>;

export function useDesktopPortrait() {
  return usePreference<DesktopPortraitId>("ranxin:v5:desktop:portrait:1", "silver", {
    serializer: {
      read: (value) => desktopPortraitIds.find((id) => id === value) ?? "silver",
      write: (value) => value,
    },
  });
}

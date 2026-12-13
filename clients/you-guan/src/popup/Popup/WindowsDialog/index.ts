import {
  useFunctionComponent,
  FnComponentProps,
} from "@stardev/fn-component-gen";
import WindowsDialog from "./WindowsDialog.vue";

type TWindowsDialogProps = Partial<FnComponentProps<typeof WindowsDialog>>;
type TWindowsDialogResult = {
  confirmed?: boolean;
  data?: any;
};
export function usePopupWindowsDialog(
  props: TWindowsDialogProps = {}
): Promise<TWindowsDialogResult> {
  return useFunctionComponent({
    component: WindowsDialog,
    props,
  }) as Promise<TWindowsDialogResult>;
}

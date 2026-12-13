import { useFunctionComponent } from "@stardev/fn-component-gen";
import ConfirmDialog from "@/popup/common/ConfirmDialog.vue";

export interface ConfirmOptions {
  title?: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  variant?: "danger" | "warning" | "info";
}

/**
 * 函数式确认弹框，替代 window.confirm
 * @returns Promise<boolean> true=确认, false=取消
 */
export async function useConfirm(options: ConfirmOptions): Promise<boolean> {
  try {
    const result = await useFunctionComponent({
      component: ConfirmDialog,
      props: options as unknown as { [x: number]: unknown },
    });
    return result === true;
  } catch {
    return false;
  }
}

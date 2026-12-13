import {
  useFunctionComponent,
  FnComponentProps,
} from "@stardev/fn-component-gen";
import ContextMenu from "./ContextMenu.vue";

type TContextMenuProps = Partial<FnComponentProps<typeof ContextMenu>>;

type TContextMenuResult = {
  selectedKey?: string | number;
  selectedOption?: any;
};

export function usePopupContextMenu(
  props: TContextMenuProps
): Promise<TContextMenuResult> {
  return useFunctionComponent({
    component: ContextMenu,
    props,
  }) as Promise<TContextMenuResult>;
}

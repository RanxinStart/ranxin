import {
  useFunctionComponent,
  FnComponentProps,
} from "@stardev/fn-component-gen";
import ImagePreview from "./ImagePreview.vue";

type TImagePreviewProps = Partial<FnComponentProps<typeof ImagePreview>>;
export function usePopupImagePreview(props: TImagePreviewProps) {
  return useFunctionComponent({
    component: ImagePreview,
    props,
  });
}

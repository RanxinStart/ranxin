import {
  useFunctionComponent,
  FnComponentProps,
} from "@stardev/fn-component-gen";
import AddImage from "./AddImage.vue";

type TAddImageProps = Partial<FnComponentProps<typeof AddImage>>;
type TAddImageResult = {
  imageBase64?: string;
};
export function usePopupAddImage(
  props: TAddImageProps = {}
): Promise<TAddImageResult> {
  return useFunctionComponent({
    component: AddImage,
    props,
  }) as Promise<TAddImageResult>;
}

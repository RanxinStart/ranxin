import {
  useFunctionComponent,
  FnComponentProps,
} from "@stardev/fn-component-gen";
import RadioGroup from "./RadioGroup.vue";

type TRadioGroupProps = Partial<FnComponentProps<typeof RadioGroup>>;
export function usePopupRadioGroup(props: TRadioGroupProps) {
  return useFunctionComponent({
    component: RadioGroup,
    props,
  });
}

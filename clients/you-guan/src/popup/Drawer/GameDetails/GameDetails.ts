import {
  useFunctionComponent,
  FnComponentProps,
} from "@stardev/fn-component-gen";
import GameDetails from "./GameDetails.vue";

type TGameDetailsProps = Partial<FnComponentProps<typeof GameDetails>>;
export function usePopupGameDetails(props: TGameDetailsProps) {
  return useFunctionComponent({
    component: GameDetails,
    props,
  });
}

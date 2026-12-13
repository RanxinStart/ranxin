import type { DefineComponent } from "vue";

export type FnComponentProps<
  T = DefineComponent<any, any, any, any, any, any, any, any, any, any, any>
> = Pick<InstanceType<T>["$props"], keyof Omit<InstanceType<T>, `$${string}`>>;

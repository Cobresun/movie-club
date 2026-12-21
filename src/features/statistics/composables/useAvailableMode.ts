import {
  computed,
  type MaybeRefOrGetter,
  type Ref,
  shallowRef,
  toValue,
  type WritableComputedRef,
} from "vue";

export interface ModeOption<T extends string> {
  value: T;
  label: string;
}

/**
 * The selected tab of a widget whose tabs come and go with its data: the
 * viewer's choice while that tab is offered, the first one offered otherwise.
 */
export function useAvailableMode<T extends string>(
  options: MaybeRefOrGetter<readonly ModeOption<T>[]>,
  initial: T,
): WritableComputedRef<T> {
  const selected: Ref<T> = shallowRef<T>(initial);
  return computed({
    get: () => {
      const values = toValue(options).map(({ value }) => value);
      return values.includes(selected.value) ? selected.value : (values.at(0) ?? initial);
    },
    set: (value) => {
      selected.value = value;
    },
  });
}

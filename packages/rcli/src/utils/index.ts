export function getCommandArgs() {
  return process.argv.slice(2);
}

export function getCommandArg(index: 0) {
  return process.argv.slice(2)[index];
}

export function strategy<T extends string>(
  strategyMap: { [key in T]?: (params?: any) => void },
  value: T,
  params?: any
) {
  const strategyFn = strategyMap[value];
  if (typeof strategyFn === "function") {
    strategyFn(params);
  }
}

export const randomRange = (range1: number, range2: number) => {
  const max = Math.max(range1, range2);
  const min = Math.min(range1, range2);
  return Math.random() * (max - min) + min;
};

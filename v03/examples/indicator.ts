export function indicator(reading: number, threshold: number): number {
  return reading >= threshold ? 1 : 0;
}

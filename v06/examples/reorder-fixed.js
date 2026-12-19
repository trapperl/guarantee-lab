export function reorder(stock, threshold) {
  if (stock <= threshold) {
    return 1;
  }
  return 0;
}

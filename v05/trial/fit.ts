function fit(size: number, space: number): number {
  if (size > space) {
    return 0;
  }
  if (size < space) {
    return 1;
  }
  return 2;
}

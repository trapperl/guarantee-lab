export function fulfill(requested: number, stock: number): number {
  if (requested <= stock) {
    return requested;
  }
  return 0;
}

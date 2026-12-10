/** One page of a list, with the page clamped into the list's range. */
export function pageOf<T>(items: readonly T[], page: number, size: number) {
  const perPage = Math.max(1, Math.floor(size));
  const count = Math.max(1, Math.ceil(items.length / perPage));
  const index = Math.min(Math.max(0, Math.floor(page) || 0), count - 1);
  return {
    items: items.slice(index * perPage, (index + 1) * perPage),
    page: index,
    count,
  };
}

/** Every row of a query, 1,000 at a time (the API never returns more than that in one answer, and does not say it cut the
 *  list short). `make` builds the query afresh for each page and must sort by something unique, so no row is skipped. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the query builder's own type depends on the table
export async function allRows<T>(make: () => any): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await make().range(from, from + 999);
    if (error) throw new Error(error.message);
    rows.push(...((data ?? []) as T[]));
    if ((data ?? []).length < 1000) return rows;
  }
}

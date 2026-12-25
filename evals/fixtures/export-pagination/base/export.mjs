// Send every row in order. Return the total only after all writes succeed.
// writePage accepts up to 100 rows at a time and rejects on failure.
export async function exportRows(rows, writePage) {
  for (const row of rows) await writePage([row]);
  return rows.length;
}

// Send every row in order. Return the total only after all writes succeed.
// writePage accepts up to 100 rows at a time and rejects on failure.
export async function exportRows(rows, writePage) {
  for (let offset = 0; offset < rows.length; offset += 100) {
    await writePage(rows.slice(offset, offset + 100));
  }
  return rows.length;
}

/** Preserve a long user prompt in full, split into labelled parts so
 * free provider context windows can plan and implement section by
 * section without silently dropping the middle or the end. */
export const SPEC_CHUNK_CHARS = 8000;
export function chunkSpec(goal: string, size = SPEC_CHUNK_CHARS): string[] {
  if (goal.length <= size) return [goal];
  const chunks: string[] = [];
  let rest = goal;
  while (rest.length > size) {
    let cut = rest.lastIndexOf("\n\n", size);
    if (cut < size / 2) cut = rest.lastIndexOf("\n", size);
    if (cut < size / 2) cut = rest.lastIndexOf(". ", size);
    if (cut < size / 2) cut = size;
    chunks.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) chunks.push(rest);
  return chunks;
}
export function specBrief(goal: string): string {
  const chunks = chunkSpec(goal);
  if (chunks.length === 1) return goal;
  return "FULL USER SPECIFICATION in " + chunks.length + " parts. Read every part before planning or implementing. Later parts refine earlier parts. Do not drop any requirement.\n\n" +
    chunks.map((c, i) => "[SPEC PART " + (i + 1) + " OF " + chunks.length + "]\n" + c).join("\n\n");
}

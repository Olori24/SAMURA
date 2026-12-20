/**
 * Build goals need synthesis to CREATE complete runnable files, not to
 * summarise tool evidence. A build goal planned as zero or one web read
 * and synthesised with "answer only from evidence, be concise" delivers
 * an empty or trivial answer with no files. Detect those goals so the
 * agent routes them to the code contract and verifies real files exist
 * before anything is called delivered.
 */
export function isBuildGoal(goal: string): boolean {
  const text = goal.toLowerCase();
  if (/\b(complete runnable files|runnable (app|application|software|files)|fully developed software|complete (app|application|software))\b/.test(text)) {
    return true;
  }
  const buildVerb = /\b(build|create|develop|make|write|generate|code|implement)\b/.test(text);
  const buildTarget = /\b(app|application|software|website|web ?site|dashboard|api|backend|frontend|full[- ]?stack|platform|system|tool|game|bot|service|portal|store|shop|tracker|manager)\b/.test(text);
  return buildVerb && buildTarget;
}

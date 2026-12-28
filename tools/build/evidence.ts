export function totals(report: string) {
  const result: Record<string, number> = {};
  for (const key of ['tests', 'pass', 'fail', 'cancelled', 'skipped', 'todo']) {
    const matches = [...report.matchAll(new RegExp(`^# ${key} ([0-9]+)$`, 'gm'))];
    if (matches.length !== 1) throw new Error(`Incomplete or ambiguous TAP summary: ${key}`);
    result[key] = Number(matches[0][1]);
  }
  if (!result.tests || result.pass !== result.tests || ['fail', 'cancelled', 'skipped', 'todo'].some(key => result[key] !== 0)) throw new Error('Tests did not all pass without skips');
  return result;
}

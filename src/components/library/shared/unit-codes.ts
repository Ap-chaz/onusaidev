const EQUIVALENT_UNIT_CODE_GROUPS: readonly (readonly string[])[] = [
  ["LLB106", "LLB115"],
];

const EQUIVALENT_CODE_MAP = new Map<string, readonly string[]>(
  EQUIVALENT_UNIT_CODE_GROUPS.flatMap((group) => group.map((code) => [code, group] as const)),
);

export function getEquivalentUnitCodes(code: string | null | undefined): readonly string[] {
  if (!code) return [];
  return EQUIVALENT_CODE_MAP.get(code) ?? [code];
}

export function expandUnitCodes(codes: Iterable<string>): Set<string> {
  const expanded = new Set<string>();
  for (const code of codes) {
    for (const alias of getEquivalentUnitCodes(code)) {
      expanded.add(alias);
    }
  }
  return expanded;
}

export function matchesSharedUnitCode(
  sharedUnitCode: string | null | undefined,
  unitCode: string | null | undefined,
): boolean {
  if (!sharedUnitCode || !unitCode) return false;
  if (sharedUnitCode === unitCode) return true;
  return getEquivalentUnitCodes(unitCode).includes(sharedUnitCode);
}

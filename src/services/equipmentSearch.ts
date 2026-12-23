export interface SearchableEquipment {
  nome?: string | null;
  numero_patrimonio?: string | null;
  numero_serie?: string | null;
  imei?: string | null;
  aluno_atual?: string | null;
  nome_professor_atual?: string | null;
}

export function normalizeSearchText(value: string): string {
  return value.trim().toLocaleLowerCase('pt-BR').normalize('NFD').replace(/\p{Diacritic}/gu, '');
}

export function compactSearchToken(value: string): string {
  return normalizeSearchText(value).replace(/[^\p{L}\p{N}]/gu, '');
}

export function matchesEquipmentSearch(
  item: SearchableEquipment,
  normalizedQuery: string,
  compactQuery = compactSearchToken(normalizedQuery),
): boolean {
  if (!normalizedQuery) return true;

  // Números curtos (1 a 3 dígitos, ex.: "5", "05", "21") filtram apenas pelo número/nome do equipamento,
  // evitando trazer vários aparelhos cujo patrimônio, série ou IMEI contenha "21" no meio.
  if (/^\d{1,3}$/.test(normalizedQuery)) {
    const normalizedName = normalizeSearchText(item.nome ?? '');
    if (normalizedName.includes(normalizedQuery)) return true;
    const trailingDigits = normalizedName.match(/(\d+)\s*$/);
    if (trailingDigits?.[1] && Number(trailingDigits[1]) === Number(normalizedQuery)) return true;
    return normalizeSearchText(item.numero_patrimonio ?? '') === normalizedQuery;
  }

  const haystack = normalizeSearchText(
    `${item.nome ?? ''} ${item.numero_patrimonio ?? ''} ${item.numero_serie ?? ''} ${item.imei ?? ''} ${item.aluno_atual ?? ''} ${item.nome_professor_atual ?? ''}`,
  );
  if (haystack.includes(normalizedQuery)) return true;
  if (!compactQuery) return false;
  return (
    compactSearchToken(item.numero_patrimonio ?? '').includes(compactQuery) ||
    compactSearchToken(item.numero_serie ?? '').includes(compactQuery) ||
    compactSearchToken(item.imei ?? '').includes(compactQuery) ||
    compactSearchToken(item.nome ?? '').includes(compactQuery)
  );
}

export function filterEquipmentByQuery<T extends SearchableEquipment>(items: T[], rawQuery: string): T[] {
  const normalizedQuery = normalizeSearchText(rawQuery);
  if (!normalizedQuery) return items;
  const compactQuery = compactSearchToken(rawQuery);
  return items.filter(item => matchesEquipmentSearch(item, normalizedQuery, compactQuery));
}

export function formatEquipmentCodes(
  item: Pick<SearchableEquipment, 'imei' | 'numero_patrimonio' | 'numero_serie'>,
): string {
  const parts: string[] = [];
  if (item.imei?.trim()) parts.push(`IMEI: ${item.imei.trim()}`);
  if (item.numero_patrimonio?.trim()) parts.push(`Patrimônio: ${item.numero_patrimonio.trim()}`);
  if (item.numero_serie?.trim()) parts.push(`Série: ${item.numero_serie.trim()}`);
  return parts.length > 0 ? parts.join('  ·  ') : 'Sem série / patrimônio informado';
}

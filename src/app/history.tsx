import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Redirect, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import {
  Timestamp,
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  startAfter,
  where,
  type DocumentData,
  type QueryConstraint,
  type QueryDocumentSnapshot,
} from '../services/firestore';
import { useAuth } from '../contexts/AuthContext';
import { Button, Card, Field, Header, Screen, SheetModal, StatusPill } from '../components/UI';
import { QrScannerView } from '../components/QrScannerView';
import { db } from '../services/firebase';
import { editOccurrence, findEquipmentByQr, subscribeToAllEquipment } from '../services/inventory';
import { exportCsv, toCsv } from '../services/reports';
import type { EquipamentoComId, RegistroHistorico } from '../types/domain';
import { colors } from '../theme';

const RECENT_PAGE_SIZE = 80;
const DEEP_SEARCH_BATCH = 250;
const GROUP_RENDER_STEP = 40;

type Scope = 'mine' | 'all';
type DateMode = 'recent' | 'today' | 'yesterday' | 'week' | 'custom';
type StatusFilter = 'all' | 'open' | 'occurrence';

type HistoryItem = RegistroHistorico & {
  documentId: string;
  nome_equipamento?: string;
  numero_patrimonio?: string;
  nome_sala?: string;
  tipo?: string;
};

interface ClassSubgroup {
  key: string;
  teacherLabel: string;
  roomLabel: string;
  timeRange: string;
  openCount: number;
  occurrenceCount: number;
  items: HistoryItem[];
}

interface DayGroup {
  dayKey: string;
  title: string;
  subtitle: string;
  total: number;
  openCount: number;
  occurrenceCount: number;
  subgroups: ClassSubgroup[];
}

function normalizeText(value: string): string {
  return value.trim().toLocaleLowerCase('pt-BR').normalize('NFD').replace(/\p{Diacritic}/gu, '');
}

function compactToken(value: string): string {
  return normalizeText(value).replace(/[^\p{L}\p{N}]/gu, '');
}

function resolveRecordCodes(
  record: HistoryItem,
  equipmentById: Map<string, EquipamentoComId>,
): { patrimony: string; serial: string; imei: string } {
  const equipId = record.id_equipamento?.id ?? '';
  const equip = equipId ? equipmentById.get(equipId) : undefined;
  return {
    patrimony: (record.numero_patrimonio || equip?.numero_patrimonio || '').trim(),
    serial: (record.numero_serie || equip?.numero_serie || '').trim(),
    imei: (record.imei || equip?.imei || '').trim(),
  };
}

function matchesHistoryRecord(
  record: HistoryItem,
  normalizedQuery: string,
  compactQuery: string,
  equipmentById: Map<string, EquipamentoComId>,
): boolean {
  const { patrimony, serial, imei } = resolveRecordCodes(record, equipmentById);

  if (/^\d{1,3}$/.test(normalizedQuery)) {
    const normalizedName = normalizeText(record.nome_equipamento ?? '');
    if (normalizedName.includes(normalizedQuery)) return true;
    const trailingDigits = normalizedName.match(/(\d+)\s*$/);
    if (trailingDigits?.[1] && Number(trailingDigits[1]) === Number(normalizedQuery)) return true;
    return normalizeText(patrimony) === normalizedQuery;
  }

  const dateStr = record.data_hora_retirada?.toDate?.()?.toLocaleDateString('pt-BR') ?? '';
  const haystack = normalizeText(
    `${record.nome_equipamento ?? ''} ${patrimony} ${serial} ${imei} ${record.nome_aluno ?? ''} ${record.nome_professor ?? ''} ${record.email_professor ?? ''} ${record.nome_sala ?? ''} ${record.ocorrencia ?? ''} ${dateStr}`,
  );
  if (haystack.includes(normalizedQuery)) return true;
  if (!compactQuery) return false;
  return (
    compactToken(patrimony).includes(compactQuery) ||
    compactToken(serial).includes(compactQuery) ||
    compactToken(imei).includes(compactQuery) ||
    compactToken(record.nome_equipamento ?? '').includes(compactQuery)
  );
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
}

function endOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999);
}

function formatDateInput(date: Date): string {
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  return `${day}/${month}/${year}`;
}

function parseBrDate(value: string): Date | null {
  const clean = value.trim();
  if (!clean) return null;
  const parts = clean.split('/').map(Number);
  if (parts.length !== 3 || parts.some(part => !Number.isFinite(part))) return null;
  const [day, month, year] = parts;
  if (year < 2000 || year > 2100) return null;
  const parsed = new Date(year, month - 1, day);
  if (parsed.getFullYear() !== year || parsed.getMonth() !== month - 1 || parsed.getDate() !== day) {
    return null;
  }
  return parsed;
}

function toDayKey(date: Date | undefined): string {
  if (!date) return 'sem-data';
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatDayHeading(date: Date | undefined, todayKey: string, yesterdayKey: string): { title: string; subtitle: string } {
  if (!date) return { title: 'Data indisponível', subtitle: '' };
  const key = toDayKey(date);
  const formattedDate = formatDateInput(date);
  const weekday = date.toLocaleDateString('pt-BR', { weekday: 'long' });
  if (key === todayKey) {
    return { title: `Hoje · ${formattedDate}`, subtitle: weekday };
  }
  if (key === yesterdayKey) {
    return { title: `Ontem · ${formattedDate}`, subtitle: weekday };
  }
  return { title: formattedDate, subtitle: weekday };
}

function mergeUniqueRecords(existing: HistoryItem[], incoming: HistoryItem[]): HistoryItem[] {
  const map = new Map<string, HistoryItem>();
  for (const item of existing) map.set(item.documentId, item);
  for (const item of incoming) map.set(item.documentId, item);
  const merged = Array.from(map.values());
  merged.sort((a, b) => {
    const aMs = a.data_hora_retirada?.toMillis?.() ?? 0;
    const bMs = b.data_hora_retirada?.toMillis?.() ?? 0;
    return bMs - aMs;
  });
  return merged;
}

export default function HistoryRoute() {
  const { session, loading } = useAuth();
  const isAdmin = session?.profile.perfil === 'admin';

  const [scopeOverride, setScopeOverride] = useState<Scope | null>(null);
  const scope: Scope = scopeOverride ?? (isAdmin ? 'all' : 'mine');

  const [dateMode, setDateMode] = useState<DateMode>('recent');
  const [selectedDay, setSelectedDay] = useState<Date>(() => startOfDay(new Date()));
  const [customStart, setCustomStart] = useState(() => formatDateInput(new Date()));
  const [customEnd, setCustomEnd] = useState('');
  const [appliedRange, setAppliedRange] = useState<{ start: Date; end: Date } | null>(null);

  const [records, setRecords] = useState<HistoryItem[]>([]);
  const [allEquipment, setAllEquipment] = useState<EquipamentoComId[]>([]);
  const cursorRef = useRef<QueryDocumentSnapshot<DocumentData> | null>(null);
  const hasMoreRef = useRef(false);
  const requestIdRef = useRef(0);

  const [hasMore, setHasMore] = useState(false);
  const [loadingRows, setLoadingRows] = useState(false);
  const [deepSearching, setDeepSearching] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [roomFilter, setRoomFilter] = useState<string>('todas');
  const [error, setError] = useState('');

  const [collapsedDays, setCollapsedDays] = useState<Record<string, boolean>>({});
  const [expandedSubgroups, setExpandedSubgroups] = useState<Record<string, boolean>>({});
  const [subgroupLimits, setSubgroupLimits] = useState<Record<string, number>>({});

  const [occurrenceTarget, setOccurrenceTarget] = useState<HistoryItem | null>(null);
  const [occurrenceText, setOccurrenceText] = useState('');
  const [savingOccurrence, setSavingOccurrence] = useState(false);

  const [qrModalVisible, setQrModalVisible] = useState(false);
  const [scanningQr, setScanningQr] = useState(false);
  const [qrScanError, setQrScanError] = useState('');
  const [scannedDevice, setScannedDevice] = useState<{ equipment: EquipamentoComId; roomName: string } | null>(null);
  const [otherTeachersDeviceLoans, setOtherTeachersDeviceLoans] = useState(0);
  const qrBusyRef = useRef(false);

  const activeRange = useMemo((): { start: Date; end: Date } | null => {
    const now = new Date();
    if (dateMode === 'recent') return null;
    if (dateMode === 'today') {
      return { start: startOfDay(selectedDay), end: endOfDay(selectedDay) };
    }
    if (dateMode === 'yesterday') {
      return { start: startOfDay(selectedDay), end: endOfDay(selectedDay) };
    }
    if (dateMode === 'week') {
      const start = startOfDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6));
      return { start, end: endOfDay(now) };
    }
    return appliedRange;
  }, [dateMode, selectedDay, appliedRange]);

  const buildBaseConstraints = useCallback((): QueryConstraint[] => {
    const constraints: QueryConstraint[] = [];
    if (scope === 'mine') {
      constraints.push(where('email_professor', '==', session?.profile.email ?? ''));
    }
    if (activeRange) {
      constraints.push(where('data_hora_retirada', '>=', Timestamp.fromDate(activeRange.start)));
      constraints.push(where('data_hora_retirada', '<=', Timestamp.fromDate(activeRange.end)));
    }
    return constraints;
  }, [scope, session?.profile.email, activeRange]);

  const fetchRecords = useCallback(
    async (reset: boolean) => {
      if (!session) return;
      if (dateMode === 'custom' && !activeRange) return;

      const reqId = ++requestIdRef.current;
      setLoadingRows(true);
      setError('');

      try {
        if (scannedDevice) {
          // Consulta direta por id_equipamento (usa índice automático de campo único e traz todo o histórico do aparelho)
          const equipRef = doc(db, 'equipamentos', scannedDevice.equipment.documentId);
          const snapshot = await getDocs(
            query(collection(db, 'historico'), where('id_equipamento', '==', equipRef)),
          );
          if (reqId !== requestIdRef.current) return;
          const allDeviceItems = snapshot.docs.map(docSnap => ({ ...docSnap.data(), documentId: docSnap.id } as HistoryItem));
          const rangeFiltered = activeRange
            ? allDeviceItems.filter(item => {
                const ms = item.data_hora_retirada?.toMillis?.() ?? 0;
                return ms >= activeRange.start.getTime() && ms <= activeRange.end.getTime();
              })
            : allDeviceItems;

          const userEmailLower = (session.profile.email ?? '').toLowerCase();
          const mineItems = rangeFiltered.filter(item => item.email_professor?.toLowerCase() === userEmailLower);
          setOtherTeachersDeviceLoans(Math.max(0, rangeFiltered.length - mineItems.length));

          const scoped = scope === 'mine' ? mineItems : rangeFiltered;
          const sorted = mergeUniqueRecords([], scoped);
          setCollapsedDays({});
          setExpandedSubgroups({});
          setSubgroupLimits({});
          setRecords(sorted);
          cursorRef.current = null;
          hasMoreRef.current = false;
          setHasMore(false);
          return;
        }

        setOtherTeachersDeviceLoans(0);
        const baseConstraints = buildBaseConstraints();

        if (activeRange) {
          // Consulta direta por dia/período no Firestore: traz todos os empréstimos daquele período sem "Carregar mais"
          const rangeQuery = query(
            collection(db, 'historico'),
            ...baseConstraints,
            orderBy('data_hora_retirada', 'desc'),
          );
          const snapshot = await getDocs(rangeQuery);
          if (reqId !== requestIdRef.current) return;
          const items = snapshot.docs.map(docSnap => ({ ...docSnap.data(), documentId: docSnap.id } as HistoryItem));
          setCollapsedDays({});
          setExpandedSubgroups({});
          setSubgroupLimits({});
          setRecords(items);
          cursorRef.current = null;
          hasMoreRef.current = false;
          setHasMore(false);
        } else {
          const currentCursor = reset ? null : cursorRef.current;
          const recentQuery = !currentCursor
            ? query(
                collection(db, 'historico'),
                ...baseConstraints,
                orderBy('data_hora_retirada', 'desc'),
                limit(RECENT_PAGE_SIZE),
              )
            : query(
                collection(db, 'historico'),
                ...baseConstraints,
                orderBy('data_hora_retirada', 'desc'),
                startAfter(currentCursor),
                limit(RECENT_PAGE_SIZE),
              );
          const snapshot = await getDocs(recentQuery);
          if (reqId !== requestIdRef.current) return;
          const items = snapshot.docs.map(docSnap => ({ ...docSnap.data(), documentId: docSnap.id } as HistoryItem));
          if (reset) {
            setCollapsedDays({});
            setExpandedSubgroups({});
            setSubgroupLimits({});
          }
          setRecords(current => (reset ? items : mergeUniqueRecords(current, items)));
          cursorRef.current = snapshot.docs.at(-1) ?? null;
          hasMoreRef.current = snapshot.docs.length === RECENT_PAGE_SIZE;
          setHasMore(hasMoreRef.current);
        }
      } catch (reason) {
        if (reqId !== requestIdRef.current) return;
        const code = typeof reason === 'object' && reason !== null && 'code' in reason ? String(reason.code) : '';
        if (code === 'failed-precondition') {
          setError('O histórico está aguardando a criação do índice no Firebase. Tente novamente em alguns minutos.');
        } else if (code === 'permission-denied') {
          setError('Sem permissão para visualizar todos os empréstimos. Publique as regras atualizadas do Firestore.');
        } else {
          setError('Não foi possível carregar o histórico. Verifique sua conexão e tente novamente.');
        }
      } finally {
        if (reqId === requestIdRef.current) {
          setLoadingRows(false);
        }
      }
    },
    [session, dateMode, activeRange, buildBaseConstraints, scannedDevice, scope],
  );

  useEffect(() => {
    if (!session) return;
    return subscribeToAllEquipment(setAllEquipment, () => {});
  }, [session]);

  const equipmentById = useMemo(
    () => new Map(allEquipment.map(item => [item.documentId, item])),
    [allEquipment],
  );

  useEffect(() => {
    if (!session) return;
    const timer = setTimeout(() => {
      void fetchRecords(true);
    }, 0);
    return () => clearTimeout(timer);
  }, [session, fetchRecords]);

  async function searchOlderHistory() {
    const rawTerm = search.trim();
    if (!rawTerm || !session || deepSearching) return;

    setDeepSearching(true);
    setError('');
    try {
      let collected: HistoryItem[] = [];
      const normalized = normalizeText(rawTerm);
      const compact = compactToken(rawTerm);

      // 1. Busca direta por número de patrimônio exato em todo o banco
      if (!rawTerm.includes(' ')) {
        const patrimonySnap = await getDocs(
          query(collection(db, 'historico'), where('numero_patrimonio', '==', rawTerm)),
        );
        const byPatrimony = patrimonySnap.docs
          .map(docSnap => ({ ...docSnap.data(), documentId: docSnap.id } as HistoryItem))
          .filter(item => scope === 'all' || item.email_professor?.toLowerCase() === session.profile.email.toLowerCase());
        collected = mergeUniqueRecords(collected, byPatrimony);
      }

      // 2. Busca direta pelos equipamentos cujo número de série, IMEI ou patrimônio corresponda ao termo
      // (encontra inclusive registros antigos gravados antes do campo numero_serie existir no histórico)
      if (compact.length >= 4) {
        const matchedEquipment = allEquipment
          .filter(
            eq =>
              compactToken(eq.numero_serie ?? '').includes(compact) ||
              compactToken(eq.imei ?? '').includes(compact) ||
              compactToken(eq.numero_patrimonio ?? '').includes(compact),
          )
          .slice(0, 6);

        for (const eq of matchedEquipment) {
          const equipRef = doc(db, 'equipamentos', eq.documentId);
          const byEquipSnap = await getDocs(
            query(collection(db, 'historico'), where('id_equipamento', '==', equipRef)),
          );
          const items = byEquipSnap.docs
            .map(docSnap => ({ ...docSnap.data(), documentId: docSnap.id } as HistoryItem))
            .filter(item => scope === 'all' || item.email_professor?.toLowerCase() === session.profile.email.toLowerCase());
          collected = mergeUniqueRecords(collected, items);
        }
      }

      // 3. Avança até 3 lotes grandes (750 registros) a partir do cursor atual para encontrar empréstimos antigos
      const baseConstraints = buildBaseConstraints();
      let localCursor = cursorRef.current;
      let canContinue = hasMoreRef.current;

      for (let step = 0; step < 3 && canContinue; step += 1) {
        const batchQuery = !localCursor
          ? query(collection(db, 'historico'), ...baseConstraints, orderBy('data_hora_retirada', 'desc'), limit(DEEP_SEARCH_BATCH))
          : query(collection(db, 'historico'), ...baseConstraints, orderBy('data_hora_retirada', 'desc'), startAfter(localCursor), limit(DEEP_SEARCH_BATCH));
        const snapshot = await getDocs(batchQuery);
        const batchItems = snapshot.docs.map(docSnap => ({ ...docSnap.data(), documentId: docSnap.id } as HistoryItem));
        collected = mergeUniqueRecords(collected, batchItems);
        localCursor = snapshot.docs.at(-1) ?? null;
        canContinue = snapshot.docs.length === DEEP_SEARCH_BATCH;

        const foundMatch = batchItems.some(record =>
          matchesHistoryRecord(record, normalized, compact, equipmentById),
        );
        if (foundMatch) break;
      }

      cursorRef.current = localCursor;
      hasMoreRef.current = canContinue;
      setHasMore(canContinue);
      if (collected.length > 0) {
        setRecords(current => mergeUniqueRecords(current, collected));
      }
    } catch {
      Alert.alert('Busca não concluída', 'Não foi possível consultar registros mais antigos no momento.');
    } finally {
      setDeepSearching(false);
    }
  }

  function selectQuickDay(targetMode: 'today' | 'yesterday') {
    const base = new Date();
    if (targetMode === 'yesterday') {
      base.setDate(base.getDate() - 1);
    }
    const day = startOfDay(base);
    setSelectedDay(day);
    setCustomStart(formatDateInput(day));
    setCustomEnd('');
    setDateMode(targetMode);
  }

  function shiftSelectedDay(deltaDays: number) {
    const next = new Date(selectedDay.getFullYear(), selectedDay.getMonth(), selectedDay.getDate() + deltaDays);
    const normalized = startOfDay(next);
    setSelectedDay(normalized);
    setCustomStart(formatDateInput(normalized));
    setCustomEnd('');
    const today = startOfDay(new Date());
    const yesterday = startOfDay(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1));
    if (toDayKey(normalized) === toDayKey(today)) {
      setDateMode('today');
    } else if (toDayKey(normalized) === toDayKey(yesterday)) {
      setDateMode('yesterday');
    } else {
      setAppliedRange({ start: startOfDay(normalized), end: endOfDay(normalized) });
      setDateMode('custom');
    }
  }

  function applyCustomDates() {
    const parsedStart = parseBrDate(customStart);
    if (!parsedStart) {
      Alert.alert('Data inválida', 'Informe a data inicial no formato DD/MM/AAAA.');
      return;
    }
    const parsedEnd = customEnd.trim() ? parseBrDate(customEnd) : parsedStart;
    if (!parsedEnd) {
      Alert.alert('Data final inválida', 'Informe a data final no formato DD/MM/AAAA ou deixe em branco para consultar um único dia.');
      return;
    }
    if (parsedStart.getTime() > parsedEnd.getTime()) {
      Alert.alert('Período inválido', 'A data inicial deve ser anterior ou igual à data final.');
      return;
    }
    setSelectedDay(startOfDay(parsedStart));
    setAppliedRange({ start: startOfDay(parsedStart), end: endOfDay(parsedEnd) });
    setDateMode('custom');
  }

  const availableRooms = useMemo(() => {
    const rooms = new Set<string>();
    for (const item of records) {
      if (item.nome_sala?.trim()) rooms.add(item.nome_sala.trim());
    }
    return Array.from(rooms).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [records]);

  const normalizedSearch = normalizeText(search);
  const compactSearch = compactToken(search);

  const filtered = useMemo(() => {
    return records.filter(record => {
      if (statusFilter === 'open' && record.data_hora_devolucao) return false;
      if (statusFilter === 'occurrence' && !record.ocorrencia?.trim()) return false;
      if (roomFilter !== 'todas' && (record.nome_sala?.trim() || '') !== roomFilter) return false;
      if (!normalizedSearch) return true;

      return matchesHistoryRecord(record, normalizedSearch, compactSearch, equipmentById);
    });
  }, [records, statusFilter, roomFilter, normalizedSearch, compactSearch, equipmentById]);

  const dayGroups = useMemo((): DayGroup[] => {
    const now = new Date();
    const todayKey = toDayKey(now);
    const yesterdayDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    const yesterdayKey = toDayKey(yesterdayDate);

    const byDay = new Map<string, { date: Date | undefined; items: HistoryItem[] }>();
    for (const record of filtered) {
      const date = record.data_hora_retirada?.toDate?.();
      const key = toDayKey(date);
      const bucket = byDay.get(key);
      if (bucket) {
        bucket.items.push(record);
      } else {
        byDay.set(key, { date, items: [record] });
      }
    }

    const groups: DayGroup[] = [];
    for (const [dayKey, { date, items }] of byDay.entries()) {
      const { title, subtitle } = formatDayHeading(date, todayKey, yesterdayKey);
      let openCount = 0;
      let occurrenceCount = 0;

      const subMap = new Map<string, HistoryItem[]>();
      for (const item of items) {
        if (!item.data_hora_devolucao) openCount += 1;
        if (item.ocorrencia?.trim()) occurrenceCount += 1;
        const subKey = `${dayKey}__${(item.email_professor ?? '').toLowerCase()}__${item.nome_sala ?? ''}`;
        const list = subMap.get(subKey);
        if (list) list.push(item);
        else subMap.set(subKey, [item]);
      }

      const subgroups: ClassSubgroup[] = [];
      for (const [subKey, subItems] of subMap.entries()) {
        const sample = subItems[0];
        const firstDate = subItems.at(-1)?.data_hora_retirada?.toDate?.();
        const lastDate = subItems[0]?.data_hora_retirada?.toDate?.();
        const startStr = firstDate?.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) ?? '--:--';
        const endStr = lastDate?.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) ?? '--:--';
        const timeRange = startStr === endStr ? startStr : `${startStr} – ${endStr}`;

        subgroups.push({
          key: subKey,
          teacherLabel: sample.nome_professor?.trim() || sample.email_professor || 'Professor',
          roomLabel: sample.nome_sala?.trim() || 'Sala não informada',
          timeRange,
          openCount: subItems.filter(i => !i.data_hora_devolucao).length,
          occurrenceCount: subItems.filter(i => Boolean(i.ocorrencia?.trim())).length,
          items: subItems,
        });
      }

      groups.push({
        dayKey,
        title,
        subtitle,
        total: items.length,
        openCount,
        occurrenceCount,
        subgroups,
      });
    }

    return groups;
  }, [filtered]);

  async function handleQrScanned(rawValue: string) {
    const trimmed = rawValue.trim();
    if (!trimmed || qrBusyRef.current) return;
    qrBusyRef.current = true;
    setScanningQr(true);
    setQrScanError('');
    try {
      const found = await findEquipmentByQr(trimmed);
      setQrModalVisible(false);
      setDateMode('recent');
      setRoomFilter('todas');
      setStatusFilter('all');
      setSearch('');
      setScannedDevice(found);
    } catch (reason) {
      setQrScanError(
        reason instanceof Error ? reason.message : 'Não foi possível identificar este QR Code.',
      );
    } finally {
      setScanningQr(false);
      setTimeout(() => {
        qrBusyRef.current = false;
      }, 1200);
    }
  }

  async function exportHistory() {
    setExporting(true);
    try {
      let docsData: HistoryItem[];
      if (scannedDevice) {
        docsData = filtered;
      } else {
        const baseConstraints = buildBaseConstraints();
        const exportQuery = query(collection(db, 'historico'), ...baseConstraints, orderBy('data_hora_retirada', 'desc'));
        const snapshot = await getDocs(exportQuery);
        docsData = snapshot.docs.map(item => ({ ...item.data(), documentId: item.id } as HistoryItem));
      }
      const rows: unknown[][] = [
        ['Data retirada', 'Data devolução', 'Sala', 'Equipamento', 'Patrimônio', 'Número de série', 'IMEI', 'Professor', 'E-mail do professor', 'Em uso por', 'Ocorrência'],
      ];
      for (const data of docsData) {
        const eq = data.id_equipamento?.id ? equipmentById.get(data.id_equipamento.id) : undefined;
        rows.push([
          data.data_hora_retirada?.toDate?.().toLocaleString('pt-BR') ?? '',
          data.data_hora_devolucao?.toDate?.().toLocaleString('pt-BR') ?? 'Em aberto',
          data.nome_sala ?? '',
          data.nome_equipamento ?? '',
          data.numero_patrimonio || eq?.numero_patrimonio || '',
          data.numero_serie || eq?.numero_serie || '',
          data.imei || eq?.imei || '',
          data.nome_professor ?? '',
          data.email_professor ?? '',
          data.nome_aluno ?? '',
          data.ocorrencia ?? '',
        ]);
      }
      const filename = scannedDevice
        ? `historico-${(scannedDevice.equipment.nome || scannedDevice.equipment.numero_patrimonio || 'equipamento').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`
        : 'historico-sgee.csv';
      await exportCsv(filename, toCsv(rows));
    } catch (reason) {
      Alert.alert('Exportação não concluída', reason instanceof Error ? reason.message : 'Tente novamente.');
    } finally {
      setExporting(false);
    }
  }

  async function saveOccurrenceEdit() {
    if (!occurrenceTarget || !session) return;
    setSavingOccurrence(true);
    try {
      await editOccurrence({
        historyDocumentId: occurrenceTarget.documentId,
        occurrence: occurrenceText,
        actorEmail: session.profile.email,
        actorName: session.profile.nome,
        isAdmin,
      });
      setRecords(current =>
        current.map(record =>
          record.documentId === occurrenceTarget.documentId
            ? { ...record, ocorrencia: occurrenceText.trim(), ocorrencia_editada_por: session.profile.email, ocorrencia_editada_por_nome: session.profile.nome }
            : record,
        ),
      );
      setOccurrenceTarget(null);
      setOccurrenceText('');
    } catch (reason) {
      Alert.alert('Não foi possível corrigir a ocorrência', reason instanceof Error ? reason.message : 'Tente novamente.');
    } finally {
      setSavingOccurrence(false);
    }
  }

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.blue} />
      </View>
    );
  }
  if (!session) return <Redirect href="/" />;

  const isSingleDayStepperVisible =
    dateMode === 'today' ||
    dateMode === 'yesterday' ||
    (dateMode === 'custom' && appliedRange !== null && toDayKey(appliedRange.start) === toDayKey(appliedRange.end));

  const autoExpandSubgroups =
    Boolean(normalizedSearch) || Boolean(scannedDevice) || statusFilter !== 'all' || filtered.length <= 12;

  return (
    <Screen>
      <Header
        title="Histórico de empréstimos"
        subtitle={scope === 'mine' ? 'Exibindo apenas os seus registros' : 'Exibindo registros de todos os professores'}
        onBack={() => router.back()}
      />

      {/* Abas: Meus empréstimos vs Todos os empréstimos */}
      <View style={styles.scopeTabs}>
        <Pressable
          onPress={() => setScopeOverride('mine')}
          style={[styles.scopeTab, scope === 'mine' && styles.scopeTabActive]}
          accessibilityRole="tab"
          accessibilityState={{ selected: scope === 'mine' }}
        >
          <Ionicons name="person-outline" size={16} color={scope === 'mine' ? colors.white : colors.muted} />
          <Text style={[styles.scopeTabText, scope === 'mine' && styles.scopeTabTextActive]}>Meus empréstimos</Text>
        </Pressable>
        <Pressable
          onPress={() => setScopeOverride('all')}
          style={[styles.scopeTab, scope === 'all' && styles.scopeTabActive]}
          accessibilityRole="tab"
          accessibilityState={{ selected: scope === 'all' }}
        >
          <Ionicons name="people-outline" size={16} color={scope === 'all' ? colors.white : colors.muted} />
          <Text style={[styles.scopeTabText, scope === 'all' && styles.scopeTabTextActive]}>Todos da escola</Text>
        </Pressable>
      </View>

      {/* Filtro de Dia / Período */}
      <View style={styles.datePills}>
        <Pressable
          onPress={() => setDateMode('recent')}
          style={[styles.pill, dateMode === 'recent' && styles.pillActive]}
        >
          <Text style={[styles.pillText, dateMode === 'recent' && styles.pillTextActive]}>Recentes</Text>
        </Pressable>
        <Pressable
          onPress={() => selectQuickDay('today')}
          style={[styles.pill, dateMode === 'today' && styles.pillActive]}
        >
          <Text style={[styles.pillText, dateMode === 'today' && styles.pillTextActive]}>Hoje</Text>
        </Pressable>
        <Pressable
          onPress={() => selectQuickDay('yesterday')}
          style={[styles.pill, dateMode === 'yesterday' && styles.pillActive]}
        >
          <Text style={[styles.pillText, dateMode === 'yesterday' && styles.pillTextActive]}>Ontem</Text>
        </Pressable>
        <Pressable
          onPress={() => setDateMode('week')}
          style={[styles.pill, dateMode === 'week' && styles.pillActive]}
        >
          <Text style={[styles.pillText, dateMode === 'week' && styles.pillTextActive]}>Últimos 7 dias</Text>
        </Pressable>
        <Pressable
          onPress={() => {
            if (!appliedRange) {
              const base = startOfDay(selectedDay);
              setCustomStart(formatDateInput(base));
              setCustomEnd('');
              setAppliedRange({ start: startOfDay(base), end: endOfDay(base) });
            }
            setDateMode('custom');
          }}
          style={[styles.pill, dateMode === 'custom' && styles.pillActive]}
        >
          <Ionicons name="calendar-outline" size={13} color={dateMode === 'custom' ? colors.white : colors.muted} />
          <Text style={[styles.pillText, dateMode === 'custom' && styles.pillTextActive]}>Escolher data</Text>
        </Pressable>
      </View>

      {/* Navegador rápido dia a dia (estilo folhas de caderno) */}
      {isSingleDayStepperVisible ? (
        <Card style={styles.dayStepper}>
          <Pressable
            onPress={() => shiftSelectedDay(-1)}
            style={styles.stepperBtn}
            accessibilityRole="button"
            accessibilityLabel="Dia anterior"
          >
            <Ionicons name="chevron-back" size={18} color={colors.blue} />
            <Text style={styles.stepperBtnText}>Anterior</Text>
          </Pressable>
          <View style={styles.stepperCenter}>
            <Text style={styles.stepperDate}>{formatDateInput(selectedDay)}</Text>
            <Text style={styles.stepperWeekday}>
              {selectedDay.toLocaleDateString('pt-BR', { weekday: 'long' })}
            </Text>
          </View>
          <Pressable
            onPress={() => shiftSelectedDay(1)}
            style={styles.stepperBtn}
            accessibilityRole="button"
            accessibilityLabel="Próximo dia"
          >
            <Text style={styles.stepperBtnText}>Próximo</Text>
            <Ionicons name="chevron-forward" size={18} color={colors.blue} />
          </Pressable>
        </Card>
      ) : null}

      {/* Busca por data específica ou intervalo */}
      {dateMode === 'custom' ? (
        <Card style={styles.customDateCard}>
          <Text style={styles.customDateTitle}>Consultar dia ou período específico</Text>
          <Text style={styles.customDateHint}>
            Digite o dia desejado (mesmo antigo) para ir direto a ele sem precisar carregar páginas intermediárias.
          </Text>
          <View style={styles.customDateRow}>
            <View style={{ flex: 1 }}>
              <Field
                label="Data (ou início)"
                placeholder="DD/MM/AAAA"
                value={customStart}
                onChangeText={setCustomStart}
                keyboardType="numbers-and-punctuation"
              />
            </View>
            <View style={{ flex: 1 }}>
              <Field
                label="Até (opcional)"
                placeholder="Mesmo dia"
                value={customEnd}
                onChangeText={setCustomEnd}
                keyboardType="numbers-and-punctuation"
              />
            </View>
          </View>
          <Button title="Consultar período" icon="search-outline" onPress={applyCustomDates} />
        </Card>
      ) : null}

      {/* Busca textual + Leitor de QR Code + filtros rápidos */}
      <View style={styles.search}>
        <Ionicons name="search" size={17} color={colors.muted} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Buscar nº, série, IMEI, patrimônio, aluno ou professor…"
          placeholderTextColor="#98A2B3"
          autoCapitalize="none"
          autoCorrect={false}
          style={styles.searchInput}
        />
        {search ? (
          <Pressable onPress={() => setSearch('')} hitSlop={8} accessibilityLabel="Limpar busca">
            <Ionicons name="close-circle" size={18} color={colors.muted} />
          </Pressable>
        ) : null}
        <Pressable
          onPress={() => {
            setQrScanError('');
            qrBusyRef.current = false;
            setQrModalVisible(true);
          }}
          style={styles.qrSearchBtn}
          accessibilityRole="button"
          accessibilityLabel="Ler QR Code do equipamento para consultar seu histórico"
        >
          <Ionicons name="qr-code-outline" size={16} color={colors.blue} />
          <Text style={styles.qrSearchBtnText}>QR</Text>
        </Pressable>
      </View>

      {scannedDevice ? (
        <Card style={styles.scannedBanner}>
          <View style={styles.scannedBannerTop}>
            <View style={styles.scannedBannerIcon}>
              <Ionicons name="qr-code" size={18} color={colors.blue} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.scannedBannerTitle}>
                {scannedDevice.equipment.nome?.trim() || 'Equipamento filtrado por QR Code'}
              </Text>
              <Text style={styles.scannedBannerMeta}>
                {[
                  scannedDevice.roomName || '',
                  scannedDevice.equipment.imei?.trim() ? `IMEI ${scannedDevice.equipment.imei.trim()}` : '',
                  scannedDevice.equipment.numero_patrimonio?.trim() ? `Pat. ${scannedDevice.equipment.numero_patrimonio.trim()}` : '',
                  scannedDevice.equipment.numero_serie?.trim() ? `S/N ${scannedDevice.equipment.numero_serie.trim()}` : '',
                ]
                  .filter(Boolean)
                  .join(' · ') || 'Exibindo ficha completa deste aparelho'}
              </Text>
            </View>
            <Pressable
              onPress={() => setScannedDevice(null)}
              style={styles.clearScannedBtn}
              accessibilityRole="button"
              accessibilityLabel="Limpar filtro por QR Code"
            >
              <Ionicons name="close-circle" size={16} color={colors.blue} />
              <Text style={styles.clearScannedText}>Limpar</Text>
            </Pressable>
          </View>
          {scope === 'mine' && otherTeachersDeviceLoans > 0 ? (
            <Pressable
              onPress={() => setScopeOverride('all')}
              style={styles.scannedScopeLink}
              accessibilityRole="button"
            >
              <Ionicons name="people-outline" size={15} color={colors.blue} />
              <Text style={styles.scannedScopeLinkText}>
                Ver também {otherTeachersDeviceLoans}{' '}
                {otherTeachersDeviceLoans === 1 ? 'empréstimo de outros professores' : 'empréstimos de outros professores'}
              </Text>
            </Pressable>
          ) : null}
        </Card>
      ) : null}

      <View style={styles.subFiltersRow}>
        {([
          { id: 'all', label: 'Todos' },
          { id: 'open', label: 'Em uso' },
          { id: 'occurrence', label: 'Com ocorrência' },
        ] as { id: StatusFilter; label: string }[]).map(item => (
          <Pressable
            key={item.id}
            onPress={() => setStatusFilter(item.id)}
            style={[styles.smallPill, statusFilter === item.id && styles.smallPillActive]}
          >
            <Text style={[styles.smallPillText, statusFilter === item.id && styles.smallPillTextActive]}>
              {item.label}
            </Text>
          </Pressable>
        ))}

        {availableRooms.length > 1
          ? availableRooms.map(room => (
              <Pressable
                key={room}
                onPress={() => setRoomFilter(current => (current === room ? 'todas' : room))}
                style={[styles.smallPill, roomFilter === room && styles.smallPillActive]}
              >
                <Text style={[styles.smallPillText, roomFilter === room && styles.smallPillTextActive]}>{room}</Text>
              </Pressable>
            ))
          : null}
      </View>

      {/* Botão para buscar termo em histórico antigo quando estiver no modo Recentes */}
      {dateMode === 'recent' && search.trim().length > 0 && hasMore ? (
        <Button
          title={`Buscar “${search.trim()}” em registros mais antigos`}
          icon="time-outline"
          variant="secondary"
          loading={deepSearching}
          onPress={() => void searchOlderHistory()}
        />
      ) : null}

      {isAdmin ? (
        <Button
          title={activeRange ? 'Exportar período filtrado (CSV)' : 'Exportar histórico CSV'}
          icon="download-outline"
          variant="secondary"
          loading={exporting}
          onPress={() => void exportHistory()}
        />
      ) : null}

      {error ? (
        <Card>
          <Text style={styles.error}>{error}</Text>
          <Button title="Tentar novamente" variant="secondary" onPress={() => void fetchRecords(true)} />
        </Card>
      ) : null}

      {loadingRows && records.length === 0 ? (
        <View style={styles.centerInline}>
          <ActivityIndicator color={colors.blue} />
          <Text style={styles.muted}>Carregando empréstimos…</Text>
        </View>
      ) : !error && dayGroups.length === 0 ? (
        <Card style={styles.empty}>
          <Ionicons name="calendar-outline" size={32} color={colors.muted} />
          <Text style={styles.emptyTitle}>
            {records.length === 0 ? 'Nenhum empréstimo registrado neste período' : 'Nenhum resultado para o filtro atual'}
          </Text>
          <Text style={styles.muted}>
            {dateMode === 'recent' && search.trim() && hasMore
              ? 'Use o botão acima para procurar em registros mais antigos ou escolha uma data específica.'
              : 'Use os botões acima para navegar entre os dias ou alternar entre Meus empréstimos e Todos da escola.'}
          </Text>
        </Card>
      ) : (
        dayGroups.map((dayGroup, dayIndex) => {
          const isDayCollapsed =
            collapsedDays[dayGroup.dayKey] ?? (dayIndex > 1 && !normalizedSearch && !scannedDevice && !activeRange);
          return (
            <View key={dayGroup.dayKey} style={styles.daySection}>
              <Pressable
                onPress={() =>
                  setCollapsedDays(current => ({
                    ...current,
                    [dayGroup.dayKey]: !isDayCollapsed,
                  }))
                }
                style={styles.dayHeader}
                accessibilityRole="button"
              >
                <View style={styles.dayIconWrap}>
                  <Ionicons name="calendar" size={18} color={colors.blue} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.dayTitle}>{dayGroup.title}</Text>
                  {dayGroup.subtitle ? <Text style={styles.daySubtitle}>{dayGroup.subtitle}</Text> : null}
                </View>
                <View style={styles.dayBadges}>
                  <StatusPill label={`${dayGroup.total} emp.`} tone="blue" />
                  {dayGroup.openCount > 0 ? <StatusPill label={`${dayGroup.openCount} em uso`} tone="orange" /> : null}
                  {dayGroup.occurrenceCount > 0 ? <StatusPill label={`${dayGroup.occurrenceCount} ocorr.`} tone="red" /> : null}
                </View>
                <Ionicons
                  name={isDayCollapsed ? 'chevron-down' : 'chevron-up'}
                  size={20}
                  color={colors.muted}
                />
              </Pressable>

              {!isDayCollapsed ? (
                <View style={styles.dayBody}>
                  {dayGroup.subgroups.map(subgroup => {
                    const isSubExpanded = expandedSubgroups[subgroup.key] ?? autoExpandSubgroups;
                    const maxItems = subgroupLimits[subgroup.key] ?? GROUP_RENDER_STEP;
                    const visibleItems = subgroup.items.slice(0, maxItems);
                    const remaining = subgroup.items.length - visibleItems.length;

                    return (
                      <Card key={subgroup.key} style={styles.subgroupCard}>
                        <Pressable
                          onPress={() =>
                            setExpandedSubgroups(current => ({
                              ...current,
                              [subgroup.key]: !isSubExpanded,
                            }))
                          }
                          style={styles.subgroupHeader}
                          accessibilityRole="button"
                        >
                          <View style={{ flex: 1, gap: 3 }}>
                            <Text style={styles.subgroupTitle}>
                              {subgroup.roomLabel} · Prof. {subgroup.teacherLabel}
                            </Text>
                            <Text style={styles.subgroupMeta}>
                              Horário: {subgroup.timeRange} · {subgroup.items.length}{' '}
                              {subgroup.items.length === 1 ? 'notebook' : 'notebooks'}
                            </Text>
                          </View>
                          <View style={styles.subgroupRight}>
                            {subgroup.openCount > 0 ? (
                              <StatusPill label={`${subgroup.openCount} aberto(s)`} tone="orange" />
                            ) : null}
                            {subgroup.occurrenceCount > 0 ? (
                              <StatusPill label={`${subgroup.occurrenceCount} ocorr.`} tone="red" />
                            ) : null}
                            <Ionicons
                              name={isSubExpanded ? 'chevron-up' : 'chevron-down'}
                              size={19}
                              color={colors.blue}
                            />
                          </View>
                        </Pressable>

                        {isSubExpanded ? (
                          <View style={styles.subgroupItems}>
                            {visibleItems.map(record => (
                              <HistoryRow
                                key={record.documentId}
                                record={record}
                                codes={resolveRecordCodes(record, equipmentById)}
                                canEditOccurrence={
                                  isAdmin ||
                                  (record.ocorrencia_criada_por ?? record.email_professor)?.toLowerCase() ===
                                    session.profile.email.toLowerCase()
                                }
                                onEditOccurrence={() => {
                                  setOccurrenceText(record.ocorrencia);
                                  setOccurrenceTarget(record);
                                }}
                              />
                            ))}
                            {remaining > 0 ? (
                              <Pressable
                                onPress={() =>
                                  setSubgroupLimits(current => ({
                                    ...current,
                                    [subgroup.key]: maxItems + GROUP_RENDER_STEP,
                                  }))
                                }
                                style={styles.showMoreSubBtn}
                                accessibilityRole="button"
                              >
                                <Text style={styles.showMoreSubText}>
                                  Mostrar mais ({remaining} restantes nesta retirada)
                                </Text>
                              </Pressable>
                            ) : null}
                          </View>
                        ) : null}
                      </Card>
                    );
                  })}
                </View>
              ) : null}
            </View>
          );
        })
      )}

      {dateMode === 'recent' && hasMore && records.length > 0 ? (
        <Button
          title="Carregar dias anteriores"
          variant="secondary"
          icon="chevron-down-outline"
          loading={loadingRows}
          onPress={() => void fetchRecords(false)}
        />
      ) : null}

      <SheetModal
        visible={qrModalVisible}
        title="Consultar histórico por QR Code"
        onClose={() => {
          if (!scanningQr) {
            setQrModalVisible(false);
            setQrScanError('');
          }
        }}
        footer={
          <Button
            title="Fechar câmera"
            variant="secondary"
            disabled={scanningQr}
            onPress={() => {
              setQrModalVisible(false);
              setQrScanError('');
            }}
          />
        }
      >
        <Text style={styles.muted}>
          Aponte a câmera para a etiqueta do notebook ou tablet para ver todos os empréstimos registrados deste aparelho.
        </Text>
        {qrModalVisible ? (
          <QrScannerView
            paused={!qrModalVisible || scanningQr}
            onScanned={value => void handleQrScanned(value)}
          />
        ) : null}
        {scanningQr ? (
          <View style={styles.qrLookingRow}>
            <ActivityIndicator size="small" color={colors.blue} />
            <Text style={styles.muted}>Localizando equipamento…</Text>
          </View>
        ) : null}
        {qrScanError ? <Text style={styles.error}>{qrScanError}</Text> : null}
      </SheetModal>

      <SheetModal
        visible={occurrenceTarget !== null}
        title="Corrigir ocorrência"
        onClose={() => {
          if (!savingOccurrence) {
            setOccurrenceTarget(null);
            setOccurrenceText('');
          }
        }}
        footer={
          <View style={styles.modalActions}>
            <Button
              title="Cancelar"
              variant="secondary"
              disabled={savingOccurrence}
              onPress={() => {
                setOccurrenceTarget(null);
                setOccurrenceText('');
              }}
              style={styles.modalActionButton}
            />
            <Button
              title="Salvar correção"
              icon="checkmark"
              loading={savingOccurrence}
              onPress={() => void saveOccurrenceEdit()}
              style={styles.modalActionButton}
            />
          </View>
        }
      >
        <Text style={styles.muted}>
          Notebook: {occurrenceTarget?.nome_equipamento ?? occurrenceTarget?.numero_patrimonio ?? '—'}
        </Text>
        <Field
          label="Ocorrência"
          placeholder="Descreva o que aconteceu"
          value={occurrenceText}
          onChangeText={setOccurrenceText}
          multiline
        />
      </SheetModal>
    </Screen>
  );
}

function HistoryRow({
  record,
  codes,
  canEditOccurrence,
  onEditOccurrence,
}: {
  record: HistoryItem;
  codes: { patrimony: string; serial: string; imei: string };
  canEditOccurrence: boolean;
  onEditOccurrence: () => void;
}) {
  const withdrawn = record.data_hora_retirada?.toDate?.();
  const returned = record.data_hora_devolucao?.toDate?.();
  const open = !record.data_hora_devolucao;

  return (
    <View style={styles.recordRow}>
      <View style={styles.recordTop}>
        <View style={{ flex: 1 }}>
          <View style={styles.nameRow}>
            <Text style={styles.recordName}>
              {record.nome_equipamento ?? `Equipamento ${codes.patrimony || codes.imei || codes.serial || ''}`}
            </Text>
            {codes.patrimony ? (
              <Text style={styles.patrimonyTag}>Pat. {codes.patrimony}</Text>
            ) : null}
            {codes.imei ? (
              <Text style={styles.patrimonyTag}>IMEI {codes.imei}</Text>
            ) : null}
            {codes.serial ? (
              <Text style={styles.patrimonyTag}>S/N {codes.serial}</Text>
            ) : null}
            <StatusPill label={open ? 'Em uso' : 'Devolvido'} tone={open ? 'orange' : 'green'} />
          </View>
          <Text style={styles.studentLine}>
            <Text style={styles.detailStrong}>Em uso por: </Text>
            {record.nome_aluno || 'Não informado'}
          </Text>
        </View>
        <Text style={styles.timeBadge}>
          {withdrawn?.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) ?? '--:--'}
          {returned ? ` → ${returned.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : ''}
        </Text>
      </View>

      {record.ocorrencia ? (
        <View style={styles.occurrence}>
          <Ionicons name="alert-circle-outline" size={15} color={colors.red} />
          <Text style={styles.occurrenceText}>{record.ocorrencia}</Text>
          {canEditOccurrence ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Editar ocorrência"
              onPress={onEditOccurrence}
              hitSlop={8}
            >
              <Ionicons name="create-outline" size={18} color={colors.blue} />
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {record.ocorrencia_editada_por ? (
        <Text style={styles.editedNote}>
          Ocorrência corrigida por {record.ocorrencia_editada_por_nome ?? record.ocorrencia_editada_por}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, backgroundColor: colors.canvas, justifyContent: 'center', alignItems: 'center' },
  centerInline: { padding: 28, alignItems: 'center', gap: 10 },
  scopeTabs: {
    flexDirection: 'row',
    backgroundColor: '#E6EAF0',
    padding: 4,
    borderRadius: 13,
    gap: 4,
  },
  scopeTab: {
    flex: 1,
    minHeight: 42,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  scopeTabActive: { backgroundColor: colors.blue },
  scopeTabText: { color: colors.muted, fontSize: 13, fontWeight: '800' },
  scopeTabTextActive: { color: colors.white },
  datePills: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 99,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  pillActive: { backgroundColor: colors.blue, borderColor: colors.blue },
  pillText: { color: colors.muted, fontSize: 12, fontWeight: '700' },
  pillTextActive: { color: colors.white },
  dayStepper: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  stepperBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: colors.blueSoft,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 9,
  },
  stepperBtnText: { color: colors.blue, fontSize: 12, fontWeight: '700' },
  stepperCenter: { alignItems: 'center' },
  stepperDate: { color: colors.ink, fontSize: 15, fontWeight: '800' },
  stepperWeekday: { color: colors.muted, fontSize: 11, textTransform: 'capitalize' },
  customDateCard: { gap: 10, padding: 14 },
  customDateTitle: { color: colors.ink, fontSize: 14, fontWeight: '800' },
  customDateHint: { color: colors.muted, fontSize: 11, lineHeight: 16 },
  customDateRow: { flexDirection: 'row', gap: 9 },
  search: {
    minHeight: 46,
    borderRadius: 12,
    backgroundColor: '#E9EDF2',
    paddingLeft: 13,
    paddingRight: 7,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchInput: { flex: 1, color: colors.ink, fontSize: 13 },
  qrSearchBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: '#D0D5DD',
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  qrSearchBtnText: { color: colors.blue, fontSize: 12, fontWeight: '800' },
  scannedBanner: {
    padding: 12,
    backgroundColor: colors.blueSoft,
    borderColor: '#D9E5FF',
    gap: 9,
  },
  scannedBannerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  scannedBannerIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scannedBannerTitle: { color: colors.ink, fontSize: 13, fontWeight: '800' },
  scannedBannerMeta: { color: colors.muted, fontSize: 11 },
  clearScannedBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.white,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 99,
  },
  clearScannedText: { color: colors.blue, fontSize: 11, fontWeight: '800' },
  scannedScopeLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#D9E5FF',
  },
  scannedScopeLinkText: { color: colors.blue, fontSize: 12, fontWeight: '700' },
  qrLookingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 4,
  },
  subFiltersRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  smallPill: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 99,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  smallPillActive: { backgroundColor: colors.ink, borderColor: colors.ink },
  smallPillText: { color: colors.muted, fontSize: 11, fontWeight: '700' },
  smallPillTextActive: { color: colors.white },
  daySection: { gap: 9 },
  dayHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: '#D9E5FF',
    borderRadius: 14,
    padding: 12,
  },
  dayIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: colors.blueSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayTitle: { color: colors.ink, fontSize: 14, fontWeight: '800' },
  daySubtitle: { color: colors.muted, fontSize: 11, textTransform: 'capitalize', marginTop: 1 },
  dayBadges: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, justifyContent: 'flex-end' },
  dayBody: { gap: 8, paddingLeft: 6 },
  subgroupCard: { padding: 12, gap: 10 },
  subgroupHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  subgroupTitle: { color: colors.ink, fontSize: 13, fontWeight: '800' },
  subgroupMeta: { color: colors.muted, fontSize: 11 },
  subgroupRight: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  subgroupItems: { borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 10, gap: 9 },
  recordRow: {
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 10,
    gap: 6,
  },
  recordTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  nameRow: { flexDirection: 'row', gap: 6, alignItems: 'center', flexWrap: 'wrap' },
  recordName: { fontSize: 13, color: colors.ink, fontWeight: '800' },
  patrimonyTag: {
    fontSize: 10,
    color: colors.muted,
    backgroundColor: '#EAECEF',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
    fontWeight: '700',
  },
  studentLine: { marginTop: 4, color: colors.ink, fontSize: 12 },
  detailStrong: { color: colors.muted, fontWeight: '700' },
  timeBadge: { color: colors.muted, fontSize: 11, fontWeight: '700' },
  occurrence: {
    flexDirection: 'row',
    gap: 6,
    alignItems: 'flex-start',
    backgroundColor: colors.redSoft,
    padding: 8,
    borderRadius: 8,
  },
  occurrenceText: { flex: 1, color: colors.red, fontSize: 11 },
  editedNote: { color: colors.muted, fontSize: 10 },
  showMoreSubBtn: {
    alignItems: 'center',
    paddingVertical: 8,
    backgroundColor: colors.blueSoft,
    borderRadius: 9,
  },
  showMoreSubText: { color: colors.blue, fontSize: 12, fontWeight: '700' },
  empty: { alignItems: 'center', paddingVertical: 26, gap: 6 },
  emptyTitle: { color: colors.ink, fontSize: 14, fontWeight: '800', textAlign: 'center' },
  muted: { color: colors.muted, fontSize: 12, textAlign: 'center', lineHeight: 18 },
  error: { color: colors.red, fontSize: 12 },
  modalActions: { flexDirection: 'row', gap: 9 },
  modalActionButton: { flex: 1 },
});

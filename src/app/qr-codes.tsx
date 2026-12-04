import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Redirect, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../contexts/AuthContext';
import { Button, Card, Header, Screen, SheetModal, StatusPill } from '../components/UI';
import { EquipmentLabelPreview } from '../components/EquipmentLabelPreview';
import { statusTone, subscribeToAllEquipment, subscribeToCarts } from '../services/inventory';
import {
  printQrLabels,
  shareQrLabelsPdf,
  type LabelPrintMode,
  type LabelPrintSize,
  type PrintableQrLabel,
} from '../services/qrPrint';
import { STATUS_LABEL, type CarrinhoResumo, type EquipamentoComId } from '../types/domain';
import { colors } from '../theme';

function normalizeSearchText(value: string) {
  return value.trim().toLocaleLowerCase('pt-BR').normalize('NFD').replace(/\p{Diacritic}/gu, '');
}

function compactSearchToken(value: string) {
  return normalizeSearchText(value).replace(/[^\p{L}\p{N}]/gu, '');
}

export default function AdminQrCodesRoute() {
  const { session, loading } = useAuth();
  const [carts, setCarts] = useState<CarrinhoResumo[]>([]);
  const [equipment, setEquipment] = useState<EquipamentoComId[]>([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [cartFilter, setCartFilter] = useState<string>('todos');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [previewItems, setPreviewItems] = useState<PrintableQrLabel[]>([]);
  const [printMode, setPrintMode] = useState<LabelPrintMode>('completa');
  const [printSize, setPrintSize] = useState<LabelPrintSize>('padrao');
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (!session || session.profile.perfil !== 'admin') return;
    const stopCarts = subscribeToCarts(setCarts, err => setError(err.message));
    const stopEquipment = subscribeToAllEquipment(
      items => {
        setEquipment(items);
        setBusy(false);
        setError('');
      },
      err => {
        setBusy(false);
        setError(err.message);
      },
    );
    return () => {
      stopCarts();
      stopEquipment();
    };
  }, [session]);

  const cartsById = useMemo(
    () => new Map(carts.map(cart => [cart.documentId, cart])),
    [carts],
  );

  const normalizedSearch = normalizeSearchText(search);
  const compactSearch = compactSearchToken(search);

  const filtered = useMemo(
    () =>
      equipment.filter(item => {
        const cartId = item.id_carrinho?.id ?? '';
        if (cartFilter !== 'todos' && cartId !== cartFilter) return false;
        if (!normalizedSearch) return true;
        if (/^\d{1,3}$/.test(normalizedSearch)) {
          const normalizedName = normalizeSearchText(item.nome ?? '');
          if (normalizedName.includes(normalizedSearch)) return true;
          const trailing = normalizedName.match(/(\d+)\s*$/);
          if (trailing?.[1] && Number(trailing[1]) === Number(normalizedSearch)) return true;
          return normalizeSearchText(item.numero_patrimonio ?? '') === normalizedSearch;
        }
        const roomName = cartsById.get(cartId)?.nome_sala ?? '';
        const text = `${item.nome ?? ''} ${item.numero_patrimonio ?? ''} ${item.numero_serie ?? ''} ${item.imei ?? ''} ${roomName}`;
        if (normalizeSearchText(text).includes(normalizedSearch)) return true;
        return Boolean(
          compactSearch &&
            (compactSearchToken(item.numero_patrimonio ?? '').includes(compactSearch) ||
              compactSearchToken(item.numero_serie ?? '').includes(compactSearch) ||
              compactSearchToken(item.imei ?? '').includes(compactSearch)),
        );
      }),
    [equipment, cartFilter, normalizedSearch, compactSearch, cartsById],
  );

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const selectedEquipment = useMemo(
    () => equipment.filter(item => selectedSet.has(item.documentId)),
    [equipment, selectedSet],
  );

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.blue} />
      </View>
    );
  }
  if (!session) return <Redirect href="/" />;
  if (session.profile.perfil !== 'admin') return <Redirect href="/dashboard" />;

  function toggleSelection(id: string) {
    setSelectedIds(current =>
      current.includes(id) ? current.filter(item => item !== id) : [...current, id],
    );
  }

  function selectAllFiltered() {
    const filteredIds = filtered.map(item => item.documentId);
    const allAlreadySelected = filteredIds.length > 0 && filteredIds.every(id => selectedSet.has(id));
    if (allAlreadySelected) {
      const filteredSet = new Set(filteredIds);
      setSelectedIds(current => current.filter(id => !filteredSet.has(id)));
      return;
    }
    setSelectedIds(current => Array.from(new Set([...current, ...filteredIds])));
  }

  function openPreview(items: EquipamentoComId[]) {
    setPreviewItems(
      items.map(item => {
        const cart = cartsById.get(item.id_carrinho?.id ?? '') ?? null;
        return {
          equipment: item,
          roomName: cart?.nome_sala ?? 'Sem sala',
          cart,
        };
      }),
    );
  }

  async function handleExport(action: 'print' | 'share') {
    if (previewItems.length === 0) return;
    setExporting(true);
    try {
      const options = { mode: printMode, size: printSize };
      if (action === 'print') await printQrLabels(previewItems, options);
      else await shareQrLabelsPdf(previewItems, options);
    } catch (reason) {
      Alert.alert(
        'Não foi possível gerar as etiquetas',
        reason instanceof Error ? reason.message : 'Tente novamente.',
      );
    } finally {
      setExporting(false);
    }
  }

  const allFilteredSelected = filtered.length > 0 && filtered.every(item => selectedSet.has(item.documentId));

  return (
    <Screen>
      <Header
        title="Etiquetas e QR Codes"
        subtitle="Gere etiquetas da escola individuais ou em lote"
        onBack={() => router.back()}
      />

      <View style={styles.search}>
        <Ionicons name="search" size={18} color={colors.muted} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Buscar por nº, patrimônio, série, IMEI ou sala…"
          placeholderTextColor="#98A2B3"
          autoCapitalize="none"
          autoCorrect={false}
          style={styles.searchInput}
        />
      </View>

      <View style={styles.filters}>
        <Pressable
          onPress={() => setCartFilter('todos')}
          style={[styles.filter, cartFilter === 'todos' && styles.filterSelected]}
        >
          <Text style={[styles.filterText, cartFilter === 'todos' && styles.filterTextSelected]}>
            Todas ({equipment.length})
          </Text>
        </Pressable>
        {carts.map(cart => (
          <Pressable
            key={cart.documentId}
            onPress={() => setCartFilter(cart.documentId)}
            style={[styles.filter, cartFilter === cart.documentId && styles.filterSelected]}
          >
            <Text style={[styles.filterText, cartFilter === cart.documentId && styles.filterTextSelected]}>
              {cart.nome_sala} ({cart.total})
            </Text>
          </Pressable>
        ))}
      </View>

      <Card style={styles.batchBar}>
        <View style={styles.batchActionsRow}>
          <Pressable onPress={selectAllFiltered} style={styles.selectAllBtn} accessibilityRole="button">
            <Ionicons
              name={allFilteredSelected ? 'checkbox' : 'square-outline'}
              size={20}
              color={allFilteredSelected ? colors.blue : colors.muted}
            />
            <Text style={styles.selectAllText}>
              {allFilteredSelected ? 'Desmarcar filtrados' : `Selecionar filtrados (${filtered.length})`}
            </Text>
          </Pressable>
          {selectedIds.length > 0 ? (
            <Pressable onPress={() => setSelectedIds([])} accessibilityRole="button">
              <Text style={styles.clearText}>Limpar ({selectedIds.length})</Text>
            </Pressable>
          ) : null}
        </View>
        <Button
          title={selectedIds.length > 0 ? `Gerar etiquetas em lote (${selectedIds.length})` : 'Selecione equipamentos para lote'}
          icon="pricetag-outline"
          disabled={selectedEquipment.length === 0}
          onPress={() => openPreview(selectedEquipment)}
        />
      </Card>

      {busy ? (
        <View style={styles.centerInline}>
          <ActivityIndicator color={colors.blue} />
        </View>
      ) : error ? (
        <Card>
          <Text style={styles.errorText}>{error}</Text>
        </Card>
      ) : filtered.length === 0 ? (
        <Card style={styles.empty}>
          <Ionicons name="laptop-outline" size={34} color={colors.muted} />
          <Text style={styles.emptyText}>Nenhum equipamento encontrado.</Text>
        </Card>
      ) : (
        filtered.map(item => {
          const checked = selectedSet.has(item.documentId);
          const roomName = cartsById.get(item.id_carrinho?.id ?? '')?.nome_sala ?? 'Sem sala';
          return (
            <Card key={item.documentId} style={checked ? styles.itemCardSelected : styles.itemCard}>
              <View style={styles.itemRow}>
                <Pressable
                  onPress={() => toggleSelection(item.documentId)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked }}
                  accessibilityLabel={`Selecionar ${item.nome ?? item.numero_patrimonio}`}
                  style={styles.checkboxHit}
                >
                  <Ionicons
                    name={checked ? 'checkbox' : 'square-outline'}
                    size={22}
                    color={checked ? colors.blue : colors.muted}
                  />
                </Pressable>
                <Pressable onPress={() => toggleSelection(item.documentId)} style={styles.itemInfo}>
                  <View style={styles.itemHeading}>
                    <Text style={styles.itemName}>{item.nome ?? `Notebook ${item.numero_patrimonio}`}</Text>
                    <StatusPill label={STATUS_LABEL[item.status]} tone={statusTone(item.status)} />
                  </View>
                  <Text style={styles.itemMeta}>
                    {[
                      roomName,
                      item.imei?.trim() ? `IMEI: ${item.imei.trim()}` : '',
                      item.numero_patrimonio?.trim() ? `Patrimônio: ${item.numero_patrimonio.trim()}` : '',
                      item.numero_serie?.trim() ? `Série: ${item.numero_serie.trim()}` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => openPreview([item])}
                  accessibilityRole="button"
                  accessibilityLabel={`Gerar etiqueta de ${item.nome ?? item.numero_patrimonio}`}
                  style={styles.singleQrBtn}
                >
                  <Ionicons name="qr-code-outline" size={17} color={colors.blue} />
                  <Text style={styles.singleQrText}>Etiqueta</Text>
                </Pressable>
              </View>
            </Card>
          );
        })
      )}

      <SheetModal
        visible={previewItems.length > 0}
        title={previewItems.length === 1 ? 'Etiqueta do equipamento' : `Etiquetas em lote (${previewItems.length})`}
        onClose={() => { if (!exporting) setPreviewItems([]); }}
        footer={
          <View style={styles.modalActions}>
            <Button
              title="Compartilhar PDF"
              icon="share-outline"
              variant="secondary"
              loading={exporting}
              onPress={() => void handleExport('share')}
              style={styles.modalActionButton}
            />
            <Button
              title="Imprimir"
              icon="print-outline"
              loading={exporting}
              onPress={() => void handleExport('print')}
              style={styles.modalActionButton}
            />
          </View>
        }
      >
        <Text style={styles.sectionLabel}>Formato de impressão</Text>
        <View style={styles.optionRow}>
          {([
            { id: 'completa', label: 'Etiqueta completa' },
            { id: 'mini-qr', label: 'Somente Mini-QR' },
          ] as { id: LabelPrintMode; label: string }[]).map(opt => (
            <Pressable
              key={opt.id}
              onPress={() => setPrintMode(opt.id)}
              style={[styles.optionPill, printMode === opt.id && styles.optionPillSelected]}
            >
              <Text style={[styles.optionPillText, printMode === opt.id && styles.optionPillTextSelected]}>
                {opt.label}
              </Text>
            </Pressable>
          ))}
        </View>

        {printMode === 'completa' ? (
          <>
            <Text style={styles.sectionLabel}>Tamanho na folha A4</Text>
            <View style={styles.optionRow}>
              {([
                { id: 'compacta', label: 'Compacta (6 × 3,8 cm)' },
                { id: 'padrao', label: 'Padrão (6,8 × 4,4 cm)' },
                { id: 'grande', label: 'Grande (8 × 5 cm)' },
              ] as { id: LabelPrintSize; label: string }[]).map(opt => (
                <Pressable
                  key={opt.id}
                  onPress={() => setPrintSize(opt.id)}
                  style={[styles.optionPill, printSize === opt.id && styles.optionPillSelected]}
                >
                  <Text style={[styles.optionPillText, printSize === opt.id && styles.optionPillTextSelected]}>
                    {opt.label}
                  </Text>
                </Pressable>
              ))}
            </View>
          </>
        ) : null}

        <Text style={styles.sectionLabel}>
          Pré-visualização {previewItems.length > 6 ? `(mostrando 6 de ${previewItems.length})` : ''}
        </Text>
        <View style={printMode === 'mini-qr' ? styles.miniPreviewGrid : styles.previewList}>
          {previewItems.slice(0, 6).map(item => (
            <EquipmentLabelPreview key={item.equipment.documentId} item={item} mode={printMode} />
          ))}
        </View>
      </SheetModal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.canvas },
  centerInline: { padding: 36, alignItems: 'center' },
  search: { minHeight: 47, flexDirection: 'row', gap: 10, alignItems: 'center', paddingHorizontal: 14, borderRadius: 12, backgroundColor: '#E9EDF2' },
  searchInput: { flex: 1, color: colors.ink, fontSize: 14 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  filter: { backgroundColor: colors.white, borderColor: colors.line, borderWidth: 1, borderRadius: 99, paddingHorizontal: 11, paddingVertical: 8 },
  filterSelected: { backgroundColor: colors.blue, borderColor: colors.blue },
  filterText: { color: colors.muted, fontWeight: '700', fontSize: 11 },
  filterTextSelected: { color: colors.white },
  batchBar: { padding: 14, gap: 12 },
  batchActionsRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  selectAllBtn: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  selectAllText: { color: colors.ink, fontSize: 13, fontWeight: '700' },
  clearText: { color: colors.red, fontSize: 12, fontWeight: '700' },
  itemCard: { padding: 13 },
  itemCardSelected: { padding: 13, borderColor: colors.blue, backgroundColor: '#F5F8FF' },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  checkboxHit: { paddingVertical: 4, paddingRight: 2 },
  itemInfo: { flex: 1, gap: 5 },
  itemHeading: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  itemName: { color: colors.ink, fontWeight: '800', fontSize: 14 },
  itemMeta: { color: colors.muted, fontSize: 11 },
  singleQrBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: colors.blueSoft, paddingHorizontal: 11, paddingVertical: 8, borderRadius: 10 },
  singleQrText: { color: colors.blue, fontSize: 12, fontWeight: '800' },
  empty: { alignItems: 'center', paddingVertical: 28 },
  emptyText: { color: colors.muted, fontSize: 13 },
  errorText: { color: colors.red, fontSize: 12 },
  sectionLabel: { color: colors.ink, fontSize: 12, fontWeight: '800' },
  optionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  optionPill: { borderWidth: 1, borderColor: colors.line, borderRadius: 99, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: colors.white },
  optionPillSelected: { borderColor: colors.blue, backgroundColor: colors.blue },
  optionPillText: { color: colors.muted, fontSize: 11, fontWeight: '700' },
  optionPillTextSelected: { color: colors.white },
  previewList: { gap: 12 },
  miniPreviewGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center' },
  modalActions: { flexDirection: 'row', gap: 9 },
  modalActionButton: { flex: 1 },
});

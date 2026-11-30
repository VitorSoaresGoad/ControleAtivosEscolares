import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Redirect, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../contexts/AuthContext';
import { Button, Card, Header, Screen, SheetModal, StatusPill } from '../components/UI';
import { QrCodeSvg } from '../components/QrCodeSvg';
import { statusTone, subscribeToAllEquipment, subscribeToCarts } from '../services/inventory';
import { buildEquipmentQrValue } from '../services/qr';
import { printQrLabels, shareQrLabelsPdf, type PrintableQrLabel } from '../services/qrPrint';
import { STATUS_LABEL, type CarrinhoResumo, type EquipamentoComId } from '../types/domain';
import { colors } from '../theme';

function normalizeSearchText(value: string) {
  return value.trim().toLocaleLowerCase('pt-BR').normalize('NFD').replace(/\p{Diacritic}/gu, '');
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

  const cartNames = useMemo(
    () => new Map(carts.map(cart => [cart.documentId, cart.nome_sala])),
    [carts],
  );

  const normalizedSearch = normalizeSearchText(search);

  const filtered = useMemo(
    () =>
      equipment.filter(item => {
        const cartId = item.id_carrinho?.id ?? '';
        if (cartFilter !== 'todos' && cartId !== cartFilter) return false;
        if (!normalizedSearch) return true;
        const roomName = cartNames.get(cartId) ?? '';
        const text = `${item.nome ?? ''} ${item.numero_patrimonio} ${item.numero_serie ?? ''} ${roomName}`;
        return normalizeSearchText(text).includes(normalizedSearch);
      }),
    [equipment, cartFilter, normalizedSearch, cartNames],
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
      items.map(item => ({
        equipment: item,
        roomName: cartNames.get(item.id_carrinho?.id ?? '') ?? 'Sem sala',
      })),
    );
  }

  async function handleExport(mode: 'print' | 'share') {
    if (previewItems.length === 0) return;
    setExporting(true);
    try {
      if (mode === 'print') await printQrLabels(previewItems);
      else await shareQrLabelsPdf(previewItems);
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
        title="QR Codes dos notebooks"
        subtitle="Gere etiquetas individuais ou em lote"
        onBack={() => router.back()}
      />

      <View style={styles.search}>
        <Ionicons name="search" size={18} color={colors.muted} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Buscar por nome, patrimônio, série ou sala…"
          placeholderTextColor="#98A2B3"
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
          title={selectedIds.length > 0 ? `Gerar QR em lote (${selectedIds.length})` : 'Selecione notebooks para lote'}
          icon="qr-code-outline"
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
          <Text style={styles.emptyText}>Nenhum notebook encontrado.</Text>
        </Card>
      ) : (
        filtered.map(item => {
          const checked = selectedSet.has(item.documentId);
          const roomName = cartNames.get(item.id_carrinho?.id ?? '') ?? 'Sem sala';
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
                    {roomName} · Patrimônio: {item.numero_patrimonio}
                    {item.numero_serie ? ` · Série: ${item.numero_serie}` : ''}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => openPreview([item])}
                  accessibilityRole="button"
                  accessibilityLabel={`Gerar QR Code de ${item.nome ?? item.numero_patrimonio}`}
                  style={styles.singleQrBtn}
                >
                  <Ionicons name="qr-code-outline" size={18} color={colors.blue} />
                  <Text style={styles.singleQrText}>QR</Text>
                </Pressable>
              </View>
            </Card>
          );
        })
      )}

      <SheetModal
        visible={previewItems.length > 0}
        title={previewItems.length === 1 ? 'QR Code do notebook' : `QR Codes em lote (${previewItems.length})`}
        onClose={() => { if (!exporting) setPreviewItems([]); }}
        footer={
          <View style={styles.modalActions}>
            <Button
              title="Compartilhar / Baixar"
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
        <Text style={styles.modalHint}>
          Cada QR Code identifica unicamente o notebook no sistema para empréstimo e devolução rápida pela câmera.
        </Text>
        <View style={styles.previewGrid}>
          {previewItems.map(({ equipment: item, roomName }) => {
            const qrValue = buildEquipmentQrValue(item.documentId);
            return (
              <View key={item.documentId} style={previewItems.length === 1 ? styles.previewCardSingle : styles.previewCard}>
                <Text style={styles.previewRoom}>{roomName}</Text>
                <QrCodeSvg value={qrValue} size={previewItems.length === 1 ? 210 : 128} />
                <Text style={styles.previewName}>{item.nome ?? `Notebook ${item.numero_patrimonio}`}</Text>
                <Text style={styles.previewMeta}>Patrimônio: {item.numero_patrimonio}</Text>
                {item.numero_serie ? <Text style={styles.previewMeta}>Série: {item.numero_serie}</Text> : null}
                <Text selectable style={styles.previewId}>{qrValue}</Text>
              </View>
            );
          })}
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
  modalHint: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  previewGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, justifyContent: 'center' },
  previewCardSingle: { width: '100%', backgroundColor: colors.white, borderRadius: 16, padding: 18, borderWidth: 1, borderColor: colors.line, alignItems: 'center', gap: 8 },
  previewCard: { width: '47%', minWidth: 148, flexGrow: 1, backgroundColor: colors.white, borderRadius: 14, padding: 12, borderWidth: 1, borderColor: colors.line, alignItems: 'center', gap: 6 },
  previewRoom: { color: colors.blue, fontSize: 10, fontWeight: '800', textTransform: 'uppercase', textAlign: 'center' },
  previewName: { color: colors.ink, fontSize: 13, fontWeight: '800', textAlign: 'center' },
  previewMeta: { color: colors.muted, fontSize: 11, textAlign: 'center' },
  previewId: { color: colors.muted, fontSize: 9, fontFamily: 'monospace', textAlign: 'center' },
  modalActions: { flexDirection: 'row', gap: 9 },
  modalActionButton: { flex: 1 },
});

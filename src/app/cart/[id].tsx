import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { doc, onSnapshot } from '../../services/firestore';
import { useAuth } from '../../contexts/AuthContext';
import { Screen, Header, Card, Button, Field, SheetModal, StatusPill } from '../../components/UI';
import { EquipmentLabelPreview } from '../../components/EquipmentLabelPreview';
import { db } from '../../services/firebase';
import {
  addEquipmentIssue,
  buildRenamedEquipmentName,
  changeEquipmentStatus,
  checkoutEquipment,
  clearAllEquipmentIssues,
  correctActiveLoanStudent,
  deleteEquipment,
  forceReturn,
  getActiveEquipmentIssues,
  renameCartEquipmentPrefix,
  resolveEquipmentIssue,
  returnEquipmentBatch,
  returnSingleEquipment,
  saveEquipment,
  statusTone,
  subscribeToCartEquipment,
} from '../../services/inventory';
import {
  printQrLabels,
  resolveCartLabelConfig,
  shareQrLabelsPdf,
  type LabelPrintMode,
  type LabelPrintSize,
} from '../../services/qrPrint';
import type { Carrinho, EquipamentoComId, StatusEquipamento } from '../../types/domain';
import { STATUS_LABEL } from '../../types/domain';
import { colors } from '../../theme';

type Filter = 'todos' | 'disponível' | 'em_uso' | 'com_avaria' | 'em_manutencao';

function normalizeSearchText(value: string) {
  return value.trim().toLocaleLowerCase('pt-BR').normalize('NFD').replace(/\p{Diacritic}/gu, '');
}

function compactSearchToken(value: string) {
  return normalizeSearchText(value).replace(/[^\p{L}\p{N}]/gu, '');
}

function matchesEquipmentSearch(item: EquipamentoComId, normalizedQuery: string, compactQuery: string): boolean {
  // Números curtos (1 a 3 dígitos, ex.: "5", "05", "21") filtram apenas pelo número/nome do equipamento,
  // evitando trazer vários aparelhos cujo patrimônio ou série contenha "21" no meio.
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

function formatEquipmentCodes(item: EquipamentoComId): string {
  const parts: string[] = [];
  if (item.imei?.trim()) parts.push(`IMEI: ${item.imei.trim()}`);
  if (item.numero_patrimonio?.trim()) parts.push(`Patrimônio: ${item.numero_patrimonio.trim()}`);
  if (item.numero_serie?.trim()) parts.push(`Série: ${item.numero_serie.trim()}`);
  return parts.length > 0 ? parts.join('  ·  ') : 'Sem série / patrimônio informado';
}

function formatIssueDate(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}

export default function CartRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session, loading } = useAuth();
  const [cart, setCart] = useState<Carrinho | null>(null);
  const [equipment, setEquipment] = useState<EquipamentoComId[]>([]);
  const [busy, setBusy] = useState(true);
  const [equipmentError, setEquipmentError] = useState('');
  const [filter, setFilter] = useState<Filter>('todos');
  const [search, setSearch] = useState('');
  const [students, setStudents] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState('');
  const [correctTarget, setCorrectTarget] = useState<EquipamentoComId | null>(null);
  const [correctedStudent, setCorrectedStudent] = useState('');
  const [savingCorrection, setSavingCorrection] = useState(false);
  const [singleReturnTarget, setSingleReturnTarget] = useState<EquipamentoComId | null>(null);
  const [singleReturnOccurrence, setSingleReturnOccurrence] = useState('');
  const [singleReturnDamaged, setSingleReturnDamaged] = useState(false);
  const [savingSingleReturn, setSavingSingleReturn] = useState(false);
  const [returnVisible, setReturnVisible] = useState(false);
  const [excludedReturnIds, setExcludedReturnIds] = useState<string[]>([]);
  const [occurrences, setOccurrences] = useState<Record<string, string>>({});
  const [savingReturn, setSavingReturn] = useState(false);
  const [issuesTargetId, setIssuesTargetId] = useState<string | null>(null);
  const [newIssueText, setNewIssueText] = useState('');
  const [savingIssue, setSavingIssue] = useState(false);
  const [resolvingIssueId, setResolvingIssueId] = useState('');
  const [qrTarget, setQrTarget] = useState<EquipamentoComId | null>(null);
  const [qrMode, setQrMode] = useState<LabelPrintMode>('completa');
  const [qrSize, setQrSize] = useState<LabelPrintSize>('padrao');
  const [printingQr, setPrintingQr] = useState(false);
  const [renameModal, setRenameModal] = useState(false);
  const [newPrefix, setNewPrefix] = useState('');
  const [renaming, setRenaming] = useState(false);
  const [editTarget, setEditTarget] = useState<EquipamentoComId | null | undefined>(undefined);
  const [manageTarget, setManageTarget] = useState<EquipamentoComId | null>(null);
  const [clearIssuesOnRelease, setClearIssuesOnRelease] = useState(true);
  const [managerNote, setManagerNote] = useState('');
  const [managerError, setManagerError] = useState('');
  const [managerBusy, setManagerBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<EquipamentoComId | null>(null);
  const [deleteError, setDeleteError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [now, setNow] = useState(0);

  useEffect(() => {
    if (!id || !session) return;
    const stopCart = onSnapshot(doc(db, 'carrinhos', id), snapshot => {
      setCart(snapshot.exists() ? (snapshot.data() as Carrinho) : null);
    });
    const stopEquipment = subscribeToCartEquipment(
      id,
      items => {
        setEquipment(items);
        setBusy(false);
        setEquipmentError('');
      },
      err => {
        setBusy(false);
        setEquipmentError(err.message);
      },
    );
    return () => {
      stopCart();
      stopEquipment();
    };
  }, [id, session]);

  useEffect(() => {
    const refresh = () => setNow(Date.now());
    const first = setTimeout(refresh, 0);
    const interval = setInterval(refresh, 60_000);
    return () => {
      clearTimeout(first);
      clearInterval(interval);
    };
  }, []);

  const isAdmin = session?.profile.perfil === 'admin';
  const userEmail = session?.profile.email.toLowerCase() ?? '';
  const inUse = equipment.filter(item => item.status === 'em_uso');
  const returnable = isAdmin ? inUse : inUse.filter(item => item.email_professor_atual?.toLowerCase() === userEmail);
  const batchReturnItems = useMemo(
    () => returnable.filter(item => !excludedReturnIds.includes(item.documentId)),
    [returnable, excludedReturnIds],
  );
  const counts = useMemo(
    () => ({
      total: equipment.length,
      available: equipment.filter(item => item.status === 'disponível').length,
      use: inUse.length,
      withIssues: equipment.filter(item => getActiveEquipmentIssues(item).length > 0).length,
      maintenance: equipment.filter(item => item.status === 'em_manutencao').length,
    }),
    [equipment, inUse.length],
  );
  const normalizedSearch = normalizeSearchText(search);
  const compactSearch = compactSearchToken(search);
  const visible = useMemo(
    () =>
      equipment.filter(item => {
        if (filter === 'com_avaria' && getActiveEquipmentIssues(item).length === 0) return false;
        if (filter !== 'todos' && filter !== 'com_avaria' && item.status !== filter) return false;
        if (!normalizedSearch) return true;
        return matchesEquipmentSearch(item, normalizedSearch, compactSearch);
      }),
    [equipment, filter, normalizedSearch, compactSearch],
  );
  const hiddenSearchMatchesCount = useMemo(() => {
    if (!normalizedSearch || filter === 'todos' || visible.length > 0) return 0;
    return equipment.filter(item => matchesEquipmentSearch(item, normalizedSearch, compactSearch)).length;
  }, [equipment, filter, normalizedSearch, compactSearch, visible.length]);

  const issuesTarget = useMemo(
    () => (issuesTargetId ? equipment.find(item => item.documentId === issuesTargetId) ?? null : null),
    [equipment, issuesTargetId],
  );
  const targetActiveIssues = useMemo(
    () => (issuesTarget ? getActiveEquipmentIssues(issuesTarget) : []),
    [issuesTarget],
  );

  if (loading) return <View style={styles.center}><ActivityIndicator size="large" color={colors.blue} /></View>;
  if (!session) return <Redirect href="/" />;
  if (!cart && !busy) {
    return (
      <Screen>
        <Header title="Sala não encontrada" onBack={() => router.back()} />
        <Card><Text>Este carrinho foi removido ou não está disponível.</Text></Card>
      </Screen>
    );
  }

  async function borrow(item: EquipamentoComId) {
    const borrowerInput = (students[item.documentId] ?? '').trim();
    setSavingId(item.documentId);
    try {
      await checkoutEquipment({
        equipment: item,
        student: borrowerInput,
        email: session!.profile.email,
        teacherName: session!.profile.nome,
        roomName: cart?.nome_sala,
      });
      setStudents(current => ({ ...current, [item.documentId]: '' }));
    } catch (error) {
      Alert.alert('Empréstimo não realizado', error instanceof Error ? error.message : 'Tente novamente.');
    } finally {
      setSavingId('');
    }
  }

  async function saveStudentCorrection() {
    if (!correctTarget) return;
    setSavingCorrection(true);
    try {
      await correctActiveLoanStudent({
        equipment: correctTarget,
        student: correctedStudent,
        actorEmail: session!.profile.email,
        actorName: session!.profile.nome,
        isAdmin,
      });
      setCorrectTarget(null);
      setCorrectedStudent('');
    } catch (error) {
      Alert.alert('Não foi possível alterar', error instanceof Error ? error.message : 'Tente novamente.');
    } finally {
      setSavingCorrection(false);
    }
  }

  async function confirmSingleReturn() {
    if (!singleReturnTarget) return;
    setSavingSingleReturn(true);
    try {
      await returnSingleEquipment({
        equipment: singleReturnTarget,
        actorEmail: session!.profile.email,
        actorName: session!.profile.nome,
        isAdmin,
        occurrence: singleReturnOccurrence,
        sendToMaintenance: singleReturnDamaged,
      });
      setSingleReturnTarget(null);
      setSingleReturnOccurrence('');
      setSingleReturnDamaged(false);
    } catch (error) {
      Alert.alert('Devolução não concluída', error instanceof Error ? error.message : 'Tente novamente.');
    } finally {
      setSavingSingleReturn(false);
    }
  }

  function closeSingleReturn() {
    if (savingSingleReturn) return;
    setSingleReturnTarget(null);
    setSingleReturnOccurrence('');
    setSingleReturnDamaged(false);
  }

  async function returnAll() {
    if (batchReturnItems.length === 0) return;
    setSavingReturn(true);
    try {
      await returnEquipmentBatch(batchReturnItems, {
        occurrenceById: occurrences,
        email: session!.profile.email,
        teacherName: session!.profile.nome,
      });
      setReturnVisible(false);
      setExcludedReturnIds([]);
      setOccurrences({});
    } catch (error) {
      Alert.alert('Devolução não concluída', error instanceof Error ? error.message : 'Tente novamente.');
    } finally {
      setSavingReturn(false);
    }
  }

  async function submitNewIssue() {
    if (!issuesTarget || !session) return;
    setSavingIssue(true);
    try {
      await addEquipmentIssue({
        equipment: issuesTarget,
        text: newIssueText,
        actorEmail: session.profile.email,
        actorName: session.profile.nome,
      });
      setNewIssueText('');
    } catch (error) {
      Alert.alert('Não foi possível salvar a avaria', error instanceof Error ? error.message : 'Tente novamente.');
    } finally {
      setSavingIssue(false);
    }
  }

  async function handleResolveOneIssue(issueId: string) {
    if (!issuesTarget) return;
    setResolvingIssueId(issueId);
    try {
      await resolveEquipmentIssue(issuesTarget.documentId, issueId);
    } catch (error) {
      Alert.alert('Não foi possível concluir', error instanceof Error ? error.message : 'Tente novamente.');
    } finally {
      setResolvingIssueId('');
    }
  }

  async function handleClearAllIssues() {
    if (!issuesTarget) return;
    setResolvingIssueId('__all__');
    try {
      await clearAllEquipmentIssues(issuesTarget.documentId);
    } catch (error) {
      Alert.alert('Não foi possível limpar', error instanceof Error ? error.message : 'Tente novamente.');
    } finally {
      setResolvingIssueId('');
    }
  }

  async function handlePrintSingleQr(action: 'print' | 'share') {
    if (!qrTarget) return;
    setPrintingQr(true);
    try {
      const payload = [{ equipment: qrTarget, roomName: cart?.nome_sala ?? '', cart }];
      const options = { mode: qrMode, size: qrSize };
      if (action === 'print') await printQrLabels(payload, options);
      else await shareQrLabelsPdf(payload, options);
    } catch (error) {
      Alert.alert('Não foi possível gerar a etiqueta', error instanceof Error ? error.message : 'Tente novamente.');
    } finally {
      setPrintingQr(false);
    }
  }

  async function confirmBatchRename() {
    if (!newPrefix.trim()) {
      Alert.alert('Informe o nome base', 'Ex.: Positivo, Chromebook ou Multilaser.');
      return;
    }
    setRenaming(true);
    try {
      await renameCartEquipmentPrefix(equipment, newPrefix);
      setRenameModal(false);
      setNewPrefix('');
    } catch (error) {
      Alert.alert('Não foi possível renomear', error instanceof Error ? error.message : 'Tente novamente.');
    } finally {
      setRenaming(false);
    }
  }

  async function adminStatus(item: EquipamentoComId, status: StatusEquipamento, clearIssues = false) {
    setManagerBusy(true); setManagerError('');
    try { await changeEquipmentStatus(item, status, clearIssues); setManageTarget(null); }
    catch (error) { setManagerError(error instanceof Error ? error.message : 'Não foi possível atualizar o equipamento.'); }
    finally { setManagerBusy(false); }
  }

  async function confirmRemove() {
    if (!deleteTarget) return;
    setDeleting(true); setDeleteError('');
    try { await deleteEquipment(deleteTarget); setDeleteTarget(null); }
    catch (error) { setDeleteError(error instanceof Error ? error.message : 'Não foi possível remover o equipamento.'); }
    finally { setDeleting(false); }
  }

  async function forceManagedEquipment() {
    if (!manageTarget) return;
    setManagerBusy(true); setManagerError('');
    try {
      await forceReturn(manageTarget, session!.profile.email, session!.profile.nome, managerNote.trim());
      setManagerNote(''); setManageTarget(null);
    } catch (error) { setManagerError(error instanceof Error ? error.message : 'Não foi possível concluir a devolução.'); }
    finally { setManagerBusy(false); }
  }

  const sampleEquipment = equipment[0];
  const isTabletCart = resolveCartLabelConfig(cart, cart?.nome_sala ?? '').model === 'tablet';
  const singleReturnExistingIssues = singleReturnTarget ? getActiveEquipmentIssues(singleReturnTarget) : [];

  return (
    <Screen>
      <Header
        title={cart?.nome_sala ?? 'Carregando sala…'}
        subtitle={`${counts.total} equipamentos · ${counts.available} disponíveis`}
        onBack={() => router.back()}
        right={
          isAdmin ? (
            <View style={styles.headerRightRow}>
              {equipment.length > 0 ? (
                <Pressable
                  onPress={() => {
                    setNewPrefix('');
                    setRenameModal(true);
                  }}
                  style={styles.renameHeaderButton}
                  accessibilityLabel="Renomear equipamentos em lote"
                >
                  <Ionicons name="text-outline" size={19} color={colors.blue} />
                </Pressable>
              ) : null}
              <Pressable onPress={() => setEditTarget(null)} style={styles.addButton} accessibilityLabel="Adicionar equipamento">
                <Ionicons name="add" size={25} color={colors.white} />
              </Pressable>
            </View>
          ) : null
        }
      />
      <View style={styles.quickRow}>
        <Button title="Ler QR Code" icon="qr-code-outline" variant="secondary" onPress={() => router.push('/scanner')} style={styles.quickButton} />
        {returnable.length > 0 ? (
          <Button
            title={`${isAdmin ? 'Devolver todos' : 'Devolver meus'} · ${returnable.length}`}
            icon="return-down-back-outline"
            onPress={() => {
              setExcludedReturnIds([]);
              setReturnVisible(true);
            }}
            style={styles.quickButton}
          />
        ) : null}
      </View>

      <View style={styles.search}>
        <Ionicons name="search" size={18} color={colors.muted} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder={
            isTabletCart
              ? 'Buscar nº, IMEI, nº de série ou responsável…'
              : 'Buscar nº, patrimônio, nº de série ou responsável…'
          }
          placeholderTextColor="#98A2B3"
          autoCapitalize="none"
          autoCorrect={false}
          style={styles.searchInput}
        />
        {search.length > 0 ? (
          <Pressable
            onPress={() => setSearch('')}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Limpar busca"
          >
            <Ionicons name="close-circle" size={18} color={colors.muted} />
          </Pressable>
        ) : null}
      </View>

      <View style={styles.filters}>
        {(['todos', 'disponível', 'em_uso', 'com_avaria', 'em_manutencao'] as Filter[]).map(value => (
          <Pressable
            key={value}
            onPress={() => setFilter(value)}
            style={[styles.filter, filter === value && styles.filterSelected]}
          >
            <Text style={[styles.filterText, filter === value && styles.filterTextSelected]}>
              {value === 'todos'
                ? `Todos ${counts.total}`
                : value === 'disponível'
                  ? `Disponíveis ${counts.available}`
                  : value === 'em_uso'
                    ? `Em uso ${counts.use}`
                    : value === 'com_avaria'
                      ? `Com avaria ${counts.withIssues}`
                      : `Manutenção ${counts.maintenance}`}
            </Text>
          </Pressable>
        ))}
      </View>

      {busy ? (
        <View style={styles.centerInline}><ActivityIndicator color={colors.blue} /></View>
      ) : equipmentError ? (
        <Card><Text style={styles.formError}>Não foi possível carregar os equipamentos: {equipmentError}</Text></Card>
      ) : visible.length === 0 ? (
        <Card style={styles.empty}>
          <Ionicons name="laptop-outline" size={34} color={colors.muted} />
          <Text style={styles.emptyText}>
            {search
              ? hiddenSearchMatchesCount > 0
                ? 'Equipamento encontrado fora do filtro atual.'
                : 'Nenhum equipamento encontrado.'
              : 'Nenhum equipamento nesta categoria.'}
          </Text>
          {hiddenSearchMatchesCount > 0 ? (
            <Pressable onPress={() => setFilter('todos')} style={styles.showAllFilterBtn} accessibilityRole="button">
              <Text style={styles.showAllFilterText}>Mostrar em Todos ({hiddenSearchMatchesCount})</Text>
            </Pressable>
          ) : null}
        </Card>
      ) : (
        visible.map(item => (
          <EquipmentCard
            key={item.documentId}
            item={item}
            now={now}
            isAdmin={isAdmin}
            canCorrectStudent={isAdmin || item.email_professor_atual?.toLowerCase() === userEmail}
            student={students[item.documentId] ?? ''}
            setStudent={value => setStudents(current => ({ ...current, [item.documentId]: value }))}
            saving={savingId === item.documentId}
            onBorrow={() => void borrow(item)}
            onOpenIssues={() => {
              setNewIssueText('');
              setIssuesTargetId(item.documentId);
            }}
            onCorrectStudent={() => {
              setCorrectedStudent(item.aluno_atual);
              setCorrectTarget(item);
            }}
            onReturnSingle={() => {
              setSingleReturnTarget(item);
              setSingleReturnOccurrence('');
              setSingleReturnDamaged(false);
            }}
            onShowQr={() => setQrTarget(item)}
            onEdit={() => setEditTarget(item)}
            onManage={() => {
              setManagerError('');
              setManagerNote('');
              setClearIssuesOnRelease(getActiveEquipmentIssues(item).length > 0);
              setManageTarget(item);
            }}
            onDelete={() => {
              setDeleteError('');
              setDeleteTarget(item);
            }}
          />
        ))
      )}

      {/* Modal de Avarias / Observações Ativas do Equipamento */}
      <SheetModal
        visible={issuesTarget !== null}
        title={issuesTarget ? `Avarias · ${issuesTarget.nome ?? `Pat. ${issuesTarget.numero_patrimonio}`}` : 'Avarias do equipamento'}
        onClose={() => {
          if (!savingIssue && !resolvingIssueId) {
            setIssuesTargetId(null);
            setNewIssueText('');
          }
        }}
      >
        <Text style={styles.sheetHint}>
          As avarias abaixo permanecem visíveis para todos os professores até que a T.I. realize o reparo.
        </Text>

        {targetActiveIssues.length === 0 ? (
          <Card style={styles.noIssuesCard}>
            <Ionicons name="checkmark-circle-outline" size={24} color={colors.green} />
            <Text style={styles.noIssuesText}>Nenhuma avaria registrada neste equipamento.</Text>
          </Card>
        ) : (
          <View style={styles.issuesList}>
            {targetActiveIssues.map(issue => {
              const dateLabel = formatIssueDate(issue.criada_em);
              return (
                <View key={issue.id} style={styles.issueRowCard}>
                  <View style={{ flex: 1, gap: 3 }}>
                    <Text style={styles.issueRowText}>{issue.texto}</Text>
                    <Text style={styles.issueRowMeta}>
                      Registrado por {issue.autor_nome || issue.autor_email}
                      {dateLabel ? ` · ${dateLabel}` : ''}
                    </Text>
                  </View>
                  {isAdmin ? (
                    <Pressable
                      onPress={() => void handleResolveOneIssue(issue.id)}
                      disabled={Boolean(resolvingIssueId)}
                      style={styles.resolveOneBtn}
                      accessibilityRole="button"
                      accessibilityLabel="Marcar esta avaria como resolvida"
                    >
                      <Ionicons name="checkmark-circle-outline" size={16} color={colors.green} />
                      <Text style={styles.resolveOneText}>
                        {resolvingIssueId === issue.id ? '…' : 'Resolvido'}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              );
            })}
            {isAdmin && targetActiveIssues.length > 1 ? (
              <Button
                title="Marcar todas como resolvidas"
                icon="checkmark-done-outline"
                variant="secondary"
                loading={resolvingIssueId === '__all__'}
                onPress={() => void handleClearAllIssues()}
              />
            ) : null}
          </View>
        )}

        <View style={styles.newIssueBox}>
          <Field
            label="Informar nova avaria / observação"
            placeholder="Ex.: faltam 3 teclas, carregador com mau contato…"
            value={newIssueText}
            onChangeText={setNewIssueText}
            multiline
          />
          <Button
            title="Adicionar avaria"
            icon="alert-circle-outline"
            loading={savingIssue}
            disabled={!newIssueText.trim()}
            onPress={() => void submitNewIssue()}
          />
        </View>
      </SheetModal>

      <SheetModal
        visible={renameModal}
        title="Renomear sala em lote"
        onClose={() => { if (!renaming) setRenameModal(false); }}
        footer={
          <View style={styles.modalActions}>
            <Button title="Cancelar" variant="secondary" disabled={renaming} onPress={() => setRenameModal(false)} style={styles.modalActionButton} />
            <Button title={`Renomear (${equipment.length})`} icon="checkmark" loading={renaming} onPress={() => void confirmBatchRename()} style={styles.modalActionButton} />
          </View>
        }
      >
        <Text style={styles.sheetHint}>
          Troque o nome inicial de todos os {equipment.length} equipamentos desta sala de uma vez, preservando a numeração final de cada máquina.
        </Text>
        <Field
          label="Novo nome base"
          placeholder="Ex.: Positivo, Chromebook, Multilaser"
          value={newPrefix}
          onChangeText={setNewPrefix}
          autoCapitalize="words"
        />
        {sampleEquipment && newPrefix.trim() ? (
          <Card style={styles.previewRenameCard}>
            <Text style={styles.previewRenameLabel}>Exemplo de como ficará:</Text>
            <Text style={styles.previewRenameValue}>
              “{sampleEquipment.nome ?? `Notebook ${sampleEquipment.numero_patrimonio}`}” → “{buildRenamedEquipmentName(sampleEquipment, newPrefix)}”
            </Text>
          </Card>
        ) : null}
      </SheetModal>

      <SheetModal
        visible={correctTarget !== null}
        title="Alterar responsável pelo uso"
        onClose={() => {
          if (!savingCorrection) {
            setCorrectTarget(null);
            setCorrectedStudent('');
          }
        }}
        footer={
          <View style={styles.modalActions}>
            <Button title="Cancelar" variant="secondary" disabled={savingCorrection} onPress={() => { setCorrectTarget(null); setCorrectedStudent(''); }} style={styles.modalActionButton} />
            <Button title="Salvar alteração" icon="checkmark" loading={savingCorrection} onPress={() => void saveStudentCorrection()} style={styles.modalActionButton} />
          </View>
        }
      >
        <Text style={styles.sheetHint}>
          {correctTarget?.nome ?? `Equipamento ${correctTarget?.numero_patrimonio ?? ''}`} continua emprestado; somente a informação de “Em uso por” será atualizada.
        </Text>
        <Field label="Em uso por" placeholder="Digite o nome do aluno ou professor" value={correctedStudent} onChangeText={setCorrectedStudent} autoCapitalize="words" />
      </SheetModal>

      <SheetModal
        visible={singleReturnTarget !== null}
        title="Devolver este equipamento"
        onClose={closeSingleReturn}
        footer={
          <View style={styles.modalActions}>
            <Button title="Cancelar" variant="secondary" disabled={savingSingleReturn} onPress={closeSingleReturn} style={styles.modalActionButton} />
            <Button title={singleReturnDamaged ? 'Enviar à manutenção' : 'Devolver'} icon={singleReturnDamaged ? 'build-outline' : 'return-down-back-outline'} loading={savingSingleReturn} onPress={() => void confirmSingleReturn()} style={styles.modalActionButton} />
          </View>
        }
      >
        <Text style={styles.sheetHint}>
          {singleReturnTarget?.nome ?? `Equipamento ${singleReturnTarget?.numero_patrimonio ?? ''}`} · Em uso por: {singleReturnTarget?.aluno_atual}.
        </Text>
        {singleReturnExistingIssues.length > 0 ? (
          <View style={styles.existingIssuesBanner}>
            <Ionicons name="warning-outline" size={16} color={colors.orange} />
            <Text style={styles.existingIssuesText}>
              Já registrado ({singleReturnExistingIssues.length}): {singleReturnExistingIssues.map(i => i.texto).join(' · ')}
            </Text>
          </View>
        ) : null}
        <Field
          label="Nova ocorrência / avaria (opcional)"
          placeholder="Preencha só se surgiu um problema novo"
          value={singleReturnOccurrence}
          onChangeText={setSingleReturnOccurrence}
          multiline
        />
        {isAdmin ? (
          <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: singleReturnDamaged }} onPress={() => setSingleReturnDamaged(value => !value)} style={styles.damageToggle}>
            <Ionicons name={singleReturnDamaged ? 'checkbox' : 'square-outline'} size={20} color={singleReturnDamaged ? colors.orange : colors.muted} />
            <View style={{ flex: 1 }}>
              <Text style={styles.damageTitle}>Encaminhar para manutenção</Text>
              <Text style={styles.damageHint}>O equipamento ficará indisponível até ser liberado pela T.I.</Text>
            </View>
          </Pressable>
        ) : (
          <Text style={styles.sheetHint}>As avarias já registradas são mantidas automaticamente se você deixar em branco.</Text>
        )}
      </SheetModal>

      <SheetModal
        visible={returnVisible}
        title="Confirmar devolução"
        onClose={() => { if (!savingReturn) setReturnVisible(false); }}
        footer={
          <View style={styles.modalActions}>
            <Button title="Cancelar" variant="secondary" disabled={savingReturn} onPress={() => setReturnVisible(false)} style={styles.modalActionButton} />
            <Button title={`Confirmar (${batchReturnItems.length})`} icon="checkmark" disabled={batchReturnItems.length === 0} loading={savingReturn} onPress={() => void returnAll()} style={styles.modalActionButton} />
          </View>
        }
      >
        <Text style={styles.sheetHint}>
          {isAdmin
            ? `Selecionados ${batchReturnItems.length} de ${returnable.length} equipamentos em uso nesta sala.`
            : `Selecionados ${batchReturnItems.length} de ${returnable.length} equipamentos emprestados por você.`} Avarias anteriores continuam salvas mesmo deixando o campo vazio.
        </Text>
        {excludedReturnIds.length > 0 ? (
          <Pressable onPress={() => setExcludedReturnIds([])} style={styles.restoreRow} accessibilityRole="button">
            <Ionicons name="refresh-outline" size={16} color={colors.blue} />
            <Text style={styles.restoreText}>Restaurar todos ({returnable.length})</Text>
          </Pressable>
        ) : null}
        {batchReturnItems.length === 0 ? (
          <Card style={styles.empty}>
            <Text style={styles.emptyText}>Nenhum equipamento restante na devolução em lote.</Text>
          </Card>
        ) : (
          batchReturnItems.map(item => {
            const knownIssues = getActiveEquipmentIssues(item);
            return (
              <View key={item.documentId} style={styles.returnItem}>
                <View style={styles.returnHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.returnName}>{item.nome ?? `Equipamento ${item.numero_patrimonio}`}</Text>
                    <Text style={styles.returnMeta}>
                      Em uso por: {item.aluno_atual || 'Não informado'}
                      {isAdmin && item.nome_professor_atual ? ` · Prof. ${item.nome_professor_atual}` : ''}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => setExcludedReturnIds(current => current.includes(item.documentId) ? current : [...current, item.documentId])}
                    accessibilityRole="button"
                    accessibilityLabel={`Remover ${item.nome ?? item.numero_patrimonio} da devolução em lote`}
                    style={styles.removeReturnButton}
                  >
                    <Ionicons name="close-circle-outline" size={18} color={colors.red} />
                    <Text style={styles.removeReturnText}>Remover</Text>
                  </Pressable>
                </View>
                {knownIssues.length > 0 ? (
                  <Text style={styles.knownIssueInline}>
                    ⚠️ Já anotado: {knownIssues.map(i => i.texto).join(' · ')}
                  </Text>
                ) : null}
                <Field
                  label="Nova ocorrência (opcional)"
                  placeholder="Só preencha se notou algo novo"
                  value={occurrences[item.documentId] ?? ''}
                  onChangeText={value => setOccurrences(current => ({ ...current, [item.documentId]: value }))}
                />
              </View>
            );
          })
        )}
      </SheetModal>

      <SheetModal
        visible={qrTarget !== null}
        title="Etiqueta do equipamento"
        onClose={() => { if (!printingQr) setQrTarget(null); }}
        footer={
          <View style={styles.modalActions}>
            <Button title="Compartilhar PDF" icon="share-outline" variant="secondary" loading={printingQr} onPress={() => void handlePrintSingleQr('share')} style={styles.modalActionButton} />
            <Button title="Imprimir" icon="print-outline" loading={printingQr} onPress={() => void handlePrintSingleQr('print')} style={styles.modalActionButton} />
          </View>
        }
      >
        {qrTarget ? (
          <View style={styles.qrModalBody}>
            <View style={styles.optionRow}>
              {([
                { id: 'completa', label: 'Etiqueta completa' },
                { id: 'mini-qr', label: 'Somente Mini-QR' },
              ] as { id: LabelPrintMode; label: string }[]).map(opt => (
                <Pressable
                  key={opt.id}
                  onPress={() => setQrMode(opt.id)}
                  style={[styles.optionPill, qrMode === opt.id && styles.optionPillSelected]}
                >
                  <Text style={[styles.optionPillText, qrMode === opt.id && styles.optionPillTextSelected]}>{opt.label}</Text>
                </Pressable>
              ))}
            </View>
            {qrMode === 'completa' ? (
              <View style={styles.optionRow}>
                {([
                  { id: 'compacta', label: '6 × 3,8 cm' },
                  { id: 'padrao', label: '6,8 × 4,4 cm' },
                  { id: 'grande', label: '8 × 5 cm' },
                ] as { id: LabelPrintSize; label: string }[]).map(opt => (
                  <Pressable
                    key={opt.id}
                    onPress={() => setQrSize(opt.id)}
                    style={[styles.optionPill, qrSize === opt.id && styles.optionPillSelected]}
                  >
                    <Text style={[styles.optionPillText, qrSize === opt.id && styles.optionPillTextSelected]}>{opt.label}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
            <View style={styles.qrPreviewCenter}>
              <EquipmentLabelPreview item={{ equipment: qrTarget, roomName: cart?.nome_sala ?? '', cart }} mode={qrMode} />
            </View>
          </View>
        ) : null}
      </SheetModal>

      <SheetModal visible={manageTarget !== null} title={manageTarget ? `Gerenciar ${manageTarget.nome ?? 'Equipamento'}` : 'Gerenciar equipamento'} onClose={() => setManageTarget(null)}>
        {manageTarget ? (
          <>
            <Text style={styles.sheetHint}>{formatEquipmentCodes(manageTarget)} · {STATUS_LABEL[manageTarget.status]}</Text>
            {manageTarget.status === 'em_uso' ? (
              <>
                <Text style={styles.sheetHint}>Em uso por {manageTarget.aluno_atual || 'não informado'}. A devolução forçada encerra o empréstimo e registra a ação da T.I. no histórico.</Text>
                <Field label="Nova avaria constatada (opcional)" placeholder="Deixe vazio se não houve dano novo" value={managerNote} onChangeText={setManagerNote} multiline />
                <Button title="Forçar devolução (encerrar uso)" icon="return-down-back-outline" variant="danger" loading={managerBusy} onPress={() => void forceManagedEquipment()} />
              </>
            ) : manageTarget.status === 'em_manutencao' ? (
              <>
                <Text style={styles.sheetHint}>Enquanto estiver em manutenção, o equipamento fica bloqueado para empréstimos.</Text>
                {getActiveEquipmentIssues(manageTarget).length > 0 ? (
                  <Pressable
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: clearIssuesOnRelease }}
                    onPress={() => setClearIssuesOnRelease(val => !val)}
                    style={styles.damageToggle}
                  >
                    <Ionicons name={clearIssuesOnRelease ? 'checkbox' : 'square-outline'} size={20} color={clearIssuesOnRelease ? colors.blue : colors.muted} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.damageTitle}>Limpar avarias registradas ({getActiveEquipmentIssues(manageTarget).length})</Text>
                      <Text style={styles.damageHint}>Remove os avisos de defeito do card ao concluir o reparo.</Text>
                    </View>
                  </Pressable>
                ) : null}
                <Button title="Concluir manutenção e disponibilizar" icon="checkmark-circle-outline" loading={managerBusy} onPress={() => void adminStatus(manageTarget, 'disponível', clearIssuesOnRelease)} />
              </>
            ) : (
              <>
                <Text style={styles.sheetHint}>Ao enviar para manutenção, o equipamento continua no inventário, mas deixa de poder ser emprestado.</Text>
                <Button title="Mover para manutenção" icon="build-outline" variant="secondary" loading={managerBusy} onPress={() => void adminStatus(manageTarget, 'em_manutencao')} />
              </>
            )}
            {managerError ? <Text style={styles.formError}>{managerError}</Text> : null}
          </>
        ) : null}
      </SheetModal>

      <SheetModal
        visible={deleteTarget !== null}
        title="Remover equipamento?"
        onClose={() => setDeleteTarget(null)}
        footer={
          <View style={styles.modalActions}>
            <Button title="Cancelar" variant="secondary" onPress={() => setDeleteTarget(null)} style={styles.modalActionButton} />
            <Button title="Remover" variant="danger" loading={deleting} disabled={deleteTarget?.status === 'em_uso'} onPress={() => void confirmRemove()} style={styles.modalActionButton} />
          </View>
        }
      >
        <Text style={styles.sheetHint}>
          {deleteTarget?.nome ?? 'Este equipamento'} ({deleteTarget ? formatEquipmentCodes(deleteTarget) : ''}) será removido do inventário. Equipamentos em uso precisam ser devolvidos antes da remoção.
        </Text>
        {deleteError ? <Text style={styles.formError}>{deleteError}</Text> : null}
      </SheetModal>

      {editTarget !== undefined ? <EquipmentForm key={editTarget?.documentId ?? 'new'} cartId={id} isTabletCart={isTabletCart} item={editTarget ?? null} onClose={() => setEditTarget(undefined)} /> : null}
    </Screen>
  );
}

function EquipmentCard({
  item, isAdmin, canCorrectStudent, student, setStudent, saving, now, onBorrow, onOpenIssues, onCorrectStudent, onReturnSingle, onShowQr, onEdit, onManage, onDelete,
}: {
  item: EquipamentoComId; isAdmin: boolean; canCorrectStudent: boolean; student: string; setStudent: (value: string) => void; saving: boolean; now: number; onBorrow: () => void;
  onOpenIssues: () => void; onCorrectStudent: () => void; onReturnSingle: () => void; onShowQr: () => void; onEdit: () => void; onManage: () => void; onDelete: () => void;
}) {
  const borrowedAt = item.hora_retirada?.toDate().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const overdue = now > 0 && item.status === 'em_uso' && item.hora_retirada && now - item.hora_retirada.toMillis() >= 90 * 60 * 1000;
  const activeIssues = getActiveEquipmentIssues(item);

  return (
    <Card style={styles.equipmentCard}>
      <View style={styles.equipmentTop}>
        <View style={{ flex: 1 }}>
          <View style={styles.equipmentHeading}>
            <Text style={styles.equipmentName}>{item.nome ?? `Notebook ${item.numero_patrimonio}`}</Text>
            <StatusPill label={STATUS_LABEL[item.status]} tone={statusTone(item.status)} />
            {activeIssues.length > 0 ? (
              <Pressable
                onPress={onOpenIssues}
                accessibilityRole="button"
                accessibilityLabel={`Ver ${activeIssues.length} avarias registradas`}
                style={styles.issuePill}
              >
                <Ionicons name="warning" size={12} color={colors.orange} />
                <Text style={styles.issuePillText}>
                  {activeIssues.length === 1 ? '1 avaria' : `${activeIssues.length} avarias`}
                </Text>
              </Pressable>
            ) : null}
          </View>
          <Text style={styles.patrimony}>
            {formatEquipmentCodes(item)}
          </Text>
        </View>
        <View style={styles.iconActions}>
          <Pressable
            accessibilityLabel="Ver ou informar avarias do equipamento"
            onPress={onOpenIssues}
            hitSlop={6}
          >
            <Ionicons
              name={activeIssues.length > 0 ? 'alert-circle' : 'alert-circle-outline'}
              size={19}
              color={activeIssues.length > 0 ? colors.orange : colors.muted}
            />
          </Pressable>
          {isAdmin ? (
            <>
              <Pressable accessibilityLabel="Gerar etiqueta e QR Code" onPress={onShowQr}><Ionicons name="qr-code-outline" size={18} color={colors.ink} /></Pressable>
              <Pressable accessibilityLabel="Editar equipamento" onPress={onEdit}><Ionicons name="create-outline" size={19} color={colors.blue} /></Pressable>
              <Pressable accessibilityLabel="Gerenciar equipamento" onPress={onManage}><Ionicons name="build-outline" size={18} color={colors.orange} /></Pressable>
              <Pressable accessibilityLabel="Remover equipamento" onPress={onDelete}><Ionicons name="trash-outline" size={18} color={colors.red} /></Pressable>
            </>
          ) : null}
        </View>
      </View>

      {item.status === 'disponível' ? (
        <View style={styles.borrowRow}>
          <TextInput
            value={student}
            onChangeText={setStudent}
            placeholder="Em uso por (opcional — padrão: você)"
            placeholderTextColor="#98A2B3"
            style={styles.studentInput}
            returnKeyType="done"
            onSubmitEditing={onBorrow}
          />
          <Pressable onPress={onBorrow} disabled={saving} style={[styles.borrowButton, saving && { opacity: 0.6 }]}>
            <Text style={styles.borrowButtonText}>{saving ? 'Salvando…' : 'Emprestar'}</Text>
          </Pressable>
        </View>
      ) : null}

      {item.status === 'em_uso' ? (
        <View style={styles.activeLoan}>
          <View style={styles.activeLoanInfo}>
            <View style={{ flex: 1 }}>
              <Text style={styles.activeName}>Em uso por: {item.aluno_atual || 'Não informado'}</Text>
              <Text style={styles.activeMeta}>
                Retirado às {borrowedAt ?? '—'}{item.nome_professor_atual ? ` · Resp.: ${item.nome_professor_atual}` : ''}
              </Text>
            </View>
            {overdue ? <StatusPill label="Mais de 1h30" tone="red" /> : null}
            {isAdmin ? (
              <Pressable onPress={onManage} accessibilityLabel="Gerenciar empréstimo" style={styles.forceButton}>
                <Ionicons name="return-down-back-outline" size={17} color={colors.blue} />
              </Pressable>
            ) : null}
          </View>
          {canCorrectStudent ? (
            <View style={styles.loanActions}>
              <Pressable onPress={onCorrectStudent} accessibilityRole="button" accessibilityLabel="Alterar responsável pelo uso" style={styles.correctionButton}>
                <Ionicons name="create-outline" size={15} color={colors.blue} />
                <Text style={styles.correctionButtonText}>Alterar responsável</Text>
              </Pressable>
              <Pressable onPress={onReturnSingle} accessibilityRole="button" accessibilityLabel="Devolver somente este equipamento" style={styles.correctionButton}>
                <Ionicons name="return-down-back-outline" size={15} color={colors.blue} />
                <Text style={styles.correctionButtonText}>Devolver</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      ) : null}

      {item.status === 'em_manutencao' ? (
        <View style={styles.blocked}>
          <Ionicons name="alert-circle-outline" size={16} color={colors.red} />
          <Text style={styles.blockedText}>Equipamento bloqueado para empréstimo</Text>
        </View>
      ) : null}
    </Card>
  );
}

function EquipmentForm({
  cartId,
  isTabletCart,
  item,
  onClose,
}: {
  cartId: string;
  isTabletCart: boolean;
  item: EquipamentoComId | null;
  onClose: () => void;
}) {
  const [name, setName] = useState(item?.nome ?? '');
  const [patrimony, setPatrimony] = useState(item?.numero_patrimonio ?? '');
  const [imei, setImei] = useState(item?.imei ?? '');
  const [serial, setSerial] = useState(item?.numero_serie ?? '');
  const [saving, setSaving] = useState(false);
  async function save() {
    if (isTabletCart) {
      if (!imei.trim() && !serial.trim() && !name.trim()) {
        Alert.alert('Identificação obrigatória', 'Informe pelo menos o IMEI, o número de série ou o nome do tablet.');
        return;
      }
    } else if (!patrimony.trim() && !serial.trim()) {
      Alert.alert('Identificação obrigatória', 'Informe pelo menos o número de patrimônio ou o número de série do equipamento.');
      return;
    }
    setSaving(true);
    try {
      await saveEquipment({
        documentId: item?.documentId,
        cartId,
        name,
        patrimony: isTabletCart ? (item?.numero_patrimonio ?? '') : patrimony,
        imei: isTabletCart ? imei : (item?.imei ?? ''),
        serial,
      });
      onClose();
    } catch (error) {
      Alert.alert('Não foi possível salvar', error instanceof Error ? error.message : 'Tente novamente.');
    } finally {
      setSaving(false);
    }
  }
  return (
    <SheetModal
      visible
      title={
        isTabletCart
          ? item ? 'Editar tablet' : 'Cadastrar tablet'
          : item ? 'Editar equipamento' : 'Cadastrar equipamento'
      }
      onClose={onClose}
      footer={
        <View style={styles.modalActions}>
          <Button title="Cancelar" variant="secondary" onPress={onClose} style={styles.modalActionButton} />
          <Button title="Salvar" loading={saving} onPress={() => void save()} style={styles.modalActionButton} />
        </View>
      }
    >
      <Field
        label="Nome (marca + número)"
        placeholder={isTabletCart ? 'Ex.: Tablet 01 ou Samsung 05' : 'Ex.: Chromebook 05 ou Positivo 12'}
        value={name}
        onChangeText={setName}
      />
      {isTabletCart ? (
        <Field
          label="IMEI"
          placeholder="Ex.: 358901234567890"
          keyboardType="number-pad"
          value={imei}
          onChangeText={setImei}
        />
      ) : (
        <Field
          label="Patrimônio"
          placeholder="Ex.: 123456 (opcional se informar série)"
          value={patrimony}
          onChangeText={setPatrimony}
        />
      )}
      <Field
        label="Número de série"
        placeholder={isTabletCart ? 'Ex.: R58N123456A' : 'Ex.: 4PX23123'}
        autoCapitalize="characters"
        value={serial}
        onChangeText={setSerial}
      />
    </SheetModal>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.canvas },
  centerInline: { padding: 36, alignItems: 'center' },
  headerRightRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  renameHeaderButton: { height: 38, width: 38, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.blueSoft, borderRadius: 19 },
  addButton: { height: 38, width: 38, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.blue, borderRadius: 19 },
  quickRow: { flexDirection: 'row', gap: 9, flexWrap: 'wrap' },
  quickButton: { flex: 1, minWidth: 150 },
  search: { minHeight: 47, flexDirection: 'row', gap: 10, alignItems: 'center', paddingHorizontal: 14, borderRadius: 12, backgroundColor: '#E9EDF2' },
  searchInput: { flex: 1, color: colors.ink, fontSize: 14 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  filter: { backgroundColor: colors.white, borderColor: colors.line, borderWidth: 1, borderRadius: 99, paddingHorizontal: 11, paddingVertical: 8 },
  filterSelected: { backgroundColor: colors.blue, borderColor: colors.blue },
  filterText: { color: colors.muted, fontWeight: '700', fontSize: 10 },
  filterTextSelected: { color: colors.white },
  equipmentCard: { padding: 13, gap: 12 },
  equipmentTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  equipmentHeading: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 7 },
  equipmentName: { fontSize: 14, fontWeight: '800', color: colors.ink },
  issuePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.orangeSoft,
    borderWidth: 1,
    borderColor: '#FDE0B6',
    borderRadius: 99,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  issuePillText: { color: colors.orange, fontSize: 10, fontWeight: '800' },
  patrimony: { marginTop: 6, color: colors.muted, fontSize: 11 },
  iconActions: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 2 },
  borrowRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  studentInput: { flex: 1, backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: colors.line, borderRadius: 10, paddingHorizontal: 11, minHeight: 42, fontSize: 12, color: colors.ink },
  borrowButton: { backgroundColor: colors.blue, paddingHorizontal: 13, minHeight: 42, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  borrowButtonText: { color: colors.white, fontWeight: '800', fontSize: 12 },
  activeLoan: { gap: 8, borderRadius: 10, backgroundColor: '#F5F6F8', padding: 10 },
  activeLoanInfo: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  activeName: { fontSize: 13, color: colors.ink, fontWeight: '800' },
  activeMeta: { marginTop: 3, color: colors.muted, fontSize: 10 },
  forceButton: { padding: 5 },
  loanActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  correctionButton: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 4 },
  correctionButtonText: { color: colors.blue, fontWeight: '700', fontSize: 11 },
  damageToggle: { flexDirection: 'row', alignItems: 'flex-start', gap: 9, padding: 12, borderRadius: 10, backgroundColor: '#FFF7ED' },
  damageTitle: { color: colors.ink, fontSize: 12, fontWeight: '800' },
  damageHint: { color: colors.muted, fontSize: 11, marginTop: 3 },
  blocked: { flexDirection: 'row', alignItems: 'center', gap: 6, padding: 9, borderRadius: 9, backgroundColor: colors.redSoft },
  blockedText: { fontSize: 11, color: colors.red, fontWeight: '700' },
  empty: { alignItems: 'center', paddingVertical: 28, gap: 8 },
  emptyText: { color: colors.muted, fontSize: 13, textAlign: 'center' },
  showAllFilterBtn: { marginTop: 4, backgroundColor: colors.blueSoft, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 99 },
  showAllFilterText: { color: colors.blue, fontSize: 12, fontWeight: '800' },
  formError: { color: colors.red, fontSize: 12, lineHeight: 18 },
  sheetHint: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  noIssuesCard: { flexDirection: 'row', alignItems: 'center', gap: 9, padding: 13, backgroundColor: colors.greenSoft, borderColor: '#B7E7CD' },
  noIssuesText: { flex: 1, color: colors.ink, fontSize: 12, fontWeight: '700' },
  issuesList: { gap: 9 },
  issueRowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#FDE0B6',
    padding: 12,
  },
  issueRowText: { color: colors.ink, fontSize: 13, fontWeight: '700', lineHeight: 18 },
  issueRowMeta: { color: colors.muted, fontSize: 11 },
  resolveOneBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.greenSoft,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 8,
  },
  resolveOneText: { color: colors.green, fontSize: 11, fontWeight: '800' },
  newIssueBox: { borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 12, gap: 10 },
  existingIssuesBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: colors.orangeSoft,
    padding: 10,
    borderRadius: 10,
  },
  existingIssuesText: { flex: 1, color: colors.ink, fontSize: 12, lineHeight: 17 },
  knownIssueInline: { color: colors.orange, fontSize: 11, fontWeight: '700' },
  previewRenameCard: { padding: 12, gap: 4, backgroundColor: '#F5F8FF', borderColor: '#D9E5FF' },
  previewRenameLabel: { color: colors.muted, fontSize: 11, fontWeight: '700' },
  previewRenameValue: { color: colors.blue, fontSize: 13, fontWeight: '800' },
  returnItem: { backgroundColor: colors.white, borderRadius: 13, padding: 12, gap: 10, borderWidth: 1, borderColor: colors.line },
  returnHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 },
  returnName: { color: colors.ink, fontWeight: '800', fontSize: 13 },
  returnMeta: { color: colors.orange, fontWeight: '700', fontSize: 11, marginTop: 3 },
  removeReturnButton: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.redSoft, paddingHorizontal: 9, paddingVertical: 5, borderRadius: 8 },
  removeReturnText: { color: colors.red, fontSize: 11, fontWeight: '700' },
  restoreRow: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', backgroundColor: colors.blueSoft, paddingHorizontal: 11, paddingVertical: 7, borderRadius: 9 },
  restoreText: { color: colors.blue, fontSize: 12, fontWeight: '700' },
  qrModalBody: { gap: 12 },
  optionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  optionPill: { borderWidth: 1, borderColor: colors.line, borderRadius: 99, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: colors.white },
  optionPillSelected: { borderColor: colors.blue, backgroundColor: colors.blue },
  optionPillText: { color: colors.muted, fontSize: 11, fontWeight: '700' },
  optionPillTextSelected: { color: colors.white },
  qrPreviewCenter: { alignItems: 'center', paddingVertical: 4 },
  modalActions: { flexDirection: 'row', gap: 9 },
  modalActionButton: { flex: 1 },
});

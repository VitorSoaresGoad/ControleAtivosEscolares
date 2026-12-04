import React, { useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Redirect, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../contexts/AuthContext';
import { Button, Card, Field, Header, Screen } from '../components/UI';
import { QrScannerView } from '../components/QrScannerView';
import { checkoutEquipmentBatch, findEquipmentByQr, getActiveEquipmentIssues, returnEquipmentBatch } from '../services/inventory';
import type { EquipamentoComId } from '../types/domain';
import { colors } from '../theme';

interface ScannedEquipment {
  equipment: EquipamentoComId;
  roomName: string;
}

interface Feedback {
  tone: 'success' | 'warning' | 'error';
  text: string;
}

function formatScannedSubtitle(equipment: EquipamentoComId, roomName: string): string {
  const parts = [
    roomName || '',
    equipment.imei?.trim() ? `IMEI: ${equipment.imei.trim()}` : '',
    equipment.numero_patrimonio?.trim() ? `Patrimônio: ${equipment.numero_patrimonio.trim()}` : '',
    equipment.numero_serie?.trim() ? `Série: ${equipment.numero_serie.trim()}` : '',
  ].filter(Boolean);
  return parts.join(' · ');
}

export default function QrScannerRoute() {
  const { session, loading } = useAuth();
  const [manualCode, setManualCode] = useState('');
  const [lookingUp, setLookingUp] = useState(false);
  const [cameraPaused, setCameraPaused] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);

  const [borrowQueue, setBorrowQueue] = useState<ScannedEquipment[]>([]);
  const [borrowers, setBorrowers] = useState<Record<string, string>>({});
  const [sharedBorrower, setSharedBorrower] = useState('');
  const [savingBorrowBatch, setSavingBorrowBatch] = useState(false);

  const [returnQueue, setReturnQueue] = useState<ScannedEquipment[]>([]);
  const [occurrences, setOccurrences] = useState<Record<string, string>>({});
  const [returningBatch, setReturningBatch] = useState(false);

  const lastScanRef = useRef<{ value: string; time: number }>({ value: '', time: 0 });
  const busyScanRef = useRef(false);

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.blue} />
      </View>
    );
  }
  if (!session) return <Redirect href="/" />;

  const isAdmin = session.profile.perfil === 'admin';
  const userEmail = session.profile.email.toLowerCase();

  async function processScannedCode(rawValue: string, fromManual = false) {
    const trimmed = rawValue.trim();
    if (!trimmed || busyScanRef.current) return;

    const now = Date.now();
    if (!fromManual && lastScanRef.current.value === trimmed && now - lastScanRef.current.time < 1800) {
      return;
    }

    lastScanRef.current = { value: trimmed, time: now };
    busyScanRef.current = true;
    setLookingUp(true);

    try {
      const found = await findEquipmentByQr(trimmed);
      const { equipment, roomName } = found;
      const label = equipment.nome?.trim() || `Equipamento ${equipment.numero_patrimonio}`;

      if (equipment.status === 'disponível') {
        const alreadyInBorrowQueue = borrowQueue.some(item => item.equipment.documentId === equipment.documentId);
        if (alreadyInBorrowQueue) {
          setFeedback({
            tone: 'warning',
            text: `${label} já está na lista para empréstimo.`,
          });
          return;
        }
        setBorrowQueue(current => [...current, found]);
        setFeedback({
          tone: 'success',
          text: `${label} adicionado à lista para empréstimo (${borrowQueue.length + 1}).`,
        });
        return;
      }

      if (equipment.status === 'em_manutencao') {
        setFeedback({
          tone: 'error',
          text: `${label} (${roomName || 'Sem sala'}) está em manutenção e bloqueado para empréstimo.`,
        });
        return;
      }

      if (!isAdmin && equipment.email_professor_atual?.toLowerCase() !== userEmail) {
        setFeedback({
          tone: 'warning',
          text: `${label} está em uso por ${equipment.aluno_atual || 'outro responsável'} (Prof. ${equipment.nome_professor_atual ?? equipment.email_professor_atual}). Apenas o professor responsável pode devolvê-lo.`,
        });
        return;
      }

      const alreadyInReturnQueue = returnQueue.some(item => item.equipment.documentId === equipment.documentId);
      if (alreadyInReturnQueue) {
        setFeedback({
          tone: 'warning',
          text: `${label} já foi adicionado à lista de devolução.`,
        });
        return;
      }

      setReturnQueue(current => [...current, found]);
      setFeedback({
        tone: 'success',
        text: `${label} adicionado à lista de devolução (${returnQueue.length + 1}).`,
      });
    } catch (reason) {
      setFeedback({
        tone: 'error',
        text: reason instanceof Error ? reason.message : 'Não foi possível identificar este QR Code.',
      });
    } finally {
      setLookingUp(false);
      busyScanRef.current = false;
      if (fromManual) setManualCode('');
    }
  }

  function removeFromBorrowQueue(equipmentId: string) {
    setBorrowQueue(current => current.filter(item => item.equipment.documentId !== equipmentId));
  }

  async function confirmBorrowQueue() {
    if (borrowQueue.length === 0 || !session) return;
    setSavingBorrowBatch(true);
    try {
      const count = borrowQueue.length;
      await checkoutEquipmentBatch(
        borrowQueue.map(item => ({
          equipment: item.equipment,
          roomName: item.roomName,
          student: borrowers[item.equipment.documentId],
        })),
        {
          defaultBorrower: sharedBorrower,
          email: session.profile.email,
          teacherName: session.profile.nome,
        },
      );
      setBorrowQueue([]);
      setBorrowers({});
      setSharedBorrower('');
      setFeedback({
        tone: 'success',
        text: `${count} ${count === 1 ? 'empréstimo confirmado' : 'empréstimos confirmados'} com sucesso!`,
      });
    } catch (reason) {
      Alert.alert(
        'Empréstimo não concluído',
        reason instanceof Error
          ? reason.message
          : 'Verifique se algum equipamento da lista já foi retirado por outra pessoa e tente novamente.',
      );
    } finally {
      setSavingBorrowBatch(false);
    }
  }

  function removeFromReturnQueue(equipmentId: string) {
    setReturnQueue(current => current.filter(item => item.equipment.documentId !== equipmentId));
  }

  async function confirmReturnQueue() {
    if (returnQueue.length === 0 || !session) return;
    setReturningBatch(true);
    try {
      const count = returnQueue.length;
      await returnEquipmentBatch(
        returnQueue.map(item => item.equipment),
        {
          occurrenceById: occurrences,
          email: session.profile.email,
          teacherName: session.profile.nome,
        },
      );
      setReturnQueue([]);
      setOccurrences({});
      setFeedback({
        tone: 'success',
        text: `${count} ${count === 1 ? 'equipamento devolvido' : 'equipamentos devolvidos'} com sucesso!`,
      });
    } catch (reason) {
      Alert.alert('Devolução não concluída', reason instanceof Error ? reason.message : 'Tente novamente.');
    } finally {
      setReturningBatch(false);
    }
  }

  const scannerPaused = cameraPaused || lookingUp || savingBorrowBatch || returningBatch;
  const fallbackBorrowerLabel = sharedBorrower.trim() || session.profile.nome;

  return (
    <Screen>
      <Header
        title="Ler QR Code"
        subtitle="Leia vários seguidos para emprestar ou devolver"
        onBack={() => router.back()}
        right={
          <Pressable
            onPress={() => setCameraPaused(value => !value)}
            style={styles.pauseButton}
            accessibilityLabel={cameraPaused ? 'Retomar câmera' : 'Pausar câmera'}
          >
            <Ionicons name={cameraPaused ? 'play' : 'pause'} size={18} color={colors.blue} />
          </Pressable>
        }
      />

      <QrScannerView paused={scannerPaused} onScanned={value => void processScannedCode(value)} />

      {feedback ? (
        <Card
          style={[
            styles.feedbackCard,
            feedback.tone === 'success'
              ? styles.feedbackSuccess
              : feedback.tone === 'warning'
                ? styles.feedbackWarning
                : styles.feedbackError,
          ]}
        >
          <Ionicons
            name={
              feedback.tone === 'success'
                ? 'checkmark-circle-outline'
                : feedback.tone === 'warning'
                  ? 'alert-circle-outline'
                  : 'close-circle-outline'
            }
            size={20}
            color={
              feedback.tone === 'success'
                ? colors.green
                : feedback.tone === 'warning'
                  ? colors.orange
                  : colors.red
            }
          />
          <Text style={styles.feedbackText}>{feedback.text}</Text>
        </Card>
      ) : null}

      <Card style={styles.manualCard}>
        <Text style={styles.sectionLabel}>Ou informe manualmente (patrimônio ou código QR)</Text>
        <View style={styles.manualRow}>
          <TextInput
            value={manualCode}
            onChangeText={setManualCode}
            placeholder="Ex.: 123456 ou sgee://equipamento/…"
            placeholderTextColor="#98A2B3"
            autoCapitalize="none"
            returnKeyType="search"
            onSubmitEditing={() => void processScannedCode(manualCode, true)}
            style={styles.manualInput}
          />
          <Pressable
            onPress={() => void processScannedCode(manualCode, true)}
            disabled={lookingUp || !manualCode.trim()}
            style={[styles.manualBtn, (lookingUp || !manualCode.trim()) && { opacity: 0.5 }]}
          >
            <Text style={styles.manualBtnText}>{lookingUp ? 'Buscando…' : 'Adicionar'}</Text>
          </Pressable>
        </View>
      </Card>

      {borrowQueue.length === 0 && returnQueue.length === 0 ? (
        <Card style={styles.emptyQueue}>
          <Ionicons name="qr-code-outline" size={30} color={colors.muted} />
          <Text style={styles.emptyTitle}>Leitura rápida em sequência</Text>
          <Text style={styles.emptyText}>
            • Aponte a câmera para quantos equipamentos quiser sem parar.{'\n'}
            • Disponíveis entram na Lista para empréstimo (você preenche os nomes depois ou confirma direto no seu nome).{'\n'}
            • Em uso por você entram na Lista de devolução.
          </Text>
        </Card>
      ) : null}

      {/* Lista para Empréstimo */}
      {borrowQueue.length > 0 ? (
        <View style={styles.queueSection}>
          <View style={styles.queueHeader}>
            <View style={styles.queueHeadingRow}>
              <View style={[styles.queueDot, { backgroundColor: colors.blue }]} />
              <Text style={styles.queueTitle}>Lista para empréstimo ({borrowQueue.length})</Text>
            </View>
            <Pressable
              onPress={() => {
                setBorrowQueue([]);
                setBorrowers({});
                setSharedBorrower('');
              }}
              accessibilityRole="button"
            >
              <Text style={styles.clearQueueText}>Limpar lista</Text>
            </Pressable>
          </View>

          {borrowQueue.length > 1 ? (
            <Card style={styles.sharedBorrowerCard}>
              <Field
                label="Mesmo responsável para todos os vazios (opcional)"
                placeholder={`Padrão se vazio: ${session.profile.nome}`}
                value={sharedBorrower}
                onChangeText={setSharedBorrower}
                autoCapitalize="words"
              />
            </Card>
          ) : null}

          {borrowQueue.map(({ equipment, roomName }, index) => {
            const label = equipment.nome?.trim() || `Equipamento ${equipment.numero_patrimonio}`;
            const knownIssues = getActiveEquipmentIssues(equipment);
            return (
              <Card key={equipment.documentId} style={styles.queueItem}>
                <View style={styles.itemTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.itemName}>
                      {index + 1}. {label}
                    </Text>
                    <Text style={styles.itemMeta}>
                      {formatScannedSubtitle(equipment, roomName)}
                    </Text>
                    {knownIssues.length > 0 ? (
                      <Text style={styles.knownIssuesLine}>
                        ⚠️ {knownIssues.length === 1 ? '1 avaria' : `${knownIssues.length} avarias`}: {knownIssues.map(i => i.texto).join(' · ')}
                      </Text>
                    ) : null}
                  </View>
                  <Pressable
                    onPress={() => removeFromBorrowQueue(equipment.documentId)}
                    accessibilityRole="button"
                    accessibilityLabel={`Remover ${label} da lista de empréstimo`}
                    style={styles.removeButton}
                  >
                    <Ionicons name="close-circle-outline" size={18} color={colors.red} />
                    <Text style={styles.removeButtonText}>Remover</Text>
                  </Pressable>
                </View>
                <Field
                  label="Em uso por (opcional)"
                  placeholder={`Padrão: ${fallbackBorrowerLabel}`}
                  value={borrowers[equipment.documentId] ?? ''}
                  onChangeText={value =>
                    setBorrowers(current => ({ ...current, [equipment.documentId]: value }))
                  }
                  autoCapitalize="words"
                />
              </Card>
            );
          })}

          <Button
            title={`Confirmar empréstimos (${borrowQueue.length})`}
            icon="checkmark-circle-outline"
            loading={savingBorrowBatch}
            onPress={() => void confirmBorrowQueue()}
          />
        </View>
      ) : null}

      {/* Lista de Devolução */}
      {returnQueue.length > 0 ? (
        <View style={styles.queueSection}>
          <View style={styles.queueHeader}>
            <View style={styles.queueHeadingRow}>
              <View style={[styles.queueDot, { backgroundColor: colors.orange }]} />
              <Text style={styles.queueTitle}>Lista de devolução ({returnQueue.length})</Text>
            </View>
            <Pressable
              onPress={() => {
                setReturnQueue([]);
                setOccurrences({});
              }}
              accessibilityRole="button"
            >
              <Text style={styles.clearQueueText}>Limpar lista</Text>
            </Pressable>
          </View>

          {returnQueue.map(({ equipment, roomName }, index) => {
            const label = equipment.nome?.trim() || `Equipamento ${equipment.numero_patrimonio}`;
            const knownIssues = getActiveEquipmentIssues(equipment);
            return (
              <Card key={equipment.documentId} style={styles.queueItem}>
                <View style={styles.itemTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.itemName}>
                      {index + 1}. {label}
                    </Text>
                    <Text style={styles.itemMeta}>
                      {formatScannedSubtitle(equipment, roomName)}
                    </Text>
                    <Text style={styles.returnStudent}>
                      Em uso por: {equipment.aluno_atual || 'Não informado'}
                      {isAdmin && equipment.nome_professor_atual ? ` · Prof. ${equipment.nome_professor_atual}` : ''}
                    </Text>
                    {knownIssues.length > 0 ? (
                      <Text style={styles.knownIssuesLine}>
                        ⚠️ Já registrado: {knownIssues.map(i => i.texto).join(' · ')}
                      </Text>
                    ) : null}
                  </View>
                  <Pressable
                    onPress={() => removeFromReturnQueue(equipment.documentId)}
                    accessibilityRole="button"
                    accessibilityLabel={`Remover ${label} da lista de devolução`}
                    style={styles.removeButton}
                  >
                    <Ionicons name="close-circle-outline" size={18} color={colors.red} />
                    <Text style={styles.removeButtonText}>Remover</Text>
                  </Pressable>
                </View>
                <Field
                  label="Nova ocorrência (opcional)"
                  placeholder="Só preencha se surgiu algo novo"
                  value={occurrences[equipment.documentId] ?? ''}
                  onChangeText={value =>
                    setOccurrences(current => ({ ...current, [equipment.documentId]: value }))
                  }
                />
              </Card>
            );
          })}

          <Button
            title={`Devolver equipamentos (${returnQueue.length})`}
            icon="return-down-back-outline"
            loading={returningBatch}
            onPress={() => void confirmReturnQueue()}
          />
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.canvas },
  pauseButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.line,
  },
  feedbackCard: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 13 },
  feedbackSuccess: { backgroundColor: colors.greenSoft, borderColor: '#B7E7CD' },
  feedbackWarning: { backgroundColor: colors.orangeSoft, borderColor: '#FDE0B6' },
  feedbackError: { backgroundColor: colors.redSoft, borderColor: '#F9C6C2' },
  feedbackText: { flex: 1, color: colors.ink, fontSize: 12, fontWeight: '700', lineHeight: 18 },
  manualCard: { padding: 13, gap: 9 },
  sectionLabel: { color: colors.ink, fontSize: 12, fontWeight: '700' },
  manualRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  manualInput: {
    flex: 1,
    minHeight: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 12,
    color: colors.ink,
    fontSize: 13,
  },
  manualBtn: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: colors.blue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  manualBtnText: { color: colors.white, fontSize: 13, fontWeight: '800' },
  queueSection: { gap: 11, marginTop: 4 },
  queueHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  queueHeadingRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  queueDot: { width: 10, height: 10, borderRadius: 5 },
  queueTitle: { color: colors.ink, fontSize: 16, fontWeight: '800' },
  clearQueueText: { color: colors.red, fontSize: 12, fontWeight: '700' },
  sharedBorrowerCard: { padding: 13, backgroundColor: '#F5F8FF', borderColor: '#D9E5FF' },
  emptyQueue: { alignItems: 'center', paddingVertical: 22, gap: 8 },
  emptyTitle: { color: colors.ink, fontSize: 14, fontWeight: '800' },
  emptyText: { color: colors.muted, fontSize: 12, lineHeight: 19 },
  queueItem: { padding: 13, gap: 11 },
  itemTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  itemName: { color: colors.ink, fontSize: 14, fontWeight: '800' },
  itemMeta: { color: colors.muted, fontSize: 11, marginTop: 2 },
  returnStudent: { color: colors.orange, fontSize: 12, fontWeight: '700', marginTop: 4 },
  knownIssuesLine: { color: colors.orange, fontSize: 11, fontWeight: '700', marginTop: 4 },
  removeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.redSoft,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 8,
  },
  removeButtonText: { color: colors.red, fontSize: 11, fontWeight: '700' },
});

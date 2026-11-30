import React, { useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Redirect, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../contexts/AuthContext';
import { Button, Card, Field, Header, Screen, SheetModal } from '../components/UI';
import { QrScannerView } from '../components/QrScannerView';
import { checkoutEquipment, findEquipmentByQr, returnEquipmentBatch } from '../services/inventory';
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

export default function QrScannerRoute() {
  const { session, loading } = useAuth();
  const [manualCode, setManualCode] = useState('');
  const [lookingUp, setLookingUp] = useState(false);
  const [cameraPaused, setCameraPaused] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [borrowTarget, setBorrowTarget] = useState<ScannedEquipment | null>(null);
  const [studentName, setStudentName] = useState('');
  const [savingBorrow, setSavingBorrow] = useState(false);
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
    if (!fromManual && lastScanRef.current.value === trimmed && now - lastScanRef.current.time < 2000) {
      return;
    }

    lastScanRef.current = { value: trimmed, time: now };
    busyScanRef.current = true;
    setLookingUp(true);

    try {
      const found = await findEquipmentByQr(trimmed);
      const { equipment, roomName } = found;
      const label = equipment.nome?.trim() || `Notebook ${equipment.numero_patrimonio}`;

      if (equipment.status === 'disponível') {
        setStudentName('');
        setBorrowTarget(found);
        setFeedback(null);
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
          text: `${label} está com ${equipment.aluno_atual || 'um aluno'} (Prof. ${equipment.nome_professor_atual ?? equipment.email_professor_atual}). Apenas o professor responsável pode devolvê-lo.`,
        });
        return;
      }

      const alreadyInQueue = returnQueue.some(item => item.equipment.documentId === equipment.documentId);
      if (alreadyInQueue) {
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

  async function confirmBorrow() {
    if (!borrowTarget || !session) return;
    const student = studentName.trim();
    if (!student) {
      Alert.alert('Informe o aluno', 'Digite o nome do aluno antes de confirmar o empréstimo.');
      return;
    }
    setSavingBorrow(true);
    try {
      const { equipment, roomName } = borrowTarget;
      const label = equipment.nome?.trim() || `Notebook ${equipment.numero_patrimonio}`;
      await checkoutEquipment({
        equipment,
        student,
        email: session.profile.email,
        teacherName: session.profile.nome,
        roomName,
      });
      setBorrowTarget(null);
      setStudentName('');
      setFeedback({
        tone: 'success',
        text: `${label} emprestado para ${student}! Você pode ler o próximo QR Code.`,
      });
    } catch (reason) {
      Alert.alert('Empréstimo não realizado', reason instanceof Error ? reason.message : 'Tente novamente.');
    } finally {
      setSavingBorrow(false);
    }
  }

  function removeFromQueue(equipmentId: string) {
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
        text: `${count} ${count === 1 ? 'notebook devolvido' : 'notebooks devolvidos'} com sucesso!`,
      });
    } catch (reason) {
      Alert.alert('Devolução não concluída', reason instanceof Error ? reason.message : 'Tente novamente.');
    } finally {
      setReturningBatch(false);
    }
  }

  const scannerPaused = cameraPaused || borrowTarget !== null || lookingUp || returningBatch;

  return (
    <Screen>
      <Header
        title="Ler QR Code"
        subtitle="Empreste ou adicione à lista de devolução"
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
            <Text style={styles.manualBtnText}>{lookingUp ? 'Buscando…' : 'Buscar'}</Text>
          </Pressable>
        </View>
      </Card>

      <View style={styles.queueHeader}>
        <Text style={styles.queueTitle}>Lista de devolução ({returnQueue.length})</Text>
        {returnQueue.length > 0 ? (
          <Pressable
            onPress={() => {
              setReturnQueue([]);
              setOccurrences({});
            }}
            accessibilityRole="button"
          >
            <Text style={styles.clearQueueText}>Limpar lista</Text>
          </Pressable>
        ) : null}
      </View>

      {returnQueue.length === 0 ? (
        <Card style={styles.emptyQueue}>
          <Ionicons name="qr-code-outline" size={30} color={colors.muted} />
          <Text style={styles.emptyTitle}>Como usar a câmera</Text>
          <Text style={styles.emptyText}>
            • Notebook disponível: abre na hora para digitar o nome do aluno e emprestar.{'\n'}
            • Notebook em uso por você: entra nesta lista para registrar ocorrências e devolver tudo de uma vez.
          </Text>
        </Card>
      ) : (
        <>
          {returnQueue.map(({ equipment, roomName }) => {
            const label = equipment.nome?.trim() || `Notebook ${equipment.numero_patrimonio}`;
            return (
              <Card key={equipment.documentId} style={styles.returnItem}>
                <View style={styles.returnTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.returnName}>{label}</Text>
                    <Text style={styles.returnMeta}>
                      {roomName ? `${roomName} · ` : ''}Patrimônio: {equipment.numero_patrimonio}
                    </Text>
                    <Text style={styles.returnStudent}>
                      Aluno: {equipment.aluno_atual || 'Não informado'}
                      {isAdmin && equipment.nome_professor_atual ? ` · Prof. ${equipment.nome_professor_atual}` : ''}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => removeFromQueue(equipment.documentId)}
                    accessibilityRole="button"
                    accessibilityLabel={`Remover ${label} da lista de devolução`}
                    style={styles.removeButton}
                  >
                    <Ionicons name="close-circle-outline" size={18} color={colors.red} />
                    <Text style={styles.removeButtonText}>Remover</Text>
                  </Pressable>
                </View>
                <Field
                  label="Ocorrência (opcional)"
                  placeholder="Ex.: tela piscando, teclado com falha…"
                  value={occurrences[equipment.documentId] ?? ''}
                  onChangeText={value =>
                    setOccurrences(current => ({ ...current, [equipment.documentId]: value }))
                  }
                />
              </Card>
            );
          })}
          <Button
            title={`Devolver notebooks (${returnQueue.length})`}
            icon="return-down-back-outline"
            loading={returningBatch}
            onPress={() => void confirmReturnQueue()}
          />
        </>
      )}

      <SheetModal
        visible={borrowTarget !== null}
        title="Emprestar via QR Code"
        onClose={() => {
          if (!savingBorrow) {
            setBorrowTarget(null);
            setStudentName('');
          }
        }}
        footer={
          <View style={styles.modalActions}>
            <Button
              title="Cancelar"
              variant="secondary"
              disabled={savingBorrow}
              onPress={() => {
                setBorrowTarget(null);
                setStudentName('');
              }}
              style={styles.modalActionButton}
            />
            <Button
              title="Confirmar empréstimo"
              icon="checkmark"
              loading={savingBorrow}
              onPress={() => void confirmBorrow()}
              style={styles.modalActionButton}
            />
          </View>
        }
      >
        {borrowTarget ? (
          <>
            <Card style={styles.scannedSummary}>
              <Text style={styles.scannedRoom}>{borrowTarget.roomName || 'Sem sala'}</Text>
              <Text style={styles.scannedName}>
                {borrowTarget.equipment.nome ?? `Notebook ${borrowTarget.equipment.numero_patrimonio}`}
              </Text>
              <Text style={styles.scannedMeta}>
                Patrimônio: {borrowTarget.equipment.numero_patrimonio}
                {borrowTarget.equipment.numero_serie ? ` · Série: ${borrowTarget.equipment.numero_serie}` : ''}
              </Text>
            </Card>
            <Field
              label="Nome do aluno"
              placeholder="Digite o nome completo do aluno"
              value={studentName}
              onChangeText={setStudentName}
              autoFocus
              autoCapitalize="words"
              returnKeyType="done"
              onSubmitEditing={() => void confirmBorrow()}
            />
          </>
        ) : null}
      </SheetModal>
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
  queueHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 2 },
  queueTitle: { color: colors.ink, fontSize: 16, fontWeight: '800' },
  clearQueueText: { color: colors.red, fontSize: 12, fontWeight: '700' },
  emptyQueue: { alignItems: 'center', paddingVertical: 22, gap: 8 },
  emptyTitle: { color: colors.ink, fontSize: 14, fontWeight: '800' },
  emptyText: { color: colors.muted, fontSize: 12, lineHeight: 19 },
  returnItem: { padding: 13, gap: 11 },
  returnTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  returnName: { color: colors.ink, fontSize: 14, fontWeight: '800' },
  returnMeta: { color: colors.muted, fontSize: 11, marginTop: 2 },
  returnStudent: { color: colors.orange, fontSize: 12, fontWeight: '700', marginTop: 4 },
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
  scannedSummary: { padding: 13, gap: 4, backgroundColor: '#F5F8FF', borderColor: '#D9E5FF' },
  scannedRoom: { color: colors.blue, fontSize: 11, fontWeight: '800', textTransform: 'uppercase' },
  scannedName: { color: colors.ink, fontSize: 16, fontWeight: '800' },
  scannedMeta: { color: colors.muted, fontSize: 12 },
  modalActions: { flexDirection: 'row', gap: 9 },
  modalActionButton: { flex: 1 },
});

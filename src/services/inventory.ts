import {
  collection, deleteDoc, doc, getDoc, getDocs, onSnapshot, orderBy, query, runTransaction, serverTimestamp,
  setDoc, updateDoc, where, writeBatch, type DocumentReference, type Unsubscribe,
} from './firestore';
import { db } from './firebase';
import { parseEquipmentQrValue } from './qr';
import type { AvariaAtiva, Carrinho, CarrinhoResumo, CorEtiqueta, Equipamento, EquipamentoComId, ModeloEtiqueta, RegistroHistorico, StatusEquipamento } from '../types/domain';

const cartsRef = collection(db, 'carrinhos');
const equipmentRef = collection(db, 'equipamentos');
const historyRef = collection(db, 'historico');

export function subscribeToCarts(onData: (items: CarrinhoResumo[]) => void, onError: (error: Error) => void): Unsubscribe {
  let stopCounts: Unsubscribe | undefined;
  const stopCarts = onSnapshot(query(cartsRef, orderBy('nome_sala')), snapshot => {
    const carts = snapshot.docs.map(d => ({ ...d.data(), documentId: d.id } as CarrinhoResumo));
    stopCounts?.();
    stopCounts = onSnapshot(equipmentRef, equipmentSnapshot => {
      const counts = new Map<string, { total: number; disponiveis: number; emUso: number; emManutencao: number }>();
      for (const item of equipmentSnapshot.docs) {
        const data = item.data() as Equipamento;
        const cartId = (data.id_carrinho as DocumentReference | undefined)?.id;
        if (!cartId) continue;
        const count = counts.get(cartId) ?? { total: 0, disponiveis: 0, emUso: 0, emManutencao: 0 };
        count.total += 1;
        if (data.status === 'disponível') count.disponiveis += 1;
        if (data.status === 'em_uso') count.emUso += 1;
        if (data.status === 'em_manutencao') count.emManutencao += 1;
        counts.set(cartId, count);
      }
      onData(carts.map(cart => ({ ...cart, ...(counts.get(cart.documentId) ?? { total: 0, disponiveis: 0, emUso: 0, emManutencao: 0 }) })));
    }, onError);
  }, onError);
  return () => { stopCarts(); stopCounts?.(); };
}

function sortEquipmentList(items: EquipamentoComId[]) {
  items.sort((a, b) => {
    const aName = a.nome?.trim() || `Equipamento ${a.numero_patrimonio || a.imei || a.numero_serie || ''}`;
    const bName = b.nome?.trim() || `Equipamento ${b.numero_patrimonio || b.imei || b.numero_serie || ''}`;
    return aName.localeCompare(bName, 'pt-BR', { numeric: true, sensitivity: 'base' })
      || (a.numero_patrimonio ?? '').localeCompare(b.numero_patrimonio ?? '', 'pt-BR', { numeric: true })
      || (a.numero_serie ?? '').localeCompare(b.numero_serie ?? '', 'pt-BR', { numeric: true });
  });
  return items;
}

export function subscribeToCartEquipment(cartId: string, onData: (items: EquipamentoComId[]) => void, onError: (error: Error) => void): Unsubscribe {
  const ref = doc(db, 'carrinhos', cartId);
  return onSnapshot(query(equipmentRef, where('id_carrinho', '==', ref)), snapshot => {
    const items = snapshot.docs.map(d => ({ ...d.data(), documentId: d.id } as EquipamentoComId));
    onData(sortEquipmentList(items));
  }, onError);
}

export function subscribeToAllEquipment(onData: (items: EquipamentoComId[]) => void, onError: (error: Error) => void): Unsubscribe {
  return onSnapshot(equipmentRef, snapshot => {
    const items = snapshot.docs.map(d => ({ ...d.data(), documentId: d.id } as EquipamentoComId));
    onData(sortEquipmentList(items));
  }, onError);
}

export async function findEquipmentByQr(rawValue: string): Promise<{ equipment: EquipamentoComId; roomName: string }> {
  const parsed = parseEquipmentQrValue(rawValue);
  let snapshot = parsed.equipmentId ? await getDoc(doc(equipmentRef, parsed.equipmentId)) : null;

  if ((!snapshot || !snapshot.exists()) && parsed.rawQuery) {
    if (!parsed.rawQuery.includes('/')) {
      const byId = await getDoc(doc(equipmentRef, parsed.rawQuery));
      if (byId.exists()) snapshot = byId;
    }
    if (!snapshot || !snapshot.exists()) {
      const byPatrimony = await getDocs(query(equipmentRef, where('numero_patrimonio', '==', parsed.rawQuery)));
      snapshot = byPatrimony.docs[0] ?? null;
    }
  }

  if (!snapshot || !snapshot.exists()) {
    throw new Error('Nenhum notebook cadastrado corresponde a este QR Code.');
  }

  const equipment = { ...snapshot.data(), documentId: snapshot.id } as EquipamentoComId;
  let roomName = '';
  if (equipment.id_carrinho) {
    const cartSnapshot = await getDoc(equipment.id_carrinho);
    if (cartSnapshot.exists()) {
      roomName = (cartSnapshot.data() as Carrinho).nome_sala ?? '';
    }
  }

  return { equipment, roomName };
}

export async function checkoutEquipment(input: { equipment: EquipamentoComId; student: string; email: string; teacherName: string; roomName?: string }) {
  const borrower = (input.student.trim() || input.teacherName.trim() || input.email).slice(0, 160);
  const equipmentDocument = doc(equipmentRef, input.equipment.documentId);
  const historyDocument = doc(historyRef);
  await runTransaction(db, async transaction => {
    const current = await transaction.get(equipmentDocument);
    if (!current.exists()) throw new Error('Este equipamento não foi encontrado.');
    const data = current.data() as Equipamento;
    if (data.status !== 'disponível') throw new Error('Este equipamento não está disponível. Atualize a lista.');
    transaction.update(equipmentDocument, {
      status: 'em_uso', aluno_atual: borrower, hora_retirada: serverTimestamp(),
      id_historico_atual: historyDocument.id, email_professor_atual: input.email,
      nome_professor_atual: input.teacherName, atualizado_em: serverTimestamp(),
    });
    transaction.set(historyDocument, {
      id_registro: historyDocument.id, id_equipamento: equipmentDocument, email_professor: input.email,
      nome_professor: input.teacherName, nome_aluno: borrower, data_hora_retirada: serverTimestamp(),
      data_hora_devolucao: null, ocorrencia: '',
      nome_equipamento: input.equipment.nome ?? `Equipamento ${input.equipment.numero_patrimonio || input.equipment.imei || input.equipment.numero_serie || ''}`.trim(),
      nome_sala: input.roomName ?? '',
      numero_patrimonio: input.equipment.numero_patrimonio ?? '',
      numero_serie: input.equipment.numero_serie ?? '',
      imei: input.equipment.imei ?? '',
    } satisfies Omit<RegistroHistorico, 'data_hora_retirada'> & { data_hora_retirada: unknown });
  });
}

export async function checkoutEquipmentBatch(
  items: { equipment: EquipamentoComId; roomName?: string; student?: string }[],
  input: { defaultBorrower?: string; email: string; teacherName: string },
) {
  if (items.length === 0) return;

  // Respeita o limite de 20 acessos getAfter() por lote das regras do Firestore (8 pares = 17 leituras)
  for (let offset = 0; offset < items.length; offset += 8) {
    const batch = writeBatch(db);
    for (const entry of items.slice(offset, offset + 8)) {
      const borrower = (
        entry.student?.trim() ||
        input.defaultBorrower?.trim() ||
        input.teacherName.trim() ||
        input.email
      ).slice(0, 160);

      const equipmentDocument = doc(equipmentRef, entry.equipment.documentId);
      const historyDocument = doc(historyRef);

      batch.update(equipmentDocument, {
        status: 'em_uso',
        aluno_atual: borrower,
        hora_retirada: serverTimestamp(),
        id_historico_atual: historyDocument.id,
        email_professor_atual: input.email,
        nome_professor_atual: input.teacherName,
        atualizado_em: serverTimestamp(),
      });

      batch.set(historyDocument, {
        id_registro: historyDocument.id,
        id_equipamento: equipmentDocument,
        email_professor: input.email,
        nome_professor: input.teacherName,
        nome_aluno: borrower,
        data_hora_retirada: serverTimestamp(),
        data_hora_devolucao: null,
        ocorrencia: '',
        nome_equipamento: entry.equipment.nome ?? `Equipamento ${entry.equipment.numero_patrimonio || entry.equipment.imei || entry.equipment.numero_serie || ''}`.trim(),
        nome_sala: entry.roomName ?? '',
        numero_patrimonio: entry.equipment.numero_patrimonio ?? '',
        numero_serie: entry.equipment.numero_serie ?? '',
        imei: entry.equipment.imei ?? '',
      } satisfies Omit<RegistroHistorico, 'data_hora_retirada'> & { data_hora_retirada: unknown });
    }
    await batch.commit();
  }
}

export async function correctActiveLoanStudent(input: {
  equipment: EquipamentoComId;
  student: string;
  actorEmail: string;
  actorName: string;
  isAdmin: boolean;
}) {
  const student = input.student.trim();
  if (!student) throw new Error('Informe o responsável pelo uso.');
  const equipmentDocument = doc(equipmentRef, input.equipment.documentId);
  await runTransaction(db, async transaction => {
    const current = await transaction.get(equipmentDocument);
    if (!current.exists()) throw new Error('Este equipamento não foi encontrado.');
    const equipment = current.data() as Equipamento;
    if (equipment.status !== 'em_uso') throw new Error('Este equipamento não está mais em uso. Atualize a lista.');
    if (!input.isAdmin && equipment.email_professor_atual !== input.actorEmail) {
      throw new Error('Você só pode corrigir o nome do aluno em um empréstimo feito por você.');
    }
    if (!equipment.id_historico_atual) throw new Error('Não foi encontrado o registro de histórico deste empréstimo.');

    const historyDocument = doc(historyRef, equipment.id_historico_atual);
    const historySnapshot = await transaction.get(historyDocument);
    if (!historySnapshot.exists()) throw new Error('O registro deste empréstimo não foi encontrado no histórico.');
    const previousStudent = equipment.aluno_atual?.trim() ?? '';
    const history = historySnapshot.data() as RegistroHistorico;
    const correctionNote = `Correção do aluno por ${input.actorName} (${input.actorEmail}): “${previousStudent}” → “${student}”`;
    const occurrence = [history.ocorrencia?.trim(), correctionNote].filter(Boolean).join('\n');

    transaction.update(equipmentDocument, { aluno_atual: student, atualizado_em: serverTimestamp() });
    transaction.update(historyDocument, { nome_aluno: student, ocorrencia: occurrence });
  });
}

export async function editOccurrence(input: {
  historyDocumentId: string;
  occurrence: string;
  actorEmail: string;
  actorName: string;
  isAdmin: boolean;
}) {
  const historyDocument = doc(historyRef, input.historyDocumentId);
  const occurrence = input.occurrence.trim();
  await runTransaction(db, async transaction => {
    const historySnapshot = await transaction.get(historyDocument);
    if (!historySnapshot.exists()) throw new Error('Este registro do histórico não foi encontrado.');
    const history = historySnapshot.data() as RegistroHistorico;
    if (!input.isAdmin && (history.ocorrencia_criada_por ?? history.email_professor) !== input.actorEmail) {
      throw new Error('Você só pode editar ocorrências registradas por você.');
    }
    const equipmentDocument = history.id_equipamento;
    const equipmentSnapshot = await transaction.get(equipmentDocument);
    transaction.update(historyDocument, {
      ocorrencia: occurrence,
      ocorrencia_editada_em: serverTimestamp(),
      ocorrencia_editada_por: input.actorEmail,
      ocorrencia_editada_por_nome: input.actorName,
    });
    if (equipmentSnapshot.exists() && equipmentSnapshot.data().ultima_ocorrencia_historico_id === historySnapshot.id) {
      transaction.update(equipmentDocument, {
        ultima_ocorrencia: occurrence,
        ultima_ocorrencia_editada_em: serverTimestamp(),
        ultima_ocorrencia_editada_por: input.actorEmail,
      });
    }
  });
}

export function getActiveEquipmentIssues(equipment: Partial<Equipamento>): AvariaAtiva[] {
  if (Array.isArray(equipment.avarias_ativas)) {
    return equipment.avarias_ativas;
  }
  const legacyText = equipment.ultima_ocorrencia?.trim() ?? '';
  if (!legacyText) return [];
  const legacyDate = equipment.ultima_ocorrencia_em?.toDate?.()?.toISOString() ?? '';
  return [
    {
      id: 'legacy-initial',
      texto: legacyText,
      autor_email: equipment.ultima_ocorrencia_email ?? '',
      autor_nome: equipment.ultima_ocorrencia_email ?? 'Registro anterior',
      criada_em: legacyDate,
    },
  ];
}

function appendEquipmentIssueList(
  equipment: Partial<Equipamento>,
  issue: { texto: string; autorEmail: string; autorName: string },
): AvariaAtiva[] {
  const existing = getActiveEquipmentIssues(equipment);
  if (existing.length >= 30) {
    throw new Error('Este equipamento já possui 30 avarias abertas. Peça à T.I. para revisar e limpar as concluídas.');
  }
  const newItem: AvariaAtiva = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    texto: issue.texto.trim().slice(0, 1000),
    autor_email: issue.autorEmail,
    autor_nome: issue.autorName.trim() || issue.autorEmail,
    criada_em: new Date().toISOString(),
  };
  return [...existing, newItem];
}

export async function addEquipmentIssue(input: {
  equipment: EquipamentoComId;
  text: string;
  actorEmail: string;
  actorName: string;
}) {
  const cleanText = input.text.trim().slice(0, 1000);
  if (!cleanText) throw new Error('Descreva o problema ou observação do equipamento.');
  const target = doc(equipmentRef, input.equipment.documentId);
  await runTransaction(db, async transaction => {
    const snap = await transaction.get(target);
    if (!snap.exists()) throw new Error('Equipamento não encontrado.');
    const data = snap.data() as Equipamento;
    const nextIssues = appendEquipmentIssueList(data, {
      texto: cleanText,
      autorEmail: input.actorEmail,
      autorName: input.actorName,
    });
    transaction.update(target, {
      avarias_ativas: nextIssues,
      ultima_ocorrencia: cleanText,
      ultima_ocorrencia_em: serverTimestamp(),
      ultima_ocorrencia_email: input.actorEmail,
      ultima_ocorrencia_historico_id: null,
      atualizado_em: serverTimestamp(),
    });
  });
}

export async function resolveEquipmentIssue(equipmentId: string, issueId: string) {
  const target = doc(equipmentRef, equipmentId);
  await runTransaction(db, async transaction => {
    const snap = await transaction.get(target);
    if (!snap.exists()) throw new Error('Equipamento não encontrado.');
    const data = snap.data() as Equipamento;
    const remaining = getActiveEquipmentIssues(data).filter(item => item.id !== issueId);
    const latest = remaining.at(-1);
    transaction.update(target, {
      avarias_ativas: remaining,
      ultima_ocorrencia: latest?.texto ?? '',
      ultima_ocorrencia_historico_id: null,
      atualizado_em: serverTimestamp(),
    });
  });
}

export async function clearAllEquipmentIssues(equipmentId: string) {
  const target = doc(equipmentRef, equipmentId);
  await updateDoc(target, {
    avarias_ativas: [],
    ultima_ocorrencia: '',
    ultima_ocorrencia_historico_id: null,
    atualizado_em: serverTimestamp(),
  });
}

export async function returnSingleEquipment(input: {
  equipment: EquipamentoComId;
  actorEmail: string;
  actorName: string;
  isAdmin: boolean;
  occurrence?: string;
  sendToMaintenance: boolean;
}) {
  const occurrence = (input.occurrence?.trim() ?? '').slice(0, 1000);
  if (input.sendToMaintenance && !input.isAdmin) {
    throw new Error('Somente o Administrador pode encaminhar um notebook para manutenção.');
  }
  if (input.sendToMaintenance && !occurrence) {
    throw new Error('Descreva o problema antes de encaminhar o notebook para manutenção.');
  }
  const equipmentDocument = doc(equipmentRef, input.equipment.documentId);
  await runTransaction(db, async transaction => {
    const current = await transaction.get(equipmentDocument);
    if (!current.exists()) throw new Error('Este equipamento não foi encontrado.');
    const equipment = current.data() as Equipamento;
    if (equipment.status !== 'em_uso') throw new Error('Este equipamento não está mais em uso. Atualize a lista.');
    if (!input.isAdmin && equipment.email_professor_atual !== input.actorEmail) {
      throw new Error('Você só pode devolver um empréstimo feito por você.');
    }
    if (!equipment.id_historico_atual) throw new Error('Não foi encontrado o registro de histórico deste empréstimo.');

    const historyDocument = doc(historyRef, equipment.id_historico_atual);
    const historySnapshot = await transaction.get(historyDocument);
    if (!historySnapshot.exists()) throw new Error('O registro deste empréstimo não foi encontrado no histórico.');
    const history = historySnapshot.data() as RegistroHistorico;
    const details = input.sendToMaintenance
      ? `Encaminhado para manutenção por ${input.actorName} (${input.actorEmail}): ${occurrence}`
      : occurrence;
    const combinedOccurrence = [history.ocorrencia?.trim(), details].filter(Boolean).join('\n');
    const newStatus: StatusEquipamento = input.sendToMaintenance ? 'em_manutencao' : 'disponível';

    transaction.update(historyDocument, {
      data_hora_devolucao: serverTimestamp(),
      ocorrencia: combinedOccurrence,
      ocorrencia_criada_por: details ? input.actorEmail : history.ocorrencia_criada_por ?? '',
      ocorrencia_criada_por_nome: details ? input.actorName : history.ocorrencia_criada_por_nome ?? '',
    });

    if (details) {
      const nextIssues = appendEquipmentIssueList(equipment, {
        texto: occurrence,
        autorEmail: input.actorEmail,
        autorName: input.actorName,
      });
      transaction.update(equipmentDocument, {
        status: newStatus,
        aluno_atual: '',
        hora_retirada: null,
        id_historico_atual: null,
        email_professor_atual: null,
        nome_professor_atual: null,
        atualizado_em: serverTimestamp(),
        avarias_ativas: nextIssues,
        ultima_ocorrencia: details,
        ultima_ocorrencia_em: serverTimestamp(),
        ultima_ocorrencia_email: input.actorEmail,
        ultima_ocorrencia_historico_id: historyDocument.id,
      });
    } else {
      transaction.update(equipmentDocument, {
        status: newStatus,
        aluno_atual: '',
        hora_retirada: null,
        id_historico_atual: null,
        email_professor_atual: null,
        nome_professor_atual: null,
        atualizado_em: serverTimestamp(),
      });
    }
  });
}

export async function returnEquipmentBatch(items: EquipamentoComId[], input: { occurrenceById: Record<string, string>; email: string; teacherName?: string }) {
  const active = items.filter(equipment => equipment.status === 'em_uso');
  if (active.length === 0) return;
  if (active.some(equipment => !equipment.id_historico_atual)) {
    throw new Error('Um dos empréstimos não tem um registro de histórico associado. Peça à T.I. para revisar esse notebook antes da devolução em lote.');
  }

  // As regras verificam cada par equipamento/histórico com getAfter(). Em grupos
  // de oito, as referências únicas permanecem abaixo do limite de 20 acessos.
  for (let offset = 0; offset < active.length; offset += 8) {
    const batch = writeBatch(db);
    for (const equipment of active.slice(offset, offset + 8)) {
      const equipmentDocument = doc(equipmentRef, equipment.documentId);
      const currentHistoryId = equipment.id_historico_atual;
      if (!currentHistoryId) continue;
      const occurrence = (input.occurrenceById[equipment.documentId]?.trim() ?? '').slice(0, 1000);

      if (occurrence) {
        const nextIssues = appendEquipmentIssueList(equipment, {
          texto: occurrence,
          autorEmail: input.email,
          autorName: input.teacherName || input.email,
        });
        const historyPayload: Record<string, unknown> = {
          data_hora_devolucao: serverTimestamp(),
          ocorrencia: occurrence,
          ocorrencia_criada_por: input.email,
        };
        if (input.teacherName !== undefined) {
          historyPayload.ocorrencia_criada_por_nome = input.teacherName;
        }
        batch.update(doc(historyRef, currentHistoryId), historyPayload);
        batch.update(equipmentDocument, {
          status: 'disponível',
          aluno_atual: '',
          hora_retirada: null,
          id_historico_atual: null,
          email_professor_atual: null,
          nome_professor_atual: null,
          atualizado_em: serverTimestamp(),
          avarias_ativas: nextIssues,
          ultima_ocorrencia: occurrence,
          ultima_ocorrencia_em: serverTimestamp(),
          ultima_ocorrencia_email: input.email,
          ultima_ocorrencia_historico_id: currentHistoryId,
        });
      } else {
        batch.update(doc(historyRef, currentHistoryId), {
          data_hora_devolucao: serverTimestamp(),
        });
        batch.update(equipmentDocument, {
          status: 'disponível',
          aluno_atual: '',
          hora_retirada: null,
          id_historico_atual: null,
          email_professor_atual: null,
          nome_professor_atual: null,
          atualizado_em: serverTimestamp(),
        });
      }
    }
    await batch.commit();
  }
}

export async function saveCart(input: {
  documentId?: string;
  name: string;
  capacity: number;
  labelModel?: ModeloEtiqueta;
  labelLetter?: string;
  labelColor?: CorEtiqueta;
}) {
  const target = input.documentId ? doc(cartsRef, input.documentId) : doc(cartsRef);
  const data: Partial<Carrinho> = {
    id_carrinho: target.id,
    nome_sala: input.name.trim(),
    capacidade_total: input.capacity,
    modelo_etiqueta: input.labelModel ?? 'notebook',
    letra_etiqueta: (input.labelLetter ?? '').trim().toUpperCase().slice(0, 4),
    cor_etiqueta: input.labelColor ?? 'azul',
    ativo: true,
  };
  if (input.documentId) await updateDoc(target, data);
  else await setDoc(target, { ...data, criado_em: serverTimestamp() });
}

export function buildRenamedEquipmentName(item: EquipamentoComId, newPrefix: string): string {
  const cleanPrefix = newPrefix.trim();
  const current = (item.nome ?? '').trim();
  const trailingNumber = current.match(/(\d+)\s*$/);
  if (trailingNumber?.[1]) {
    return `${cleanPrefix} ${trailingNumber[1]}`;
  }
  const fallbackCode = item.numero_patrimonio.trim() || item.imei?.trim().slice(-4) || item.numero_serie?.trim().slice(-4) || '';
  return fallbackCode ? `${cleanPrefix} ${fallbackCode}` : cleanPrefix;
}

export async function renameCartEquipmentPrefix(items: EquipamentoComId[], newPrefix: string) {
  const cleanPrefix = newPrefix.trim();
  if (!cleanPrefix) throw new Error('Informe o novo nome base para os equipamentos.');
  if (items.length === 0) return;

  for (let offset = 0; offset < items.length; offset += 400) {
    const batch = writeBatch(db);
    for (const item of items.slice(offset, offset + 400)) {
      const nextName = buildRenamedEquipmentName(item, cleanPrefix);
      batch.update(doc(equipmentRef, item.documentId), {
        nome: nextName,
        atualizado_em: serverTimestamp(),
      });
    }
    await batch.commit();
  }
}

export async function deleteCart(cartId: string) {
  const target = doc(cartsRef, cartId);
  const related = await getDocs(query(equipmentRef, where('id_carrinho', '==', target)));
  if (!related.empty) throw new Error('Remova ou transfira os equipamentos desta sala antes de excluí-la.');
  await deleteDoc(target);
}

export async function saveEquipment(input: { documentId?: string; cartId: string; patrimony: string; serial: string; imei?: string; name: string }) {
  const target = input.documentId ? doc(equipmentRef, input.documentId) : doc(equipmentRef);
  const cleanPatrimony = input.patrimony.trim();
  const cleanSerial = input.serial.trim();
  const cleanImei = (input.imei ?? '').trim();
  const fallbackLabel = cleanImei
    ? `Tablet ${cleanImei.slice(-4)}`
    : `Notebook ${cleanPatrimony || cleanSerial}`.trim();
  const payload: Partial<Equipamento> = {
    id_equipamento: target.id,
    id_carrinho: doc(db, 'carrinhos', input.cartId),
    numero_patrimonio: cleanPatrimony,
    numero_serie: cleanSerial,
    imei: cleanImei,
    nome: input.name.trim() || fallbackLabel,
  };
  if (input.documentId) await updateDoc(target, payload);
  else await setDoc(target, {
    ...payload, status: 'disponível' as StatusEquipamento, aluno_atual: '', hora_retirada: null,
    id_historico_atual: null, email_professor_atual: null, nome_professor_atual: null, criado_em: serverTimestamp(),
  });
}

export async function deleteEquipment(equipment: EquipamentoComId) {
  if (equipment.status === 'em_uso') throw new Error('Devolva o equipamento antes de removê-lo do inventário.');
  await deleteDoc(doc(equipmentRef, equipment.documentId));
}

export async function changeEquipmentStatus(equipment: EquipamentoComId, status: StatusEquipamento, clearIssues = false) {
  const target = doc(equipmentRef, equipment.documentId);
  await runTransaction(db, async transaction => {
    const current = await transaction.get(target);
    if (!current.exists()) throw new Error('Equipamento não encontrado.');
    if (current.data().status === 'em_uso' && status === 'em_manutencao') throw new Error('Finalize o uso com a devolução forçada antes de enviar para manutenção.');
    if (clearIssues) {
      transaction.update(target, {
        status,
        avarias_ativas: [],
        ultima_ocorrencia: '',
        ultima_ocorrencia_historico_id: null,
        atualizado_em: serverTimestamp(),
      });
    } else {
      transaction.update(target, { status, atualizado_em: serverTimestamp() });
    }
  });
}

export async function forceReturn(equipment: EquipamentoComId, adminEmail: string, adminName: string, occurrence = '') {
  const currentHistoryId = equipment.id_historico_atual;
  if (!currentHistoryId) throw new Error('Não foi encontrado o registro de empréstimo aberto deste equipamento.');
  const cleanNote = occurrence.trim().slice(0, 1000);
  const finalOccurrence = `Devolução forçada pela T.I. (${adminName}, ${adminEmail})${cleanNote ? `: ${cleanNote}` : ''}`;
  const batch = writeBatch(db);
  batch.update(doc(historyRef, currentHistoryId), {
    data_hora_devolucao: serverTimestamp(),
    ocorrencia: finalOccurrence,
    ocorrencia_criada_por: adminEmail,
    ocorrencia_criada_por_nome: adminName,
  });
  if (cleanNote) {
    const nextIssues = appendEquipmentIssueList(equipment, {
      texto: cleanNote,
      autorEmail: adminEmail,
      autorName: adminName,
    });
    batch.update(doc(equipmentRef, equipment.documentId), {
      status: 'disponível',
      aluno_atual: '',
      hora_retirada: null,
      id_historico_atual: null,
      email_professor_atual: null,
      nome_professor_atual: null,
      atualizado_em: serverTimestamp(),
      avarias_ativas: nextIssues,
      ultima_ocorrencia: cleanNote,
      ultima_ocorrencia_em: serverTimestamp(),
      ultima_ocorrencia_email: adminEmail,
      ultima_ocorrencia_historico_id: currentHistoryId,
    });
  } else {
    batch.update(doc(equipmentRef, equipment.documentId), {
      status: 'disponível',
      aluno_atual: '',
      hora_retirada: null,
      id_historico_atual: null,
      email_professor_atual: null,
      nome_professor_atual: null,
      atualizado_em: serverTimestamp(),
    });
  }
  await batch.commit();
}

export function statusTone(status: StatusEquipamento): 'green' | 'orange' | 'red' {
  return status === 'disponível' ? 'green' : status === 'em_uso' ? 'orange' : 'red';
}

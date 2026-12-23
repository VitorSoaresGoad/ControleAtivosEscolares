import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from '@jest/globals';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
  type TokenOptions,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  setLogLevel,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';

const PROJECT_ID = 'demo-sgee-rules-test';
const ADMIN_UID = 'uid-admin-1';
const ADMIN_EMAIL = 'ti.admin@educacao.sp.gov.br';
const PROF1_UID = 'uid-prof-1';
const PROF1_EMAIL = 'prof.carlos@educacao.sp.gov.br';
const PROF2_UID = 'uid-prof-2';
const PROF2_EMAIL = 'prof.marcia@educacao.sp.gov.br';

function microsoftAuthToken(email: string): TokenOptions {
  return {
    email,
    firebase: { sign_in_provider: 'microsoft.com' },
  };
}

describe('Firestore Security Rules (firestore.rules)', () => {
  let testEnv: RulesTestEnvironment;

  beforeAll(async () => {
    setLogLevel('error');
    const rules = fs.readFileSync(path.resolve(__dirname, '../firestore.rules'), 'utf8');
    testEnv = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      firestore: { rules },
    });
  });

  afterAll(async () => {
    if (testEnv) {
      await testEnv.cleanup();
    }
  });

  beforeEach(async () => {
    await testEnv.clearFirestore();

    await testEnv.withSecurityRulesDisabled(async context => {
      const seedDb = context.firestore();

      await setDoc(doc(seedDb, 'usuarios_autorizados', ADMIN_UID), {
        email: ADMIN_EMAIL,
        nome: 'Equipe T.I.',
        perfil: 'admin',
      });
      await setDoc(doc(seedDb, 'usuarios_autorizados', PROF1_UID), {
        email: PROF1_EMAIL,
        nome: 'Prof. Carlos',
        perfil: 'professor',
      });
      await setDoc(doc(seedDb, 'usuarios_autorizados', PROF2_UID), {
        email: PROF2_EMAIL,
        nome: 'Prof.ª Márcia',
        perfil: 'professor',
      });

      await setDoc(doc(seedDb, 'carrinhos', 'cart-a'), {
        id_carrinho: 'cart-a',
        nome_sala: 'Carrinho Verde A',
        capacidade_total: 40,
      });

      await setDoc(doc(seedDb, 'equipamentos', 'nb-01'), {
        id_equipamento: 'nb-01',
        id_carrinho: doc(seedDb, 'carrinhos', 'cart-a'),
        numero_patrimonio: '',
        numero_serie: 'SN-001',
        imei: '356938035643809',
        nome: 'Positivo 01',
        status: 'disponível',
        aluno_atual: '',
        hora_retirada: null,
        id_historico_atual: null,
        email_professor_atual: null,
        nome_professor_atual: null,
        avarias_ativas: [
          {
            id: 'avaria-1',
            texto: 'Tecla Enter solta',
            autor_email: PROF2_EMAIL,
            autor_nome: 'Prof.ª Márcia',
            criada_em: '2026-12-01T10:00:00.000Z',
          },
        ],
      });
    });
  });

  it('bloqueia qualquer leitura ou escrita sem autenticação ou com provedor fora da Microsoft', async () => {
    const anonDb = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(anonDb, 'carrinhos', 'cart-a')));
    await assertFails(getDoc(doc(anonDb, 'equipamentos', 'nb-01')));

    const googleSpoofDb = testEnv
      .authenticatedContext(PROF1_UID, {
        email: PROF1_EMAIL,
        firebase: { sign_in_provider: 'google.com' },
      })
      .firestore();
    await assertFails(getDoc(doc(googleSpoofDb, 'carrinhos', 'cart-a')));
  });

  it('permite que conta Microsoft não cadastrada confira apenas o próprio UID e nega acesso ao inventário', async () => {
    const strangerDb = testEnv
      .authenticatedContext('uid-visitante', microsoftAuthToken('visitante@educacao.sp.gov.br'))
      .firestore();

    const ownWhitelistDoc = await assertSucceeds(getDoc(doc(strangerDb, 'usuarios_autorizados', 'uid-visitante')));
    expect(ownWhitelistDoc.exists()).toBe(false);

    await assertFails(getDoc(doc(strangerDb, 'usuarios_autorizados', ADMIN_UID)));
    await assertFails(getDoc(doc(strangerDb, 'carrinhos', 'cart-a')));
    await assertFails(getDoc(doc(strangerDb, 'equipamentos', 'nb-01')));
  });

  it('impede professor de alterar carrinhos, criar/excluir equipamentos ou escalar privilégio para admin', async () => {
    const profDb = testEnv.authenticatedContext(PROF1_UID, microsoftAuthToken(PROF1_EMAIL)).firestore();

    await assertSucceeds(getDoc(doc(profDb, 'carrinhos', 'cart-a')));
    await assertSucceeds(getDoc(doc(profDb, 'equipamentos', 'nb-01')));

    await assertFails(
      updateDoc(doc(profDb, 'carrinhos', 'cart-a'), {
        capacidade_total: 999,
      }),
    );
    await assertFails(deleteDoc(doc(profDb, 'equipamentos', 'nb-01')));
    await assertFails(getDocs(collection(profDb, 'usuarios_autorizados')));
    await assertFails(
      updateDoc(doc(profDb, 'usuarios_autorizados', PROF1_UID), {
        email: PROF1_EMAIL,
        nome: 'Prof. Carlos',
        perfil: 'admin',
      }),
    );
  });

  it('exige gravação atômica equipamento + histórico no empréstimo e bloqueia empréstimo sem histórico', async () => {
    const prof1Db = testEnv.authenticatedContext(PROF1_UID, microsoftAuthToken(PROF1_EMAIL)).firestore();

    // Tentativa isolada sem criar o registro espelho em `historico` deve falhar
    await assertFails(
      updateDoc(doc(prof1Db, 'equipamentos', 'nb-01'), {
        status: 'em_uso',
        aluno_atual: 'Aluno Lucas',
        hora_retirada: serverTimestamp(),
        atualizado_em: serverTimestamp(),
        id_historico_atual: 'hist-fantasma',
        email_professor_atual: PROF1_EMAIL,
        nome_professor_atual: 'Prof. Carlos',
      }),
    );

    // Empréstimo atômico oficial (com numero_serie e imei opcionais) deve passar
    const batch = writeBatch(prof1Db);
    batch.update(doc(prof1Db, 'equipamentos', 'nb-01'), {
      status: 'em_uso',
      aluno_atual: 'Aluno Lucas',
      hora_retirada: serverTimestamp(),
      atualizado_em: serverTimestamp(),
      id_historico_atual: 'hist-001',
      email_professor_atual: PROF1_EMAIL,
      nome_professor_atual: 'Prof. Carlos',
    });
    batch.set(doc(prof1Db, 'historico', 'hist-001'), {
      id_registro: 'hist-001',
      id_equipamento: doc(prof1Db, 'equipamentos', 'nb-01'),
      email_professor: PROF1_EMAIL,
      nome_professor: 'Prof. Carlos',
      nome_aluno: 'Aluno Lucas',
      data_hora_retirada: serverTimestamp(),
      data_hora_devolucao: null,
      ocorrencia: '',
      nome_equipamento: 'Positivo 01',
      nome_sala: 'Carrinho Verde A',
      numero_patrimonio: '',
      numero_serie: 'SN-001',
      imei: '356938035643809',
    });

    await assertSucceeds(batch.commit());
  });

  it('bloqueia devolução por outro professor e impede apagar avarias_ativas existentes na devolução', async () => {
    const prof1Db = testEnv.authenticatedContext(PROF1_UID, microsoftAuthToken(PROF1_EMAIL)).firestore();
    const prof2Db = testEnv.authenticatedContext(PROF2_UID, microsoftAuthToken(PROF2_EMAIL)).firestore();

    // Empresta para o Prof. 1
    const checkoutBatch = writeBatch(prof1Db);
    checkoutBatch.update(doc(prof1Db, 'equipamentos', 'nb-01'), {
      status: 'em_uso',
      aluno_atual: 'Aluna Beatriz',
      hora_retirada: serverTimestamp(),
      atualizado_em: serverTimestamp(),
      id_historico_atual: 'hist-002',
      email_professor_atual: PROF1_EMAIL,
      nome_professor_atual: 'Prof. Carlos',
    });
    checkoutBatch.set(doc(prof1Db, 'historico', 'hist-002'), {
      id_registro: 'hist-002',
      id_equipamento: doc(prof1Db, 'equipamentos', 'nb-01'),
      email_professor: PROF1_EMAIL,
      nome_professor: 'Prof. Carlos',
      nome_aluno: 'Aluna Beatriz',
      data_hora_retirada: serverTimestamp(),
      data_hora_devolucao: null,
      ocorrencia: '',
      nome_equipamento: 'Positivo 01',
      nome_sala: 'Carrinho Verde A',
      numero_patrimonio: '',
    });
    await assertSucceeds(checkoutBatch.commit());

    // Prof. 2 tenta devolver empréstimo do Prof. 1 -> Negado
    const hijackBatch = writeBatch(prof2Db);
    hijackBatch.update(doc(prof2Db, 'equipamentos', 'nb-01'), {
      status: 'disponível',
      aluno_atual: '',
      hora_retirada: null,
      id_historico_atual: null,
      email_professor_atual: null,
      nome_professor_atual: null,
      atualizado_em: serverTimestamp(),
    });
    hijackBatch.update(doc(prof2Db, 'historico', 'hist-002'), {
      data_hora_devolucao: serverTimestamp(),
      ocorrencia: '',
    });
    await assertFails(hijackBatch.commit());

    // Prof. 1 tenta zerar avarias_ativas antigas ao devolver -> Negado
    const wipeIssuesBatch = writeBatch(prof1Db);
    wipeIssuesBatch.update(doc(prof1Db, 'equipamentos', 'nb-01'), {
      status: 'disponível',
      aluno_atual: '',
      hora_retirada: null,
      id_historico_atual: null,
      email_professor_atual: null,
      nome_professor_atual: null,
      atualizado_em: serverTimestamp(),
      avarias_ativas: [],
      ultima_ocorrencia: 'Carregador falhando',
      ultima_ocorrencia_em: serverTimestamp(),
      ultima_ocorrencia_email: PROF1_EMAIL,
      ultima_ocorrencia_historico_id: 'hist-002',
    });
    wipeIssuesBatch.update(doc(prof1Db, 'historico', 'hist-002'), {
      data_hora_devolucao: serverTimestamp(),
      ocorrencia: 'Carregador falhando',
      ocorrencia_criada_por: PROF1_EMAIL,
    });
    await assertFails(wipeIssuesBatch.commit());

    // Prof. 1 devolve preservando a avaria anterior e acrescentando a nova -> Permitido
    const validReturnBatch = writeBatch(prof1Db);
    validReturnBatch.update(doc(prof1Db, 'equipamentos', 'nb-01'), {
      status: 'disponível',
      aluno_atual: '',
      hora_retirada: null,
      id_historico_atual: null,
      email_professor_atual: null,
      nome_professor_atual: null,
      atualizado_em: serverTimestamp(),
      avarias_ativas: [
        {
          id: 'avaria-1',
          texto: 'Tecla Enter solta',
          autor_email: PROF2_EMAIL,
          autor_nome: 'Prof.ª Márcia',
          criada_em: '2026-12-01T10:00:00.000Z',
        },
        {
          id: 'avaria-2',
          texto: 'Carregador falhando',
          autor_email: PROF1_EMAIL,
          autor_nome: 'Prof. Carlos',
          criada_em: '2026-12-23T18:00:00.000Z',
        },
      ],
      ultima_ocorrencia: 'Carregador falhando',
      ultima_ocorrencia_em: serverTimestamp(),
      ultima_ocorrencia_email: PROF1_EMAIL,
      ultima_ocorrencia_historico_id: 'hist-002',
    });
    validReturnBatch.update(doc(prof1Db, 'historico', 'hist-002'), {
      data_hora_devolucao: serverTimestamp(),
      ocorrencia: 'Carregador falhando',
      ocorrencia_criada_por: PROF1_EMAIL,
      ocorrencia_criada_por_nome: 'Prof. Carlos',
    });
    await assertSucceeds(validReturnBatch.commit());
  });

  it('garante trilha de auditoria imutável (nem admin apaga histórico) e impede admin de remover si mesmo', async () => {
    await testEnv.withSecurityRulesDisabled(async context => {
      const seedDb = context.firestore();
      await setDoc(doc(seedDb, 'historico', 'hist-fixo'), {
        id_registro: 'hist-fixo',
        id_equipamento: doc(seedDb, 'equipamentos', 'nb-01'),
        email_professor: PROF1_EMAIL,
        nome_professor: 'Prof. Carlos',
        nome_aluno: 'Aluno Teste',
        data_hora_retirada: new Date(),
        data_hora_devolucao: new Date(),
        ocorrencia: '',
        nome_equipamento: 'Positivo 01',
        nome_sala: 'Carrinho Verde A',
        numero_patrimonio: '',
      });
    });

    const prof1Db = testEnv.authenticatedContext(PROF1_UID, microsoftAuthToken(PROF1_EMAIL)).firestore();
    const adminDb = testEnv.authenticatedContext(ADMIN_UID, microsoftAuthToken(ADMIN_EMAIL)).firestore();

    await assertFails(deleteDoc(doc(prof1Db, 'historico', 'hist-fixo')));
    await assertFails(deleteDoc(doc(adminDb, 'historico', 'hist-fixo')));
    await assertFails(deleteDoc(doc(adminDb, 'usuarios_autorizados', ADMIN_UID)));

    // Admin pode cadastrar novo professor autorizado
    await assertSucceeds(
      setDoc(doc(adminDb, 'usuarios_autorizados', 'uid-prof-novo'), {
        email: 'novo.docente@educacao.sp.gov.br',
        nome: 'Prof. Novo',
        perfil: 'professor',
      }),
    );
  });
});

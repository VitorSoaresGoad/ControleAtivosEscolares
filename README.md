# SGEE Mobile

![CI](https://github.com/VitorSoaresGoad/ControleAtivosEscolares/actions/workflows/ci.yml/badge.svg)
![Expo SDK 58](https://img.shields.io/badge/Expo_SDK_58-000020?style=flat-square&logo=expo&logoColor=white)
![React Native](https://img.shields.io/badge/React_Native-20232A?style=flat-square&logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Firebase](https://img.shields.io/badge/Firebase_Auth,_Firestore_%26_Hosting-FFCA28?style=flat-square&logo=firebase&logoColor=black)
![Licença](https://img.shields.io/badge/Licen%C3%A7a-PolyForm_Noncommercial_1.0.0-2D6A43?style=flat-square)

Sistema Mobile para Gestão de Equipamentos Escolares (**SGEE**), desenvolvido e implantado para a rotina real da **Escola Irene Branco da Silva**. O aplicativo substitui controles manuais em cadernos de papel por uma plataforma em tempo real para consultar carrinhos/salas, realizar empréstimos e devoluções rápidas por câmera (**QR Code**), manter memória colaborativa de avarias e auditar o inventário escolar.

## Demonstração em Vídeo

### Apresentação Geral do Projeto e Arquitetura

Visão completa do problema resolvido na escola, padronização física/digital por cores, fluxo dos professores, governança de T.I. e arquitetura em nuvem (`1 min 31 s` · com narração e legendas):

https://github.com/user-attachments/assets/0d88d1fa-c903-468c-84be-e8d97838a97c

### Tutorial Prático — Rotina do Professor em Sala de Aula

Demonstração passo a passo do login institucional Microsoft, leitura contínua de QR Codes em fila, selo compacto de avarias e devolução da turma em lote (`1 min 03 s` · com narração e legendas):

https://github.com/user-attachments/assets/27c65fcf-1783-42a7-bd20-0ec649489bb2

### Principais telas do aplicativo

| Painel de Salas ao Vivo | Fila Contínua por QR Code | Memória de Avarias Ativas | Devolução da Turma em Lote |
| :---: | :---: | :---: | :---: |
| <img src="./assets/screenshots/01-painel-salas.png" alt="Painel de Salas e Carrinhos" width="210" /> | <img src="./assets/screenshots/02-fila-qrcode.png" alt="Fila de Empréstimo por QR Code" width="210" /> | <img src="./assets/screenshots/03-memoria-avarias.png" alt="Memória Colaborativa de Avarias" width="210" /> | <img src="./assets/screenshots/04-devolucao-lote.png" alt="Devolução em Lote" width="210" /> |

## Acesso e instalação

### Android (APK nativo)

O link abaixo abre a build Android mais recente. Abra-o no celular Android, baixe o APK e confirme a instalação. Se o Android solicitar, permita a instalação de aplicativos pela origem usada para abrir o arquivo.

**Build preview atual — versão 1.0.0, `versionCode` 5 (canal `preview`):**

[Abrir build e instalar o SGEE Mobile (Android)](https://expo.dev/accounts/vitorgoad/projects/gestao-equipamentos/builds/ebba6133-e2d7-4e0b-b058-293ba0edf1f2)

Essa build conta com suporte a atualizações remotas automáticas (**EAS Update**), recebendo novas melhorias sem precisar reinstalar o APK.

### iPhone / iPad (iOS) e Navegador (Web PWA)

Usuários de iOS e computadores podem acessar o sistema diretamente pelo navegador através da versão **Web App (PWA)** hospedada no Firebase Hosting:

[Acessar o SGEE Web / iOS](https://gestao-equipamentos-fatec.firebaseapp.com)

- **Para instalar como aplicativo no iPhone ou iPad:** abra o link acima no **Safari**, toque em **Compartilhar** e selecione **Adicionar à Tela de Início**. O SGEE abrirá em tela cheia, com ícone próprio e acesso à câmera para leitura de QR Codes.
- O login Microsoft exige conexão com a internet e uma conta cadastrada na lista autorizada do Firestore.

## Funcionalidades

- Login exclusivamente por Microsoft SSO, com autorização conferida no Firestore.
- Perfis de acesso `admin` (T.I.) e `professor`.
- Painel em tempo real com salas/carrinhos padronizados por cores (`A` Verde, `B` Amarelo, `C` Azul, `D` Vermelho e `Tablets` Roxo) e contagens de equipamentos disponíveis, em uso e em manutenção.
- **Fila contínua de empréstimo e devolução por QR Code:** leitura seguida pela câmera sem travar a tela a cada item lido, com preenchimento opcional de quem utilizará o equipamento (ou registro automático no nome do professor) e confirmação única em lote.
- Geração e impressão/exportação em PDF (A4) de etiquetas **QR Code** oficiais por equipamento (`sgee://equipamento/<id>`), tanto individualmente quanto em lote no painel administrativo — incluindo layout dedicado para **Tablets** (etiqueta roxa com `SERIAL` e `IMEI`).
- Devolução em lote com rodapé fixo e opção de remover equipamentos específicos da seleção caso continuem em uso (professores devolvem apenas os próprios empréstimos; administradores gerenciam toda a sala).
- **Memória colaborativa de avarias ativas (`avarias_ativas`):** defeitos registrados pelos professores permanecem visíveis em um selo compacto no card do equipamento mesmo após devoluções, alertando os próximos colegas sem poluir a tela até que a equipe de T.I. conclua o reparo.
- **Busca inteligente nas salas e suporte a Série/IMEI:** pesquisas curtas (1 a 3 dígitos, ex.: `21`) filtram diretamente o número do equipamento sem misturar patrimônios, enquanto códigos maiores buscam por patrimônio, **número de série (`S/N`)**, **IMEI** e responsável; filtros rápidos por disponibilidade, uso, avarias ativas e manutenção.
- **Histórico preparado para alto volume diário com leitor de QR Code:** abas **Meus empréstimos** e **Todos da escola**, botão **QR** integrado à barra de busca para bipar qualquer máquina e abrir toda a ficha de empréstimos dela na hora, agrupamento visual por dia e por sala/professor, navegação dia a dia e consulta por data/período, patrimônio, **número de série (`S/N`)** ou **IMEI**.
- Registro e correção auditável de ocorrências no histórico (identificando quem realizou cada edição, sem permitir exclusão de registros).
- Painel administrativo para cadastrar usuários autorizados, salas/carrinhos e equipamentos (com patrimônio opcional quando identificados por `S/N` e campo `IMEI` dedicado para tablets), gerar etiquetas QR, gerenciar manutenção, dar baixa em avarias consertadas, realizar devolução forçada e exportar relatórios CSV (com colunas de Série e IMEI).
- Atualizações remotas (*Over-The-Air*) no Android via **EAS Update** (com verificação automática ao abrir o app e botão manual **Verificar atualizações** em *Meu perfil*) e versão multiplataforma **Web PWA** para **iOS e navegadores** via **Firebase Hosting**.

## Tecnologia e organização

- Expo SDK 58, React Native e TypeScript.
- Expo Router para navegação; as telas ficam em `src/app/`.
- Firebase Authentication (provedor Microsoft), Cloud Firestore e **Firebase Hosting** (versão Web e PWA para iOS).
- React Native Firebase no Android; o SDK Firebase Web (com persistência local compatível com Safari/iOS) atende a versão Web/PWA.
- `expo-camera`, `expo-print`, `qrcode` e `react-native-svg` para geração, impressão e leitura de QR Codes (com leitor `jsqr` na Web/iOS).
- `expo-updates` e **EAS Update** para envio de atualizações remotas no Android sem exigir nova compilação de APK.
- EAS Build para gerar APKs de teste e pacotes Android para loja.

Pastas principais:

- `src/app/`: login, painel, sala/carrinho, leitor de QR (`scanner.tsx`), gerador de etiquetas QR (`qr-codes.tsx`), histórico, gestão e relatórios.
- `src/components/`: componentes visuais compartilhados, renderização SVG de QR Code e câmera multiplataforma.
- `src/contexts/`: sessão e estado de autenticação.
- `src/services/`: Firebase, autorização, inventário, busca inteligente (`equipmentSearch.ts`), geração/impressão de QR Codes e relatórios.
- `tests/`: suíte isolada de testes automatizados com **Jest** (testes unitários de QR Code e busca inteligente) e **`@firebase/rules-unit-testing`** (testes de segurança das *Firestore Security Rules* no Firebase Emulator).
- `public/`: manifesto PWA (`manifest.json`), ícones de tela inicial para iOS/Web e fontes estáticas.
- `scripts/prepare-web-pwa.mjs`: pós-processamento do pacote Web exportado pelo Expo para injetar metadados PWA do iOS e pré-carregamento de ícones.
- `assets/`: ícones, identidade visual e imagens.
- `plugins/`: configuração Android necessária para compatibilizar a versão do Firebase Android BoM com o toolchain do Expo SDK 58.

## Autenticação e lista autorizada

O Firebase Authentication valida a conta Microsoft. Após o login, o app procura um documento em `usuarios_autorizados` cujo ID seja o UID do Firebase Authentication. O e-mail autenticado também precisa corresponder ao e-mail do documento. O documento contém:

```text
usuarios_autorizados/{uid}
  email: string
  nome: string
  perfil: "admin" | "professor"
```

Para cadastrar uma pessoa, ela precisa entrar uma vez com Microsoft. Mesmo que ainda não esteja autorizada, essa primeira tentativa cria a identidade no Firebase Authentication e é negada pelo app. Um administrador então copia o UID em Firebase Console → Authentication → Usuários e cadastra UID, e-mail, nome e perfil no painel de gestão. O app não armazena senhas Microsoft.

### Primeiro administrador

Antes de existir um administrador dentro do app, o responsável pelo projeto precisa fazer esse primeiro cadastro manualmente no Firestore: após a primeira tentativa de login Microsoft, copie o UID em Authentication → Usuários e crie `usuarios_autorizados/{uid}` com o e-mail correspondente, o nome e `perfil: "admin"`. Depois desse passo, o administrador pode cadastrar as demais pessoas pelo painel.

## Estrutura do Firestore

- `usuarios_autorizados`: e-mail, nome e perfil; o ID do documento é o UID do Firebase Authentication.
- `carrinhos`: identificador, nome da sala e capacidade cadastrada.
- `equipamentos`: carrinho de referência, patrimônio (opcional quando identificado por série/IMEI), número de série (`numero_serie`), IMEI (`imei`, em tablets), nome/identificação, status (`disponível`, `em_uso` ou `em_manutencao`) e lista de `avarias_ativas` pendentes de reparo.
- `historico`: equipamento de referência, patrimônio, número de série (`numero_serie`), IMEI (`imei`), professor, aluno/responsável pelo uso, horários de retirada/devolução e ocorrência histórica imutável.

Os equipamentos usam `DocumentReference` para apontar ao carrinho e guardam o ID do registro de histórico aberto durante um empréstimo. Registros históricos antigos sem esse ID podem ser exibidos, mas não podem ser encerrados automaticamente pelo app.

## Configuração Firebase e Microsoft

### Android

O app Android usa o package name `com.vitorgoad.sgee`. O arquivo `google-services.json` da aplicação Android do Firebase fica na raiz e é referenciado em `app.json`. Se o projeto Firebase for trocado, registre uma aplicação Android com esse mesmo package name e substitua o arquivo pelo correspondente.

No Firebase Console:

1. Ative Microsoft em Authentication → provedores de login e informe o Client ID e o Client Secret fornecidos pela aplicação Microsoft Entra. Mantenha o segredo somente no Firebase Console; não o coloque no app, no `.env` ou em variáveis `EXPO_PUBLIC_*`.
2. Na aplicação Microsoft Entra, cadastre como URI de redirecionamento Web o callback indicado pelo provedor Microsoft no Firebase. Para o projeto atual: `https://gestao-equipamentos-fatec.firebaseapp.com/__/auth/handler`.
3. Registre no app Firebase as impressões digitais SHA-1 e SHA-256 da chave que assina as builds EAS. Se a chave de assinatura for substituída ou o app for publicado pela Play Store, registre também as impressões digitais dessa assinatura.

O login nativo Android é concluído pelo SDK Firebase. O esquema `sgee://` é usado para retornar à aplicação, não como URI de callback cadastrada no Entra.

### Web e variáveis de ambiente

Use `.env.example` como modelo para criar um `.env` local. Preencha as variáveis Firebase para a aplicação Web:

```env
EXPO_PUBLIC_FIREBASE_API_KEY=
EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN=
EXPO_PUBLIC_FIREBASE_PROJECT_ID=
EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET=
EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=
EXPO_PUBLIC_FIREBASE_APP_ID=
EXPO_PUBLIC_MICROSOFT_TENANT_ID=common
```

As variáveis com prefixo `EXPO_PUBLIC_` são incorporadas ao cliente e não devem conter segredos. O `.env` está ignorado pelo Git. Para builds EAS, as variáveis usadas pelo projeto devem estar configuradas no ambiente EAS correspondente (`preview` ou `production`). O Client Secret Microsoft é configurado no Firebase, nunca no app.

### Regras e índices Firestore

O repositório está associado ao projeto Firebase `gestao-equipamentos-fatec`. `firebase.json` configura o Firebase Hosting (`dist`), `firestore.rules` e `firestore.indexes.json`.

**Regras atualizadas e publicadas em dezembro de 2026:** o Firestore exige autenticação Microsoft e um documento correspondente em `usuarios_autorizados/{uid}`, com e-mail correspondente e perfil `admin` ou `professor`. Usuários autorizados podem consultar o inventário e o histórico compartilhado da escola, mas professores só podem registrar, corrigir ou devolver empréstimos vinculados ao próprio e-mail (incluindo o acúmulo colaborativo de `avarias_ativas` e a gravação opcional de `numero_serie` e `imei` no histórico); administradores gerenciam inventário, baixas de manutenção e usuários. O app não pode apagar registros do histórico. A publicação das regras entra em vigor no servidor sem exigir uma nova build.

O arquivo `firestore.rules` é a cópia versionada das regras ativas. Para publicar futuras alterações usando a Firebase CLI:

```bash
npx -y firebase-tools@latest deploy --only firestore:rules
```

Confirme o projeto selecionado (`gestao-equipamentos-fatec`) e revise as regras antes de publicar.

### Devolução em lote

As regras validam cada notebook junto com seu registro de histórico. Para respeitar o limite de acessos entre documentos do Firestore, o app envia as devoluções em grupos internos de até 8 notebooks. O botão continua processando todos os empréstimos selecionados, inclusive mais de 40, em várias gravações sequenciais. Se a conexão falhar no meio, os grupos já concluídos permanecem devolvidos e o restante pode ser tentado novamente. Builds Android anteriores a essa alteração precisam ser atualizadas para incluir o processamento em grupos.

## Decisões de arquitetura e escalabilidade

- **Sincronização em tempo real vs. contadores agregados (`subscribeToCarts`):** Para o porte de uma unidade escolar (~150 a 600 equipamentos), o painel mantém um listener em tempo real sobre `equipamentos` para calcular instantaneamente os totais por sala. Essa decisão preserva o princípio do menor privilégio nas *Security Rules* (evitando conceder permissão de escrita na coleção `carrinhos` ao perfil `professor`), elimina risco de dessincronização de contadores e evita contenção de escrita em devoluções simultâneas, operando com folga dentro da cota gratuita do Firestore. Em eventual expansão multi-escolar (milhares de ativos por rede/diretoria), o caminho evolutivo previsto é manter `carrinhos` somente-leitura para professores e atualizar contadores agregados no servidor via *Cloud Functions triggers* (`onDocumentWritten`).
- **Particionamento de operações em lote (`<= 8` itens por batch):** Como cada devolução confere nas *Security Rules* tanto o equipamento quanto o registro aberto em `historico`, o fatiamento automático em sub-lotes sequenciais respeita o teto de leituras cruzadas (`get()`) por transação do Firestore e oferece tolerância a falhas parciais em redes móveis instáveis de sala de aula.
- **Segurança em camadas (identificadores públicos vs. regras de servidor):** Chaves cliente do Firebase (`google-services.json` e variáveis `EXPO_PUBLIC_*`) são públicas por arquitetura da plataforma; a proteção real dos dados é imposta no servidor via autenticação Microsoft SSO, conferência estrita em `usuarios_autorizados/{uid}` e `firestore.rules` (com histórico `append-only` sem permissão de exclusão), complementada pela restrição de domínios Web e pacote/SHA-1 Android nas credenciais do Google Cloud Console.

## Desenvolvimento local

Pré-requisitos: Node.js/npm, acesso ao repositório e credenciais de desenvolvimento do Firebase.

```bash
git clone https://github.com/VitorSoaresGoad/ControleAtivosEscolares.git
cd ControleAtivosEscolares
npm install
```

Crie o `.env` a partir de `.env.example` e preencha os dados Firebase da Web. O `google-services.json` Android já acompanha o projeto; para usar outro Firebase, substitua-o pelo arquivo da aplicação Android correspondente.

Para iniciar a versão Web:

```bash
npm run web
```

Expo Go não inclui os módulos nativos de autenticação e Firestore usados pelo Android. Para testar o app nativo, instale uma build EAS ou configure o ambiente Android e gere uma build de desenvolvimento.

Verificações do projeto:

```bash
npm run lint
npm run typecheck
npx expo-doctor
```

## Testes automatizados

A suíte fica isolada em `tests/` (preservando o *fingerprint* nativo de atualizações OTA do Android) e é executada automaticamente no GitHub Actions a cada `push` ou `pull_request`:

- **Testes unitários (`tests/qr.test.ts` e `tests/equipmentSearch.test.ts`):** validam geração/leitura de payloads `sgee://equipamento/<id>`, URLs Web, JSON legado, renderização SVG e as regras da busca inteligente (`1–3` dígitos vs. patrimônio, número de série `S/N`, `IMEI` e responsável).
- **Testes de regras do Firestore (`tests/firestore.rules.test.ts`):** sobem o **Firebase Firestore Emulator** real e testam bloqueio de acessos anônimos/não-Microsoft, whitelist `usuarios_autorizados`, isolamento entre professores, atomicidade de empréstimo/devolução, preservação obrigatória de `avarias_ativas` e imutabilidade da trilha de auditoria (`historico`).

Para instalar e rodar localmente (os testes do emulador exigem Java JDK 25+ instalado):

```bash
npm --prefix tests ci
npm --prefix tests run test:unit
npx -y firebase-tools@latest emulators:exec --only firestore --project demo-sgee-rules-test "npm --prefix tests test"
```

## Enviar atualizações remotas (sem gerar nova build)

Para publicar alterações de interface, telas, regras de tela ou correções de JavaScript/TypeScript diretamente para os celulares com o APK instalado (`versionCode` 5 ou superior):

```bash
npm run ota:preview -- --message "Descrição da atualização"
```

Para o canal de produção:

```bash
npm run ota:production -- --message "Descrição da atualização"
```

Novas builds completas só são necessárias quando houver adição/remoção de bibliotecas nativas ou mudanças na configuração nativa (`app.json`, permissões ou ícones).

## Publicar atualizações da versão Web / iOS (PWA)

Para exportar o pacote estático da versão Web, injetar os metadados de instalação PWA para iOS (`apple-touch-icon`, `manifest.json` e fonte de ícones) e publicar no **Firebase Hosting**:

```bash
npx expo export --platform web
node scripts/prepare-web-pwa.mjs
npx -y firebase-tools@latest deploy --only hosting
```

## Gerar novas builds Android

Entre na conta Expo que possui o projeto e solicite uma build:

```bash
npx eas-cli@latest login
npx eas-cli@latest build --platform android --profile preview
```

O perfil `preview` gera um APK para testes internos. Para gerar um Android App Bundle destinado à Play Store:

```bash
npx eas-cli@latest build --platform android --profile production
```

A build de produção é apenas o pacote; a publicação na loja é uma etapa separada. Verifique também o versionamento e as credenciais de assinatura antes de publicar.

## Situação do projeto

- **Em operação real:** implantado na rotina da **E.E. Prof.ª Irene Branco da Silva**, com regras de segurança restritivas ativas no Firestore.
- **Android:** APK distribuído via EAS Build com login Microsoft nativo, ícone SGEE e atualizações remotas automáticas via **EAS Update**.
- **iOS (iPhone/iPad) e Web:** disponível gratuitamente como **PWA** no Firebase Hosting (`https://gestao-equipamentos-fatec.firebaseapp.com`), com instalação na Tela de Início pelo Safari, login Microsoft e leitura de QR Code pela câmera (uma compilação nativa `.ipa` permanece opcional para o futuro caso haja conta Apple Developer e `GoogleService-Info.plist`).

## Autor e Licença

**Autor:** Vitor Luiz Soares da Silva ([@VitorSoaresGoad](https://github.com/VitorSoaresGoad))

Este projeto é distribuído sob a licença **[PolyForm Noncommercial License 1.0.0](./LICENSE)**:

- **Permitido:** uso, estudo, adaptação e modificação exclusivamente para fins **não comerciais** (incluindo escolas públicas, instituições de ensino e pesquisa acadêmica).
- **Obrigatório:** manter os créditos de autoria para **Vitor Luiz Soares da Silva** e o aviso de licença em qualquer cópia ou versão modificada.
- **Proibido:** venda, cobrança de assinatura/serviço ou qualquer exploração comercial deste software (ou de versões derivadas) sem autorização prévia e por escrito do autor.

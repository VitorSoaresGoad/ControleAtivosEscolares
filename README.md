# SGEE Mobile

![Expo SDK 58](https://img.shields.io/badge/Expo_SDK_58-000020?style=flat-square&logo=expo&logoColor=white)
![React Native](https://img.shields.io/badge/React_Native-20232A?style=flat-square&logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Firebase](https://img.shields.io/badge/Firebase_Auth_%26_Firestore-FFCA28?style=flat-square&logo=firebase&logoColor=black)
![Licença](https://img.shields.io/badge/Licen%C3%A7a-PolyForm_Noncommercial_1.0.0-2D6A43?style=flat-square)

Sistema Mobile para Gestão de Equipamentos Escolares (**SGEE**), desenvolvido e implantado para a rotina real da **Escola Irene Branco da Silva**. O aplicativo substitui controles manuais em cadernos de papel por uma plataforma em tempo real para consultar carrinhos/salas, realizar empréstimos e devoluções rápidas por câmera (**QR Code**), manter memória colaborativa de avarias e auditar o inventário escolar.

## Demonstração em Vídeo

### Apresentação Geral do Projeto e Arquitetura

Visão completa do problema resolvido na escola, padronização física/digital por cores, fluxo dos professores, governança de T.I. e arquitetura em nuvem (`1 min 31 s` · com narração e legendas):

https://github.com/user-attachments/assets/0d88d1fa-c903-468c-84be-e8d97838a97c

### Tutorial Prático — Rotina do Professor em Sala de Aula

Demonstração passo a passo do login institucional Microsoft, leitura contínua de QR Codes em fila, selo compacto de avarias e devolução da turma em lote (`1 min 03 s` · com narração e legendas):

https://github.com/user-attachments/assets/27c65fcf-1783-42a7-bd20-0ec649489bb2

## Instalar a versão de teste

O link abaixo abre a build Android mais recente. Abra-o no celular Android, baixe o APK e confirme a instalação. Se o Android solicitar, permita a instalação de aplicativos pela origem usada para abrir o arquivo.

**Build preview atual — versão 1.0.0, `versionCode` 5 (canal `preview`):**

[Abrir build e instalar o SGEE Mobile](https://expo.dev/accounts/vitorgoad/projects/gestao-equipamentos/builds/ebba6133-e2d7-4e0b-b058-293ba0edf1f2)

Essa é uma build interna de teste distribuída pelo EAS e já conta com suporte a atualizações remotas automáticas (**EAS Update**). O login Microsoft exige conexão com a internet e uma conta cadastrada na lista autorizada do Firestore.

## Funcionalidades

- Login exclusivamente por Microsoft SSO, com autorização conferida no Firestore.
- Perfis de acesso `admin` (T.I.) e `professor`.
- Painel em tempo real com salas/carrinhos padronizados por cores (`A` Verde, `B` Amarelo, `C` Azul, `D` Vermelho e `Tablets` Roxo) e contagens de equipamentos disponíveis, em uso e em manutenção.
- **Fila contínua de empréstimo e devolução por QR Code:** leitura seguida pela câmera sem travar a tela a cada item lido, com preenchimento opcional de quem utilizará o equipamento (ou registro automático no nome do professor) e confirmação única em lote.
- Geração e impressão/exportação em PDF (A4) de etiquetas **QR Code** oficiais por equipamento (`sgee://equipamento/<id>`), tanto individualmente quanto em lote no painel administrativo.
- Devolução em lote com rodapé fixo e opção de remover equipamentos específicos da seleção caso continuem em uso (professores devolvem apenas os próprios empréstimos; administradores gerenciam toda a sala).
- **Memória colaborativa de avarias ativas (`avarias_ativas`):** defeitos registrados pelos professores permanecem visíveis em um selo compacto no card do equipamento mesmo após devoluções, alertando os próximos colegas sem poluir a tela até que a equipe de T.I. conclua o reparo.
- Busca por patrimônio, equipamento e usuário; filtros rápidos por disponibilidade, uso, avarias ativas e manutenção.
- Histórico de empréstimos preparado para alto volume diário: abas **Meus empréstimos** e **Todos da escola**, agrupamento visual por dia e por sala/professor, navegação dia a dia e consulta direta por data/período ou patrimônio.
- Registro e correção auditável de ocorrências no histórico (identificando quem realizou cada edição, sem permitir exclusão de registros).
- Painel administrativo para cadastrar usuários autorizados, salas/carrinhos e equipamentos, gerar etiquetas QR, gerenciar manutenção, dar baixa em avarias consertadas, realizar devolução forçada e exportar relatórios CSV.
- Atualizações remotas (*Over-The-Air*) via **EAS Update**, com verificação automática ao abrir o app e botão manual **Verificar atualizações** em *Meu perfil*.

## Tecnologia e organização

- Expo SDK 58, React Native e TypeScript.
- Expo Router para navegação; as telas ficam em `src/app/`.
- Firebase Authentication com provedor Microsoft e Cloud Firestore.
- React Native Firebase no Android; o cliente Firebase para Web atende a versão Web.
- `expo-camera`, `expo-print`, `qrcode` e `react-native-svg` para geração, impressão e leitura de QR Codes (com fallback `jsqr` na Web).
- `expo-updates` e **EAS Update** para envio de atualizações remotas sem exigir nova compilação de APK.
- EAS Build para gerar APKs de teste e pacotes Android para loja.

Pastas principais:

- `src/app/`: login, painel, sala/carrinho, leitor de QR (`scanner.tsx`), gerador de etiquetas QR (`qr-codes.tsx`), histórico, gestão e relatórios.
- `src/components/`: componentes visuais compartilhados, renderização SVG de QR Code e câmera multiplataforma.
- `src/contexts/`: sessão e estado de autenticação.
- `src/services/`: Firebase, autorização, inventário, geração/impressão de QR Codes e relatórios.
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
- `equipamentos`: carrinho de referência, patrimônio, nome/identificação, status (`disponível`, `em_uso` ou `em_manutencao`) e lista de `avarias_ativas` pendentes de reparo.
- `historico`: equipamento de referência, professor, aluno/responsável pelo uso, horários de retirada/devolução e ocorrência histórica imutável.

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

O repositório está associado ao projeto Firebase `gestao-equipamentos-fatec`. `firebase.json` aponta para `firestore.rules` e `firestore.indexes.json`.

**Regras publicadas em 29 de novembro de 2026:** o Firestore exige autenticação Microsoft e um documento correspondente em `usuarios_autorizados/{uid}`, com e-mail correspondente e perfil `admin` ou `professor`. Usuários autorizados podem consultar o inventário e o histórico compartilhado da escola, mas professores só podem registrar, corrigir ou devolver empréstimos vinculados ao próprio e-mail; administradores gerenciam inventário e usuários. O app não pode apagar registros do histórico. A publicação das regras entra em vigor no servidor sem exigir uma nova build.

O arquivo `firestore.rules` é a cópia versionada das regras ativas. Para publicar futuras alterações usando a Firebase CLI:

```bash
npx -y firebase-tools@latest deploy --only firestore:rules
```

Confirme o projeto selecionado (`gestao-equipamentos-fatec`) e revise as regras antes de publicar.

### Devolução em lote

As regras validam cada notebook junto com seu registro de histórico. Para respeitar o limite de acessos entre documentos do Firestore, o app envia as devoluções em grupos internos de até 8 notebooks. O botão continua processando todos os empréstimos selecionados, inclusive mais de 40, em várias gravações sequenciais. Se a conexão falhar no meio, os grupos já concluídos permanecem devolvidos e o restante pode ser tentado novamente. Builds Android anteriores a essa alteração precisam ser atualizadas para incluir o processamento em grupos.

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

- Android: login Microsoft confirmado em aparelho; a build acima inclui o ícone SGEE.
- Web: usa o cliente Firebase Web e requer as variáveis do `.env`.
- iOS: ainda requer registrar a aplicação iOS no Firebase e fornecer `GoogleService-Info.plist`.
- Produção: falta encerrar os testes, revisar/publicar as regras Firestore restritivas e decidir a distribuição do app.

## Autor e Licença

**Autor:** Vitor Luiz Soares da Silva ([@VitorSoaresGoad](https://github.com/VitorSoaresGoad))

Este projeto é distribuído sob a licença **[PolyForm Noncommercial License 1.0.0](./LICENSE)**:

- **Permitido:** uso, estudo, adaptação e modificação exclusivamente para fins **não comerciais** (incluindo escolas públicas, instituições de ensino e pesquisa acadêmica).
- **Obrigatório:** manter os créditos de autoria para **Vitor Luiz Soares da Silva** e o aviso de licença em qualquer cópia ou versão modificada.
- **Proibido:** venda, cobrança de assinatura/serviço ou qualquer exploração comercial deste software (ou de versões derivadas) sem autorização prévia e por escrito do autor.

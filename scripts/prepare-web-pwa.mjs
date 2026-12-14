import fs from 'node:fs';
import path from 'node:path';

const indexPath = path.resolve('dist', 'index.html');
let html = fs.readFileSync(indexPath, 'utf8');

const siteUrl = 'https://gestao-equipamentos-fatec.firebaseapp.com/';
const pageTitle = 'SGEE — Sistema de Gestão de Equipamentos Escolares | E.E. Prof.ª Irene Branco da Silva';
const pageDescription =
  'SGEE (Sistema de Gestão de Equipamentos Escolares) — Plataforma mobile e web para controle de carrinhos, empréstimos e devoluções por QR Code, patrimônio, número de série/IMEI e memória de avarias na E.E. Prof.ª Irene Branco da Silva. Desenvolvido por Vitor Luiz Soares da Silva.';

html = html.replace('<html lang="en">', '<html lang="pt-BR">');
html = html.replace(/<title>[^<]*<\/title>/i, `<title>${pageTitle}</title>`);
html = html.replace(
  /<meta name="viewport"[^>]*>/i,
  '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />',
);
html = html.replace(
  /<noscript>[\s\S]*?<\/noscript>/i,
  `<noscript>
      <h1>SGEE — Sistema de Gestão de Equipamentos Escolares</h1>
      <p>Plataforma institucional da E.E. Prof.ª Irene Branco da Silva para consulta de carrinhos, empréstimos e devoluções em lote por QR Code, rastreamento por patrimônio, número de série e IMEI, e memória colaborativa de avarias.</p>
      <p>Desenvolvido por Vitor Luiz Soares da Silva. Ative o JavaScript no navegador para acessar o sistema.</p>
    </noscript>`,
);

const structuredData = JSON.stringify(
  {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: 'SGEE — Sistema de Gestão de Equipamentos Escolares',
    alternateName: 'SGEE Mobile',
    url: siteUrl,
    applicationCategory: 'EducationalApplication',
    operatingSystem: 'Android, iOS, Web',
    inLanguage: 'pt-BR',
    description: pageDescription,
    author: {
      '@type': 'Person',
      name: 'Vitor Luiz Soares da Silva',
      url: 'https://github.com/VitorSoaresGoad',
    },
    provider: {
      '@type': 'EducationalOrganization',
      name: 'E.E. Prof.ª Irene Branco da Silva',
    },
  },
  null,
  2,
);

const pwaAndSeoHeadTags = `
    <meta name="google-site-verification" content="j_asu316-DdH2qJ9spJ3jbIvb0mifsfIkdEwOWpxUQg" />
    <meta name="description" content="${pageDescription}" />
    <meta name="author" content="Vitor Luiz Soares da Silva" />
    <meta name="keywords" content="SGEE, SGEE Mobile, Sistema de Gestão de Equipamentos Escolares, Gestão Escolar, Controle de Equipamentos Escolares, QR Code Escolar, Escola Irene Branco da Silva, Vitor Luiz Soares da Silva" />
    <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1" />
    <link rel="canonical" href="${siteUrl}" />
    <meta property="og:type" content="website" />
    <meta property="og:locale" content="pt_BR" />
    <meta property="og:url" content="${siteUrl}" />
    <meta property="og:site_name" content="SGEE — Sistema de Gestão de Equipamentos Escolares" />
    <meta property="og:title" content="${pageTitle}" />
    <meta property="og:description" content="${pageDescription}" />
    <meta property="og:image" content="${siteUrl}icon-512.png" />
    <meta name="twitter:card" content="summary" />
    <meta name="twitter:title" content="${pageTitle}" />
    <meta name="twitter:description" content="${pageDescription}" />
    <meta name="twitter:image" content="${siteUrl}icon-512.png" />
    <script type="application/ld+json">
${structuredData}
    </script>
    <meta name="theme-color" content="#F3F5F8" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-status-bar-style" content="default" />
    <meta name="apple-mobile-web-app-title" content="SGEE Mobile" />
    <link rel="manifest" href="/manifest.json" />
    <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
    <link rel="preload" href="/fonts/ionicons-sgee-v2.ttf" as="font" type="font/ttf" crossorigin="anonymous" />
    <style id="expo-generated-fonts">@font-face{font-family:"ionicons";src:url("/fonts/ionicons-sgee-v2.ttf") format("truetype");font-weight:normal;font-style:normal;font-display:block}</style>
    <style id="ios-pwa-fixes">
      html, body {
        background-color: #F3F5F8;
        -webkit-tap-highlight-color: transparent;
      }
      body {
        padding-top: env(safe-area-inset-top);
        padding-bottom: env(safe-area-inset-bottom);
        padding-left: env(safe-area-inset-left);
        padding-right: env(safe-area-inset-right);
      }
      @supports (-webkit-touch-callout: none) {
        input, textarea, select {
          font-size: 16px !important;
        }
      }
    </style>`;

if (!html.includes('ionicons-sgee-v2.ttf')) {
  html = html.replace('</head>', `${pwaAndSeoHeadTags}\n  </head>`);
}

fs.writeFileSync(indexPath, html, 'utf8');
console.log('SEO, Schema.org, PWA meta tags e fonte Ionicons v2 aplicadas em dist/index.html');

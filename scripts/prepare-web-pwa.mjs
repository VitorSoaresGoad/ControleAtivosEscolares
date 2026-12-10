import fs from 'node:fs';
import path from 'node:path';

const indexPath = path.resolve('dist', 'index.html');
let html = fs.readFileSync(indexPath, 'utf8');

html = html.replace('<html lang="en">', '<html lang="pt-BR">');
html = html.replace(
  /<meta name="viewport"[^>]*>/i,
  '<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover" />',
);

const pwaHeadTags = `
    <meta name="description" content="Sistema de Gestão de Equipamentos Escolares — Escola Irene Branco da Silva" />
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
  html = html.replace('</head>', `${pwaHeadTags}\n  </head>`);
}

fs.writeFileSync(indexPath, html, 'utf8');
console.log('PWA meta tags e fonte Ionicons v2 aplicadas em dist/index.html');

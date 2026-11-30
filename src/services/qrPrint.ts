import { Platform } from 'react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import type { EquipamentoComId } from '../types/domain';
import { buildEquipmentQrValue, buildQrSvgMarkup } from './qr';

export interface PrintableQrLabel {
  equipment: EquipamentoComId;
  roomName: string;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildQrLabelsHtml(labels: PrintableQrLabel[]): string {
  const cards = labels
    .map(({ equipment, roomName }) => {
      const value = buildEquipmentQrValue(equipment.documentId);
      const svg = buildQrSvgMarkup(value, 160);
      const title = escapeHtml(equipment.nome?.trim() || `Notebook ${equipment.numero_patrimonio}`);
      const patrimony = escapeHtml(equipment.numero_patrimonio);
      const serial = equipment.numero_serie?.trim() ? `Série: ${escapeHtml(equipment.numero_serie.trim())}` : '';
      const room = escapeHtml(roomName || 'Sem sala');
      const code = escapeHtml(equipment.documentId);

      return `<div class="card">
        <div class="room">${room}</div>
        <div class="qr">${svg}</div>
        <div class="title">${title}</div>
        <div class="meta">Patrimônio: <strong>${patrimony}</strong></div>
        ${serial ? `<div class="meta">${serial}</div>` : ''}
        <div class="id">ID: ${code}</div>
      </div>`;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Etiquetas QR Code - SGEE</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 18px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      color: #101828;
      background: #FFFFFF;
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 14px;
    }
    .card {
      border: 1.5px solid #D0D5DD;
      border-radius: 12px;
      padding: 12px 10px;
      text-align: center;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .room {
      font-size: 11px;
      font-weight: 700;
      color: #1D68FF;
      text-transform: uppercase;
      letter-spacing: 0.4px;
      margin-bottom: 6px;
    }
    .qr {
      display: flex;
      justify-content: center;
      margin: 4px 0 8px;
    }
    .title {
      font-size: 14px;
      font-weight: 800;
      margin-bottom: 4px;
    }
    .meta {
      font-size: 11px;
      color: #475467;
      line-height: 1.4;
    }
    .id {
      margin-top: 6px;
      font-size: 9px;
      color: #667085;
      font-family: monospace;
      word-break: break-all;
    }
    @media print {
      body { padding: 8px; }
      .grid { gap: 10px; }
    }
  </style>
</head>
<body>
  <div class="grid">${cards}</div>
</body>
</html>`;
}

function printHtmlInWebIframe(html: string) {
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const frameDoc = iframe.contentDocument ?? iframe.contentWindow?.document;
  if (!frameDoc || !iframe.contentWindow) {
    document.body.removeChild(iframe);
    throw new Error('Não foi possível abrir a visualização de impressão.');
  }

  frameDoc.open();
  frameDoc.write(html);
  frameDoc.close();

  setTimeout(() => {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    setTimeout(() => {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    }, 1000);
  }, 150);
}

export async function printQrLabels(labels: PrintableQrLabel[]) {
  if (labels.length === 0) throw new Error('Selecione pelo menos um notebook para gerar o QR Code.');
  const html = buildQrLabelsHtml(labels);
  if (Platform.OS === 'web') {
    printHtmlInWebIframe(html);
    return;
  }
  await Print.printAsync({ html });
}

export async function shareQrLabelsPdf(labels: PrintableQrLabel[]) {
  if (labels.length === 0) throw new Error('Selecione pelo menos um notebook para gerar o QR Code.');
  const html = buildQrLabelsHtml(labels);
  if (Platform.OS === 'web') {
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = labels.length === 1
      ? `qrcode-${labels[0].equipment.numero_patrimonio || labels[0].equipment.documentId}.html`
      : `qrcodes-notebooks-${labels.length}.html`;
    anchor.click();
    URL.revokeObjectURL(url);
    return;
  }

  if (!(await Sharing.isAvailableAsync())) {
    await Print.printAsync({ html });
    return;
  }

  const { uri } = await Print.printToFileAsync({ html });
  await Sharing.shareAsync(uri, {
    dialogTitle: 'Compartilhar etiquetas QR Code',
    mimeType: 'application/pdf',
    UTI: '.pdf',
  });
}

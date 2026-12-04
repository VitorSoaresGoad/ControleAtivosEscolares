import { Platform } from 'react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import type { Carrinho, CorEtiqueta, EquipamentoComId, ModeloEtiqueta } from '../types/domain';
import { buildEquipmentQrValue, buildQrSvgMarkup } from './qr';

export type LabelPrintMode = 'completa' | 'mini-qr';
export type LabelPrintSize = 'compacta' | 'padrao' | 'grande';

export interface LabelPrintOptions {
  mode?: LabelPrintMode;
  size?: LabelPrintSize;
}

export interface PrintableQrLabel {
  equipment: EquipamentoComId;
  roomName: string;
  cart?: Partial<Carrinho> | null;
}

export interface LabelPalette {
  id: CorEtiqueta;
  label: string;
  bg: string;
  accent: string;
  leaf: string;
  seal: string;
}

export const LABEL_PALETTES: Record<CorEtiqueta, LabelPalette> = {
  verde: { id: 'verde', label: 'Verde', bg: '#2D6A43', accent: '#B8F256', leaf: '#9BE13A', seal: '#D96B27' },
  amarelo: { id: 'amarelo', label: 'Amarelo', bg: '#B78103', accent: '#FFF3B0', leaf: '#FDE047', seal: '#1D68FF' },
  azul: { id: 'azul', label: 'Azul', bg: '#236B9A', accent: '#D0EEFF', leaf: '#7DD3FC', seal: '#3290D7' },
  vermelho: { id: 'vermelho', label: 'Vermelho', bg: '#C64747', accent: '#FFE4E6', leaf: '#FDA4AF', seal: '#DF7373' },
  roxo: { id: 'roxo', label: 'Roxo', bg: '#3B0086', accent: '#E9D5FF', leaf: '#B983FF', seal: '#7E22CE' },
  laranja: { id: 'laranja', label: 'Laranja', bg: '#C2410C', accent: '#FFEDD5', leaf: '#FDBA74', seal: '#1D68FF' },
  turquesa: { id: 'turquesa', label: 'Turquesa', bg: '#0F766E', accent: '#CCFBF1', leaf: '#5EEAD4', seal: '#D96B27' },
  cinza: { id: 'cinza', label: 'Cinza', bg: '#344054', accent: '#E4E7EC', leaf: '#CBD5E1', seal: '#1D68FF' },
};

export const LABEL_COLOR_LIST: LabelPalette[] = Object.values(LABEL_PALETTES);

export function resolveCartLabelConfig(cart?: Partial<Carrinho> | null, fallbackRoomName = ''): {
  model: ModeloEtiqueta;
  letter: string;
  palette: LabelPalette;
} {
  const room = (cart?.nome_sala ?? fallbackRoomName).trim();
  const lowerRoom = room.toLowerCase();

  const inferredModel: ModeloEtiqueta = cart?.modelo_etiqueta
    ?? (lowerRoom.includes('tablet') ? 'tablet' : 'notebook');

  let inferredLetter = (cart?.letra_etiqueta ?? '').trim().toUpperCase();
  if (!inferredLetter && inferredModel === 'notebook') {
    const match = room.match(/\b([A-Z])\b/i);
    inferredLetter = match?.[1]?.toUpperCase() ?? (room.charAt(0).toUpperCase() || 'A');
  }

  let inferredColor: CorEtiqueta | undefined = cart?.cor_etiqueta;
  if (!inferredColor) {
    if (inferredModel === 'tablet') inferredColor = 'roxo';
    else if (inferredLetter === 'A') inferredColor = 'verde';
    else if (inferredLetter === 'B') inferredColor = 'amarelo';
    else if (inferredLetter === 'C') inferredColor = 'azul';
    else if (inferredLetter === 'D') inferredColor = 'vermelho';
    else inferredColor = 'azul';
  }

  return {
    model: inferredModel,
    letter: inferredLetter || 'A',
    palette: LABEL_PALETTES[inferredColor] ?? LABEL_PALETTES.azul,
  };
}

export function parseEquipmentLabelParts(equipment: EquipamentoComId): {
  brand: string;
  screenBrand: string;
  number: string;
} {
  const rawName = (equipment.nome ?? '').trim();
  const match = rawName.match(/^(.*?)\s*(\d+)\s*$/);

  let prefix = match ? match[1].trim() : rawName;
  if (!prefix) prefix = 'NOTEBOOK';
  const brand = prefix.toLocaleUpperCase('pt-BR');
  const screenBrand = brand === 'NOTEBOOK' || brand === 'CHROMEBOOK' || brand.length > 11 ? '' : brand;

  let number = '';
  if (match?.[2]) {
    const asInt = Number(match[2]);
    number = Number.isFinite(asInt) ? String(asInt) : match[2];
  } else {
    const fallbackId = equipment.numero_patrimonio || equipment.imei || equipment.numero_serie || '';
    const digits = fallbackId.replace(/\D+/g, '');
    number = digits ? digits.slice(-2) : (fallbackId.trim().slice(-2) || '1');
  }

  return { brand, screenBrand, number };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function leafSprigSvg(color: string, flip = false): string {
  const transform = flip ? 'transform="scale(-1,1) translate(-34,0)"' : '';
  return `<svg viewBox="0 0 34 14" width="20" height="8" xmlns="http://www.w3.org/2000/svg"><g ${transform} fill="${color}"><path d="M2 7 Q16 7 31 7" stroke="${color}" stroke-width="1.4" fill="none"/><ellipse cx="9" cy="4" rx="3.5" ry="1.8" transform="rotate(-25 9 4)"/><ellipse cx="9" cy="10" rx="3.5" ry="1.8" transform="rotate(25 9 10)"/><ellipse cx="17" cy="3.8" rx="3.5" ry="1.8" transform="rotate(-25 17 3.8)"/><ellipse cx="17" cy="10.2" rx="3.5" ry="1.8" transform="rotate(25 17 10.2)"/><ellipse cx="25" cy="4.2" rx="3.2" ry="1.7" transform="rotate(-22 25 4.2)"/><ellipse cx="25" cy="9.8" rx="3.2" ry="1.7" transform="rotate(22 25 9.8)"/><ellipse cx="30.5" cy="7" rx="3" ry="1.6"/></g></svg>`;
}

function laptopSvg(screenText: string): string {
  const safeBrand = escapeHtml(screenText);
  return `<svg viewBox="0 0 64 46" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg">
    <rect x="9" y="3" width="46" height="31" rx="3" fill="none" stroke="#FFFFFF" stroke-width="3.2"/>
    ${safeBrand ? `<text x="32" y="21" text-anchor="middle" fill="#FFFFFF" font-size="6.8" font-weight="800" font-family="Arial, sans-serif">${safeBrand}</text>` : ''}
    <path d="M2 36 H62 L57 42 H7 Z" fill="#FFFFFF"/>
    <rect x="26" y="37.2" width="12" height="1.6" rx="0.8" fill="#344054"/>
  </svg>`;
}

function tabletSvg(): string {
  return `<svg viewBox="0 0 44 58" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg">
    <rect x="4" y="2" width="36" height="54" rx="5" fill="#FFFFFF"/>
    <rect x="8" y="7.5" width="28" height="41" rx="1.5" fill="currentColor"/>
    <circle cx="22" cy="4.8" r="1.1" fill="currentColor"/>
    <circle cx="22" cy="52.2" r="2" fill="currentColor"/>
  </svg>`;
}

function sealSvg(sealColor: string): string {
  return `<svg viewBox="0 0 44 44" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg">
    <circle cx="22" cy="22" r="20.5" fill="${sealColor}" stroke="#FFFFFF" stroke-width="1.5"/>
    <circle cx="22" cy="22" r="13.5" fill="#FFFFFF"/>
    <rect x="14.5" y="16" width="15" height="10" rx="1.3" fill="none" stroke="${sealColor}" stroke-width="1.8"/>
    <path d="M12 27.5 H32 L30.3 29.5 H13.7 Z" fill="${sealColor}"/>
    <text x="22" y="8.8" text-anchor="middle" fill="#FFFFFF" font-size="4.2" font-weight="800" font-family="Arial, sans-serif">USO ESCOLAR</text>
    <text x="22" y="39.2" text-anchor="middle" fill="#FFFFFF" font-size="4.2" font-weight="800" font-family="Arial, sans-serif">CUIDE BEM</text>
  </svg>`;
}

function renderNotebookStickerHtml(item: PrintableQrLabel, qrPixels: number): string {
  const { letter, palette } = resolveCartLabelConfig(item.cart, item.roomName);
  const { brand, screenBrand, number } = parseEquipmentLabelParts(item.equipment);
  const qrValue = buildEquipmentQrValue(item.equipment.documentId);
  const qrSvg = buildQrSvgMarkup(qrValue, qrPixels);

  return `<div class="sticker" style="background:${palette.bg};">
    <div class="inner-frame">
      <div class="left-col">
        <div class="nb-top-left">
          <div class="nb-laptop">${laptopSvg(screenBrand)}</div>
          <div class="nb-school">
            <div class="school-top">${leafSprigSvg(palette.leaf, false)}<span>Escola</span>${leafSprigSvg(palette.leaf, true)}</div>
            <div class="school-name">Irene Branco da Silva</div>
            <div class="nb-subtitle" style="color:${palette.accent};">${escapeHtml(brand)} - USO ESCOLAR</div>
          </div>
        </div>
        <div class="nb-mid-left">
          <div class="nb-letter-box">${escapeHtml(letter)}</div>
          <div class="nb-values">
            <span class="nb-pill">TER</span>
            <span class="nb-pill">CUIDAR</span>
            <span class="nb-pill">RESPEITAR</span>
          </div>
        </div>
        <div class="nb-bottom-left">
          <div class="nb-seal">${sealSvg(palette.seal)}</div>
        </div>
      </div>
      <div class="right-col">
        <div class="nb-number-box"><span>${escapeHtml(number)}</span></div>
        <div class="qr-box">${qrSvg}</div>
      </div>
    </div>
  </div>`;
}

function renderTabletStickerHtml(item: PrintableQrLabel, qrPixels: number): string {
  const { palette } = resolveCartLabelConfig(item.cart, item.roomName);
  const { number } = parseEquipmentLabelParts(item.equipment);
  const qrValue = buildEquipmentQrValue(item.equipment.documentId);
  const qrSvg = buildQrSvgMarkup(qrValue, qrPixels);
  const serial = escapeHtml(item.equipment.numero_serie?.trim() ?? '');
  const imei = escapeHtml(item.equipment.imei?.trim() ?? '');

  return `<div class="sticker" style="background:${palette.bg}; color:${palette.bg};">
    <div class="inner-frame tablet-frame">
      <div class="left-col">
        <div class="tb-top-left">
          <div class="tb-icon">${tabletSvg()}</div>
          <div class="tb-school">
            <div class="school-top">${leafSprigSvg(palette.leaf, false)}<span>Escola</span>${leafSprigSvg(palette.leaf, true)}</div>
            <div class="school-name">Irene Branco da Silva</div>
          </div>
        </div>
        <div class="tb-bars">
          <div class="tb-bar-row">
            <span class="tb-bar-label">SERIAL:</span>
            <div class="tb-bar-field">${serial}</div>
          </div>
          <div class="tb-bar-row">
            <span class="tb-bar-label">IMEI:</span>
            <div class="tb-bar-field">${imei}</div>
          </div>
        </div>
      </div>
      <div class="right-col">
        <div class="tb-number-box">
          <span class="tb-no" style="color:${palette.bg};">Nº</span>
          <span class="tb-num">${escapeHtml(number)}</span>
        </div>
        <div class="qr-box">${qrSvg}</div>
      </div>
    </div>
  </div>`;
}

function renderMiniQrHtml(item: PrintableQrLabel): string {
  const { model, letter, palette } = resolveCartLabelConfig(item.cart, item.roomName);
  const { number } = parseEquipmentLabelParts(item.equipment);
  const qrValue = buildEquipmentQrValue(item.equipment.documentId);
  const qrSvg = buildQrSvgMarkup(qrValue, 86);
  const badge = model === 'tablet' ? `TAB ${number}` : `${letter}-${number}`;
  const codeLine = item.equipment.numero_patrimonio?.trim()
    ? `Pat. ${item.equipment.numero_patrimonio}`
    : item.equipment.imei?.trim()
      ? `IMEI ${item.equipment.imei}`
      : item.equipment.numero_serie?.trim()
        ? `S/N ${item.equipment.numero_serie}`
        : '';

  return `<div class="mini-card">
    <div class="mini-badge" style="background:${palette.bg};">${escapeHtml(badge)}</div>
    <div class="mini-qr">${qrSvg}</div>
    ${codeLine ? `<div class="mini-pat">${escapeHtml(codeLine)}</div>` : ''}
  </div>`;
}

export function buildQrLabelsHtml(labels: PrintableQrLabel[], options: LabelPrintOptions = {}): string {
  const mode = options.mode ?? 'completa';
  const size = options.size ?? 'padrao';

  if (mode === 'mini-qr') {
    const miniCards = labels.map(renderMiniQrHtml).join('');
    return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>Mini QR Codes - SGEE</title>
  <style>
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    @page { size: A4 portrait; margin: 8mm; }
    body { margin: 0; padding: 4mm; font-family: Arial, Helvetica, sans-serif; background: #FFFFFF; }
    .mini-grid { display: flex; flex-wrap: wrap; gap: 14px; justify-content: center; }
    .mini-card {
      width: 106px;
      border: 1px dashed #98A2B3;
      border-radius: 10px;
      padding: 7px;
      text-align: center;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .mini-badge {
      color: #FFFFFF;
      font-size: 10px;
      font-weight: 800;
      border-radius: 5px;
      padding: 3px 5px;
      margin-bottom: 5px;
    }
    .mini-qr svg { display: block; margin: 0 auto; width: 78px; height: 78px; }
    .mini-pat { margin-top: 4px; font-size: 8.5px; color: #344054; font-weight: 700; }
  </style>
</head>
<body>
  <div class="mini-grid">${miniCards}</div>
</body>
</html>`;
  }

  // Unidades fixas em px calibradas a 96dpi garantem proporção exata no PDF Android e na Web sem nunca cortar o QR Code
  const s = size === 'compacta' ? 0.88 : size === 'grande' ? 1.13 : 1;
  const wPx = Math.round(264 * s);
  const hPx = Math.round(170 * s);
  const rightColPx = Math.round(62 * s);
  const qrBoxPx = Math.round(62 * s);
  const numH = Math.round(52 * s);

  const cards = labels
    .map(item => {
      const { model } = resolveCartLabelConfig(item.cart, item.roomName);
      return model === 'tablet'
        ? renderTabletStickerHtml(item, qrBoxPx - 8)
        : renderNotebookStickerHtml(item, qrBoxPx - 8);
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>Etiquetas Escolares - Irene Branco da Silva</title>
  <style>
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    @page { size: A4 portrait; margin: 8mm; }
    body {
      margin: 0;
      padding: 12px;
      font-family: Arial, Helvetica, sans-serif;
      background: #FFFFFF;
    }
    .sheet {
      display: flex;
      flex-wrap: wrap;
      gap: 16px;
      justify-content: center;
    }
    .sticker {
      width: ${wPx}px;
      height: ${hPx}px;
      border-radius: ${Math.round(13 * s)}px;
      padding: ${Math.round(6 * s)}px;
      color: #FFFFFF;
      break-inside: avoid;
      page-break-inside: avoid;
      overflow: hidden;
    }
    .inner-frame {
      width: 100%;
      height: 100%;
      border: 1.5px solid rgba(255, 255, 255, 0.9);
      border-radius: ${Math.round(9 * s)}px;
      padding: ${Math.round(8 * s)}px ${Math.round(9 * s)}px;
      display: flex;
      flex-direction: row;
      align-items: stretch;
      justify-content: space-between;
      gap: ${Math.round(8 * s)}px;
    }
    .tablet-frame {
      outline: 1px solid rgba(255, 255, 255, 0.72);
      outline-offset: -3px;
    }
    .left-col {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      overflow: hidden;
    }
    .right-col {
      width: ${rightColPx}px;
      flex-shrink: 0;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      align-items: center;
    }
    .nb-top-left, .tb-top-left {
      display: flex;
      align-items: center;
      gap: ${Math.round(6 * s)}px;
      min-width: 0;
    }
    .nb-laptop {
      width: ${Math.round(42 * s)}px;
      height: ${Math.round(31 * s)}px;
      flex-shrink: 0;
    }
    .tb-icon {
      width: ${Math.round(34 * s)}px;
      height: ${Math.round(45 * s)}px;
      flex-shrink: 0;
    }
    .nb-school, .tb-school {
      flex: 1;
      text-align: center;
      color: #FFFFFF;
      min-width: 0;
    }
    .school-top {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 3px;
      font-size: ${Math.round(13 * s)}px;
      font-weight: 900;
      line-height: 1.05;
    }
    .school-name {
      font-size: ${Math.round(10 * s)}px;
      font-weight: 800;
      line-height: 1.15;
      margin-top: 2px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .nb-subtitle {
      font-size: ${Math.round(7.2 * s)}px;
      font-weight: 900;
      letter-spacing: 0.2px;
      margin-top: 3px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .nb-mid-left {
      display: flex;
      align-items: center;
      gap: ${Math.round(9 * s)}px;
      min-width: 0;
    }
    .nb-bottom-left {
      display: flex;
      align-items: center;
      justify-content: center;
      padding-left: ${Math.round(36 * s)}px;
      min-width: 0;
    }
    .nb-letter-box {
      width: ${Math.round(31 * s)}px;
      height: ${Math.round(31 * s)}px;
      border: 1.5px solid #FFFFFF;
      border-radius: ${Math.round(6 * s)}px;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: ${Math.round(16 * s)}px;
      font-weight: 900;
      color: #FFFFFF;
      flex-shrink: 0;
    }
    .nb-values {
      display: flex;
      align-items: center;
      gap: ${Math.round(5 * s)}px;
      min-width: 0;
    }
    .nb-pill {
      border: 1px solid rgba(255, 255, 255, 0.92);
      border-radius: ${Math.round(4 * s)}px;
      padding: ${Math.round(3 * s)}px ${Math.round(5 * s)}px;
      font-size: ${Math.round(6.3 * s)}px;
      font-weight: 800;
      color: #FFFFFF;
      white-space: nowrap;
    }
    .nb-seal {
      width: ${Math.round(34 * s)}px;
      height: ${Math.round(34 * s)}px;
      flex-shrink: 0;
    }
    .nb-number-box {
      width: ${rightColPx}px;
      height: ${numH}px;
      padding: 0 4px;
      background: #FFFFFF;
      border-radius: ${Math.round(8 * s)}px;
      display: flex;
      align-items: center;
      justify-content: center;
      color: #1F2937;
      font-size: ${Math.round(24 * s)}px;
      font-weight: 900;
      line-height: 1;
    }
    .tb-number-box {
      width: ${rightColPx}px;
      height: ${numH}px;
      background: #FFFFFF;
      border-radius: ${Math.round(8 * s)}px;
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .tb-no {
      position: absolute;
      top: 3px;
      left: 5px;
      font-size: ${Math.round(8.5 * s)}px;
      font-weight: 900;
    }
    .tb-num {
      color: #101828;
      font-size: ${Math.round(20 * s)}px;
      font-weight: 900;
      margin-top: 6px;
    }
    .qr-box {
      width: ${qrBoxPx}px;
      height: ${qrBoxPx}px;
      background: #FFFFFF;
      border-radius: ${Math.round(7 * s)}px;
      padding: 3px;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .qr-box svg {
      width: 100%;
      height: 100%;
      display: block;
    }
    .tb-bars {
      display: flex;
      flex-direction: column;
      gap: ${Math.round(5 * s)}px;
      min-width: 0;
    }
    .tb-bar-row {
      display: flex;
      align-items: center;
      gap: 5px;
    }
    .tb-bar-label {
      color: #FFFFFF;
      font-size: ${Math.round(8.5 * s)}px;
      font-weight: 900;
      width: ${Math.round(38 * s)}px;
      flex-shrink: 0;
    }
    .tb-bar-field {
      flex: 1;
      height: ${Math.round(22 * s)}px;
      background: #FFFFFF;
      border-radius: ${Math.round(5 * s)}px;
      padding: 0 6px;
      display: flex;
      align-items: center;
      color: #101828;
      font-size: ${Math.round(8.5 * s)}px;
      font-weight: 800;
      overflow: hidden;
      white-space: nowrap;
    }
  </style>
</head>
<body>
  <div class="sheet">${cards}</div>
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

export async function printQrLabels(labels: PrintableQrLabel[], options?: LabelPrintOptions) {
  if (labels.length === 0) throw new Error('Selecione pelo menos um equipamento para gerar a etiqueta.');
  const html = buildQrLabelsHtml(labels, options);
  if (Platform.OS === 'web') {
    printHtmlInWebIframe(html);
    return;
  }
  await Print.printAsync({ html });
}

export async function shareQrLabelsPdf(labels: PrintableQrLabel[], options?: LabelPrintOptions) {
  if (labels.length === 0) throw new Error('Selecione pelo menos um equipamento para gerar a etiqueta.');
  const html = buildQrLabelsHtml(labels, options);
  if (Platform.OS === 'web') {
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = labels.length === 1
      ? `etiqueta-${labels[0].equipment.numero_patrimonio || labels[0].equipment.documentId}.html`
      : `etiquetas-escola-${labels.length}.html`;
    anchor.click();
    URL.revokeObjectURL(url);
    return;
  }

  if (!(await Sharing.isAvailableAsync())) {
    await Print.printAsync({ html });
    return;
  }

  // Define página A4 retrato explícita (595 x 842 pt) no gerador de PDF nativo
  const { uri } = await Print.printToFileAsync({ html, width: 595, height: 842 });
  await Sharing.shareAsync(uri, {
    dialogTitle: 'Compartilhar etiquetas escolares',
    mimeType: 'application/pdf',
    UTI: '.pdf',
  });
}

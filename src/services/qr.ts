import QRCode from 'qrcode';

const SCHEME_PREFIX = 'sgee://equipamento/';

export function buildEquipmentQrValue(equipmentId: string): string {
  return `${SCHEME_PREFIX}${equipmentId.trim()}`;
}

export interface ParsedEquipmentQr {
  equipmentId?: string;
  rawQuery?: string;
}

export function parseEquipmentQrValue(rawValue: string): ParsedEquipmentQr {
  const trimmed = rawValue.trim();
  if (!trimmed) return {};

  const schemeMatch = trimmed.match(/^sgee:\/\/(?:equipamentos?|equipment)\/([A-Za-z0-9_-]+)(?:[/?#].*)?$/i);
  if (schemeMatch?.[1]) {
    return { equipmentId: schemeMatch[1] };
  }

  const pathMatch = trimmed.match(/\/equipamentos?\/([A-Za-z0-9_-]+)(?:[/?#].*)?$/i);
  if (pathMatch?.[1]) {
    return { equipmentId: pathMatch[1] };
  }

  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as { id_equipamento?: unknown; equipmentId?: unknown; id?: unknown };
      const id = parsed.id_equipamento ?? parsed.equipmentId ?? parsed.id;
      if (typeof id === 'string' && id.trim()) {
        return { equipmentId: id.trim() };
      }
    } catch {
      // Fallback to raw query below
    }
  }

  return { rawQuery: trimmed };
}

export interface QrMatrixData {
  size: number;
  path: string;
}

export function createQrMatrix(value: string, margin = 2): QrMatrixData {
  const qr = QRCode.create(value, { errorCorrectionLevel: 'M' });
  const moduleCount = qr.modules.size;
  const data = qr.modules.data;
  const parts: string[] = [];

  for (let row = 0; row < moduleCount; row += 1) {
    for (let col = 0; col < moduleCount; col += 1) {
      if (data[row * moduleCount + col]) {
        parts.push(`M${col + margin},${row + margin}h1v1h-1z`);
      }
    }
  }

  return {
    size: moduleCount + margin * 2,
    path: parts.join(''),
  };
}

export function buildQrSvgMarkup(value: string, pixelSize = 180): string {
  const { size, path } = createQrMatrix(value);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${pixelSize}" height="${pixelSize}" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="#FFFFFF"/><path d="${path}" fill="#101828"/></svg>`;
}

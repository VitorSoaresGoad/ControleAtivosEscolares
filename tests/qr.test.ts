import { describe, expect, it } from '@jest/globals';
import {
  buildEquipmentQrValue,
  buildQrSvgMarkup,
  createQrMatrix,
  parseEquipmentQrValue,
} from '../src/services/qr';

describe('Serviço de QR Code (qr.ts)', () => {
  describe('buildEquipmentQrValue', () => {
    it('gera URI oficial sgee://equipamento/<id> removendo espaços extras', () => {
      expect(buildEquipmentQrValue('  nb_positivo-21  ')).toBe('sgee://equipamento/nb_positivo-21');
    });
  });

  describe('parseEquipmentQrValue', () => {
    it('retorna objeto vazio quando a leitura está em branco', () => {
      expect(parseEquipmentQrValue('')).toEqual({});
      expect(parseEquipmentQrValue('   ')).toEqual({});
    });

    it('reconhece o esquema oficial sgee://equipamento/<id> e variações plural/inglês', () => {
      expect(parseEquipmentQrValue('sgee://equipamento/nb-21')).toEqual({ equipmentId: 'nb-21' });
      expect(parseEquipmentQrValue('SGEE://EQUIPAMENTOS/tab_08?origem=etiqueta')).toEqual({ equipmentId: 'tab_08' });
      expect(parseEquipmentQrValue('sgee://equipment/chr-03#salaA')).toEqual({ equipmentId: 'chr-03' });
    });

    it('extrai o ID quando o QR contém uma URL Web com caminho /equipamento/<id>', () => {
      expect(
        parseEquipmentQrValue('https://gestao-equipamentos-fatec.firebaseapp.com/equipamento/pos-42?ref=qr'),
      ).toEqual({ equipmentId: 'pos-42' });
    });

    it('suporta payloads legados em JSON com id_equipamento, equipmentId ou id', () => {
      expect(parseEquipmentQrValue('{"id_equipamento":"eq-101"}')).toEqual({ equipmentId: 'eq-101' });
      expect(parseEquipmentQrValue('{"equipmentId":"eq-102"}')).toEqual({ equipmentId: 'eq-102' });
      expect(parseEquipmentQrValue('{"id":"eq-103"}')).toEqual({ equipmentId: 'eq-103' });
    });

    it('faz fallback seguro para rawQuery em JSON inválido ou código externo (ex.: número de série ou Pix)', () => {
      expect(parseEquipmentQrValue('{json-quebrado')).toEqual({ rawQuery: '{json-quebrado' });
      expect(parseEquipmentQrValue('  BRCND84512XY  ')).toEqual({ rawQuery: 'BRCND84512XY' });
    });
  });

  describe('createQrMatrix e buildQrSvgMarkup', () => {
    it('gera matriz QR válida e SVG vetorial nítido para impressão A4', () => {
      const value = buildEquipmentQrValue('nb-21');
      const matrix = createQrMatrix(value, 2);

      expect(matrix.size).toBeGreaterThan(20);
      expect(matrix.path.startsWith('M')).toBe(true);

      const svg = buildQrSvgMarkup(value, 240);
      expect(svg).toContain('width="240"');
      expect(svg).toContain('height="240"');
      expect(svg).toContain(`viewBox="0 0 ${matrix.size} ${matrix.size}"`);
      expect(svg).toContain('<path d="M');
    });
  });
});

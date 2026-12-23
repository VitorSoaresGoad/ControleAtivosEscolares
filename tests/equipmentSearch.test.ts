import { describe, expect, it } from '@jest/globals';
import {
  filterEquipmentByQuery,
  formatEquipmentCodes,
  type SearchableEquipment,
} from '../src/services/equipmentSearch';

const MOCK_CART_ITEMS: SearchableEquipment[] = [
  {
    nome: 'Positivo 04',
    numero_patrimonio: '452190',
    numero_serie: 'SN-992100',
    aluno_atual: '',
  },
  {
    nome: 'Positivo 21',
    numero_patrimonio: '883010',
    numero_serie: 'SN-770015',
    aluno_atual: 'João Victor',
    nome_professor_atual: 'Prof.ª Márcia',
  },
  {
    nome: 'Chromebook 05',
    numero_patrimonio: '',
    numero_serie: '5CD-241-X99',
    aluno_atual: '',
  },
  {
    nome: 'Tablet 12',
    numero_patrimonio: '',
    numero_serie: 'R52T90ABC',
    imei: '356938-035643809',
    aluno_atual: 'Ana Júlia',
  },
];

describe('Busca inteligente de equipamentos (equipmentSearch.ts)', () => {
  it('retorna toda a lista quando a pesquisa está vazia', () => {
    expect(filterEquipmentByQuery(MOCK_CART_ITEMS, '   ')).toHaveLength(4);
  });

  it('pesquisa curta (1 a 3 dígitos, ex.: "21") traz apenas o equipamento #21 sem misturar patrimônios que contenham "21"', () => {
    const results = filterEquipmentByQuery(MOCK_CART_ITEMS, '21');
    expect(results.map(item => item.nome)).toEqual(['Positivo 21']);
  });

  it('reconhece números curtos com ou sem zero à esquerda (ex.: "5" encontra "Chromebook 05")', () => {
    const results = filterEquipmentByQuery(MOCK_CART_ITEMS, '5');
    expect(results.map(item => item.nome)).toEqual(['Chromebook 05']);
  });

  it('localiza máquinas sem etiqueta de patrimônio pelo Número de Série ignorando traços', () => {
    const results = filterEquipmentByQuery(MOCK_CART_ITEMS, '5cd241x99');
    expect(results.map(item => item.nome)).toEqual(['Chromebook 05']);
  });

  it('localiza Tablets pelo IMEI completo ou parcial mesmo sem pontuação', () => {
    const results = filterEquipmentByQuery(MOCK_CART_ITEMS, '356938035643809');
    expect(results.map(item => item.nome)).toEqual(['Tablet 12']);
  });

  it('localiza pelo patrimônio completo (4+ dígitos) e por nome de aluno/professor ignorando acentos', () => {
    expect(filterEquipmentByQuery(MOCK_CART_ITEMS, '452190').map(i => i.nome)).toEqual(['Positivo 04']);
    expect(filterEquipmentByQuery(MOCK_CART_ITEMS, 'joao victor').map(i => i.nome)).toEqual(['Positivo 21']);
    expect(filterEquipmentByQuery(MOCK_CART_ITEMS, 'marcia').map(i => i.nome)).toEqual(['Positivo 21']);
  });

  it('formata códigos visíveis priorizando IMEI, Patrimônio e Série ou fallback limpo', () => {
    expect(formatEquipmentCodes(MOCK_CART_ITEMS[3])).toBe('IMEI: 356938-035643809  ·  Série: R52T90ABC');
    expect(formatEquipmentCodes(MOCK_CART_ITEMS[0])).toBe('Patrimônio: 452190  ·  Série: SN-992100');
    expect(formatEquipmentCodes({})).toBe('Sem série / patrimônio informado');
  });
});

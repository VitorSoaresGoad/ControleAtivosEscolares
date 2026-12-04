import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { QrCodeSvg } from './QrCodeSvg';
import { buildEquipmentQrValue } from '../services/qr';
import {
  parseEquipmentLabelParts,
  resolveCartLabelConfig,
  type LabelPrintMode,
  type PrintableQrLabel,
} from '../services/qrPrint';

export function EquipmentLabelPreview({
  item,
  mode = 'completa',
}: {
  item: PrintableQrLabel;
  mode?: LabelPrintMode;
}) {
  const { model, letter, palette } = resolveCartLabelConfig(item.cart, item.roomName);
  const { brand, number } = parseEquipmentLabelParts(item.equipment);
  const qrValue = buildEquipmentQrValue(item.equipment.documentId);

  if (mode === 'mini-qr') {
    const miniCode = item.equipment.numero_patrimonio?.trim()
      ? `Pat. ${item.equipment.numero_patrimonio}`
      : item.equipment.imei?.trim()
        ? `IMEI ${item.equipment.imei}`
        : item.equipment.numero_serie?.trim()
          ? `S/N ${item.equipment.numero_serie}`
          : '';
    return (
      <View style={styles.miniCard}>
        <View style={[styles.miniBadge, { backgroundColor: palette.bg }]}>
          <Text style={styles.miniBadgeText}>{model === 'tablet' ? `TAB ${number}` : `${letter}-${number}`}</Text>
        </View>
        <QrCodeSvg value={qrValue} size={96} />
        {miniCode ? <Text style={styles.miniPat} numberOfLines={1}>{miniCode}</Text> : null}
      </View>
    );
  }

  if (model === 'tablet') {
    return (
      <View style={[styles.sticker, { backgroundColor: palette.bg }]}>
        <View style={styles.innerFrame}>
          <View style={styles.leftCol}>
            <View style={styles.topLeft}>
              <Ionicons name="tablet-portrait-outline" size={34} color="#FFFFFF" />
              <View style={styles.schoolBlock}>
                <Text style={styles.schoolTop}>
                  <Text style={{ color: palette.leaf }}>🌿 </Text>
                  Escola
                  <Text style={{ color: palette.leaf }}> 🌿</Text>
                </Text>
                <Text style={styles.schoolName} numberOfLines={1}>
                  Irene Branco da Silva
                </Text>
              </View>
            </View>
            <View style={styles.tabletBars}>
              <View style={styles.tabletBarRow}>
                <Text style={styles.tabletBarLabel}>SERIAL:</Text>
                <View style={styles.tabletBarField}>
                  <Text style={styles.tabletBarValue} numberOfLines={1}>
                    {item.equipment.numero_serie ?? ''}
                  </Text>
                </View>
              </View>
              <View style={styles.tabletBarRow}>
                <Text style={styles.tabletBarLabel}>IMEI:</Text>
                <View style={styles.tabletBarField}>
                  <Text style={styles.tabletBarValue} numberOfLines={1}>
                    {item.equipment.imei ?? ''}
                  </Text>
                </View>
              </View>
            </View>
          </View>

          <View style={styles.rightCol}>
            <View style={styles.tabletNumBox}>
              <Text style={[styles.tabletNo, { color: palette.bg }]}>Nº</Text>
              <Text style={styles.tabletNum}>{number}</Text>
            </View>
            <View style={styles.qrWrap}>
              <QrCodeSvg value={qrValue} size={58} />
            </View>
          </View>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.sticker, { backgroundColor: palette.bg }]}>
      <View style={styles.innerFrame}>
        <View style={styles.leftCol}>
          <View style={styles.topLeft}>
            <Ionicons name="laptop-outline" size={34} color="#FFFFFF" />
            <View style={styles.schoolBlock}>
              <Text style={styles.schoolTop}>
                <Text style={{ color: palette.leaf }}>🌿 </Text>
                Escola
                <Text style={{ color: palette.leaf }}> 🌿</Text>
              </Text>
              <Text style={styles.schoolName} numberOfLines={1}>
                Irene Branco da Silva
              </Text>
              <Text style={[styles.nbSubtitle, { color: palette.accent }]} numberOfLines={1}>
                {brand} - USO ESCOLAR
              </Text>
            </View>
          </View>

          <View style={styles.nbMidLeft}>
            <View style={styles.letterBox}>
              <Text style={styles.letterText}>{letter}</Text>
            </View>
            <View style={styles.valuesRow}>
              <View style={styles.valuePill}><Text style={styles.valuePillText}>TER</Text></View>
              <View style={styles.valuePill}><Text style={styles.valuePillText}>CUIDAR</Text></View>
              <View style={styles.valuePill}><Text style={styles.valuePillText}>RESPEITAR</Text></View>
            </View>
          </View>

          <View style={styles.nbBottomLeft}>
            <View style={[styles.sealCircle, { backgroundColor: palette.seal }]}>
              <Ionicons name="laptop-outline" size={14} color="#FFFFFF" />
            </View>
          </View>
        </View>

        <View style={styles.rightCol}>
          <View style={styles.nbNumBox}>
            <Text style={styles.nbNumText}>{number}</Text>
          </View>
          <View style={styles.qrWrap}>
            <QrCodeSvg value={qrValue} size={58} />
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sticker: {
    width: '100%',
    maxWidth: 320,
    alignSelf: 'center',
    borderRadius: 14,
    padding: 6,
  },
  innerFrame: {
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.88)',
    borderRadius: 10,
    padding: 9,
    flexDirection: 'row',
    alignItems: 'stretch',
    justifyContent: 'space-between',
    gap: 8,
  },
  leftCol: {
    flex: 1,
    justifyContent: 'space-between',
    gap: 7,
  },
  rightCol: {
    width: 64,
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  topLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  schoolBlock: {
    flex: 1,
    alignItems: 'center',
  },
  schoolTop: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '900',
  },
  schoolName: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
    marginTop: 1,
  },
  nbSubtitle: {
    fontSize: 8,
    fontWeight: '900',
    marginTop: 2,
    letterSpacing: 0.2,
  },
  nbMidLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  nbBottomLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingLeft: 32,
  },
  letterBox: {
    width: 31,
    height: 31,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  letterText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '900',
  },
  valuesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  valuePill: {
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.9)',
    borderRadius: 4,
    paddingHorizontal: 5,
    paddingVertical: 3,
  },
  valuePillText: {
    color: '#FFFFFF',
    fontSize: 7,
    fontWeight: '800',
  },
  sealCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  nbNumBox: {
    width: 64,
    height: 50,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  nbNumText: {
    color: '#1F2937',
    fontSize: 23,
    fontWeight: '900',
  },
  tabletNumBox: {
    width: 64,
    height: 50,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  tabletNo: {
    position: 'absolute',
    top: 3,
    left: 5,
    fontSize: 8.5,
    fontWeight: '900',
  },
  tabletNum: {
    color: '#101828',
    fontSize: 19,
    fontWeight: '900',
    marginTop: 5,
  },
  qrWrap: {
    width: 64,
    height: 64,
    backgroundColor: '#FFFFFF',
    padding: 3,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabletBars: {
    gap: 5,
  },
  tabletBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  tabletBarLabel: {
    color: '#FFFFFF',
    fontSize: 8.5,
    fontWeight: '900',
    width: 38,
  },
  tabletBarField: {
    flex: 1,
    height: 22,
    backgroundColor: '#FFFFFF',
    borderRadius: 5,
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  tabletBarValue: {
    color: '#101828',
    fontSize: 9,
    fontWeight: '800',
  },
  miniCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D0D5DD',
    borderRadius: 12,
    padding: 10,
    alignItems: 'center',
    gap: 6,
    width: 140,
  },
  miniBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  miniBadgeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '900',
  },
  miniPat: {
    color: '#475467',
    fontSize: 10,
    fontWeight: '700',
  },
});

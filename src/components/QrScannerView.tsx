import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Ionicons } from '@expo/vector-icons';
import { Button } from './UI';
import { colors } from '../theme';

export interface QrScannerViewProps {
  paused: boolean;
  onScanned: (data: string) => void;
}

export function QrScannerView({ paused, onScanned }: QrScannerViewProps) {
  const [permission, requestPermission] = useCameraPermissions();

  if (!permission) {
    return (
      <View style={styles.stateBox}>
        <ActivityIndicator color={colors.blue} />
        <Text style={styles.stateText}>Verificando permissão da câmera…</Text>
      </View>
    );
  }

  if (!permission.granted) {
    return (
      <View style={styles.stateBox}>
        <Ionicons name="camera-outline" size={34} color={colors.blue} />
        <Text style={styles.stateTitle}>Acesso à câmera necessário</Text>
        <Text style={styles.stateText}>
          Libere a câmera para ler o QR Code dos notebooks e agilizar empréstimos e devoluções.
        </Text>
        <Button title="Permitir câmera" icon="camera-outline" onPress={() => void requestPermission()} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={paused ? undefined : ({ data }) => onScanned(data)}
      />
      <View style={styles.overlay} pointerEvents="none">
        <View style={styles.frame} />
        <Text style={styles.hint}>{paused ? 'Leitura pausada' : 'Aponte a câmera para o QR Code'}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    height: 255,
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: '#101828',
    position: 'relative',
  },
  overlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    backgroundColor: 'rgba(16, 24, 40, 0.18)',
  },
  frame: {
    width: 164,
    height: 164,
    borderRadius: 18,
    borderWidth: 3,
    borderColor: '#FFFFFF',
  },
  hint: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
    backgroundColor: 'rgba(16, 24, 40, 0.68)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 99,
  },
  stateBox: {
    minHeight: 220,
    borderRadius: 18,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 20,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  stateTitle: {
    color: colors.ink,
    fontSize: 15,
    fontWeight: '800',
    textAlign: 'center',
  },
  stateText: {
    color: colors.muted,
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 18,
  },
});

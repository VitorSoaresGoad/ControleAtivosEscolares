import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import jsQR from 'jsqr';
import { colors } from '../theme';
import type { QrScannerViewProps } from './QrScannerView';

export function QrScannerView({ paused, onScanned }: QrScannerViewProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pausedRef = useRef(paused);
  const onScannedRef = useRef(onScanned);
  const [cameraError, setCameraError] = useState('');
  const [cameraReady, setCameraReady] = useState(false);

  useEffect(() => {
    pausedRef.current = paused;
    onScannedRef.current = onScanned;
  }, [paused, onScanned]);

  useEffect(() => {
    let cancelled = false;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setInterval> | undefined;

    async function startCamera() {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setCameraError('Este navegador não disponibilizou acesso à câmera. Use o envio de imagem ou código manual abaixo.');
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach(track => track.stop());
          return;
        }
        const video = videoRef.current;
        if (video) {
          video.setAttribute('playsinline', 'true');
          video.setAttribute('webkit-playsinline', 'true');
          video.srcObject = stream;
          await video.play().catch(() => undefined);
          setCameraReady(true);
          setCameraError('');
        }

        timer = setInterval(() => {
          if (pausedRef.current) return;
          const currentVideo = videoRef.current;
          if (!currentVideo || currentVideo.readyState < 2 || !currentVideo.videoWidth || !currentVideo.videoHeight) {
            return;
          }
          if (!canvasRef.current) {
            canvasRef.current = document.createElement('canvas');
          }
          const canvas = canvasRef.current;
          const scale = Math.min(1, 720 / currentVideo.videoWidth);
          const targetW = Math.max(1, Math.round(currentVideo.videoWidth * scale));
          const targetH = Math.max(1, Math.round(currentVideo.videoHeight * scale));
          canvas.width = targetW;
          canvas.height = targetH;
          const context = canvas.getContext('2d', { willReadFrequently: true });
          if (!context) return;
          context.drawImage(currentVideo, 0, 0, targetW, targetH);
          const imageData = context.getImageData(0, 0, targetW, targetH);
          const code = jsQR(imageData.data, imageData.width, imageData.height, { inversionAttempts: 'dontInvert' });
          if (code?.data) {
            onScannedRef.current(code.data);
          }
        }, 200);
      } catch {
        if (!cancelled) {
          setCameraError('Nenhuma câmera ativa encontrada ou permissão negada. Você pode enviar uma imagem de QR Code ou digitar o código abaixo.');
        }
      }
    }

    void startCamera();

    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
      stream?.getTracks().forEach(track => track.stop());
    };
  }, []);

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const context = canvas.getContext('2d');
        if (!context) return;
        context.drawImage(img, 0, 0);
        const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(imageData.data, imageData.width, imageData.height);
        if (code?.data) {
          onScannedRef.current(code.data);
        } else {
          setCameraError('Não foi possível identificar um QR Code nesta imagem.');
        }
      };
      img.src = String(reader.result ?? '');
    };
    reader.readAsDataURL(file);
  }

  return (
    <View style={styles.wrap}>
      {cameraError ? (
        <View style={styles.fallbackBox}>
          <Ionicons name="camera-outline" size={30} color={colors.muted} />
          <Text style={styles.fallbackText}>{cameraError}</Text>
        </View>
      ) : (
        <View style={styles.videoBox}>
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
          />
          <View style={styles.overlay} pointerEvents="none">
            <View style={styles.frame} />
            <Text style={styles.hint}>
              {paused ? 'Leitura pausada' : cameraReady ? 'Aponte para o QR Code' : 'Iniciando câmera…'}
            </Text>
          </View>
        </View>
      )}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={handleFileChange}
      />
      <Pressable onPress={() => fileInputRef.current?.click()} style={styles.imageButton} accessibilityRole="button">
        <Ionicons name="image-outline" size={16} color={colors.blue} />
        <Text style={styles.imageButtonText}>Ler QR Code de uma imagem</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  videoBox: {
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
  fallbackBox: {
    minHeight: 150,
    borderRadius: 16,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 18,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  fallbackText: {
    color: colors.muted,
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 18,
  },
  imageButton: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.blueSoft,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  imageButtonText: {
    color: colors.blue,
    fontSize: 12,
    fontWeight: '700',
  },
});

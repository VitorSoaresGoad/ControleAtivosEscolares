import React, { useMemo } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { createQrMatrix } from '../services/qr';

export function QrCodeSvg({
  value,
  size = 180,
  style,
}: {
  value: string;
  size?: number;
  style?: ViewStyle;
}) {
  const matrix = useMemo(() => createQrMatrix(value), [value]);

  return (
    <View style={[styles.wrap, { width: size, height: size }, style]}>
      <Svg width={size} height={size} viewBox={`0 0 ${matrix.size} ${matrix.size}`}>
        <Rect x={0} y={0} width={matrix.size} height={matrix.size} fill="#FFFFFF" />
        <Path d={matrix.path} fill="#101828" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    overflow: 'hidden',
  },
});

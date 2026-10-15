import { Platform } from 'react-native';
import Svg, { TSpan, Text as SvgText } from 'react-native-svg';
import {
  KeaijiStaticFontText,
  isStaticFontTextAvailable,
} from 'keaiji-variable-font';

import { getCachedDiyFontUri } from '@/features/diy/font/repository';
import {
  getDiyRenderedFontWeight,
  isRemoteDiyVariableFont,
} from '@/features/diy/font/variation';
import type { DiyFontWeight } from '@/features/diy/document/types';
import { createDiyTextLayout } from '@/features/diy/document/text-layout';

type DiyVariableFontTextProps = {
  text: string;
  fontFamily?: string;
  fontWeight: DiyFontWeight;
  fontSize: number;
  color: string;
  align: 'left' | 'center' | 'right';
  width: number;
  height: number;
  onContentWidthChange?: (width: number) => void;
};

function getTextAnchor(align: DiyVariableFontTextProps['align']) {
  if (align === 'left') return 'start' as const;
  if (align === 'right') return 'end' as const;
  return 'middle' as const;
}

/**
 * 远程思源字体的各字重已注册为独立静态文件，使用实际注册字重绘制。
 * iOS 原生字体可用时使用缓存文件；否则保留 SVG 多行与对齐回退。
 */
export function DiyVariableFontText({
  text,
  fontFamily,
  fontWeight,
  fontSize,
  color,
  align,
  width,
  height,
  onContentWidthChange,
}: DiyVariableFontTextProps) {
  if (!isRemoteDiyVariableFont(fontFamily)) {
    return null;
  }

  const lines = createDiyTextLayout({ text, fontSize, maxWidth: width }).lines;
  const lineHeight = fontSize * 1.2;
  const firstBaseline = height / 2 - ((lines.length - 1) * lineHeight) / 2 + fontSize * 0.35;
  const x = align === 'left' ? 0 : align === 'right' ? width : width / 2;
  const resolvedWeight = getDiyRenderedFontWeight(fontFamily, fontWeight);
  const fontUri = getCachedDiyFontUri(fontFamily);

  if (Platform.OS === 'ios' && fontUri && isStaticFontTextAvailable()) {
    return (
      <KeaijiStaticFontText
        text={text}
        fontUri={fontUri}
        fontSize={fontSize}
        color={color}
        alignment={align}
        onContentWidthChange={(event) => onContentWidthChange?.(event.nativeEvent.width)}
        style={{ width, height }}
      />
    );
  }

  return (
    <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ overflow: 'hidden' }}>
      <SvgText
        x={x}
        y={firstBaseline}
        fill={color}
        fontFamily={fontFamily}
        fontSize={fontSize}
        fontWeight={resolvedWeight}
        textAnchor={getTextAnchor(align)}>
        {lines.map((line, index) => (
          <TSpan key={`${index}:${line}`} x={x} dy={index === 0 ? 0 : lineHeight}>
            {line}
          </TSpan>
        ))}
      </SvgText>
    </Svg>
  );
}

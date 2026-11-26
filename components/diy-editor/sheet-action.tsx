import { Pressable } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { DiyFineEditorConfirmIcon } from '@/components/diy-editor/diy-editor-icons';
import { useDesignScale } from '@/hooks/use-design-scale';

export function SheetAction({ label, onPress, confirm = false }: { label: string; onPress: () => void; confirm?: boolean }) {
  const { scaleSize } = useDesignScale();
  return (
    <Pressable accessibilityRole='button' accessibilityLabel={label} hitSlop={10} onPress={onPress}
      style={{ width: scaleSize(42), height: scaleSize(42), alignItems: 'center', justifyContent: 'center' }}>
      {confirm ? <DiyFineEditorConfirmIcon size={scaleSize(30)} color='#222222' /> : (
        <Svg width={scaleSize(30)} height={scaleSize(30)} viewBox='0 0 16 16' fill='none'>
          <Path d='M4 4L12 12M12 4L4 12' stroke='#111111' strokeWidth={1.8} strokeLinecap='round' />
        </Svg>
      )}
    </Pressable>
  );
}

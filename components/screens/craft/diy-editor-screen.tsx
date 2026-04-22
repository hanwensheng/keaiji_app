import { Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';

import { useDiyEditor } from '@/features/diy-editor/use-diy-editor';

import { DualLayerDiyEditorScreen } from './dual-layer-diy-editor-screen';
import { SingleLayerDiyEditorScreen } from './single-layer-diy-editor-screen';

function getSingleParam(value?: string | string[]) {
  if (Array.isArray(value)) {
    return value[0];
  }

  return value;
}

export function DiyEditorScreen() {
  const params = useLocalSearchParams<{
    draftId?: string | string[];
    model?: string | string[];
    brand?: string | string[];
  }>();
  const routeDraftId = getSingleParam(params.draftId) || undefined;
  const { draft, isLoading } = useDiyEditor({
    draftId: routeDraftId,
    modelName: getSingleParam(params.model)?.trim() || undefined,
    brandName: getSingleParam(params.brand)?.trim() || undefined,
  });

  if (isLoading || !draft) {
    return (
      <View style={{ flex: 1, backgroundColor: '#F7F7F7', alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: '#222222', fontSize: 14 }}>正在加载 DIY 编辑器...</Text>
      </View>
    );
  }

  return draft.product.craftMode === 'dual' ? <DualLayerDiyEditorScreen /> : <SingleLayerDiyEditorScreen />;
}

import { Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';

import { useDiyEditor } from '@/features/diy/editor/use-diy-editor';
import { pickFirstParam } from '@/utils/route-params';

import { DualLayerDiyEditorScreen } from './dual-layer-diy-editor-screen';
import { SingleLayerDiyEditorScreen } from './single-layer-diy-editor-screen';

export function DiyEditorScreen() {
  const params = useLocalSearchParams<{
    draftId?: string | string[];
    model?: string | string[];
    brand?: string | string[];
  }>();
  const routeDraftId = pickFirstParam(params.draftId) || undefined;
  const { draft, isLoading } = useDiyEditor({
    draftId: routeDraftId,
    modelName: pickFirstParam(params.model)?.trim() || undefined,
    brandName: pickFirstParam(params.brand)?.trim() || undefined,
  });

  if (isLoading || !draft) {
    return (
      <View style={{ flex: 1, backgroundColor: '#F2F2F2', alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: '#222222', fontSize: 14 }}>正在加载 DIY 编辑器...</Text>
      </View>
    );
  }

  return draft.product.craftMode === 'dual' ? <DualLayerDiyEditorScreen /> : <SingleLayerDiyEditorScreen />;
}

import { useCallback, useSyncExternalStore } from 'react';
import { getAccessToken } from '@/api';
import { useRequireLogin } from '@/hooks/use-require-login';
import { getDiyDraftSessionVersion, subscribeToDiyDraftSession, isDiyDraftSessionReady, prepareGuestDiyLogin } from '@/features/diy/draft';
import { Text, View, Pressable } from 'react-native';
import { useLocalSearchParams, useRouter, useFocusEffect } from 'expo-router';

import { useDiyEditor } from '@/features/diy/editor/use-diy-editor';
import { pickFirstParam } from '@/utils/route-params';

import { DualLayerDiyEditorScreen } from './dual-layer-diy-editor-screen';
import { SingleLayerDiyEditorScreen } from './single-layer-diy-editor-screen';

export function DiyEditorScreen() {
  const version = useSyncExternalStore(subscribeToDiyDraftSession, getDiyDraftSessionVersion);
  const params = useLocalSearchParams<{ draftId?: string | string[] }>();
  const requireLogin = useRequireLogin();
  const id = pickFirstParam(params.draftId);
  const loggedIn = Boolean(getAccessToken());
  const sessionReady = isDiyDraftSessionReady();
  useFocusEffect(useCallback(() => {
    if (loggedIn || !sessionReady) return;
    prepareGuestDiyLogin(id);
    requireLogin(id ? '/diy-editor?draftId=' + encodeURIComponent(id) : '/home');
  }, [id, loggedIn, requireLogin, sessionReady]));
  return loggedIn && sessionReady ? <AuthenticatedDiyEditorScreen key={version} /> : null;
}

function AuthenticatedDiyEditorScreen() {
  const router = useRouter();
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
        <Text style={{ color: '#222222', fontSize: 14 }}>
          {isLoading ? '正在加载 DIY 编辑器...' : '当前账号没有此草稿，请返回首页'}
        </Text>
        {!isLoading && <Pressable onPress={() => router.replace('/home')} style={{ padding: 20 }}><Text>返回首页</Text></Pressable>}
      </View>
    );
  }

  return draft.product.craftMode === 'dual' ? <DualLayerDiyEditorScreen /> : <SingleLayerDiyEditorScreen />;
}

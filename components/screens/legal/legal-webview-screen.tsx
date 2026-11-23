import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';

import { MinePageShell } from '@/components/mine';
import { useDesignScale } from '@/hooks/use-design-scale';

export function LegalWebViewScreen() {
  const params = useLocalSearchParams<{ title?: string | string[]; url?: string | string[] }>();
  const title = Array.isArray(params.title) ? params.title[0] : params.title;
  const url = Array.isArray(params.url) ? params.url[0] : params.url;

  return <LegalWebView title={title} url={url} />;
}

export function LegalWebView({ title, url }: { title?: string; url?: string }) {
  const router = useRouter();
  const { scaleSize } = useDesignScale();
  const normalizedUrl = url?.trim();
  const normalizedTitle = title?.trim() || '协议详情';
  const [loadError, setLoadError] = useState<string | null>(null);

  return (
    <MinePageShell
      title={normalizedTitle}
      onBack={() => router.back()}
      scrollable={false}
      bodyPaddingTop={0}
      bodyPaddingHorizontal={0}>
      {normalizedUrl ? (
        <View style={{ flex: 1, backgroundColor: '#FFFFFF' }}>
          <WebView
            source={{ uri: normalizedUrl }}
            originWhitelist={['*']}
            javaScriptEnabled
            domStorageEnabled
            mixedContentMode="always"
            setSupportMultipleWindows={false}
            startInLoadingState
            onLoadStart={() => {
              setLoadError(null);
            }}
            onError={(event) => {
              setLoadError(event.nativeEvent.description || '协议页面加载失败');
            }}
            onHttpError={(event) => {
              setLoadError(`协议页面加载失败（HTTP ${event.nativeEvent.statusCode}）`);
            }}
            renderLoading={() => (
              <View
                style={{
                  flex: 1,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: '#FFFFFF',
                }}>
                <ActivityIndicator size="small" color="#222222" />
                <Text
                  style={{
                    marginTop: scaleSize(8),
                    color: '#666666',
                    fontSize: scaleSize(13),
                  }}>
                  加载中...
                </Text>
              </View>
            )}
            style={{ flex: 1, backgroundColor: '#FFFFFF' }}
          />

          {loadError ? (
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                inset: 0,
                alignItems: 'center',
                justifyContent: 'center',
                paddingHorizontal: scaleSize(24),
                backgroundColor: '#FFFFFF',
              }}>
              <Text
                style={{
                  color: '#666666',
                  fontSize: scaleSize(14),
                  textAlign: 'center',
                }}>
                {loadError}
              </Text>
            </View>
          ) : null}
        </View>
      ) : (
        <View
          style={{
            flex: 1,
            alignItems: 'center',
            justifyContent: 'center',
            paddingHorizontal: scaleSize(24),
          }}>
          <Text
            style={{
              color: '#666666',
              fontSize: scaleSize(14),
              textAlign: 'center',
            }}>
            协议地址不可用，请稍后重试。
          </Text>
        </View>
      )}
    </MinePageShell>
  );
}

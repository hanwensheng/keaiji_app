import { Image, Pressable, ScrollView, Text, View } from 'react-native';

import type { DiyElement } from '@/features/diy/document/types';
import { useBottomSafeSpacing } from '@/hooks/use-bottom-safe-spacing';
import { useDesignScale } from '@/hooks/use-design-scale';
import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
import {
  DiyBringToFrontIcon,
  DiyChevronDownIcon,
  DiyRemoveCircleIcon,
  DiySendToBackIcon,
} from '@/components/diy-editor/diy-editor-icons';

type LayersPanelProps = {
  /** S4 暂时沿用旧工作区的受控弹层状态，避免改变打开/关闭时序。 */
  visible: boolean;
  /** 关闭图层面板；实际状态仍由 workspace/index.logic.ts 统一持有。 */
  onClose: () => void;
  /** 按画布视觉顺序传入图层，第一项是最上层。 */
  layers: DiyElement[];
  /** 当前选中图层 ID，用于保持旧 UI 的高亮反馈。 */
  selectedElementId?: string;
  /** 图片/抠图资源 ID 到本地文件 URI 的临时映射。 */
  assetUriMap: Record<string, string>;
  /** 点击图层后回写 workspace 的选中状态。 */
  onSelectLayer: (elementId: string) => void;
  /** 图层操作调用新领域 useDiyEditor 组合入口暴露的方法。 */
  onBringLayerToFront: (elementId: string) => void;
  onSendLayerToBack: (elementId: string) => void;
  onDeleteLayer: (elementId: string) => void;
};

/**
 * S4 图层管理 UI：原样迁移旧面板布局及回调，不持有或直接写入草稿。
 * 页面协调归 workspace/index.logic.ts；领域状态、门禁和写回归 features/diy/editor。
 */
export function DiyWorkspaceLayersPanel({
  visible,
  onClose,
  layers,
  selectedElementId,
  assetUriMap,
  onSelectLayer,
  onBringLayerToFront,
  onSendLayerToBack,
  onDeleteLayer,
}: LayersPanelProps) {
  const { scaleSize } = useDesignScale();
  const bottomPadding = useBottomSafeSpacing({
    minimum: scaleSize(20),
    iosExtra: scaleSize(20),
  });

  return (
    <BottomSheetModal
      visible={visible}
      onClose={onClose}
      closeOnOverlayPress
      sheetStyle={{
        minHeight: scaleSize(264),
        borderTopLeftRadius: scaleSize(30),
        borderTopRightRadius: scaleSize(30),
      }}>
      <View
        style={{
          paddingTop: scaleSize(18),
          paddingBottom: bottomPadding,
          backgroundColor: '#FFFFFF',
        }}>
        <View
          style={{
            minHeight: scaleSize(36),
            justifyContent: 'center',
            paddingHorizontal: scaleSize(20),
          }}>
          <Text
            style={{
              color: '#222222',
              fontSize: scaleSize(20),
              fontStyle: 'normal',
              fontWeight: '500',
              textAlign: 'center',
            }}>
            图层管理
          </Text>
          <Pressable
            accessibilityRole="button"
            hitSlop={10}
            onPress={onClose}
            style={{
              position: 'absolute',
              right: scaleSize(20),
              top: scaleSize(2),
              width: scaleSize(32),
              height: scaleSize(32),
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <DiyChevronDownIcon size={scaleSize(18)} color="#222222" />
          </Pressable>
        </View>

        <View
          style={{
            marginTop: scaleSize(10),
            height: 0.5,
            backgroundColor: '#E9E9E9',
          }}
        />

        <ScrollView
          bounces={false}
          style={{ maxHeight: scaleSize(276) }}
          showsVerticalScrollIndicator={false}>
          {layers.map((item) => {
            const active = item.id === selectedElementId;
            const activeTextColor = active ? '#222222' : '#5F5F5F';
            const actionColor = '#222222';
            // 工作区已反转画布顺序：首项为最上层，末项为最下层。
            // 边界项隐藏无效排序动作，保留原按钮布局与判断规则。
            const isTopLayer = item.id === layers[0]?.id;
            const isBottomLayer = item.id === layers[layers.length - 1]?.id;
            const previewUri =
              item.type === 'image' || item.type === 'cutout'
                ? assetUriMap[item.assetId]
                : item.type === 'sticker'
                  ? item.imageUri
                  : undefined;

            return (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                accessibilityLabel={`图层：${item.name || item.type}${active ? '，已选中' : ''}`}
                onPress={() => onSelectLayer(item.id)}
                style={{
                  minHeight: scaleSize(58),
                  backgroundColor: active ? '#F8F8F8' : '#FFFFFF',
                  paddingLeft: scaleSize(22),
                  paddingRight: scaleSize(18),
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  borderBottomWidth: 0.5,
                  borderBottomColor: '#E9E9E9',
                }}>
                <View
                  style={{
                    flex: 1,
                    minWidth: 0,
                    paddingRight: scaleSize(12),
                  }}>
                  {previewUri ? (
                    <View
                      style={{
                        width: scaleSize(44),
                        height: scaleSize(44),
                        borderRadius: scaleSize(10),
                        overflow: 'hidden',
                      }}>
                      <Image
                        source={{ uri: previewUri }}
                        resizeMode="contain"
                        style={{
                          width: '100%',
                          height: '100%',
                        }}
                      />
                    </View>
                  ) : item.type === 'text' ? (
                    <Text
                      numberOfLines={1}
                      style={{
                        color: activeTextColor,
                        fontSize: scaleSize(14),
                        fontWeight: '400',
                      }}>
                      {item.text || '文字'}
                    </Text>
                  ) : item.type === 'sticker' ? (
                    <Text
                      numberOfLines={1}
                      style={{
                        color: activeTextColor,
                        fontSize: scaleSize(24),
                      }}>
                      {item.label}
                    </Text>
                  ) : (
                    <Text
                      numberOfLines={1}
                      style={{
                        color: activeTextColor,
                        fontSize: scaleSize(14),
                        fontWeight: '400',
                      }}>
                      {item.name}
                    </Text>
                  )}
                </View>

                <View style={{ flexDirection: 'row', alignItems: 'center', gap: scaleSize(18) }}>
                  {!isTopLayer ? (
                    <Pressable
                      key="bring-to-front"
                      accessibilityRole="button"
                      accessibilityLabel="置顶层"
                      hitSlop={8}
                      onPress={(event) => {
                        // 防止点击操作按钮同时触发行选中，选中与写回顺序由工作区负责。
                        event.stopPropagation();
                        onBringLayerToFront(item.id);
                      }}
                      style={{
                        width: scaleSize(22),
                        height: scaleSize(22),
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}>
                      <DiyBringToFrontIcon size={scaleSize(18)} color={actionColor} />
                    </Pressable>
                  ) : null}

                  {!isBottomLayer ? (
                    <Pressable
                      key="send-to-back"
                      accessibilityRole="button"
                      accessibilityLabel="置底层"
                      hitSlop={8}
                      onPress={(event) => {
                        event.stopPropagation();
                        onSendLayerToBack(item.id);
                      }}
                      style={{
                        width: scaleSize(22),
                        height: scaleSize(22),
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}>
                      <DiySendToBackIcon size={scaleSize(18)} color={actionColor} />
                    </Pressable>
                  ) : null}

                  <Pressable
                    key="delete-layer"
                    accessibilityRole="button"
                    accessibilityLabel="删除图层"
                    hitSlop={8}
                    onPress={(event) => {
                      event.stopPropagation();
                      onDeleteLayer(item.id);
                    }}
                    style={{
                      width: scaleSize(22),
                      height: scaleSize(22),
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}>
                    <DiyRemoveCircleIcon size={scaleSize(18)} color={actionColor} />
                  </Pressable>
                </View>
              </Pressable>
            );
          })}

          {layers.length === 0 ? (
            <View
              style={{
                paddingVertical: scaleSize(30),
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              <Text
                style={{
                  color: '#999999',
                  fontSize: scaleSize(14),
                }}>
                暂无图层
              </Text>
            </View>
          ) : null}
        </ScrollView>
      </View>
    </BottomSheetModal>
  );
}

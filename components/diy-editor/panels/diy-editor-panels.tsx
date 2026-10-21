import { Image, Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import type { DiyElement } from '@/features/diy/document/types';
import { useBottomSafeSpacing } from '@/hooks/use-bottom-safe-spacing';
import { useDesignScale } from '@/hooks/use-design-scale';

import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
import { StandardBottomSheet } from '@/components/ui/standard-bottom-sheet';

import {
  DiyBringToFrontIcon,
  DiyChevronDownIcon,
  DiyRemoveCircleIcon,
  DiySendToBackIcon,
} from '../diy-editor-icons';

type CommonPanelProps = {
  /** 是否显示弹层。 */
  visible: boolean;
  /** 关闭弹层时触发。 */
  onClose: () => void;
};

type ImagePanelProps = CommonPanelProps & {
  /** 选择相册图片时触发。 */
  onSelectFromAlbum: () => void;
  /** 拍摄图片时触发。 */
  onSelectFromCamera: () => void;
  /** 底部弹层完全关闭后触发。 */
  onAfterClose?: () => void;
};

type TextPanelProps = CommonPanelProps & {
  /** 输入中的文字。 */
  value: string;
  /** 文字变化时触发。 */
  onChangeText: (value: string) => void;
  /** 新增文字时触发。 */
  onSubmit: () => void;
  /** 当前是否编辑已有文字。 */
  editingExisting?: boolean;
};

type LayersPanelProps = CommonPanelProps & {
  /** 当前图层列表。 */
  layers: DiyElement[];
  /** 当前选中的元素 ID。 */
  selectedElementId?: string;
  /** 资产 ID 到本地 URI 的映射。 */
  assetUriMap: Record<string, string>;
  /** 选择图层时触发。 */
  onSelectLayer: (elementId: string) => void;
  /** 置顶图层。 */
  onBringLayerToFront: (elementId: string) => void;
  /** 置底图层。 */
  onSendLayerToBack: (elementId: string) => void;
  /** 删除图层。 */
  onDeleteLayer: (elementId: string) => void;
};

/**
 * 图片工具面板。
 */
export function DiyImagePanel({
  visible,
  onClose,
  onSelectFromAlbum,
  onSelectFromCamera,
  onAfterClose,
}: ImagePanelProps) {
  const { scaleSize } = useDesignScale();
  const bottomSpacing = useBottomSafeSpacing({
    minimum: scaleSize(18),
    iosExtra: scaleSize(16),
  });

  return (
    <BottomSheetModal
      visible={visible}
      onClose={onClose}
      onAfterClose={onAfterClose}
      closeOnOverlayPress
      sheetStyle={{
        borderTopLeftRadius: scaleSize(22),
        borderTopRightRadius: scaleSize(22),
        overflow: 'hidden',
        backgroundColor: '#F6F6F6',
      }}>
      <Pressable
        onPress={onSelectFromCamera}
        style={{
          height: scaleSize(57),
          backgroundColor: '#FFFFFF',
          borderBottomWidth: 0.5,
          borderBottomColor: '#EEEEEE',
          alignItems: 'center',
          justifyContent: 'center',
        }}>
        <Text style={{ color: '#15171E', fontSize: scaleSize(16) }}>拍摄</Text>
      </Pressable>
      <Pressable
        onPress={onSelectFromAlbum}
        style={{
          height: scaleSize(57),
          backgroundColor: '#FFFFFF',
          alignItems: 'center',
          justifyContent: 'center',
        }}>
        <Text style={{ color: '#15171E', fontSize: scaleSize(16) }}>从手机相册选择</Text>
      </Pressable>
      <View style={{ height: scaleSize(10) }} />
      <Pressable
        onPress={onClose}
        style={{
          height: scaleSize(56) + bottomSpacing,
          paddingBottom: bottomSpacing,
          backgroundColor: '#FFFFFF',
          alignItems: 'center',
          justifyContent: 'center',
        }}>
        <Text style={{ color: '#15171E', fontSize: scaleSize(16) }}>取消</Text>
      </Pressable>
    </BottomSheetModal>
  );
}

/**
 * 文字工具面板。
 */
export function DiyTextPanel({
  visible,
  onClose,
  value,
  onChangeText,
  onSubmit,
  editingExisting = false,
}: TextPanelProps) {
  const { scaleSize } = useDesignScale();

  return (
    <StandardBottomSheet
      visible={visible}
      onClose={onClose}
      title="文字"
      description="输入文案后会插入到当前场景，可在画布上拖拽、缩放、旋转。"
      keyboardAvoiding>
      <View style={{ width: '100%' }}>
        <TextInput
          value={value}
          onChangeText={onChangeText}
          autoFocus={visible}
          placeholder="请输入需要展示的文案"
          placeholderTextColor="#B4B4B4"
          multiline
          textAlignVertical="top"
          style={{
            minHeight: scaleSize(92),
            borderRadius: scaleSize(16),
            backgroundColor: '#F7F7F7',
            paddingHorizontal: scaleSize(14),
            paddingVertical: scaleSize(12),
            color: '#222222',
            fontSize: scaleSize(14),
          }}
        />

        <Pressable
          onPress={onSubmit}
          style={{
            marginTop: scaleSize(12),
            height: scaleSize(50),
            borderRadius: scaleSize(25),
            backgroundColor: '#222222',
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <Text style={{ color: '#FFFFFF', fontSize: scaleSize(15), fontWeight: '600' }}>
            {editingExisting ? '更新文字' : '添加文字'}
          </Text>
        </Pressable>
      </View>
    </StandardBottomSheet>
  );
}

/**
 * 图层面板。
 */
export function DiyLayersPanel({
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
            // The panel receives the canvas order reversed, so the first row
            // is the visual top layer and the last row is the bottom layer.
            const isTopLayer = item.id === layers[0]?.id;
            const isBottomLayer = item.id === layers[layers.length - 1]?.id;
            const previewUri =
              item.type === 'image' || item.type === 'cutout'
                ? assetUriMap[item.assetId]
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

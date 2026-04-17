import { Image, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { DiyElement, DiyStickerPreset } from '@/features/diy-editor/types';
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
  /** 选择图片时触发。 */
  onSelectFromAlbum: () => void;
};

type CutoutPanelProps = CommonPanelProps & {
  /** 是否允许抠图。 */
  canCreateCutout: boolean;
  /** 执行抠图时触发。 */
  onCreateCutout: () => void;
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

type StickerPanelProps = CommonPanelProps & {
  /** 贴纸列表。 */
  presets: DiyStickerPreset[];
  /** 选择贴纸时触发。 */
  onSelectSticker: (preset: DiyStickerPreset) => void;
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
export function DiyImagePanel({ visible, onClose, onSelectFromAlbum }: ImagePanelProps) {
  const { scaleSize } = useDesignScale();

  return (
    <StandardBottomSheet
      visible={visible}
      onClose={onClose}
      title="图片"
      description="从系统相册选择图片后，会先进入裁剪步骤，确认后再写入本地草稿目录。">
      <Pressable
        onPress={onSelectFromAlbum}
        style={{
          height: scaleSize(52),
          borderRadius: scaleSize(16),
          backgroundColor: '#222222',
          alignItems: 'center',
          justifyContent: 'center',
          width: '100%',
        }}>
        <Text style={{ color: '#FFFFFF', fontSize: scaleSize(15), fontWeight: '600' }}>
          从相册选择图片
        </Text>
      </Pressable>
    </StandardBottomSheet>
  );
}

/**
 * 抠图工具面板。
 */
export function DiyCutoutPanel({
  visible,
  onClose,
  canCreateCutout,
  onCreateCutout,
}: CutoutPanelProps) {
  const { scaleSize } = useDesignScale();

  return (
    <StandardBottomSheet
      visible={visible}
      onClose={onClose}
      title="抠图"
      description="当前版本先提供前景层占位能力，会基于选中图片生成一个可单独拖拽的前景图层。">
      <Pressable
        disabled={!canCreateCutout}
        onPress={onCreateCutout}
        style={{
          height: scaleSize(52),
          borderRadius: scaleSize(16),
          backgroundColor: canCreateCutout ? '#222222' : '#D8D8D8',
          alignItems: 'center',
          justifyContent: 'center',
          width: '100%',
        }}>
        <Text
          style={{
            color: '#FFFFFF',
            fontSize: scaleSize(15),
            fontWeight: '600',
          }}>
          {canCreateCutout ? '基于当前图片生成前景图' : '请先选中一张图片'}
        </Text>
      </Pressable>
    </StandardBottomSheet>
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
            lineHeight: scaleSize(20),
          }}
        />

        <Pressable
          onPress={onSubmit}
          style={{
            marginTop: scaleSize(12),
            height: scaleSize(48),
            borderRadius: scaleSize(24),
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
 * 贴纸工具面板。
 */
export function DiyStickerPanel({
  visible,
  onClose,
  presets,
  onSelectSticker,
}: StickerPanelProps) {
  const { scaleSize } = useDesignScale();

  return (
    <StandardBottomSheet
      visible={visible}
      onClose={onClose}
      title="贴纸"
      description="当前先提供轻量 Emoji 贴纸，后续可无缝升级为正式贴纸资源。">
      <View
        style={{
          width: '100%',
          flexDirection: 'row',
          flexWrap: 'wrap',
          gap: scaleSize(12),
        }}>
        {presets.map((preset) => (
          <Pressable
            key={preset.key}
            onPress={() => onSelectSticker(preset)}
            style={{
              width: scaleSize(64),
              height: scaleSize(64),
              borderRadius: scaleSize(18),
              backgroundColor: '#F7F7F7',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <Text style={{ fontSize: scaleSize(30) }}>{preset.label}</Text>
          </Pressable>
        ))}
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
  const insets = useSafeAreaInsets();
  const { scaleSize } = useDesignScale();

  return (
    <BottomSheetModal
      visible={visible}
      onClose={onClose}
      closeOnOverlayPress
      sheetStyle={{
        borderTopLeftRadius: scaleSize(30),
        borderTopRightRadius: scaleSize(30),
      }}>
      <View
        style={{
          paddingTop: scaleSize(18),
          paddingBottom: insets.bottom + scaleSize(8),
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
              fontSize: scaleSize(18),
              lineHeight: scaleSize(22),
              fontWeight: '600',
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
          style={{ maxHeight: scaleSize(296) }}
          showsVerticalScrollIndicator={false}>
          {layers.map((item) => {
            const active = item.id === selectedElementId;
            const activeTextColor = active ? '#222222' : '#5F5F5F';
            const isTopLayer = item.id === layers[0]?.id;
            const isBottomLayer = item.id === layers[layers.length - 1]?.id;
            const previewUri =
              item.type === 'image' || item.type === 'cutout' ? assetUriMap[item.assetId] : undefined;

            return (
              <Pressable
                key={item.id}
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
                        backgroundColor: '#F5F5F5',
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
                        lineHeight: scaleSize(18),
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
                        lineHeight: scaleSize(28),
                      }}>
                      {item.label}
                    </Text>
                  ) : (
                    <Text
                      numberOfLines={1}
                      style={{
                        color: activeTextColor,
                        fontSize: scaleSize(14),
                        lineHeight: scaleSize(18),
                        fontWeight: '400',
                      }}>
                      {item.name}
                    </Text>
                  )}
                </View>

                <View style={{ flexDirection: 'row', alignItems: 'center', gap: scaleSize(18) }}>
                  {!isTopLayer ? (
                    <Pressable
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
                      <DiyBringToFrontIcon size={scaleSize(18)} color="#222222" />
                    </Pressable>
                  ) : null}

                  {!isBottomLayer ? (
                    <Pressable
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
                      <DiySendToBackIcon size={scaleSize(18)} color="#222222" />
                    </Pressable>
                  ) : null}

                  <Pressable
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
                    <DiyRemoveCircleIcon size={scaleSize(18)} color="#222222" />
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
                  lineHeight: scaleSize(20),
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

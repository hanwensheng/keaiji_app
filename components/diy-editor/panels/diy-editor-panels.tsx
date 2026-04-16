import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import type { DiyElement, DiyStickerPreset } from '@/features/diy-editor/types';
import { useDesignScale } from '@/hooks/use-design-scale';

import { StandardBottomSheet } from '@/components/ui/standard-bottom-sheet';

import {
  DiyEyeIcon,
  DiyEyeOffIcon,
  DiyLockIcon,
  DiyTrashIcon,
  DiyUnlockIcon,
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
  /** 选择图层时触发。 */
  onSelectLayer: (elementId: string) => void;
  /** 上移图层。 */
  onMoveLayerUp: () => void;
  /** 下移图层。 */
  onMoveLayerDown: () => void;
  /** 删除图层。 */
  onDelete: () => void;
  /** 切换可见性。 */
  onToggleVisible: () => void;
  /** 切换锁定状态。 */
  onToggleLocked: () => void;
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
      description="使用系统相册选择图片后，会自动复制到本地草稿目录。">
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
      description="输入文案后会插入到当前场景，可在画布上拖拽、缩放、旋转。">
      <View style={{ width: '100%' }}>
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder="请输入需要展示的文案"
          placeholderTextColor="#B4B4B4"
          multiline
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
  onSelectLayer,
  onMoveLayerUp,
  onMoveLayerDown,
  onDelete,
  onToggleVisible,
  onToggleLocked,
}: LayersPanelProps) {
  const { scaleSize } = useDesignScale();
  const selectedElement = layers.find((item) => item.id === selectedElementId);

  return (
    <StandardBottomSheet
      visible={visible}
      onClose={onClose}
      title="图层"
      description="点击图层可切换选中对象，支持上移、下移、隐藏、锁定和删除。"
      minHeight="58%">
      <View style={{ width: '100%' }}>
        <ScrollView style={{ maxHeight: scaleSize(260) }} showsVerticalScrollIndicator={false}>
          {layers.map((item) => {
            const active = item.id === selectedElementId;

            return (
              <Pressable
                key={item.id}
                onPress={() => onSelectLayer(item.id)}
                style={{
                  minHeight: scaleSize(56),
                  borderRadius: scaleSize(16),
                  backgroundColor: active ? '#222222' : '#F7F7F7',
                  paddingHorizontal: scaleSize(14),
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: scaleSize(10),
                }}>
                <View style={{ flex: 1 }}>
                  <Text
                    style={{
                      color: active ? '#FFFFFF' : '#222222',
                      fontSize: scaleSize(14),
                      lineHeight: scaleSize(18),
                      fontWeight: '600',
                    }}>
                    {item.name}
                  </Text>
                  <Text
                    style={{
                      marginTop: scaleSize(4),
                      color: active ? 'rgba(255,255,255,0.72)' : '#999999',
                      fontSize: scaleSize(12),
                      lineHeight: scaleSize(16),
                    }}>
                    {item.type === 'text'
                      ? '文字'
                      : item.type === 'sticker'
                        ? '贴纸'
                        : item.type === 'cutout'
                          ? '前景抠图'
                          : '图片'}
                  </Text>
                </View>

                <View style={{ flexDirection: 'row', alignItems: 'center', gap: scaleSize(10) }}>
                  {item.visible ? (
                    <DiyEyeIcon size={scaleSize(18)} color={active ? '#FFFFFF' : '#222222'} />
                  ) : (
                    <DiyEyeOffIcon size={scaleSize(18)} color={active ? '#FFFFFF' : '#999999'} />
                  )}
                  {item.locked ? (
                    <DiyLockIcon size={scaleSize(18)} color={active ? '#FFFFFF' : '#222222'} />
                  ) : (
                    <DiyUnlockIcon size={scaleSize(18)} color={active ? '#FFFFFF' : '#999999'} />
                  )}
                </View>
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: scaleSize(10), marginTop: scaleSize(6) }}>
          <Pressable
            disabled={!selectedElement}
            onPress={onMoveLayerUp}
            style={{
              flexGrow: 1,
              minWidth: scaleSize(90),
              height: scaleSize(42),
              borderRadius: scaleSize(14),
              backgroundColor: selectedElement ? '#F7F7F7' : '#EBEBEB',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <Text style={{ color: '#222222', fontSize: scaleSize(13), fontWeight: '500' }}>上移</Text>
          </Pressable>

          <Pressable
            disabled={!selectedElement}
            onPress={onMoveLayerDown}
            style={{
              flexGrow: 1,
              minWidth: scaleSize(90),
              height: scaleSize(42),
              borderRadius: scaleSize(14),
              backgroundColor: selectedElement ? '#F7F7F7' : '#EBEBEB',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <Text style={{ color: '#222222', fontSize: scaleSize(13), fontWeight: '500' }}>下移</Text>
          </Pressable>

          <Pressable
            disabled={!selectedElement}
            onPress={onToggleVisible}
            style={{
              flexGrow: 1,
              minWidth: scaleSize(90),
              height: scaleSize(42),
              borderRadius: scaleSize(14),
              backgroundColor: selectedElement ? '#F7F7F7' : '#EBEBEB',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <Text style={{ color: '#222222', fontSize: scaleSize(13), fontWeight: '500' }}>
              {selectedElement?.visible ? '隐藏' : '显示'}
            </Text>
          </Pressable>

          <Pressable
            disabled={!selectedElement}
            onPress={onToggleLocked}
            style={{
              flexGrow: 1,
              minWidth: scaleSize(90),
              height: scaleSize(42),
              borderRadius: scaleSize(14),
              backgroundColor: selectedElement ? '#F7F7F7' : '#EBEBEB',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <Text style={{ color: '#222222', fontSize: scaleSize(13), fontWeight: '500' }}>
              {selectedElement?.locked ? '解锁' : '锁定'}
            </Text>
          </Pressable>
        </View>

        <Pressable
          disabled={!selectedElement}
          onPress={onDelete}
          style={{
            marginTop: scaleSize(12),
            height: scaleSize(46),
            borderRadius: scaleSize(16),
            backgroundColor: selectedElement ? '#FFF1F0' : '#F5F5F5',
            alignItems: 'center',
            justifyContent: 'center',
            flexDirection: 'row',
            gap: scaleSize(8),
          }}>
          <DiyTrashIcon size={scaleSize(18)} color={selectedElement ? '#FF4D4F' : '#999999'} />
          <Text
            style={{
              color: selectedElement ? '#FF4D4F' : '#999999',
              fontSize: scaleSize(14),
              fontWeight: '600',
            }}>
            删除图层
          </Text>
        </Pressable>
      </View>
    </StandardBottomSheet>
  );
}

/**
 * S5 选中图片抠图模块：从旧工作区迁入，保留既有 UI、状态与事件顺序。
 * 草稿写回和素材操作由 features/diy 领域持有；本文件只协调 UI，不创建第二份草稿或历史栈。
 */
import { useCallback, useState } from "react";

import type { DiyElement } from "@/features/diy/document/types";
import { consumeCutoutCount, getCutoutCount, syncCutoutCount } from '@/features/diy/cutout-session';

import type { SelectedImageCutoutState } from '../index.type';

type CutoutRequestResult = Exclude<SelectedImageCutoutState, { status: "processing" }>;

export function useSelectedImageCutout({
  selectedElement,
  assetUriMap,
  fineEditorConfirming,
  isCuttingOut,
  cutoutSelectedImage,
  confirmSelectedImageCutout,
  setErrorMessage,
}: {
  selectedElement?: DiyElement;
  assetUriMap: Record<string, string>;
  fineEditorConfirming: boolean;
  isCuttingOut: boolean;
  cutoutSelectedImage: () => Promise<CutoutRequestResult | null>;
  confirmSelectedImageCutout: (preparedCutout: NonNullable<SelectedImageCutoutState["preparedCutout"]>) => Promise<{ status: "success" } | CutoutRequestResult | null>;
  setErrorMessage: (message: string) => void;
}) {
  const [state, setState] = useState<SelectedImageCutoutState | null>(null);

  const dismiss = useCallback(() => setState(null), []);

  /** 打开抠图预览；次数和抠图请求将在后续接入。 */
  const start = useCallback(() => {
    if (fineEditorConfirming || isCuttingOut || selectedElement?.type !== "image") return;

    const sourceUri = assetUriMap[selectedElement.assetId];
    if (!sourceUri) {
      setErrorMessage("未找到原始图片，请重新添加后再试。");
      return;
    }

    setState({ status: "ready", sourceUri });
  }, [assetUriMap, fineEditorConfirming, isCuttingOut, selectedElement, setErrorMessage]);

  const run = useCallback(async (sourceUri: string) => {
    if (isCuttingOut || getCutoutCount() <= 0) return;
    setState({ status: 'processing', sourceUri });
    const result = await cutoutSelectedImage();
    if (result?.status === 'success') {
      consumeCutoutCount();
      void syncCutoutCount?.({ force: true });
    }
    setState(result ?? null);
  }, [isCuttingOut, cutoutSelectedImage]);

  /** 预处理结果不会直接入草稿；用户确认才由领域校验目标并写回，失败保留重试态。 */
  const confirm = useCallback(async () => {
    const preparedCutout = state?.preparedCutout;
    if (!preparedCutout || isCuttingOut) return;

    const result = await confirmSelectedImageCutout(preparedCutout);
    if (!result || result.status === "success") {
      if (result?.status === "success") setState(null);
      return;
    }
    setState(result);
  }, [confirmSelectedImageCutout, isCuttingOut, state?.preparedCutout]);

  return { state, start, run, confirm, dismiss };
}

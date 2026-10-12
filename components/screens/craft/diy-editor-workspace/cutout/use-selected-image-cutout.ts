import { useCallback, useState } from "react";

import type { DiyElement } from "@/features/diy/document/types";

import type { SelectedImageCutoutState } from "./selected-image-cutout-dialog";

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

  const start = useCallback(async () => {
    if (fineEditorConfirming || isCuttingOut || selectedElement?.type !== "image") return;

    const sourceUri = assetUriMap[selectedElement.assetId];
    if (!sourceUri) {
      setErrorMessage("未找到原始图片，请重新添加后再试。");
      return;
    }

    setState({ status: "processing", sourceUri });
    const result = await cutoutSelectedImage();
    if (!result) {
      setState(null);
    } else {
      setState(result);
    }
  }, [assetUriMap, cutoutSelectedImage, fineEditorConfirming, isCuttingOut, selectedElement, setErrorMessage]);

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

  return { state, start, confirm, dismiss };
}

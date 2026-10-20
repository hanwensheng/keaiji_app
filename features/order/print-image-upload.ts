import type { DiyDraft, DiyUploadedImage } from '@/features/diy/document/types';
import { createExportSignature, createPrintExportVersion } from '@/features/diy/export/snapshot';

type Purpose = 'preview' | 'print1' | 'print2';
type Dependencies = {
  getAccountScope: () => Promise<string>;
  readDraft: (draftId: string) => Promise<DiyDraft | null>;
  updateDraft: (draftId: string, update: (latest: DiyDraft) => Promise<DiyDraft | null>) => Promise<DiyDraft | null>;
  upload: (input: { uri: string; fileName: string; contentType: string }) => Promise<{ showUrl: string }>;
};

/** 上传绑定不进入源签名；三张本地文件任意一张替换都使当前支付任务失效。 */
export function createOrderUploadSourceSignature(draft: DiyDraft) {
  return JSON.stringify([createExportSignature(draft), draft.exports.printExportVersion,
    draft.exports.renderedPreviewUri, draft.exports.printImg1Uri, draft.exports.printImg2Uri]);
}

/** 只由点击支付的订单链路调用。两路并发，每张成功即落盘，失败重试复用成功项。 */
export async function resolveDiyOrderUploads(draft: DiyDraft, deps: Dependencies) {
  const accountScope = await deps.getAccountScope();
  if (accountScope === 'guest') throw new Error('请先登录后再下单。');
  const sourceSignature = createOrderUploadSourceSignature(draft);
  const exportVersion = draft.exports.printExportVersion ?? 'legacy:' + createExportSignature(draft);
  if (draft.exports.printExportVersion && draft.exports.printExportVersion !== createPrintExportVersion(draft)) {
    throw new Error('设计已更新，请返回 DIY 编辑器重新提交制作。');
  }
  const jobs = [
    { purpose: 'preview' as const, localUri: draft.exports.renderedPreviewUri, suffix: 'preview' },
    { purpose: 'print1' as const, localUri: draft.exports.printImg1Uri, suffix: 'print-1' },
    ...(draft.product.craftMode === 'dual'
      ? [{ purpose: 'print2' as const, localUri: draft.exports.printImg2Uri, suffix: 'print-2' }] : []),
  ];
  if (jobs.some(job => job.purpose !== 'preview' && !job.localUri)) {
    throw new Error('未找到有效的印刷图，请返回 DIY 编辑器重新提交制作。');
  }
  const assertCurrent = async (latest: DiyDraft | null) => {
    if (accountScope !== await deps.getAccountScope()) throw new Error('账号已切换，请重新点击支付。');
    if (!latest || sourceSignature !== createOrderUploadSourceSignature(latest)) {
      throw new Error('设计已更新，请返回 DIY 编辑器重新提交制作。');
    }
  };
  const results: Partial<Record<Purpose, string>> = {};
  let cursor = 0;
  const errors: unknown[] = [];
  async function worker() {
    while (cursor < jobs.length) {
      const job = jobs[cursor++];
      if (!job.localUri) continue;
      try {
        await assertCurrent(await deps.readDraft(draft.draftId));
        const binding = draft.exports.uploadedImages?.[job.purpose];
        if (binding?.accountScope === accountScope && binding.exportVersion === exportVersion &&
          binding.localUri === job.localUri && /^https?:\/\//i.test(binding.remoteUri)) {
          results[job.purpose] = binding.remoteUri;
          continue;
        }
        const uploaded = await deps.upload({ uri: job.localUri,
          fileName: draft.draftId + '-' + job.suffix + '.png', contentType: 'image/png' });
        if (!/^https?:\/\//i.test(uploaded.showUrl)) throw new Error('图片上传结果无效，请重试。');
        const metadata: DiyUploadedImage = { accountScope, localUri: job.localUri, exportVersion, remoteUri: uploaded.showUrl };
        const saved = await deps.updateDraft(draft.draftId, async latest => {
          await assertCurrent(latest);
          latest.exports.uploadedImages = { ...latest.exports.uploadedImages, [job.purpose]: metadata };
          const remoteKey = job.purpose === 'preview' ? 'renderedPreviewRemoteUri'
            : job.purpose === 'print1' ? 'printImg1RemoteUri' : 'printImg2RemoteUri';
          latest.exports[remoteKey] = uploaded.showUrl;
          return latest;
        });
        if (!saved) throw new Error('设计已失效，请返回重新提交制作。');
        results[job.purpose] = uploaded.showUrl;
      } catch (error) { errors.push(error); }
    }
  }
  // allSettled 语义：等待在途上传收尾后才释放支付锁，避免重试与旧任务重叠。
  await Promise.all([worker(), worker()]);
  if (errors.length) throw errors[0];
  await assertCurrent(await deps.readDraft(draft.draftId));
  return { previewUri: results.preview ?? results.print1!, printImg1: results.print1!, printImg2: results.print2 };
}

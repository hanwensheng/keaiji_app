import { useState } from 'react';
import { useRouter } from 'expo-router';
import { simulateCutoutPurchase } from '@/features/diy/cutout-session';
import { CUTOUT_PURCHASE_PREVIEW } from './index.api';

export function useCutoutPurchaseLogic() {
  const router = useRouter();
  const content = CUTOUT_PURCHASE_PREVIEW;
  const [selectedId, setSelectedId] = useState(content.packages[0].id);
  const [noticesVisible, setNoticesVisible] = useState(false);
  const selected = content.packages.find((item) => item.id === selectedId)!;
  const purchase = () => { simulateCutoutPurchase(selected.count); router.back(); };
  return { router, content, selected, selectedId, setSelectedId, noticesVisible, setNoticesVisible, purchase };
}

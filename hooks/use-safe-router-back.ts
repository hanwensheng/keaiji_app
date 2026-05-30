import { useCallback } from 'react';
import { useRouter, type Href } from 'expo-router';

export function useSafeRouterBack(fallback: Href = '/home') {
  const router = useRouter();

  return useCallback(() => {
    if (router.canGoBack()) {
      router.back();
      return;
    }

    router.replace(fallback);
  }, [fallback, router]);
}

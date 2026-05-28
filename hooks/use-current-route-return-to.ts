import { useMemo } from 'react';
import { usePathname, useLocalSearchParams } from 'expo-router';

import { setLatestLoginReturnTo } from '@/features/account/login-return-to';
import { pickFirstParam, type RouteParamValue } from '@/utils/route-params';

function encodeRouteParamValue(value: RouteParamValue) {
  if (Array.isArray(value)) {
    return value.map((item) => item?.trim()).filter((item): item is string => Boolean(item));
  }

  const normalizedValue = pickFirstParam(value)?.trim();
  return normalizedValue ? [normalizedValue] : [];
}

/**
 * 读取当前页面的完整回跳地址，保留 pathname 与 query。
 */
export function useCurrentRouteReturnTo() {
  const pathname = usePathname();
  const params = useLocalSearchParams();

  return useMemo(() => {
    const searchParams = new URLSearchParams();

    Object.entries(params).forEach(([key, value]) => {
      encodeRouteParamValue(value).forEach((item) => {
        searchParams.append(key, item);
      });
    });

    const queryString = searchParams.toString();
    const returnTo = queryString ? `${pathname}?${queryString}` : pathname;
    setLatestLoginReturnTo(returnTo);
    return returnTo;
  }, [params, pathname]);
}

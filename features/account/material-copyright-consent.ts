import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEY = 'account.material-copyright-consent.v1';

/** 当前登录账号的本机确认记录；每次完成新的登录时重置。 */
export async function hasMaterialCopyrightConsent(accountScope: string) {
  return accountScope !== 'guest' && await AsyncStorage.getItem(STORAGE_KEY) === accountScope;
}

export async function acceptMaterialCopyrightConsent(accountScope: string) {
  if (accountScope === 'guest') throw new Error('请先登录');
  await AsyncStorage.setItem(STORAGE_KEY, accountScope);
}

export async function resetMaterialCopyrightConsent() {
  await AsyncStorage.setItem(STORAGE_KEY, '');
}

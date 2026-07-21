import { useSyncExternalStore } from 'react';

type AddressSelectionStore = {
  selectedAddressIds: Map<string, string>;
  selectionListeners: Set<() => void>;
};

const ADDRESS_SELECTION_STORE_KEY = '__keaijiOrderAddressSelectionStore__';

function getAddressSelectionStore(): AddressSelectionStore {
  const globalScope = globalThis as typeof globalThis & {
    [ADDRESS_SELECTION_STORE_KEY]?: AddressSelectionStore;
  };

  if (!globalScope[ADDRESS_SELECTION_STORE_KEY]) {
    globalScope[ADDRESS_SELECTION_STORE_KEY] = {
      selectedAddressIds: new Map<string, string>(),
      selectionListeners: new Set<() => void>(),
    };
  }

  return globalScope[ADDRESS_SELECTION_STORE_KEY];
}

const addressSelectionStore = getAddressSelectionStore();

function subscribeToAddressSelections(listener: () => void) {
  addressSelectionStore.selectionListeners.add(listener);

  return () => {
    addressSelectionStore.selectionListeners.delete(listener);
  };
}

function notifyAddressSelectionChanged() {
  addressSelectionStore.selectionListeners.forEach((listener) => listener());
}

/**
 * Address selection is an in-memory order-confirmation choice, never an address-book mutation.
 */
export function getSelectedOrderAddressId(selectionKey: string) {
  return addressSelectionStore.selectedAddressIds.get(selectionKey);
}

export function setSelectedOrderAddressId(selectionKey: string, addressId: string) {
  if (addressSelectionStore.selectedAddressIds.get(selectionKey) === addressId) {
    return;
  }

  addressSelectionStore.selectedAddressIds.set(selectionKey, addressId);
  notifyAddressSelectionChanged();
}

/** Keeps the confirmation page in sync before navigation focus is restored. */
export function useSelectedOrderAddressId(selectionKey: string) {
  return useSyncExternalStore(
    subscribeToAddressSelections,
    () => getSelectedOrderAddressId(selectionKey),
    () => undefined
  );
}

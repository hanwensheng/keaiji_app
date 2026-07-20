import { useSyncExternalStore } from 'react';

const selectedAddressIds = new Map<string, string>();
const selectionListeners = new Set<() => void>();

function subscribeToAddressSelections(listener: () => void) {
  selectionListeners.add(listener);

  return () => {
    selectionListeners.delete(listener);
  };
}

function notifyAddressSelectionChanged() {
  selectionListeners.forEach((listener) => listener());
}

/**
 * Address selection is an in-memory order-confirmation choice, never an address-book mutation.
 */
export function getSelectedOrderAddressId(selectionKey: string) {
  return selectedAddressIds.get(selectionKey);
}

export function setSelectedOrderAddressId(selectionKey: string, addressId: string) {
  if (selectedAddressIds.get(selectionKey) === addressId) {
    return;
  }

  selectedAddressIds.set(selectionKey, addressId);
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

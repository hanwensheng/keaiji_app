const selectedAddressIds = new Map<string, string>();

/**
 * Address selection is an in-memory order-confirmation choice, never an address-book mutation.
 */
export function getSelectedOrderAddressId(selectionKey: string) {
  return selectedAddressIds.get(selectionKey);
}

export function setSelectedOrderAddressId(selectionKey: string, addressId: string) {
  selectedAddressIds.set(selectionKey, addressId);
}

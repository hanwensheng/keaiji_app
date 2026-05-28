let latestLoginReturnTo = '/home';

function normalizeReturnTo(value?: string | null) {
  const trimmedValue = value?.trim();

  if (!trimmedValue || !trimmedValue.startsWith('/')) {
    return null;
  }

  if (trimmedValue.startsWith('/mine-login')) {
    return null;
  }

  return trimmedValue;
}

export function getLatestLoginReturnTo() {
  return latestLoginReturnTo;
}

export function setLatestLoginReturnTo(value?: string | null) {
  const normalizedValue = normalizeReturnTo(value);

  if (!normalizedValue) {
    return latestLoginReturnTo;
  }

  latestLoginReturnTo = normalizedValue;
  return latestLoginReturnTo;
}

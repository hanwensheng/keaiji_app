import { useEffect, useState } from 'react';
import * as Device from 'expo-device';
import { InteractionManager, View } from 'react-native';

import { PhoneCaseEffectStageViewer, type PhoneCaseEffectStageModel } from '@/components/phone-case';
import { listCatalogEffects } from '@/features/catalog';

const MIN_DEVICE_YEAR_CLASS = 2022;
const MIN_DEVICE_MEMORY_BYTES = 6 * 1024 * 1024 * 1024;
const WARMUP_DELAY_MS = 2400;

function supportsEffectStageWarmup() {
  const deviceYearClass = Device.deviceYearClass;
  const totalMemory = Device.totalMemory;

  // Unknown hardware stays on the safe path: never create an extra WebView.
  return Boolean(
    deviceYearClass &&
      totalMemory &&
      deviceYearClass >= MIN_DEVICE_YEAR_CLASS &&
      totalMemory >= MIN_DEVICE_MEMORY_BYTES
  );
}

/**
 * High-end devices keep one 1px paused stage alive after the home screen settles.
 * It primes the WebView/GPU process and the default GLB parse without consuming a
 * frame loop or affecting devices that might heat up or drop frames.
 */
export function HomeEffectStageWarmup() {
  const [models, setModels] = useState<PhoneCaseEffectStageModel[]>([]);

  useEffect(() => {
    if (!supportsEffectStageWarmup()) {
      return;
    }

    let active = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const interaction = InteractionManager.runAfterInteractions(() => {
      timer = setTimeout(() => {
        void listCatalogEffects()
          .then((effects) => {
            const initialEffect = effects.find((effect) => effect.modelLinks.length > 0 || Boolean(effect.effectModelGlbUri));
            const initialModelUrl = initialEffect?.modelLinks[0] ?? initialEffect?.effectModelGlbUri;

            if (!active || !initialEffect || !initialModelUrl) {
              return;
            }

            setModels([
              {
                key: `${initialEffect.key}-warmup`,
                modelUrl: initialModelUrl,
                fallbackImageUri: initialEffect.previewImageUris[0] ?? initialEffect.imageUri,
              },
            ]);
          })
          .catch(() => undefined);
      }, WARMUP_DELAY_MS);
    });

    return () => {
      active = false;
      interaction.cancel();
      if (timer) {
        clearTimeout(timer);
      }
    };
  }, []);

  if (!models.length) {
    return null;
  }

  return (
    <View pointerEvents="none" style={{ position: 'absolute', width: 1, height: 1, left: -2, top: -2, opacity: 0.01 }}>
      <PhoneCaseEffectStageViewer
        models={models}
        activeIndex={0}
        renderQuality="balanced"
        presentationMode="blackGrid"
        preloadRadius={0}
        showNeighborModels={false}
        paused
        style={{ width: 1, height: 1 }}
      />
    </View>
  );
}

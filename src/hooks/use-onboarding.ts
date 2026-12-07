import { useCallback, useEffect, useState } from 'react';

import {
  markOnboardingSeen,
  ONBOARDING_REPLAY_EVENT,
  shouldShowOnboarding,
} from '@/lib/onboarding';

export function useOnboarding(stepCount: number) {
  const [open, setOpen] = useState(shouldShowOnboarding);
  const [step, setStep] = useState(0);

  const dismiss = useCallback(() => {
    markOnboardingSeen();
    setOpen(false);
  }, []);

  // 「重新播放引导」清完存储后会派发事件，这里把引导当场重新打开并回到第一步
  useEffect(() => {
    const replay = () => {
      setStep(0);
      setOpen(true);
    };
    window.addEventListener(ONBOARDING_REPLAY_EVENT, replay);
    return () => window.removeEventListener(ONBOARDING_REPLAY_EVENT, replay);
  }, []);

  const goTo = (index: number) =>
    setStep(Math.max(0, Math.min(stepCount - 1, index)));
  return { open, step, dismiss, goTo };
}

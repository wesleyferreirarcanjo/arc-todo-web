import { useReducedMotion } from 'framer-motion';
import { getTransition, easeTravel, DURATION_BASE, DURATION_FAST, DURATION_TRAVEL } from './variants';

export function useMotionTransition() {
  const reducedMotion = useReducedMotion();

  return {
    reducedMotion,
    base: getTransition(reducedMotion, DURATION_BASE),
    fast: getTransition(reducedMotion, DURATION_FAST),
    travel: reducedMotion ? { duration: 0 } : { duration: DURATION_TRAVEL, ease: easeTravel },
  };
}

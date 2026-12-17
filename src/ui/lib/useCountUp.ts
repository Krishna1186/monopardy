import { animate, useMotionValue, useTransform } from 'framer-motion';
import { useEffect } from 'react';

export function useCountUp(value: number, duration = 0.9) {
  const mv = useMotionValue(value);
  useEffect(() => {
    const c = animate(mv, value, { duration, ease: [0.22, 1, 0.36, 1] });
    return c.stop;
  }, [value, duration, mv]);
  return useTransform(mv, (v) => Math.round(v).toLocaleString('en-IN'));
}

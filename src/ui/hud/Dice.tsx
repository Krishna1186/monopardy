import { animate, motion, useMotionValue } from 'framer-motion';
import { useEffect, useRef } from 'react';
import { sfx } from '../lib/sfx';

// rotation that brings face n to the front
const FACE_ROT: Record<number, [number, number]> = {
  1: [0, 0],
  2: [0, -90],
  3: [-90, 0],
  4: [90, 0],
  5: [0, 90],
  6: [0, 180],
};
const PIPS: Record<number, [number, number][]> = {
  1: [[50, 50]],
  2: [[28, 28], [72, 72]],
  3: [[26, 26], [50, 50], [74, 74]],
  4: [[28, 28], [72, 28], [28, 72], [72, 72]],
  5: [[26, 26], [74, 26], [50, 50], [26, 74], [74, 74]],
  6: [[28, 24], [72, 24], [28, 50], [72, 50], [28, 76], [72, 76]],
};
const FACE_T: Record<number, string> = {
  1: 'translateZ(var(--h))',
  6: 'rotateY(180deg) translateZ(var(--h))',
  2: 'rotateY(90deg) translateZ(var(--h))',
  5: 'rotateY(-90deg) translateZ(var(--h))',
  3: 'rotateX(90deg) translateZ(var(--h))',
  4: 'rotateX(-90deg) translateZ(var(--h))',
};

function Die({ value, rollId, delay }: { value: number; rollId: number; delay: number }) {
  const rx = useMotionValue(FACE_ROT[value][0] - 20);
  const ry = useMotionValue(FACE_ROT[value][1] + 25);
  const y = useMotionValue(0);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const [fx, fy] = FACE_ROT[value];
    const spinsX = 720 + 360 * Math.floor(Math.random() * 2);
    const spinsY = 720 + 360 * Math.floor(Math.random() * 2);
    const base = { duration: 1, delay, ease: [0.2, 0.7, 0.25, 1] as const };
    rx.set(rx.get() % 360);
    ry.set(ry.get() % 360);
    animate(rx, fx - 20 + spinsX, base);
    animate(ry, fy + 25 + spinsY, base);
    animate(y, [0, -70, 0, -18, 0], { duration: 0.95, delay, times: [0, 0.35, 0.65, 0.82, 1], ease: 'easeOut' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rollId]);
  return (
    <motion.div className="die-wrap" style={{ y }}>
      <motion.div className="die" style={{ rotateX: rx, rotateY: ry }}>
        {[1, 2, 3, 4, 5, 6].map((f) => (
          <div key={f} className="die-face" style={{ transform: FACE_T[f] }}>
            {PIPS[f].map(([x, yy], i) => (
              <span key={i} className="pip" style={{ left: `${x}%`, top: `${yy}%` }} />
            ))}
          </div>
        ))}
      </motion.div>
      <div className="die-shadow" />
    </motion.div>
  );
}

export function Dice({ dice, rollId }: { dice: [number, number] | null; rollId: number }) {
  const d = dice ?? [5, 3];
  const last = useRef(rollId);
  useEffect(() => {
    if (rollId !== last.current) sfx.roll();
    last.current = rollId;
  }, [rollId]);
  return (
    <div className="dice">
      <Die value={d[0]} rollId={rollId} delay={0} />
      <Die value={d[1]} rollId={rollId} delay={0.06} />
    </div>
  );
}

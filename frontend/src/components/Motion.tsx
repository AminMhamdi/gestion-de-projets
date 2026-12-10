/**
 * Animations douces (framer-motion). Elles sont coupées si l'utilisateur réduit les
 * animations dans son système ou dans les Paramètres de l'application (MotionConfig).
 */
import { animate, motion, useReducedMotionConfig, type HTMLMotionProps } from 'framer-motion';
import { forwardRef, useEffect, useRef, useState } from 'react';

const EASE = [0.2, 0.8, 0.2, 1] as const;

export const HoverCard = forwardRef<HTMLDivElement, HTMLMotionProps<'div'>>(function HoverCard(props, ref) {
  const reduce = useReducedMotionConfig();
  return (
    <motion.div
      ref={ref}
      whileHover={reduce ? undefined : { y: -5, scale: 1.01 }}
      whileTap={reduce ? undefined : { scale: 0.985 }}
      transition={{ type: 'spring', stiffness: 380, damping: 28 }}
      {...props}
    />
  );
});

export function FadeIn({ children, delay = 0 }: { children: React.ReactNode; delay?: number }) {
  const reduce = useReducedMotionConfig();
  return (
    <motion.div initial={reduce ? false : { opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, delay, ease: EASE }}>
      {children}
    </motion.div>
  );
}

/** Entrée de page : léger glissement vers le haut et fondu, rejoué à chaque changement d'adresse. */
export function PageTransition({ children }: { children: React.ReactNode }) {
  const reduce = useReducedMotionConfig();
  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 16, filter: 'blur(6px)' }}
      animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
      transition={{ duration: 0.42, ease: EASE }}
    >
      {children}
    </motion.div>
  );
}

/** Nombre qui « compte » jusqu'à sa valeur (indicateurs du tableau de bord). */
export function AnimatedNumber({ value, suffix = '' }: { value: number; suffix?: string }) {
  const reduce = useReducedMotionConfig();
  const [shown, setShown] = useState(reduce ? value : 0);
  const from = useRef(reduce ? value : 0);
  useEffect(() => {
    if (reduce) {
      setShown(value);
      from.current = value;
      return;
    }
    const controls = animate(from.current, value, {
      duration: 0.9,
      ease: EASE,
      onUpdate: (v) => setShown(Math.round(v)),
    });
    from.current = value;
    return () => controls.stop();
  }, [value, reduce]);
  return (
    <>
      {shown}
      {suffix}
    </>
  );
}

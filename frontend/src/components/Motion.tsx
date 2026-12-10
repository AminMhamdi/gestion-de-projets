/** Animations douces (framer-motion), désactivées si l'utilisateur réduit les animations. */
import { animate, m, useReducedMotion, type HTMLMotionProps } from 'framer-motion';
import { forwardRef, useEffect, useRef } from 'react';

export const HoverCard = forwardRef<HTMLDivElement, HTMLMotionProps<'div'>>(function HoverCard(props, ref) {
  const reduce = useReducedMotion();
  return <m.div ref={ref} whileHover={reduce ? undefined : { y: -5 }} transition={{ type: 'spring', stiffness: 380, damping: 28 }} {...props} />;
});

export function FadeIn({ children, delay = 0 }: { children: React.ReactNode; delay?: number }) {
  const reduce = useReducedMotion();
  return (
    // Pas d'opacité sur un conteneur de panneaux en verre : elle désactiverait leur flou pendant l'animation.
    <m.div initial={reduce ? false : { y: 10 }} animate={{ y: 0 }} transition={{ duration: 0.35, delay, ease: [0.2, 0.8, 0.2, 1] }}>
      {children}
    </m.div>
  );
}

/** Nombre qui défile jusqu'à sa valeur (la valeur exacte est toujours annoncée aux lecteurs d'écran). */
// Le texte est mis à jour directement dans le DOM : aucun rendu React à chaque image.
export function CountUp({ value, duration = 0.9 }: { value: number; duration?: number }) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLSpanElement>(null);
  const from = useRef(0);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (reduce || from.current === value) {
      node.textContent = String(value);
      from.current = value;
      return;
    }
    const controls = animate(from.current, value, {
      duration,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (v) => {
        node.textContent = String(Math.round(v));
      },
      onComplete: () => {
        node.textContent = String(value);
      },
    });
    from.current = value;
    return () => controls.stop();
  }, [value, duration, reduce]);
  return (
    <span className="tabular" ref={ref}>
      {reduce ? value : 0}
    </span>
  );
}


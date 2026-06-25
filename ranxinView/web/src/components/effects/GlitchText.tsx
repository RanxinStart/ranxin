import { useEffect, useRef } from 'react';
import styles from './GlitchText.module.css';

interface GlitchTextProps {
  children: string;
  intensity?: 'low' | 'medium' | 'high';
}

export default function GlitchText({ children, intensity = 'medium' }: GlitchTextProps) {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!ref.current) return;
    const el = ref.current;
    el.classList.add(styles.glitching);

    const timeout = setTimeout(() => {
      el.classList.remove(styles.glitching);
    }, 500);

    const interval = setInterval(() => {
      if (Math.random() > 0.7) {
        el.classList.add(styles.glitching);
        setTimeout(() => el.classList.remove(styles.glitching), 500);
      }
    }, 3000);

    return () => {
      clearTimeout(timeout);
      clearInterval(interval);
    };
  }, []);

  return (
    <span ref={ref} className={`${styles.text} ${styles[intensity]}`}>
      {children}
    </span>
  );
}

import { useRef, useEffect, useState, type ReactNode } from 'react';
import Typed from 'typed.js';
import styles from './TypedContent.module.css';

interface TypedContentProps {
  text?: string;
  children?: ReactNode;
}

export default function TypedContent({ text, children }: TypedContentProps) {
  const typingRef = useRef<HTMLSpanElement>(null);
  const [showContent, setShowContent] = useState(false);

  useEffect(() => {
    if (!text || !typingRef.current) return;

    const strings: string[] = [];
    const splitText = text.split('。');
    splitText.forEach((str, index) => {
      if (str.trim()) {
        const addEnd = index + 1 === splitText.length ? '' : '。';
        strings.push(`${strings.at(-1) ?? ''}${str}${addEnd}`);
      }
    });

    const typed = new Typed(typingRef.current, {
      strings,
      showCursor: false,
      typeSpeed: 40,
      backDelay: 500,
      onComplete: () => {
        setShowContent(true);
      },
    });

    return () => {
      typed.destroy();
    };
  }, [text]);

  return (
    <div className={styles.wrapper}>
      <span ref={typingRef} className={styles.typing} />
      <div className={`${styles.content} ${showContent ? styles.visible : ''}`}>
        {children}
      </div>
    </div>
  );
}

import { useEffect } from 'react';
import styles from './CyberpunkLightbox.module.css';

interface LightboxProps {
  filename: string;
  onClose: () => void;
}

export default function CyberpunkLightbox({ filename, onClose }: LightboxProps) {
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div className={styles.container} onClick={(e) => e.stopPropagation()}>
        {/* Close corner */}
        <button className={styles.closeBtn} onClick={onClose}>
          [×] CLOSE
        </button>

        {/* Scanline */}
        <div className={styles.scanline} />

        {/* Image with glitch */}
        <div className={styles.imageWrapper}>
          <img
            src={`/assets/photos/${filename}`}
            alt={filename}
            className={styles.image}
          />
          <div className={styles.glitchLayer} />
          <div className={styles.crtOverlay} />
        </div>

        {/* Data footer */}
        <div className={styles.footer}>
          <span className={styles.filename}>{filename.toUpperCase()}</span>
          <span className={styles.pulse}>● ONLINE</span>
        </div>
      </div>
    </div>
  );
}

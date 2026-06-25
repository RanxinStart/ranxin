import { useState, useEffect } from 'react';
import CyberpunkPhotoCard from '../components/modules/CyberpunkPhotoCard';
import CyberpunkLightbox from '../components/modules/CyberpunkLightbox';
import ScanlineOverlay from '../components/layout/ScanlineOverlay';
import ParticleBackground from '../components/modules/ParticleBackground';
import styles from './CyberpunkGallery.module.css';

// Photo files from public/assets/photos/
const PHOTOS = [
  'photo1.jpg', 'photo2.jpg', 'photo3.jpg', 'photo4.jpeg',
  'photo5.jpg', 'photo6.jpg', 'photo7.jpg', 'photo8.jpg',
  'photo9.jpg', 'photo10.jpg', 'photo11.jpg', 'photo12.jpg',
];

export default function CyberpunkGallery() {
  const [selectedPhoto, setSelectedPhoto] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    // Staggered entrance animation
    const timer = setTimeout(() => setLoaded(true), 100);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div className={styles.page}>
      <ScanlineOverlay />
      <ParticleBackground />

      {/* Header */}
      <header className={styles.header}>
        <div className={styles.titleWrapper}>
          <h1 className={styles.title} data-text="CYBER GALLERY">
            <span className={styles.glitchText} data-text="CYBER GALLERY">CYBER GALLERY</span>
          </h1>
          <div className={styles.titleLine}>
            <span className={styles.lineAccent} />
            <span className={styles.lineText}>// ARCHIVE SYSTEM v2.0</span>
            <span className={styles.lineAccent} />
          </div>
        </div>

        <div className={styles.metaRow}>
          <span className={styles.metaItem}>
            <span className={styles.metaLabel}>STATUS</span>
            <span className={`${styles.metaValue} ${styles.pulseGreen}`}>● OPERATIONAL</span>
          </span>
          <span className={styles.metaItem}>
            <span className={styles.metaLabel}>RECORDS</span>
            <span className={styles.metaValue}>{PHOTOS.length} ARCHIVED</span>
          </span>
          <span className={styles.metaItem}>
            <span className={styles.metaLabel}>THREAT LEVEL</span>
            <span className={styles.metaValue}>
              <span className={styles.threatIndicator} />
              MODERATE
            </span>
          </span>
        </div>
      </header>

      {/* Photo Grid */}
      <main className={`${styles.grid} ${loaded ? styles.loaded : ''}`}>
        {PHOTOS.map((photo, index) => (
          <div
            key={`${photo}-${index}`}
            className={styles.gridItem}
            style={{ animationDelay: `${index * 60}ms` }}
          >
            <CyberpunkPhotoCard
              filename={photo}
              index={index}
              onClick={() => setSelectedPhoto(photo)}
            />
          </div>
        ))}
      </main>

      {/* Footer */}
      <footer className={styles.footer}>
        <div className={styles.footerLine}>
          <span className={styles.footerDot} />
          <span className={styles.footerText}>SYSTEM ONLINE</span>
          <span className={styles.footerDot} />
        </div>
        <div className={styles.footerBarcode}>
          {Array.from({ length: 40 }, (_, i) => (
            <span key={i} className={styles.footerBar} style={{ height: `${Math.random() * 8 + 4}px` }} />
          ))}
        </div>
      </footer>

      {/* Lightbox */}
      {selectedPhoto && (
        <CyberpunkLightbox
          filename={selectedPhoto}
          onClose={() => setSelectedPhoto(null)}
        />
      )}
    </div>
  );
}

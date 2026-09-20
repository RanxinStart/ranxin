import { useState, useEffect, useCallback } from 'react';
import { api } from '../api/client';
import type { CyberpunkPhoto } from '../api/types';
import CyberpunkPhotoCard from '../components/modules/CyberpunkPhotoCard';
import CyberpunkLightbox from '../components/modules/CyberpunkLightbox';
import ScanlineOverlay from '../components/layout/ScanlineOverlay';
import ParticleBackground from '../components/modules/ParticleBackground';
import styles from './CyberpunkGallery.module.css';

type LoadState = 'loading' | 'ready' | 'error';

/**
 * dev 环境固定展示的静态日记样例（接口为空或不可达时兜底），
 * 画面引用 public/assets/photos/ 既有图片；id = -1 标记非真实记录。
 */
const DEV_SAMPLE_PHOTO: CyberpunkPhoto = {
  id: -1,
  cos_key: 'dev/sample/first-light.jpg',
  cos_url: '/assets/photos/photo1.jpg',
  filename: 'dev_sample.jpg',
  title: 'FIRST LIGHT',
  description:
    '【DEV 样例】夜色降临时，城市的第一盏霓虹亮起。\n\n' +
    '这条记录是开发环境注入的静态日记数据——用于在没有 COS 配置、没有数据库记录时预览「照片日记」的完整形态：\n' +
    '点击卡片打开画面与文案，管理端（/admin → 图库）可上传真实记录。',
  diary_date: '2026-09-20',
  width: 1920,
  height: 1080,
  size_bytes: 0,
  mime_type: 'image/jpeg',
  sort_order: 0,
  status: 'active',
  source: 'manual',
  uploaded_by: 'dev',
  created_at: '2026-09-20T00:00:00Z',
  updated_at: '2026-09-20T00:00:00Z',
};

export default function CyberpunkGallery() {
  const [photos, setPhotos] = useState<CyberpunkPhoto[]>([]);
  const [selectedPhoto, setSelectedPhoto] = useState<CyberpunkPhoto | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [state, setState] = useState<LoadState>('loading');

  const loadPhotos = useCallback(async () => {
    setState('loading');
    try {
      const data = await api.listCyberpunkPhotos();
      // dev 环境：接口成功但记录为空时，注入静态样例保证始终有展示
      setPhotos(import.meta.env.DEV && data.length === 0 ? [DEV_SAMPLE_PHOTO] : data);
      setState('ready');
    } catch {
      // dev 环境：接口不可达（如后端未启动/COS 未配置）同样回退静态样例
      if (import.meta.env.DEV) {
        setPhotos([DEV_SAMPLE_PHOTO]);
        setState('ready');
      } else {
        setState('error');
      }
    }
  }, []);

  useEffect(() => {
    loadPhotos();
    // Staggered entrance animation
    const timer = setTimeout(() => setLoaded(true), 100);
    return () => clearTimeout(timer);
  }, [loadPhotos]);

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
            <span className={styles.lineText}>// ARCHIVE SYSTEM v3.0 // COS LINK</span>
            <span className={styles.lineAccent} />
          </div>
        </div>

        <div className={styles.metaRow}>
          <span className={styles.metaItem}>
            <span className={styles.metaLabel}>STATUS</span>
            <span className={`${styles.metaValue} ${styles.pulseGreen}`}>
              ● {state === 'loading' ? 'SYNCING' : state === 'error' ? 'LINK ERROR' : 'OPERATIONAL'}
            </span>
          </span>
          <span className={styles.metaItem}>
            <span className={styles.metaLabel}>RECORDS</span>
            <span className={styles.metaValue}>{photos.length} ARCHIVED</span>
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
      {state === 'loading' && (
        <main className={styles.grid}>
          <div className={styles.hudNotice}>▚▚ ESTABLISHING COS UPLINK...</div>
        </main>
      )}

      {state === 'error' && (
        <main className={styles.grid}>
          <div className={styles.hudNotice}>
            [!] DATA LINK FAILED — 记录库不可达
            <button className={styles.retryBtn} onClick={loadPhotos}>[ RETRY SYNC ]</button>
          </div>
        </main>
      )}

      {state === 'ready' && photos.length === 0 && (
        <main className={styles.grid}>
          <div className={styles.hudNotice}>// NO RECORDS FOUND — 档案为空，等待上传</div>
        </main>
      )}

      {state === 'ready' && photos.length > 0 && (
        <main className={`${styles.grid} ${loaded ? styles.loaded : ''}`}>
          {photos.map((photo, index) => (
            <div
              key={photo.id}
              className={styles.gridItem}
              style={{ animationDelay: `${index * 60}ms` }}
            >
              <CyberpunkPhotoCard
                photo={photo}
                index={index}
                onClick={() => setSelectedPhoto(photo)}
              />
            </div>
          ))}
        </main>
      )}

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
          photo={selectedPhoto}
          onClose={() => setSelectedPhoto(null)}
        />
      )}
    </div>
  );
}

import { Link, useLocation } from 'react-router-dom';
import { useCategories } from '../../hooks/useDocs';
import styles from './Sidebar.module.css';

export default function Sidebar() {
  const location = useLocation();
  const { categories, loading } = useCategories();

  return (
    <aside className={styles.sidebar}>
      <div className={styles.header}>
        <span className={styles.headerIcon}>◈</span>
        <span className={styles.headerText}>ARCHIVE</span>
      </div>

      <nav className={styles.nav}>
        <div className={styles.section}>
          <div className={styles.sectionTitle}>CATEGORIES</div>
          {loading ? (
            <div className={styles.item}>Loading...</div>
          ) : (
            categories
              .sort((a, b) => a.slug.localeCompare(b.slug))
              .map((cat) => (
                <Link
                  key={cat.slug}
                  to={`/archive/${cat.slug}`}
                  className={`${styles.item} ${location.pathname.includes(cat.slug) ? styles.active : ''}`}
                >
                  <span className={styles.icon}>{cat.icon}</span>
                  <span className={styles.label}>{cat.title}</span>
                </Link>
              ))
          )}
        </div>
      </nav>

      <div className={styles.footer}>
        <span className={styles.version}>v2.77</span>
      </div>
    </aside>
  );
}

import { Link, useLocation } from 'react-router-dom';
import { useCategories } from '../../hooks/useDocs';
import styles from './Sidebar.module.css';

export default function Sidebar() {
  const location = useLocation();
  const { categories, loading } = useCategories();

  // 按文档数量降序排列，数量相同则按标题字母序
  const sortedCategories = [...categories].sort((a, b) => {
    if (b.doc_count !== a.doc_count) return b.doc_count - a.doc_count;
    return a.title.localeCompare(b.title);
  });

  // 判断「全部」是否处于激活状态（位于归档索引页）
  const isAllActive = location.pathname === '/archive' || location.pathname === '/archive/';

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
            <>
              <Link
                to="/archive"
                className={`${styles.item} ${isAllActive ? styles.active : ''}`}
              >
                <span className={styles.icon}>◈</span>
                <span className={styles.label}>全部</span>
              </Link>
              {sortedCategories.map((cat) => (
                <Link
                  key={cat.slug}
                  to={`/archive/${cat.slug}`}
                  className={`${styles.item} ${location.pathname.includes(cat.slug) ? styles.active : ''}`}
                >
                  <span className={styles.icon}>{cat.icon}</span>
                  <span className={styles.label}>{cat.title}</span>
                </Link>
              ))}
            </>
          )}
        </div>
      </nav>

      <div className={styles.footer}>
        <span className={styles.version}>v2.77</span>
      </div>
    </aside>
  );
}

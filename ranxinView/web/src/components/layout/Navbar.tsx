import { Link, useLocation } from 'react-router-dom';
import styles from './Navbar.module.css';

export default function Navbar() {
  const location = useLocation();

  return (
    <nav className={styles.navbar}>
      <div className={styles.inner}>
        <Link to="/" className={styles.logo}>
          <span className={styles.logoIcon}>◈</span>
          <span className={styles.logoText}>NeonGrid</span>
        </Link>

        <div className={styles.navLinks}>
          <Link
            to="/archive"
            className={`${styles.navLink} ${location.pathname.startsWith('/archive') ? styles.active : ''}`}
          >
            ARCHIVE
          </Link>
          <Link
            to="/cyberpunk"
            className={`${styles.navLink} ${location.pathname === '/cyberpunk' ? styles.active : ''}`}
          >
            GALLERY
          </Link>
          <Link
            to="/outro"
            className={`${styles.navLink} ${location.pathname === '/outro' ? styles.active : ''}`}
          >
            STATUS
          </Link>
        </div>

        <div className={styles.terminal}>
          <span className={styles.terminalPrompt}>❯</span>
          <span className={styles.terminalCursor} />
        </div>
      </div>
    </nav>
  );
}

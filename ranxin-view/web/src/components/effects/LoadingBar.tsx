import styles from './LoadingBar.module.css';

interface LoadingBarProps {
  progress?: number;
}

export default function LoadingBar({ progress = 0 }: LoadingBarProps) {
  return (
    <div className={styles.container}>
      <div className={styles.track}>
        <div
          className={styles.bar}
          style={{ width: `${Math.min(100, Math.max(0, progress))}%` }}
        />
      </div>
    </div>
  );
}

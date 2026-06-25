import type { HTMLAttributes } from 'react';
import styles from './Modal.module.css';

interface ModalProps extends HTMLAttributes<HTMLDivElement> {
  isOpen: boolean;
  onClose: () => void;
}

export default function Modal({
  isOpen,
  onClose,
  className = '',
  children,
  ...props
}: ModalProps) {
  if (!isOpen) return null;

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div
        className={`${styles.modal} ${className}`}
        onClick={(e) => e.stopPropagation()}
        {...props}
      >
        <button className={styles.close} onClick={onClose}>×</button>
        {children}
      </div>
    </div>
  );
}

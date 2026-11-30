import React, { useState } from 'react';
import {
  Database,
  RefreshCw,
  CheckCircle2,
  Download
} from 'lucide-react';
import { exportFirestoreFullBackup } from '../services/firestoreService';
import { showToast } from '../utils/toast';

interface MigrationBackupPanelProps {
  onMigrationComplete?: () => Promise<void>;
}

export const MigrationBackupPanel: React.FC<MigrationBackupPanelProps> = () => {
  const [isBackingUp, setIsBackingUp] = useState<boolean>(false);

  const handleDownloadBackup = async () => {
    setIsBackingUp(true);
    const res = await exportFirestoreFullBackup();
    setIsBackingUp(false);
    if (res.success && res.json && res.filename) {
      const blob = new Blob([res.json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = res.filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast('success', `Downloaded ${res.filename}`);
    } else {
      showToast('error', res.error || 'Backup export failed.');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Active Database Engine Card (Firebase Cloud Firestore Only) */}
      <div
        style={{
          background: 'var(--theme-card-bg)',
          borderRadius: '0.625rem',
          border: '1px solid var(--theme-border)',
          padding: '1.25rem 1.5rem'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Database size={18} color="#3b82f6" />
              <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: 'var(--theme-text)' }}>
                Active Database Engine
              </h3>
            </div>
            <p style={{ margin: '0.35rem 0 0', fontSize: '0.8125rem', color: 'var(--theme-text-muted)' }}>
              Connected exclusively to{' '}
              <strong style={{ color: '#10b981' }}>
                Firebase Cloud Firestore
              </strong>{' '}
              with real-time synchronization and offline local caching.
            </p>
          </div>

          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
              padding: '0.4rem 0.85rem',
              borderRadius: '9999px',
              border: '1px solid rgba(16, 185, 129, 0.35)',
              backgroundColor: 'rgba(16, 185, 129, 0.12)',
              color: '#10b981',
              fontSize: '0.75rem',
              fontWeight: 700
            }}
          >
            <CheckCircle2 size={14} />
            <span>Cloud Firestore Active</span>
          </span>
        </div>
      </div>

      {/* Full JSON Database Backup */}
      <div
        style={{
          background: 'var(--theme-card-bg)',
          borderRadius: '0.625rem',
          border: '1px solid var(--theme-border)',
          padding: '1.25rem 1.5rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '1rem'
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Download size={18} color="#10b981" />
            <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: 'var(--theme-text)' }}>
              Full Database Backup (.json)
            </h3>
          </div>
          <p style={{ margin: '0.3rem 0 0', fontSize: '0.8125rem', color: 'var(--theme-text-muted)' }}>
            Downloads a complete JSON snapshot of all books, verses, comments, team roles, and permissions.
          </p>
        </div>

        <button
          type="button"
          onClick={handleDownloadBackup}
          disabled={isBackingUp}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.45rem',
            padding: '0.55rem 1rem',
            borderRadius: '0.375rem',
            border: 'none',
            backgroundColor: '#059669',
            color: '#ffffff',
            fontSize: '0.8125rem',
            fontWeight: 700,
            cursor: isBackingUp ? 'not-allowed' : 'pointer'
          }}
        >
          {isBackingUp ? <RefreshCw size={14} className="animate-spin" /> : <Download size={15} />}
          <span>{isBackingUp ? 'Exporting Backup…' : 'Download Full JSON Backup'}</span>
        </button>
      </div>
    </div>
  );
};

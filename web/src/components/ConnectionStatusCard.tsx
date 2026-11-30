import React, { useState, useEffect } from 'react';
import { RefreshCw, WifiOff } from 'lucide-react';
import { getBackendMode } from '../services/firestoreService';
import { showToast } from '../utils/toast';

interface ConnectionStatusCardProps {
  isLiveConnected: boolean;
  onRefreshData?: () => Promise<void>;
  onOpenConnectionModal?: () => void;
  compact?: boolean;
}

/**
 * Shared Database & Sync status card for Desktop, Mobile, and Tablet Settings.
 * Displays live Cloud Firestore connection vs offline local cache state.
 */
export const ConnectionStatusCard: React.FC<ConnectionStatusCardProps> = ({
  isLiveConnected,
  onRefreshData,
  onOpenConnectionModal,
  compact = false
}) => {
  const isFirestoreMode = getBackendMode() === 'firestore';
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  if (isFirestoreMode) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: compact ? '0.875rem' : '1.25rem' }}>
        <div
          style={{
            background: 'var(--theme-card-bg, #ffffff)',
            borderRadius: '0.625rem',
            border: '1px solid var(--theme-border, #e2e8f0)',
            padding: compact ? '0.95rem' : '1.25rem 1.5rem',
            boxShadow: '0 1px 3px rgba(0,0,0,0.05)'
          }}
        >
          <h3 style={{ margin: '0 0 0.4rem 0', fontSize: compact ? '0.9rem' : '1rem', fontWeight: 700, color: 'var(--theme-text, #0f172a)' }}>
            Cloud Firestore Synchronization
          </h3>
          <p style={{ margin: '0 0 0.875rem 0', fontSize: compact ? '0.75rem' : '0.8125rem', color: 'var(--theme-text-muted, #64748b)', lineHeight: 1.5 }}>
            Your workspace is connected exclusively to Firebase Cloud Firestore. While online, all drafts, 4-discipline reviews, committee consensus, team directory changes, and permissions sync live across every device.
          </p>

          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.75rem',
              padding: compact ? '0.7rem 0.85rem' : '0.85rem 1.25rem',
              borderRadius: '0.5rem',
              backgroundColor: isOnline ? 'rgba(16, 185, 129, 0.12)' : 'rgba(245, 158, 11, 0.12)',
              border: `1px solid ${isOnline ? 'rgba(16, 185, 129, 0.3)' : 'rgba(245, 158, 11, 0.35)'}`,
              marginBottom: 0
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem' }}>
              {isOnline ? (
                <span
                  style={{
                    width: '10px',
                    height: '10px',
                    borderRadius: '50%',
                    backgroundColor: '#22c55e',
                    flexShrink: 0
                  }}
                />
              ) : (
                <WifiOff size={15} color="#f59e0b" style={{ flexShrink: 0 }} />
              )}
              <div>
                <b style={{ color: isOnline ? '#10b981' : '#f59e0b', fontSize: compact ? '0.8125rem' : '0.875rem', display: 'block' }}>
                  {isOnline ? 'Connected to Cloud Firestore (Live Sync)' : 'Offline Mode — Using Local Cache'}
                </b>
                <p style={{ margin: 0, fontSize: '0.75rem', color: 'var(--theme-text-muted)' }}>
                  {isOnline
                    ? 'Real-time listeners active · Automatic cross-device synchronization.'
                    : 'No internet detected. Previously loaded data & KJV scripture are cached locally; edits queue and sync automatically when back online.'}
                </p>
              </div>
            </div>

            {onRefreshData && isOnline && (
              <button
                type="button"
                onClick={async () => {
                  await onRefreshData();
                  showToast('success', 'Workspace data refreshed!');
                }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  padding: '0.45rem 0.85rem',
                  backgroundColor: '#0284c7',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '0.375rem',
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
              >
                <RefreshCw size={13} />
                <span>Refresh Snapshot</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: compact ? '0.875rem' : '1.25rem' }}>
      <div
        style={{
          background: 'var(--theme-card-bg, #ffffff)',
          borderRadius: '0.625rem',
          border: '1px solid var(--theme-border, #e2e8f0)',
          padding: compact ? '0.95rem' : '1.25rem 1.5rem',
          boxShadow: '0 1px 3px rgba(0,0,0,0.05)'
        }}
      >
        <h3 style={{ margin: '0 0 0.45rem 0', fontSize: compact ? '0.9rem' : '1rem', fontWeight: 700, color: 'var(--theme-text, #0f172a)' }}>
          Google Sheets Headless Bridge Connection
        </h3>
        <p style={{ margin: '0 0 0.875rem 0', fontSize: compact ? '0.75rem' : '0.8125rem', color: 'var(--theme-text-muted, #64748b)' }}>
          Configure and test the Google Apps Script Web App JSON API endpoint connecting this app to your Google Spreadsheet.
        </p>

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
            padding: compact ? '0.7rem 0.85rem' : '0.85rem 1.25rem',
            borderRadius: '0.5rem',
            backgroundColor: isLiveConnected ? 'rgba(16, 185, 129, 0.12)' : 'rgba(245, 158, 11, 0.12)',
            border: `1px solid ${isLiveConnected ? 'rgba(16, 185, 129, 0.35)' : 'rgba(245, 158, 11, 0.35)'}`,
            marginBottom: '0.875rem'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem' }}>
            <span
              style={{
                width: '10px',
                height: '10px',
                borderRadius: '50%',
                backgroundColor: isLiveConnected ? '#22c55e' : '#f59e0b',
                flexShrink: 0
              }}
            />
            <div>
              <b style={{ color: isLiveConnected ? '#10b981' : '#f59e0b', fontSize: compact ? '0.8125rem' : '0.875rem', display: 'block' }}>
                {isLiveConnected ? 'Connected to Live Google Spreadsheet' : 'Offline Cache Mode (No Sheets URL Set)'}
              </b>
              <p style={{ margin: 0, fontSize: '0.75rem', color: 'var(--theme-text-muted)' }}>
                {isLiveConnected
                  ? 'All reviews, comments, and imports write directly to Google Sheets.'
                  : 'Using local canonical King James datasets until a live backend URL is configured.'}
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            {onRefreshData && (
              <button
                type="button"
                onClick={async () => {
                  await onRefreshData();
                  showToast('success', 'Workspace data refreshed!');
                }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  padding: '0.45rem 0.85rem',
                  backgroundColor: '#0284c7',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '0.375rem',
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
              >
                <RefreshCw size={13} />
                <span>Reload Data</span>
              </button>
            )}

            {onOpenConnectionModal && (
              <button
                type="button"
                onClick={onOpenConnectionModal}
                style={{
                  padding: '0.45rem 0.85rem',
                  backgroundColor: '#0f172a',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '0.375rem',
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                Configure API URL
              </button>
            )}
          </div>
        </div>

        <div style={{ borderTop: '1px solid var(--theme-border)', paddingTop: '0.875rem' }}>
          <h4 style={{ margin: '0 0 0.4rem 0', fontSize: '0.8125rem', fontWeight: 700, color: 'var(--theme-text)' }}>
            Auto-Sync Installable Triggers
          </h4>
          <p style={{ margin: 0, fontSize: '0.75rem', color: 'var(--theme-text-muted)', lineHeight: 1.5 }}>
            Whenever team members or Google emails are modified in the Google Sheet team config, Apps Script automatically re-syncs column edit protections across all active translation sheets.
          </p>
        </div>
      </div>
    </div>
  );
};

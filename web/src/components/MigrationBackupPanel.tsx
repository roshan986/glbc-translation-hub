import React, { useState } from 'react';
import {
  Database,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Download,
  Sparkles,
  ArrowRightLeft,
  Trash2
} from 'lucide-react';
import { getAppsScriptUrl } from '../services/api';
import {
  runSheetToFirestoreMigration,
  exportFirestoreFullBackup,
  getBackendMode,
  setBackendMode,
  type MigrationSummary
} from '../services/firestoreService';
import { useAuth } from '../contexts/AuthContext';
import { showToast } from '../utils/toast';

interface MigrationBackupPanelProps {
  onMigrationComplete?: () => Promise<void>;
}

export const MigrationBackupPanel: React.FC<MigrationBackupPanelProps> = ({
  onMigrationComplete
}) => {
  const { authUser, isSuperAdmin, hasAdminAccess } = useAuth();
  const [backendMode, setLocalBackendMode] = useState<'firestore' | 'sheets'>(() => getBackendMode());
  const [appsScriptUrl, setAppsScriptUrl] = useState<string>(() => getAppsScriptUrl());
  const [scrubTestArtifacts, setScrubTestArtifacts] = useState<boolean>(true);
  const [isDryRunning, setIsDryRunning] = useState<boolean>(false);
  const [isMigrating, setIsMigrating] = useState<boolean>(false);
  const [isBackingUp, setIsBackingUp] = useState<boolean>(false);
  const [progressMsg, setProgressMsg] = useState<string>('');
  const [dryRunSummary, setDryRunSummary] = useState<MigrationSummary | null>(null);
  const [migrationError, setMigrationError] = useState<string | null>(null);
  const [migrationDone, setMigrationDone] = useState<MigrationSummary | null>(null);

  const adminEmail = (authUser?.email || import.meta.env.VITE_ADMIN_EMAIL || 'roshcrst@gmail.com').toLowerCase();
  const canOperate = isSuperAdmin || hasAdminAccess;

  const handleToggleBackend = async (nextMode: 'firestore' | 'sheets') => {
    setBackendMode(nextMode);
    setLocalBackendMode(nextMode);
    showToast('success', `Active database switched to ${nextMode === 'firestore' ? 'Cloud Firestore' : 'Google Sheets'}.`);
    if (onMigrationComplete) await onMigrationComplete();
  };

  const handleDryRun = async () => {
    setIsDryRunning(true);
    setMigrationError(null);
    setMigrationDone(null);
    setProgressMsg('Inspecting live Google Sheets…');
    const res = await runSheetToFirestoreMigration({
      appsScriptUrl,
      adminEmail,
      scrubTestArtifacts,
      dryRun: true,
      onProgress: setProgressMsg
    });
    setIsDryRunning(false);
    if (res.success && res.summary) {
      setDryRunSummary(res.summary);
    } else {
      setMigrationError(res.error || 'Dry run failed.');
    }
  };

  const handleExecuteMigration = async () => {
    if (!canOperate) {
      showToast('warning', 'Only Admins can run database migration.');
      return;
    }
    setIsMigrating(true);
    setMigrationError(null);
    setProgressMsg('Starting Google Sheets → Cloud Firestore migration…');
    const res = await runSheetToFirestoreMigration({
      appsScriptUrl,
      adminEmail,
      scrubTestArtifacts,
      dryRun: false,
      onProgress: setProgressMsg
    });
    setIsMigrating(false);
    if (res.success && res.summary) {
      setMigrationDone(res.summary);
      setLocalBackendMode('firestore');
      showToast('success', 'Migration complete! Cloud Firestore is now your live backend.');
      if (onMigrationComplete) await onMigrationComplete();
    } else {
      setMigrationError(res.error || 'Migration failed.');
    }
  };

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
      {/* Active Backend Mode Card */}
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
                Active Database Engine ($0/Month Tier)
              </h3>
            </div>
            <p style={{ margin: '0.35rem 0 0', fontSize: '0.8125rem', color: 'var(--theme-text-muted)' }}>
              Currently reading &amp; writing via:{' '}
              <strong style={{ color: backendMode === 'firestore' ? '#10b981' : '#f59e0b' }}>
                {backendMode === 'firestore' ? 'Cloud Firestore (Real-Time NoSQL)' : 'Google Sheets (Legacy Apps Script)'}
              </strong>
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <button
              type="button"
              onClick={() => handleToggleBackend('firestore')}
              style={{
                padding: '0.45rem 0.85rem',
                borderRadius: '0.375rem',
                border: `1px solid ${backendMode === 'firestore' ? '#10b981' : 'var(--theme-border)'}`,
                backgroundColor: backendMode === 'firestore' ? '#059669' : 'var(--theme-box-bg)',
                color: backendMode === 'firestore' ? '#ffffff' : 'var(--theme-text)',
                fontSize: '0.75rem',
                fontWeight: 700,
                cursor: 'pointer'
              }}
            >
              Use Cloud Firestore
            </button>
            <button
              type="button"
              onClick={() => handleToggleBackend('sheets')}
              style={{
                padding: '0.45rem 0.85rem',
                borderRadius: '0.375rem',
                border: `1px solid ${backendMode === 'sheets' ? '#f59e0b' : 'var(--theme-border)'}`,
                backgroundColor: backendMode === 'sheets' ? '#d97706' : 'var(--theme-box-bg)',
                color: backendMode === 'sheets' ? '#ffffff' : 'var(--theme-text)',
                fontSize: '0.75rem',
                fontWeight: 700,
                cursor: 'pointer'
              }}
            >
              Use Google Sheets
            </button>
          </div>
        </div>
      </div>

      {/* One-Time Migration Wizard */}
      <div
        style={{
          background: 'var(--theme-card-bg)',
          borderRadius: '0.625rem',
          border: '1px solid var(--theme-border)',
          padding: '1.25rem 1.5rem'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
          <ArrowRightLeft size={18} color="#8b5cf6" />
          <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: 'var(--theme-text)' }}>
            One-Time Google Sheets → Cloud Firestore Migration Wizard
          </h3>
        </div>
        <p style={{ margin: '0 0 1rem 0', fontSize: '0.8125rem', color: 'var(--theme-text-muted)' }}>
          Imports all active Books, Verses (preserving Drafter colors &amp; tables), Team Config roles, RBAC permissions, and review threads into Cloud Firestore. Your existing Google Sheet is never modified or deleted.
        </p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: 'var(--theme-text-muted)', marginBottom: '0.25rem' }}>
              Source Google Apps Script Web App URL
            </label>
            <input
              type="text"
              value={appsScriptUrl}
              onChange={(e) => setAppsScriptUrl(e.target.value)}
              placeholder="https://script.google.com/macros/s/.../exec"
              style={{
                width: '100%',
                padding: '0.5rem 0.75rem',
                borderRadius: '0.375rem',
                border: '1px solid var(--theme-border)',
                backgroundColor: 'var(--theme-input-bg)',
                color: 'var(--theme-text)',
                fontSize: '0.8125rem',
                fontFamily: 'monospace'
              }}
            />
          </div>

          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.8125rem', color: 'var(--theme-text)', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={scrubTestArtifacts}
              onChange={(e) => setScrubTestArtifacts(e.target.checked)}
            />
            <Trash2 size={14} color="#f59e0b" />
            <span>
              Scrub legacy test artifacts during import (<code>Dr. Paul</code>, <code>Anita</code>, <code>Fr. Thomas</code>, <code>Demo</code>)
            </span>
          </label>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={handleDryRun}
              disabled={isDryRunning || isMigrating || !canOperate}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                padding: '0.5rem 0.95rem',
                borderRadius: '0.375rem',
                border: '1px solid var(--theme-border)',
                backgroundColor: 'var(--theme-box-bg)',
                color: 'var(--theme-text)',
                fontSize: '0.8125rem',
                fontWeight: 700,
                cursor: isDryRunning || !canOperate ? 'not-allowed' : 'pointer'
              }}
            >
              {isDryRunning ? <RefreshCw size={14} className="animate-spin" /> : <Sparkles size={14} />}
              <span>1. Preview Migration (Dry Run)</span>
            </button>

            <button
              type="button"
              onClick={handleExecuteMigration}
              disabled={isMigrating || isDryRunning || !canOperate}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                padding: '0.5rem 1rem',
                borderRadius: '0.375rem',
                border: 'none',
                backgroundColor: '#2563eb',
                color: '#ffffff',
                fontSize: '0.8125rem',
                fontWeight: 700,
                cursor: isMigrating || !canOperate ? 'not-allowed' : 'pointer'
              }}
            >
              {isMigrating ? <RefreshCw size={14} className="animate-spin" /> : <Database size={14} />}
              <span>2. Migrate Live Sheet → Firestore</span>
            </button>
          </div>

          {progressMsg && (
            <div style={{ fontSize: '0.75rem', color: '#60a5fa', fontFamily: 'monospace' }}>
              {progressMsg}
            </div>
          )}

          {migrationError && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.65rem 0.85rem', borderRadius: '0.375rem', backgroundColor: 'rgba(239, 68, 68, 0.12)', border: '1px solid rgba(239, 68, 68, 0.35)', color: '#f87171', fontSize: '0.8125rem' }}>
              <AlertTriangle size={16} />
              <span>{migrationError}</span>
            </div>
          )}

          {(dryRunSummary || migrationDone) && (
            <div
              style={{
                padding: '0.85rem 1rem',
                borderRadius: '0.5rem',
                backgroundColor: migrationDone ? 'rgba(16, 185, 129, 0.12)' : 'var(--theme-box-bg)',
                border: `1px solid ${migrationDone ? 'rgba(16, 185, 129, 0.35)' : 'var(--theme-border)'}`,
                fontSize: '0.8125rem',
                color: 'var(--theme-text)'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: 700, marginBottom: '0.35rem' }}>
                <CheckCircle2 size={16} color={migrationDone ? '#10b981' : '#3b82f6'} />
                <span>{migrationDone ? 'Migration Completed Successfully!' : 'Dry-Run Preview Summary'}</span>
              </div>
              {(() => {
                const s = migrationDone || dryRunSummary!;
                return (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem', fontSize: '0.75rem', color: 'var(--theme-text-muted)' }}>
                    <span>Books: <strong style={{ color: 'var(--theme-text)' }}>{s.booksCount}</strong> ({s.books.join(', ')})</span>
                    <span>Team Members: <strong style={{ color: 'var(--theme-text)' }}>{s.teamCount}</strong></span>
                    <span>Active Verses: <strong style={{ color: 'var(--theme-text)' }}>{s.versesCount}</strong></span>
                    <span>Comments &amp; Approvals: <strong style={{ color: 'var(--theme-text)' }}>{s.commentsCount}</strong></span>
                    <span>Test Artifacts Scrubbed: <strong style={{ color: '#f59e0b' }}>{s.scrubbedArtifactsCount}</strong></span>
                  </div>
                );
              })()}
            </div>
          )}
        </div>
      </div>

      {/* Free $0 JSON Full Backup */}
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
              Free Full Database Backup (.json)
            </h3>
          </div>
          <p style={{ margin: '0.3rem 0 0', fontSize: '0.8125rem', color: 'var(--theme-text-muted)' }}>
            Downloads a complete JSON snapshot of all Firestore books, verses, comments, team roles, and RBAC rules ($0 cost, no Blaze billing required).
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

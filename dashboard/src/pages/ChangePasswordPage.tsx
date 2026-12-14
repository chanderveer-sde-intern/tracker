import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { errorMessage } from '../api';
import { useAuth } from '../AuthContext';

export function ChangePasswordPage({ forced = false }: { forced?: boolean }) {
  const { email, projectName, changePassword, logout } = useAuth();
  const navigate = useNavigate();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  const hasMinLen = newPassword.length >= 8;
  const isDifferent = Boolean(newPassword) && newPassword !== currentPassword;
  const matchesConfirm = Boolean(confirmPassword) && newPassword === confirmPassword;
  const canSubmit = hasMinLen && isDifferent && matchesConfirm && Boolean(currentPassword) && !busy;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaved(false);

    if (!hasMinLen) {
      setError('New password must be at least 8 characters.');
      return;
    }
    if (!isDifferent) {
      setError('New password must be different from your current password.');
      return;
    }
    if (!matchesConfirm) {
      setError('New password and confirmation do not match.');
      return;
    }

    setBusy(true);
    try {
      await changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setSaved(true);
      if (forced) navigate('/sessions', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const card = (
    <form className="card security-card" onSubmit={submit}>
      <div className="auth-header">
        <span className="auth-badge">{forced ? 'First Login Required' : 'Account Security'}</span>
        <h1>{forced ? 'Create your new password' : 'Change password'}</h1>
        <p className="muted">
          {forced
            ? `Hi ${email}, update your temporary password to unlock ${projectName ?? 'your project'}.`
            : `Updating password for ${email}${projectName ? ` (${projectName})` : ''}`}
        </p>
      </div>

      <label>
        Current password
        <div className="input-group">
          <input
            type={showCurrent ? 'text' : 'password'}
            placeholder="Enter current password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            required
            autoFocus
          />
          <button
            type="button"
            className="ghost small toggle-vis"
            onClick={() => setShowCurrent((v) => !v)}
          >
            {showCurrent ? 'Hide' : 'Show'}
          </button>
        </div>
      </label>

      <label>
        New password
        <div className="input-group">
          <input
            type={showNew ? 'text' : 'password'}
            placeholder="At least 8 characters"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            required
            minLength={8}
          />
          <button
            type="button"
            className="ghost small toggle-vis"
            onClick={() => setShowNew((v) => !v)}
          >
            {showNew ? 'Hide' : 'Show'}
          </button>
        </div>
      </label>

      <label>
        Confirm new password
        <input
          type={showNew ? 'text' : 'password'}
          placeholder="Re-enter new password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          required
          minLength={8}
        />
      </label>

      <ul className="pw-rules">
        <li className={hasMinLen ? 'ok' : ''}>{hasMinLen ? '✓' : '○'} At least 8 characters</li>
        <li className={isDifferent ? 'ok' : ''}>{isDifferent ? '✓' : '○'} Different from current password</li>
        <li className={matchesConfirm ? 'ok' : ''}>{matchesConfirm ? '✓' : '○'} Passwords match</li>
      </ul>

      {error && <p className="error">{error}</p>}
      {saved && !forced && (
        <div className="success-box">
          <span>Password updated successfully.</span>
          <Link to="/sessions">Go to Sessions →</Link>
        </div>
      )}

      <div className="row between">
        <button disabled={!canSubmit}>{busy ? 'Updating...' : 'Update password'}</button>
        {forced ? (
          <button type="button" className="ghost" onClick={logout}>
            Log out
          </button>
        ) : (
          <Link to="/sessions" className="ghost-link">
            Back to sessions
          </Link>
        )}
      </div>
    </form>
  );

  return forced ? <div className="login-wrap">{card}</div> : <div className="security-wrap">{card}</div>;
}

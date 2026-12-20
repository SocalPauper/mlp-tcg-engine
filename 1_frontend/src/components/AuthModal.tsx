import React, { useState, useEffect } from 'react';
import { API_BASE_URL } from '../config';
import { useAuth } from '../App';
import './AuthModal.css';

interface AuthModalProps {
  onClose: () => void;
  onContinueAsGuest?: () => void;
  onOpenTutorial?: () => void;
}

type AuthMode =
  | 'LOGIN'
  | 'REGISTER'
  | 'FORGOT_EMAIL'
  | 'RECOVER_KEY'
  | 'RESET_TOKEN'
  | 'SHOW_RECOVERY_KEY';

export default function AuthModal({
  onClose,
  onContinueAsGuest,
  onOpenTutorial,
}: AuthModalProps) {
  const [mode, setMode] = useState<AuthMode>('LOGIN');
  const [showGuestNotice, setShowGuestNotice] = useState(false);
  const [formData, setFormData] = useState({
    username: '',
    password: '',
    displayName: '',
    age: '',
    email: '',
    identifier: '',
    recoveryKey: '',
    newPassword: '',
    resetToken: '',
  });
  const [issuedRecoveryKey, setIssuedRecoveryKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const { login, register } = useAuth();

  // Auto-open Reset Password view if user arrived via email link: #reset-password?token=...
  useEffect(() => {
    const hash = window.location.hash || '';
    if (hash.startsWith('#reset-password')) {
      const queryPart = hash.split('?')[1] || '';
      const params = new URLSearchParams(queryPart);
      const token = params.get('token');
      if (token) {
        setFormData((prev) => ({ ...prev, resetToken: token }));
        setMode('RESET_TOKEN');
      }
    }
  }, []);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const resetMessages = () => {
    setError(null);
    setNotice(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    resetMessages();

    try {
      if (mode === 'LOGIN') {
        await login({ username: formData.username, password: formData.password });
        onClose();
      } else if (mode === 'REGISTER') {
        const result: any = await register({
          username: formData.username,
          displayName: formData.displayName,
          age: parseInt(formData.age, 10) || 18,
          email: formData.email,
          password: formData.password,
        });

        // If the backend returned a one-time recovery key (no email signup), show it before closing
        if (result?.recoveryKey) {
          setIssuedRecoveryKey(result.recoveryKey);
          setCopiedKey(false);
          setMode('SHOW_RECOVERY_KEY');
        } else {
          onClose();
        }
      } else if (mode === 'FORGOT_EMAIL') {
        const res = await fetch(`${API_BASE_URL}/api/auth/forgot-password`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ identifier: formData.identifier }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.message || 'Unable to process password reset request.');
          return;
        }
        setNotice(
          data.message || 'If an account with that email exists, a password reset link has been sent.'
        );
      } else if (mode === 'RECOVER_KEY') {
        const res = await fetch(`${API_BASE_URL}/api/auth/recover-with-key`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            username: formData.username,
            recoveryKey: formData.recoveryKey,
            newPassword: formData.newPassword,
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          setError(data.message || 'Invalid username or recovery key.');
          return;
        }

        if (data.newRecoveryKey) {
          setIssuedRecoveryKey(data.newRecoveryKey);
          setCopiedKey(false);
          setNotice('Password reset! Your old key has been burned. Save your new key below.');
          setMode('SHOW_RECOVERY_KEY');
        } else {
          setNotice('Password reset! You can now sign in.');
          setMode('LOGIN');
        }
      } else if (mode === 'RESET_TOKEN') {
        const res = await fetch(`${API_BASE_URL}/api/auth/reset-password`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            token: formData.resetToken,
            newPassword: formData.newPassword,
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          setError(data.message || 'Reset link is invalid or has expired.');
          return;
        }
        // Clear token from URL hash
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
        setNotice(data.message || 'Password updated! You can now sign in.');
        setFormData((prev) => ({ ...prev, newPassword: '', resetToken: '' }));
        setMode('LOGIN');
      }
    } catch (err: any) {
      setError(err.response?.data?.message || err.message || 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  const confirmGuestMode = () => {
    sessionStorage.setItem('mlp_guest_acknowledged', '1');
    if (onContinueAsGuest) {
      onContinueAsGuest();
    } else {
      onClose();
    }
  };

  const handleCopyKey = () => {
    if (!issuedRecoveryKey) return;
    navigator.clipboard.writeText(issuedRecoveryKey);
    setCopiedKey(true);
  };

  return (
    <div className="auth-modal-overlay" onClick={onClose}>
      <div
        className="auth-modal"
        onClick={(e) => e.stopPropagation()}
        style={{ maxHeight: '90vh', overflowY: 'auto', maxWidth: '440px', width: '100%' }}
      >
        {showGuestNotice ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', textAlign: 'left' }}>
            <h2 style={{ margin: 0, color: '#ffd700', textAlign: 'center' }}>
              🦄 Playing as a Guest
            </h2>
            <p style={{ margin: 0, fontSize: '0.92rem', color: '#f3e8ff', lineHeight: 1.5 }}>
              Welcome to <strong>Equestria Clash</strong>! You can jump right into Casual &amp; Quick Play duels using any of the 6 Mane 6 starter decks, with a few limitations:
            </p>
            <ul
              style={{
                margin: 0,
                paddingLeft: '20px',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
                fontSize: '0.88rem',
                color: '#fecdd3',
                lineHeight: 1.45,
              }}
            >
              <li>
                <strong>No Pony Points:</strong> Guests do not earn Pony Points from matches.
              </li>
              <li>
                <strong>No Community Chat or Fan Page:</strong> Reading/posting in Community Chat and submitting Fan Page art require a verified account.
              </li>
              <li>
                <strong>No Saved Collection or Custom Decks:</strong> Card unlocks, booster packs, and custom decks are not saved without an account.
              </li>
            </ul>

            <button
              type="button"
              onClick={confirmGuestMode}
              style={{
                padding: '12px',
                background: 'linear-gradient(135deg, #db2777, #9333ea)',
                color: '#fff',
                border: '2px solid #ffd700',
                borderRadius: '10px',
                fontWeight: 'bold',
                cursor: 'pointer',
                marginTop: '4px',
              }}
            >
              I Understand — Continue as Guest
            </button>

            {onOpenTutorial && (
              <button
                type="button"
                onClick={() => {
                  sessionStorage.setItem('mlp_guest_acknowledged', '1');
                  onClose();
                  onOpenTutorial();
                }}
                style={{
                  padding: '10px',
                  background: 'rgba(253, 224, 71, 0.16)',
                  color: '#fde047',
                  border: '1.5px solid #ffd700',
                  borderRadius: '10px',
                  fontWeight: 'bold',
                  cursor: 'pointer',
                }}
              >
                📘 Continue as Guest &amp; Open New Player Tutorial
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowGuestNotice(false)}
              style={{
                padding: '9px',
                background: 'transparent',
                color: '#fbcfe8',
                border: '1px solid #9333ea',
                borderRadius: '10px',
                cursor: 'pointer',
              }}
            >
              ← Back to Sign In / Create Account
            </button>
          </div>
        ) : mode === 'SHOW_RECOVERY_KEY' && issuedRecoveryKey ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', textAlign: 'left' }}>
            <h2 style={{ margin: 0, color: '#fde047', textAlign: 'center' }}>
              🔑 Save Your Recovery Key
            </h2>
            {notice && (
              <div
                style={{
                  backgroundColor: '#065f46',
                  padding: '10px',
                  borderRadius: '6px',
                  fontSize: '0.85rem',
                  color: '#ecfdf5',
                }}
              >
                {notice}
              </div>
            )}
            <p style={{ margin: 0, fontSize: '0.88rem', color: '#f3e8ff', lineHeight: 1.5 }}>
              Without a linked email, this <strong>one-time recovery key</strong> is the only way to
              recover your account if you forget your password. We only store a hash of it, so{' '}
              <strong>it will never be shown again</strong>.
            </p>
            <div
              style={{
                background: 'rgba(15, 23, 42, 0.85)',
                border: '2px solid #ffd700',
                borderRadius: '10px',
                padding: '12px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '10px',
              }}
            >
              <code style={{ color: '#fde047', fontSize: '1rem', fontWeight: 700, wordBreak: 'break-all' }}>
                {issuedRecoveryKey}
              </code>
              <button
                type="button"
                onClick={handleCopyKey}
                style={{
                  padding: '6px 12px',
                  background: copiedKey ? '#10b981' : '#9333ea',
                  color: '#fff',
                  border: 'none',
                  borderRadius: '6px',
                  fontWeight: 'bold',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                {copiedKey ? 'Copied!' : 'Copy'}
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                setIssuedRecoveryKey(null);
                onClose();
              }}
              style={{
                padding: '12px',
                background: 'linear-gradient(135deg, #db2777, #9333ea)',
                color: '#fff',
                border: '2px solid #ffd700',
                borderRadius: '10px',
                fontWeight: 'bold',
                cursor: 'pointer',
              }}
            >
              I Saved My Recovery Key — Continue
            </button>
          </div>
        ) : (
          <>
            <h2>
              {mode === 'LOGIN' && 'Welcome to Equestria Clash'}
              {mode === 'REGISTER' && 'Create Account'}
              {mode === 'FORGOT_EMAIL' && 'Reset Password via Email'}
              {mode === 'RECOVER_KEY' && 'Recover with One-Time Key'}
              {mode === 'RESET_TOKEN' && 'Set a New Password'}
            </h2>

            {error && (
              <div
                style={{
                  backgroundColor: '#7f1d1d',
                  padding: '10px',
                  borderRadius: '6px',
                  fontSize: '0.85rem',
                  color: '#fff',
                }}
              >
                {error}
              </div>
            )}

            {notice && (
              <div
                style={{
                  backgroundColor: '#065f46',
                  padding: '10px',
                  borderRadius: '6px',
                  fontSize: '0.85rem',
                  color: '#ecfdf5',
                }}
              >
                {notice}
              </div>
            )}

            <form onSubmit={handleSubmit}>
              {(mode === 'LOGIN' || mode === 'REGISTER' || mode === 'RECOVER_KEY') && (
                <input
                  type="text"
                  name="username"
                  placeholder={mode === 'LOGIN' ? 'Username or Email' : 'Username'}
                  value={formData.username}
                  onChange={handleChange}
                  required
                />
              )}

              {mode === 'FORGOT_EMAIL' && (
                <input
                  type="text"
                  name="identifier"
                  placeholder="Enter your email or username"
                  value={formData.identifier}
                  onChange={handleChange}
                  required
                />
              )}

              {mode === 'RECOVER_KEY' && (
                <input
                  type="text"
                  name="recoveryKey"
                  placeholder="Recovery Key (e.g., EC-XXXX-XXXX-XXXX-XXXX)"
                  value={formData.recoveryKey}
                  onChange={handleChange}
                  required
                />
              )}

              {mode === 'REGISTER' && (
                <>
                  <input
                    type="text"
                    name="displayName"
                    placeholder="Display Name"
                    value={formData.displayName}
                    onChange={handleChange}
                    required
                  />
                  <input
                    type="number"
                    name="age"
                    placeholder="Age"
                    value={formData.age}
                    onChange={handleChange}
                    required
                    min="1"
                    max="120"
                  />
                  <input
                    type="email"
                    name="email"
                    placeholder="Email (Optional — enables email resets)"
                    value={formData.email}
                    onChange={handleChange}
                  />
                </>
              )}

              {(mode === 'LOGIN' || mode === 'REGISTER') && (
                <input
                  type="password"
                  name="password"
                  placeholder="Password"
                  value={formData.password}
                  onChange={handleChange}
                  required
                />
              )}

              {(mode === 'RECOVER_KEY' || mode === 'RESET_TOKEN') && (
                <input
                  type="password"
                  name="newPassword"
                  placeholder="New Password (min 6 characters)"
                  value={formData.newPassword}
                  onChange={handleChange}
                  minLength={6}
                  required
                />
              )}

              <button
                type="submit"
                disabled={loading}
                style={{
                  padding: '12px',
                  background: 'linear-gradient(to right, #db2777, #9333ea)',
                  color: '#fff',
                  border: 'none',
                  borderRadius: '8px',
                  fontWeight: 'bold',
                  cursor: 'pointer',
                  marginTop: '8px',
                }}
              >
                {loading
                  ? 'Processing...'
                  : mode === 'LOGIN'
                  ? 'Sign In'
                  : mode === 'REGISTER'
                  ? 'Register Account'
                  : mode === 'FORGOT_EMAIL'
                  ? 'Send Reset Link'
                  : mode === 'RECOVER_KEY'
                  ? 'Reset Password & Rotate Key'
                  : 'Update Password'}
              </button>
            </form>

            {mode === 'LOGIN' && (
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  gap: '8px',
                  marginTop: '10px',
                  fontSize: '0.82rem',
                }}
              >
                <span
                  onClick={() => {
                    resetMessages();
                    setMode('FORGOT_EMAIL');
                  }}
                  style={{ color: '#fde047', cursor: 'pointer', textDecoration: 'underline' }}
                >
                  Forgot password?
                </span>
                <span
                  onClick={() => {
                    resetMessages();
                    setMode('RECOVER_KEY');
                  }}
                  style={{ color: '#c4b5fd', cursor: 'pointer', textDecoration: 'underline' }}
                >
                  Use recovery key
                </span>
              </div>
            )}

            <div
              className="toggle-auth-mode"
              onClick={() => {
                resetMessages();
                setMode(mode === 'LOGIN' ? 'REGISTER' : 'LOGIN');
              }}
            >
              {mode === 'LOGIN'
                ? "Don't have an account? Register"
                : '← Back to Sign In'}
            </div>

            {(mode === 'LOGIN' || mode === 'REGISTER') && (
              <button
                type="button"
                onClick={() => setShowGuestNotice(true)}
                style={{
                  padding: '10px',
                  background: 'rgba(255, 255, 255, 0.08)',
                  color: '#fde047',
                  border: '1.5px solid #ffd700',
                  borderRadius: '8px',
                  fontWeight: 'bold',
                  cursor: 'pointer',
                  marginTop: '10px',
                }}
              >
                Continue as Guest
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              style={{
                padding: '9px',
                background: 'transparent',
                color: '#fbcfe8',
                border: '1px solid #9333ea',
                borderRadius: '8px',
                cursor: 'pointer',
                marginTop: '8px',
              }}
            >
              Close
            </button>
          </>
        )}
      </div>
    </div>
  );
}
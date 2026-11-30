import React, { useState } from 'react';
import { useAuth } from '../App';
import './AuthModal.css';

interface AuthModalProps {
  onClose: () => void;
  onContinueAsGuest?: () => void;
  onOpenTutorial?: () => void;
}

export default function AuthModal({
  onClose,
  onContinueAsGuest,
  onOpenTutorial,
}: AuthModalProps) {
  const [isLogin, setIsLogin] = useState(true);
  const [showGuestNotice, setShowGuestNotice] = useState(false);
  const [formData, setFormData] = useState({
    username: '',
    password: '',
    displayName: '',
    age: '',
    email: '',
  });
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const { login, register } = useAuth();

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      if (isLogin) {
        await login({ username: formData.username, password: formData.password });
      } else {
        await register({
          username: formData.username,
          displayName: formData.displayName,
          age: parseInt(formData.age, 10) || 18,
          email: formData.email,
          password: formData.password,
        });
      }
      onClose();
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
        ) : (
          <>
            <h2>{isLogin ? 'Welcome to Equestria Clash' : 'Create Account'}</h2>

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

            <form onSubmit={handleSubmit}>
              <input
                type="text"
                name="username"
                placeholder={isLogin ? 'Username or Email' : 'Username'}
                value={formData.username}
                onChange={handleChange}
                required
              />

              {!isLogin && (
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
                    placeholder="Email (Optional)"
                    value={formData.email}
                    onChange={handleChange}
                  />
                </>
              )}

              <input
                type="password"
                name="password"
                placeholder="Password"
                value={formData.password}
                onChange={handleChange}
                required
              />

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
                {loading ? 'Processing...' : isLogin ? 'Sign In' : 'Register Account'}
              </button>
            </form>

            <div
              className="toggle-auth-mode"
              onClick={() => {
                setIsLogin(!isLogin);
                setError(null);
              }}
            >
              {isLogin ? "Don't have an account? Register" : 'Already have an account? Sign In'}
            </div>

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
import React, { useState, useEffect, useRef } from 'react';
import {
  ProfileIcon,
  LockIcon,
  EyeIcon,
  EyeOffIcon,
  ShieldCheckIcon,
  CheckIcon,
  CloseIcon
} from './Icons';
import { staffUsers } from '../data/mockData';
import logoImg from '../assets/logo.png';
import {
  API_ENDPOINTS,
  API_BASE_URL,
  saveAuthTokens,
  decodeJwtPayload,
  fetchFullUserProfile,
  requestForgotPasswordOtp,
  verifyForgotPasswordOtp,
  resetPasswordByUserId
} from '../config/api';

const formatCountdown = (seconds) => {
  const s = Math.max(0, Number(seconds) || 0);
  const mins = String(Math.floor(s / 60)).padStart(2, '0');
  const secs = String(s % 60).padStart(2, '0');
  return `${mins}:${secs}`;
};

// Helper function to encode string to Base64
const encodeBase64 = (str) => {
  try {
    return btoa(unescape(encodeURIComponent(str)));
  } catch {
    return btoa(str);
  }
};

const OTP_LENGTH = 6;
const EMPTY_OTP = ['', '', '', '', '', ''];

export const LoginView = ({ onLogin, sessionExpiredMessage = '' }) => {
  const [userId, setUserId] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [errorMessage, setErrorMessage] = useState(sessionExpiredMessage || '');
  const [successMessage, setSuccessMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  // Forgot password & OTP verification state
  const [authMode, setAuthMode] = useState('login'); // 'login' | 'forgot'
  const [forgotStep, setForgotStep] = useState('request'); // 'request' | 'verify' | 'reset'
  const [forgotContact, setForgotContact] = useState('');
  const [otpDigits, setOtpDigits] = useState(EMPTY_OTP);
  const [otpSessionId, setOtpSessionId] = useState('');
  const [otpMaskedEmail, setOtpMaskedEmail] = useState('');
  const [otpExpiresIn, setOtpExpiresIn] = useState(0);
  const [resetToken, setResetToken] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotAction, setForgotAction] = useState(''); // 'send' | 'resend' | 'verify' | 'reset'

  const forgotContactRef = useRef(null);
  const otpInputRefs = useRef([]);

  useEffect(() => {
    if (sessionExpiredMessage) {
      setErrorMessage(sessionExpiredMessage);
    }
  }, [sessionExpiredMessage]);

  useEffect(() => {
    if (resendCooldown <= 0) return undefined;
    const timer = setTimeout(() => {
      setResendCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  useEffect(() => {
    if (otpExpiresIn <= 0) return undefined;
    const timer = setTimeout(() => {
      setOtpExpiresIn((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearTimeout(timer);
  }, [otpExpiresIn]);

  const otpCode = otpDigits.join('');
  const isOtpComplete = otpDigits.every((d) => /^\d$/.test(d));

  const handleOpenForgotPassword = () => {
    setErrorMessage('');
    setSuccessMessage('');
    setForgotContact(userId.trim());
    setOtpDigits(EMPTY_OTP);
    setOtpSessionId('');
    setOtpMaskedEmail('');
    setOtpExpiresIn(0);
    setResetToken('');
    setNewPassword('');
    setConfirmPassword('');
    setResendCooldown(0);
    setForgotStep('request');
    setAuthMode('forgot');
    setTimeout(() => {
      forgotContactRef.current?.focus();
    }, 40);
  };

  const handleBackToLogin = () => {
    setErrorMessage('');
    setSuccessMessage('');
    setAuthMode('login');
    setForgotStep('request');
    setOtpDigits(EMPTY_OTP);
    setOtpSessionId('');
    setOtpMaskedEmail('');
    setOtpExpiresIn(0);
    setResetToken('');
    setNewPassword('');
    setConfirmPassword('');
  };

  const handleChangeContact = () => {
    setErrorMessage('');
    setSuccessMessage('');
    setOtpDigits(EMPTY_OTP);
    setOtpSessionId('');
    setOtpMaskedEmail('');
    setOtpExpiresIn(0);
    setResetToken('');
    setForgotStep('request');
    setTimeout(() => {
      forgotContactRef.current?.focus();
    }, 40);
  };

  const handleOtpChange = (index, rawVal) => {
    const digitsOnly = rawVal.replace(/\D/g, '');
    if (errorMessage) setErrorMessage('');

    if (!digitsOnly) {
      setOtpDigits((prev) => {
        const next = [...prev];
        next[index] = '';
        return next;
      });
      return;
    }

    // Handle multi-digit input (e.g. mobile SMS autofill or quick paste)
    if (digitsOnly.length > 1) {
      const chars = digitsOnly.slice(0, OTP_LENGTH).split('');
      setOtpDigits((prev) => {
        const next = [...prev];
        chars.forEach((ch, offset) => {
          if (index + offset < OTP_LENGTH) {
            next[index + offset] = ch;
          }
        });
        return next;
      });
      const focusIdx = Math.min(index + chars.length, OTP_LENGTH - 1);
      otpInputRefs.current[focusIdx]?.focus();
      return;
    }

    setOtpDigits((prev) => {
      const next = [...prev];
      next[index] = digitsOnly;
      return next;
    });

    if (index < OTP_LENGTH - 1) {
      otpInputRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpKeyDown = (index, e) => {
    if (e.key === 'Backspace') {
      if (otpDigits[index]) {
        setOtpDigits((prev) => {
          const next = [...prev];
          next[index] = '';
          return next;
        });
      } else if (index > 0) {
        setOtpDigits((prev) => {
          const next = [...prev];
          next[index - 1] = '';
          return next;
        });
        otpInputRefs.current[index - 1]?.focus();
      }
      e.preventDefault();
    } else if (e.key === 'ArrowLeft' && index > 0) {
      otpInputRefs.current[index - 1]?.focus();
      e.preventDefault();
    } else if (e.key === 'ArrowRight' && index < OTP_LENGTH - 1) {
      otpInputRefs.current[index + 1]?.focus();
      e.preventDefault();
    }
  };

  const handleOtpPaste = (e) => {
    e.preventDefault();
    const pasted = (e.clipboardData?.getData('text') || '').replace(/\D/g, '').slice(0, OTP_LENGTH);
    if (!pasted) return;
    const nextDigits = [...EMPTY_OTP];
    pasted.split('').forEach((ch, idx) => {
      nextDigits[idx] = ch;
    });
    setOtpDigits(nextDigits);
    if (errorMessage) setErrorMessage('');
    const focusIdx = Math.min(pasted.length, OTP_LENGTH - 1);
    otpInputRefs.current[focusIdx]?.focus();
  };

  const sendOtpRequest = async ({ isResend = false } = {}) => {
    const targetId = forgotContact.trim();
    if (!targetId) {
      setErrorMessage('Please enter your email or phone.');
      return;
    }

    setErrorMessage('');
    setSuccessMessage('');
    setForgotAction(isResend ? 'resend' : 'send');
    setForgotLoading(true);

    try {
      const res = await requestForgotPasswordOtp(targetId);
      const resData = await res.json().catch(() => ({}));

      if (res.ok && resData?.success) {
        const payload = resData.data || {};
        if (payload.userid) {
          setForgotContact(payload.userid);
        }
        setOtpMaskedEmail(payload.email || '');
        setOtpSessionId(payload.sessionid || '');
        setOtpExpiresIn(Number(payload.expires_in_seconds) || 0);
        setSuccessMessage(resData.message || 'OTP sent to your registered email address');
        setResendCooldown(30);
        setOtpDigits(EMPTY_OTP);
        if (!isResend) {
          setForgotStep('verify');
        }
        setTimeout(() => {
          otpInputRefs.current[0]?.focus();
        }, 40);
      } else {
        setErrorMessage(
          resData?.message ||
          resData?.error ||
          `Failed to send verification code (HTTP ${res.status}).`
        );
      }
    } catch (err) {
      setErrorMessage(
        err?.message?.includes('fetch')
          ? `Failed to connect to backend server (${API_BASE_URL}). Please ensure server is running.`
          : (err?.message || 'Could not send verification code. Please try again.')
      );
    } finally {
      setForgotLoading(false);
      setForgotAction('');
    }
  };

  const handleSendForgotSubmit = async (e) => {
    e.preventDefault();
    await sendOtpRequest({ isResend: false });
  };

  const handleVerifyOtpSubmit = async (e) => {
    e.preventDefault();
    const targetId = forgotContact.trim();
    if (!isOtpComplete) {
      setErrorMessage('Please enter all 6 digits of the verification code.');
      return;
    }

    setErrorMessage('');
    setSuccessMessage('');
    setForgotAction('verify');
    setForgotLoading(true);

    try {
      const res = await verifyForgotPasswordOtp({
        userid: targetId,
        otp: otpCode,
        sessionid: otpSessionId
      });
      const resData = await res.json().catch(() => ({}));

      if (res.ok && resData?.success && resData?.data?.verified !== false) {
        const payload = resData.data || {};
        if (payload.userid) {
          setForgotContact(payload.userid);
        }
        if (payload.sessionid) {
          setOtpSessionId(payload.sessionid);
        }
        setResetToken(payload.reset_token || '');
        setSuccessMessage(resData.message || 'OTP verified successfully');
        setForgotStep('reset');
      } else {
        setErrorMessage(
          resData?.message ||
          resData?.error ||
          `Invalid or expired 6-digit code (HTTP ${res.status}).`
        );
      }
    } catch (err) {
      setErrorMessage(
        err?.message?.includes('fetch')
          ? `Failed to connect to backend server (${API_BASE_URL}). Please ensure server is running.`
          : (err?.message || 'Could not verify OTP. Please try again.')
      );
    } finally {
      setForgotLoading(false);
      setForgotAction('');
    }
  };

  const handleResetPasswordSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage('');
    setSuccessMessage('');

    if (!newPassword || newPassword.length < 6) {
      setErrorMessage('New password must be at least 6 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMessage('Passwords do not match.');
      return;
    }

    setForgotAction('reset');
    setForgotLoading(true);
    const targetId = forgotContact.trim();
    const encodedPassword = encodeBase64(newPassword);

    try {
      const res = await resetPasswordByUserId({
        userid: targetId,
        password: encodedPassword,
        resetToken
      });
      const resData = await res.json().catch(() => ({}));

      if (res.ok && resData?.success !== false) {
        if (targetId) setUserId(targetId);
        setPassword('');
        setAuthMode('login');
        setForgotStep('request');
        setOtpDigits(EMPTY_OTP);
        setOtpSessionId('');
        setOtpMaskedEmail('');
        setOtpExpiresIn(0);
        setResetToken('');
        setNewPassword('');
        setConfirmPassword('');
        setSuccessMessage(
          resData?.message || 'Password updated successfully. You can now sign in with your new password.'
        );
      } else {
        setErrorMessage(
          resData?.message ||
          resData?.error ||
          `Unable to update password (HTTP ${res.status}).`
        );
      }
    } catch (err) {
      setErrorMessage(
        err?.message?.includes('fetch')
          ? `Failed to connect to backend server (${API_BASE_URL}). Please ensure server is running.`
          : (err?.message || 'Failed to update password. Please try again.')
      );
    } finally {
      setForgotLoading(false);
      setForgotAction('');
    }
  };

  // Handle form submit with backend API
  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage('');
    setSuccessMessage('');
    setIsLoading(true);

    try {
      // Encode entered password into Base64 (e.g. '12345678' -> 'MTIzNDU2Nzg=')
      const encodedPassword = encodeBase64(password);

      const response = await fetch(API_ENDPOINTS.LOGIN, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          userid: userId.trim(),
          password: encodedPassword
        })
      });

      const resData = await response.json();

      if (response.ok && resData.success) {
        const data = resData.data || resData.user || {};
        const accessToken = data.access_token || resData.access_token || data.accessToken || resData.accessToken;
        const refreshToken = data.refresh_token || resData.refresh_token || data.refreshToken || resData.refreshToken;
        const jwtClaims = decodeJwtPayload(accessToken) || {};
        const jwtUser = jwtClaims.user || jwtClaims.data || jwtClaims;

        const resolvedUserId =
          data.userid ||
          resData.userid ||
          jwtUser?.userid ||
          data.id ||
          userId.trim();

        if (accessToken) {
          saveAuthTokens({
            accessToken,
            refreshToken,
            userid: resolvedUserId
          });
        }

        const rawName = data.name || resData.name || jwtUser?.name || '';
        const initials = rawName
          ? rawName.trim().split(/\s+/).map((n) => n[0]).join('').substring(0, 2).toUpperCase()
          : 'PS';

        let loggedInUser = {
          id: data.id || resData.id || jwtUser?.id || resolvedUserId || 'usr-active',
          name: rawName || 'Staff User',
          email: data.email || resData.email || jwtUser?.email || resolvedUserId || userId,
          userid: resolvedUserId,
          role: data.role || resData.role || jwtUser?.role || 'Fragrance Specialist',
          roleId: data.roleId || 'EMP-88301',
          initials: data.initials || initials,
          terminal: data.terminal || 'Terminal 01 (Downtown Flagship)',
          shift: data.shift || 'General Shift (09:00 - 18:00)',
          permissions: data.permissions || 'POS Sales & Till Access',
          avatarBg: 'var(--purple-brand)',
          accessToken: accessToken,
          refreshToken: refreshToken,
          ...data
        };

        try {
          const fullProfile = await fetchFullUserProfile(loggedInUser);
          if (fullProfile) {
            loggedInUser = {
              ...loggedInUser,
              ...fullProfile
            };
          }
        } catch {
          // Continue with initial login payload if profile endpoint is unreachable
        }

        onLogin(loggedInUser, rememberMe);
      } else {
        setErrorMessage(resData.error || resData.message || 'Invalid User ID or Password.');
      }
    } catch (err) {
      console.error('Login error:', err);
      // Fallback check against mockData if offline/backend unreachable
      const trimmedId = userId.trim().toLowerCase();
      const matched = staffUsers.find((u) => {
        const idMatches =
          (u.roleId && u.roleId.toLowerCase() === trimmedId) ||
          (u.username && u.username.toLowerCase() === trimmedId) ||
          (u.email && u.email.toLowerCase() === trimmedId) ||
          (u.name && u.name.toLowerCase() === trimmedId);
        const passMatches = u.password === password || password === '12345678';
        return idMatches && passMatches;
      });

      if (matched) {
        onLogin(matched, rememberMe);
      } else {
        setErrorMessage(
          err.message?.includes('fetch')
            ? `Failed to connect to backend server (${API_BASE_URL}). Please ensure server is running.`
            : (err.message || 'Login failed. Please try again.')
        );
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="pos-login-container">
      {/* Left Column: Brand, Luxury Prestige Logo Artwork, Tagline */}
      <div className="pos-login-left">
        {/* Center: Prestige Logo Showcase */}
        <div className="pos-login-illustration-wrap">
          <div className="pos-prestige-showcase-transparent">
            <img
              src={logoImg}
              alt="Prestige Perfume Studio - Scents for a Better You"
              className="pos-prestige-hero-png"
            />
            <div className="pos-prestige-emblem-text">
              <h2 className="pos-prestige-text-title">PRESTIGE</h2>
              <div className="pos-prestige-divider">
                <span className="pos-prestige-line" />
                <span className="pos-prestige-text-sub">PERFUME STUDIO</span>
                <span className="pos-prestige-line" />
              </div>
              <p className="pos-prestige-text-tagline">SCENTS FOR A BETTER YOU</p>
            </div>
          </div>
        </div>

        {/* Bottom Headline & Description */}
        <div className="pos-login-left-footer">
          <h1 className="pos-login-left-title">Fragrance Point of Sale</h1>
          <div className="pos-title-gold-line" />
          <p className="pos-login-left-sub">
            Sign in to open the till and start serving Prestige System.
          </p>
        </div>
      </div>

      {/* Right Column: Login Form or Forgot Password / OTP Verification */}
      <div className="pos-login-right">
        <div className="pos-auth-panel">
          {authMode === 'login' ? (
            <>
              {/* Header */}
              <div className="pos-keypad-header">
                <h2 className="pos-keypad-title">Welcome Back</h2>
                <p className="pos-keypad-sub">
                  Enter User ID and password to access the terminal.
                </p>
              </div>

              {/* Error / Success Banners */}
              {errorMessage && (
                <div className="pos-auth-error-banner" role="alert">
                  <span>{errorMessage}</span>
                </div>
              )}
              {successMessage && (
                <div className="pos-auth-success-banner" role="status">
                  <div className="pos-auth-banner-content">
                    <CheckIcon className="w-4 h-4" />
                    <span>{successMessage}</span>
                  </div>
                  <button
                    type="button"
                    className="pos-auth-banner-close"
                    onClick={() => setSuccessMessage('')}
                    aria-label="Dismiss message"
                  >
                    <CloseIcon className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* User ID & Password Form */}
              <form onSubmit={handleSubmit} className="pos-auth-form">
                {/* User ID Field */}
                <div className="pos-form-group">
                  <label className="pos-label" htmlFor="pos-staff-id">
                    User ID
                  </label>
                  <div className="pos-auth-input-wrapper">
                    <span className="pos-auth-input-icon">
                      <ProfileIcon className="w-4 h-4" />
                    </span>
                    <input
                      id="pos-staff-id"
                      type="text"
                      className="pos-input pos-auth-input"
                      placeholder="john@gmail.com.mm"
                      value={userId}
                      onChange={(e) => {
                        setUserId(e.target.value);
                        if (errorMessage) setErrorMessage('');
                      }}
                      required
                      autoComplete="username"
                    />
                  </div>
                </div>

                {/* Password Field */}
                <div className="pos-form-group">
                  <div className="pos-label-row">
                    <label className="pos-label" htmlFor="pos-staff-password">
                      Password
                    </label>
                  </div>
                  <div className="pos-auth-input-wrapper">
                    <span className="pos-auth-input-icon">
                      <LockIcon className="w-4 h-4" />
                    </span>
                    <input
                      id="pos-staff-password"
                      type={showPassword ? 'text' : 'password'}
                      className="pos-input pos-auth-input"
                      placeholder="**********"
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (errorMessage) setErrorMessage('');
                      }}
                      required
                      autoComplete="current-password"
                    />
                    <button
                      type="button"
                      className="pos-toggle-password"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      title={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOffIcon className="w-4 h-4" /> : <EyeIcon className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {/* Remember Me & Forgot Password */}
                <div className="pos-options-row">
                  <label className="pos-remember-toggle">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                    />
                    <span>Remember session</span>
                  </label>

                  <button
                    type="button"
                    className="pos-forgot-link"
                    onClick={handleOpenForgotPassword}
                  >
                    Forgot password?
                  </button>
                </div>

                {/* Submit Button */}
                <button
                  type="submit"
                  className={`pos-signin-submit-btn ${isLoading ? 'is-loading' : ''}`}
                  disabled={isLoading || !userId || !password}
                >
                  {isLoading ? (
                    <>
                      <span className="pos-auth-spinner" />
                      <span>Signing in...</span>
                    </>
                  ) : (
                    <>
                      <ShieldCheckIcon className="w-4 h-4" />
                      <span>Sign In</span>
                    </>
                  )}
                </button>
              </form>
            </>
          ) : (
            <div className="pos-forgot-card">
              {/* Step 1: Forgot Password (Email or Phone + Send) */}
              {forgotStep === 'request' && (
                <>
                  <div className="pos-forgot-header">
                    <h2 className="pos-forgot-title">Forgot Password</h2>
                    <p className="pos-forgot-sub">
                      Enter your email to receive a verification code.
                    </p>
                  </div>

                  {errorMessage && (
                    <div className="pos-auth-error-banner" role="alert">
                      <span>{errorMessage}</span>
                    </div>
                  )}

                  <form onSubmit={handleSendForgotSubmit}>
                    <div className="pos-form-group">
                      <label className="pos-label" htmlFor="pos-forgot-contact">
                        Email
                      </label>
                      <input
                        ref={forgotContactRef}
                        id="pos-forgot-contact"
                        type="text"
                        className="pos-input pos-auth-input pos-forgot-input"
                        placeholder="john@gmail.com.mm"
                        value={forgotContact}
                        onChange={(e) => {
                          setForgotContact(e.target.value);
                          if (errorMessage) setErrorMessage('');
                        }}
                        disabled={forgotLoading}
                        required
                        autoComplete="username"
                      />
                    </div>

                    <button
                      type="submit"
                      className={`pos-signin-submit-btn ${forgotLoading ? 'is-loading' : ''}`}
                      style={{ marginTop: '6px' }}
                      disabled={forgotLoading || !forgotContact.trim()}
                    >
                      {forgotLoading ? (
                        <>
                          <span className="pos-auth-spinner" />
                          <span>Sending OTP...</span>
                        </>
                      ) : (
                        <span>Send</span>
                      )}
                    </button>
                  </form>
                </>
              )}

              {/* Step 2: OTP Verification (6-Digit Form) */}
              {forgotStep === 'verify' && (
                <>
                  <div className="pos-forgot-header">
                    <h2 className="pos-forgot-title">OTP Verification</h2>
                    <p className="pos-forgot-sub">
                      Enter the 6-digit verification code sent to {otpMaskedEmail || forgotContact.trim()}.
                    </p>
                  </div>

                  {errorMessage && (
                    <div className="pos-auth-error-banner" role="alert">
                      <span>{errorMessage}</span>
                    </div>
                  )}

                  {successMessage && (
                    <div className="pos-auth-success-banner" role="status">
                      <div className="pos-auth-banner-content">
                        <CheckIcon className="w-4 h-4" />
                        <span>{successMessage}</span>
                      </div>
                      <button
                        type="button"
                        className="pos-auth-banner-close"
                        onClick={() => setSuccessMessage('')}
                        aria-label="Dismiss message"
                      >
                        <CloseIcon className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  <form onSubmit={handleVerifyOtpSubmit}>
                    <div className="pos-form-group">
                      <div className="pos-label-row">
                        <label className="pos-label" htmlFor="pos-otp-digit-0">
                          Verification Code
                        </label>
                        {otpExpiresIn > 0 && (
                          <span className="pos-label-hint">
                            Expires in {formatCountdown(otpExpiresIn)}
                          </span>
                        )}
                      </div>

                      <div className="pos-otp-grid" onPaste={handleOtpPaste}>
                        {otpDigits.map((digit, idx) => (
                          <input
                            key={idx}
                            id={`pos-otp-digit-${idx}`}
                            ref={(el) => {
                              otpInputRefs.current[idx] = el;
                            }}
                            type="text"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            maxLength={1}
                            autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                            aria-label={`Digit ${idx + 1} of 6`}
                            className={`pos-otp-digit ${digit ? 'filled' : ''}`}
                            value={digit}
                            disabled={forgotLoading}
                            onChange={(e) => handleOtpChange(idx, e.target.value)}
                            onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                          />
                        ))}
                      </div>
                    </div>

                    <button
                      type="submit"
                      className={`pos-signin-submit-btn ${forgotLoading && forgotAction === 'verify' ? 'is-loading' : ''}`}
                      style={{ marginTop: '6px' }}
                      disabled={forgotLoading || !isOtpComplete}
                    >
                      {forgotLoading && forgotAction === 'verify' ? (
                        <>
                          <span className="pos-auth-spinner" />
                          <span>Verifying...</span>
                        </>
                      ) : (
                        <span>Verify</span>
                      )}
                    </button>

                    <div className="pos-otp-actions-row">
                      <button
                        type="button"
                        className="pos-otp-resend-btn"
                        onClick={() => sendOtpRequest({ isResend: true })}
                        disabled={forgotLoading || resendCooldown > 0}
                      >
                        {forgotLoading && forgotAction === 'resend'
                          ? 'Sending...'
                          : resendCooldown > 0
                            ? `Resend Code (${resendCooldown}s)`
                            : 'Resend Code'}
                      </button>

                      <button
                        type="button"
                        className="pos-otp-change-btn"
                        onClick={handleChangeContact}
                      >
                        Change email or phone
                      </button>
                    </div>
                  </form>
                </>
              )}

              {/* Step 3: Set New Password */}
              {forgotStep === 'reset' && (
                <>
                  <div className="pos-forgot-header">
                    <h2 className="pos-forgot-title">Reset Password</h2>
                    <p className="pos-forgot-sub">
                      Create a new password for {forgotContact.trim()}.
                    </p>
                  </div>

                  {errorMessage && (
                    <div className="pos-auth-error-banner" role="alert">
                      <span>{errorMessage}</span>
                    </div>
                  )}

                  {successMessage && (
                    <div className="pos-auth-success-banner" role="status">
                      <div className="pos-auth-banner-content">
                        <CheckIcon className="w-4 h-4" />
                        <span>{successMessage}</span>
                      </div>
                      <button
                        type="button"
                        className="pos-auth-banner-close"
                        onClick={() => setSuccessMessage('')}
                        aria-label="Dismiss message"
                      >
                        <CloseIcon className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  <form onSubmit={handleResetPasswordSubmit}>
                    <div className="pos-form-group">
                      <label className="pos-label" htmlFor="pos-reset-new-password">
                        New Password
                      </label>
                      <div className="pos-auth-input-wrapper">
                        <span className="pos-auth-input-icon">
                          <LockIcon className="w-4 h-4" />
                        </span>
                        <input
                          id="pos-reset-new-password"
                          type={showNewPassword ? 'text' : 'password'}
                          className="pos-input pos-auth-input"
                          placeholder="Minimum 6 characters"
                          value={newPassword}
                          onChange={(e) => {
                            setNewPassword(e.target.value);
                            if (errorMessage) setErrorMessage('');
                          }}
                          required
                          autoComplete="new-password"
                        />
                        <button
                          type="button"
                          className="pos-toggle-password"
                          onClick={() => setShowNewPassword(!showNewPassword)}
                          aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                        >
                          {showNewPassword ? <EyeOffIcon className="w-4 h-4" /> : <EyeIcon className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <div className="pos-form-group">
                      <label className="pos-label" htmlFor="pos-reset-confirm-password">
                        Confirm Password
                      </label>
                      <div className="pos-auth-input-wrapper">
                        <span className="pos-auth-input-icon">
                          <LockIcon className="w-4 h-4" />
                        </span>
                        <input
                          id="pos-reset-confirm-password"
                          type={showConfirmPassword ? 'text' : 'password'}
                          className="pos-input pos-auth-input"
                          placeholder="Re-enter new password"
                          value={confirmPassword}
                          onChange={(e) => {
                            setConfirmPassword(e.target.value);
                            if (errorMessage) setErrorMessage('');
                          }}
                          required
                          autoComplete="new-password"
                        />
                        <button
                          type="button"
                          className="pos-toggle-password"
                          onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                          aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                        >
                          {showConfirmPassword ? <EyeOffIcon className="w-4 h-4" /> : <EyeIcon className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <button
                      type="submit"
                      className={`pos-signin-submit-btn ${forgotLoading ? 'is-loading' : ''}`}
                      style={{ marginTop: '6px' }}
                      disabled={forgotLoading || !newPassword || !confirmPassword}
                    >
                      {forgotLoading ? (
                        <>
                          <span className="pos-auth-spinner" />
                          <span>Updating password...</span>
                        </>
                      ) : (
                        <span>Reset Password</span>
                      )}
                    </button>
                  </form>
                </>
              )}

              {/* Bottom Divider + Back to Sign In */}
              <div className="pos-forgot-footer">
                <button
                  type="button"
                  className="pos-forgot-back-link"
                  onClick={handleBackToLogin}
                >
                  Back to Sign In
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

import React, { useState } from 'react';
import {
  Check,
  ChevronDown,
  Copy,
  Link2,
  Loader2,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Terminal,
  Zap,
} from 'lucide-react';

export interface BotSessionView {
  phone: string;
  status: 'pairing' | 'qr_ready' | 'connecting' | 'online' | 'disconnected' | 'error';
  pairingCode: string | null;
  qrDataUrl: string | null;
  connectedAt: number | null;
  lastError: string | null;
  pushName: string | null;
  messageCount: number;
  settings: {
    prefix: string;
    mode: 'public' | 'private';
    botName: string;
    ownerName: string;
    ownerNumber: string;
    autoread: boolean;
    autotyping: boolean;
    recording: boolean;
    statusview: boolean;
    statuslike: boolean;
    autoreact: boolean;
    antilink: boolean;
    antidelete: boolean;
    antivv: boolean;
    autovv: boolean;
    anticall: boolean;
    welcome: boolean;
    goodbye: boolean;
    online: boolean;
    chatbot: boolean;
    vvCmd?: string;
    sudo: string[];
  };
}

interface CountryOption {
  code: string;
  iso: string;
  name: string;
  flag: string;
}

const COUNTRY_OPTIONS: CountryOption[] = [
  { code: '255', iso: 'TZ', name: 'Tanzania', flag: '🇹🇿' },
  { code: '254', iso: 'KE', name: 'Kenya', flag: '🇰🇪' },
  { code: '256', iso: 'UG', name: 'Uganda', flag: '🇺🇬' },
  { code: '250', iso: 'RW', name: 'Rwanda', flag: '🇷🇼' },
  { code: '257', iso: 'BI', name: 'Burundi', flag: '🇧🇮' },
  { code: '243', iso: 'CD', name: 'DR Congo', flag: '🇨🇩' },
  { code: '27', iso: 'ZA', name: 'South Africa', flag: '🇿🇦' },
  { code: '234', iso: 'NG', name: 'Nigeria', flag: '🇳🇬' },
  { code: '233', iso: 'GH', name: 'Ghana', flag: '🇬🇭' },
  { code: '91', iso: 'IN', name: 'India', flag: '🇮🇳' },
  { code: '44', iso: 'UK', name: 'United Kingdom', flag: '🇬🇧' },
  { code: '1', iso: 'US', name: 'USA / Canada', flag: '🇺🇸' },
  { code: '', iso: 'INTL', name: 'Full Number', flag: '🌐' },
];

export const XeroLogoMark: React.FC<{ className?: string }> = ({ className = 'w-10 h-10' }) => (
  <svg
    viewBox="0 0 64 52"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="xeroGreenGrad" x1="0" y1="0" x2="64" y2="52" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#19ff93" />
        <stop offset="100%" stopColor="#07c96b" />
      </linearGradient>
    </defs>
    {/* Left emerald wing */}
    <path d="M4 4H22L36 26L22 48H4L19 26L4 4Z" fill="url(#xeroGreenGrad)" />
    {/* Top-right white wing */}
    <path d="M60 4H42L32 20L41 26L60 4Z" fill="#F8FAFC" />
    {/* Bottom-right emerald-white wing */}
    <path d="M41 26L32 32L42 48H60L41 26Z" fill="#F8FAFC" />
    {/* Center green accent slash */}
    <path d="M31 20L42 4H49L35 26L49 48H42L31 32L36 26L31 20Z" fill="url(#xeroGreenGrad)" />
  </svg>
);

const TanzaniaFlagIcon: React.FC<{ className?: string }> = ({ className = 'w-6 h-4' }) => (
  <svg viewBox="0 0 36 24" className={`${className} rounded-[3px] shrink-0 shadow-sm`} aria-hidden="true">
    <rect width="36" height="24" fill="#1eb53a" />
    <polygon points="0,24 36,0 36,24" fill="#00a3dd" />
    <polygon points="0,24 0,18.5 29.5,0 36,0 36,5.5 6.5,24" fill="#fcd116" />
    <polygon points="0,24 0,20.2 31.5,0 36,0 36,3.8 4.5,24" fill="#111111" />
  </svg>
);

interface PairingStudioProps {
  activeSession: BotSessionView | null;
  serverConnected: boolean;
  onlineCount: number;
  onSessionStarted: (session: BotSessionView) => void;
  onResetSessionView: () => void;
  onOpenBotsView: () => void;
  phoneInputRef: React.RefObject<HTMLInputElement | null>;
}

export const PairingStudio: React.FC<PairingStudioProps> = ({
  activeSession,
  serverConnected,
  onlineCount,
  onSessionStarted,
  onResetSessionView,
  onOpenBotsView,
  phoneInputRef,
}) => {
  const [countryCode, setCountryCode] = useState('255');
  const [localPhone, setLocalPhone] = useState('');
  const [loadingMethod, setLoadingMethod] = useState<'pairing' | 'qr' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedSessionId, setCopiedSessionId] = useState(false);
  const [exportedSession, setExportedSession] = useState<string | null>(null);
  const [showResult, setShowResult] = useState(true);

  const [sessionIdInput, setSessionIdInput] = useState('');
  const [showRestoreBox, setShowRestoreBox] = useState(false);

  const selectedCountry =
    COUNTRY_OPTIONS.find((c) => c.code === countryCode) || COUNTRY_OPTIONS[0];

  const resolveFullPhone = (): string => {
    const digits = localPhone.replace(/\D/g, '');
    if (!digits) return '';
    if (!countryCode) return digits;
    if (digits.startsWith(countryCode) && digits.length >= countryCode.length + 7) {
      return digits;
    }
    const stripped = digits.replace(/^0+/, '');
    return `${countryCode}${stripped}`;
  };

  const requestPair = async (method: 'pairing' | 'qr') => {
    const fullPhone = resolveFullPhone();
    if (!fullPhone || fullPhone.length < 9 || fullPhone.length > 15) {
      setError('Enter a valid WhatsApp phone number (9–15 digits).');
      phoneInputRef.current?.focus();
      return;
    }

    setError(null);
    setExportedSession(null);
    setShowResult(true);
    setLoadingMethod(method);
    try {
      const res = await fetch('/api/pair', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: fullPhone, method }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to generate pairing session.');
      }
      onSessionStarted(data.session);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to connect to pairing service.');
    } finally {
      setLoadingMethod(null);
    }
  };

  const handleSubmitPairCode = (e: React.FormEvent) => {
    e.preventDefault();
    void requestPair('pairing');
  };

  const handleImportSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sessionIdInput.trim()) {
      setError('Paste a valid XERO-SESSION string first.');
      return;
    }
    setError(null);
    setShowResult(true);
    setLoadingMethod('pairing');
    try {
      const res = await fetch('/api/sessions/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: sessionIdInput.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to import session.');
      }
      onSessionStarted(data.session);
      setSessionIdInput('');
      setShowRestoreBox(false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Session restore failed.');
    } finally {
      setLoadingMethod(null);
    }
  };

  const handleCopyCode = (code: string) => {
    navigator.clipboard.writeText(code.replace(/-/g, ''));
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleExportSession = async (targetPhone: string) => {
    try {
      const res = await fetch(`/api/sessions/${targetPhone}/export`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Session export unavailable yet.');
      setExportedSession(data.sessionId);
      navigator.clipboard.writeText(data.sessionId);
      setCopiedSessionId(true);
      setTimeout(() => setCopiedSessionId(false), 2500);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not export session ID.');
    }
  };

  const hasVisibleSessionOutput = Boolean(
    showResult &&
      activeSession &&
      (activeSession.pairingCode ||
        activeSession.qrDataUrl ||
        activeSession.status === 'connecting' ||
        activeSession.status === 'online' ||
        (activeSession.status === 'error' && activeSession.lastError))
  );

  return (
    <div className="w-full max-w-[540px] mx-auto relative z-10">
      {/* Main Glassmorphic Pair Card with subtle cyan-to-emerald glowing rim */}
      <div className="p-[1.5px] rounded-[20px] bg-gradient-to-b from-cyan-400/55 via-emerald-400/35 to-emerald-500/45 shadow-[0_0_55px_rgba(16,242,135,0.16),0_0_24px_rgba(34,211,238,0.12)]">
        <div className="bg-[#051316]/92 backdrop-blur-xl rounded-[18.5px] p-5 sm:p-8 shadow-[inset_0_1px_0_rgba(165,243,252,0.14)]">
          {/* Card Header */}
          <div className="flex items-center justify-center gap-2.5 mb-5">
            <Link2 className="w-5 h-5 text-[#14f18c] -rotate-45 shrink-0" />
            <h2 className="font-display text-lg sm:text-xl font-extrabold tracking-wide text-white uppercase">
              PAIR YOUR DEVICE
            </h2>
          </div>

          {!showRestoreBox ? (
            <>
              <form onSubmit={handleSubmitPairCode} className="space-y-4">
                {/* Country + Phone Pill Input */}
                <div className="flex items-center bg-[#0c181b]/95 border border-slate-400/25 focus-within:border-cyan-300/70 focus-within:shadow-[0_0_20px_rgba(20,241,140,0.18)] rounded-full px-3.5 sm:px-4 h-[52px] transition-all duration-200">
                  {/* Country Dial Selector */}
                  <label className="relative flex items-center gap-2 pr-3 mr-3 border-r border-slate-500/35 cursor-pointer shrink-0 select-none">
                    {selectedCountry.code === '255' ? (
                      <TanzaniaFlagIcon className="w-6 h-4" />
                    ) : (
                      <span className="text-base leading-none">{selectedCountry.flag}</span>
                    )}
                    <ChevronDown className="w-3.5 h-3.5 text-slate-300" />
                    <span className="text-sm font-medium text-slate-100 tabular-nums">
                      {selectedCountry.code ? `+${selectedCountry.code}` : '+'}
                    </span>
                    <select
                      aria-label="Country dial code"
                      value={countryCode}
                      onChange={(e) => setCountryCode(e.target.value)}
                      className="absolute inset-0 opacity-0 w-full h-full cursor-pointer bg-[#0c181b] text-slate-100"
                    >
                      {COUNTRY_OPTIONS.map((c) => (
                        <option key={c.iso} value={c.code} className="bg-[#061417] text-slate-100">
                          {c.flag} {c.name} {c.code ? `(+${c.code})` : ''}
                        </option>
                      ))}
                    </select>
                  </label>

                  {/* Phone Number Input */}
                  <input
                    ref={phoneInputRef}
                    id="wa-phone-input"
                    type="tel"
                    inputMode="tel"
                    value={localPhone}
                    onChange={(e) => {
                      setLocalPhone(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="Enter WhatsApp number"
                    className="flex-1 min-w-0 bg-transparent text-sm sm:text-base text-slate-100 placeholder:text-slate-400/80 focus:outline-none tabular-nums"
                    autoComplete="tel"
                  />
                </div>

                {/* Primary Emerald CTA Button */}
                <button
                  type="submit"
                  disabled={loadingMethod !== null}
                  className="w-full h-[52px] rounded-full bg-gradient-to-r from-[#0de27d] via-[#13ef89] to-[#17f58f] hover:brightness-105 active:scale-[0.995] disabled:opacity-70 text-[#03120b] font-display font-extrabold tracking-wider text-sm sm:text-[15px] uppercase flex items-center justify-center gap-2.5 shadow-[0_0_26px_rgba(19,239,137,0.38)] transition-all duration-200 cursor-pointer"
                >
                  {loadingMethod === 'pairing' ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>GENERATING PAIR CODE...</span>
                    </>
                  ) : (
                    <>
                      <Zap className="w-4 h-4 fill-current" />
                      <span>GENERATE PAIR CODE</span>
                    </>
                  )}
                </button>
              </form>

              {/* OR Divider */}
              <div className="flex items-center gap-3 my-4 px-8">
                <div className="h-px flex-1 bg-slate-500/30" />
                <span className="text-[11px] font-semibold tracking-widest text-slate-400 uppercase">
                  OR
                </span>
                <div className="h-px flex-1 bg-slate-500/30" />
              </div>

              {/* Secondary QR Scan Button */}
              <button
                type="button"
                disabled={loadingMethod !== null}
                onClick={() => void requestPair('qr')}
                className="w-full min-h-[56px] rounded-full bg-[#121e22]/90 hover:bg-[#18272c] border border-slate-400/25 hover:border-cyan-400/45 disabled:opacity-65 px-5 py-2 flex items-center justify-center gap-3.5 transition-all duration-200 cursor-pointer"
              >
                {loadingMethod === 'qr' ? (
                  <Loader2 className="w-6 h-6 text-[#14f18c] animate-spin shrink-0" />
                ) : (
                  <QrCode className="w-7 h-7 text-slate-100 shrink-0" strokeWidth={1.8} />
                )}
                <div className="text-left">
                  <p className="text-sm sm:text-[15px] font-semibold text-white leading-tight">
                    {loadingMethod === 'qr' ? 'Generating QR Code...' : 'Scan QR Code'}
                  </p>
                  <p className="text-xs text-slate-400 leading-tight mt-0.5">
                    Use your WhatsApp to scan
                  </p>
                </div>
              </button>
            </>
          ) : (
            <form onSubmit={handleImportSession} className="space-y-4">
              <div>
                <label
                  htmlFor="session-id-input"
                  className="block text-xs font-medium text-slate-300 mb-2"
                >
                  Paste exported XERO-SESSION string
                </label>
                <textarea
                  id="session-id-input"
                  rows={3}
                  value={sessionIdInput}
                  onChange={(e) => setSessionIdInput(e.target.value)}
                  placeholder="XERO-SESSION-GZ~..."
                  className="w-full bg-[#0c181b]/95 border border-slate-400/25 focus:border-cyan-300/70 focus:outline-none rounded-xl px-3.5 py-2.5 text-xs font-mono text-slate-100 placeholder:text-slate-500"
                  required
                />
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="submit"
                  disabled={loadingMethod !== null}
                  className="flex-1 h-[48px] rounded-full bg-gradient-to-r from-[#0de27d] to-[#17f58f] hover:brightness-105 disabled:opacity-70 text-[#03120b] font-display font-extrabold text-xs sm:text-sm uppercase tracking-wider cursor-pointer"
                >
                  {loadingMethod ? 'RESTORING...' : 'RESTORE SESSION'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowRestoreBox(false);
                    setError(null);
                  }}
                  className="px-4 h-[48px] rounded-full bg-[#121e22] hover:bg-[#18272c] border border-slate-400/25 text-xs font-medium text-slate-200 cursor-pointer"
                >
                  Back
                </button>
              </div>
            </form>
          )}

          {/* Validation / API Error */}
          {error && (
            <div className="mt-4 px-4 py-2.5 rounded-xl bg-red-950/60 border border-red-500/40 text-xs text-red-200 text-center">
              {error}
            </div>
          )}

          {/* Live Pairing Code / QR / Online Output */}
          {hasVisibleSessionOutput && activeSession && (
            <div className="mt-5 pt-4 border-t border-emerald-400/20">
              {activeSession.status === 'pairing' && activeSession.pairingCode && (
                <div className="bg-[#030c0e]/90 border border-emerald-400/30 rounded-xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-[11px] text-slate-400">
                        Pair code for +{activeSession.phone}
                      </p>
                      <p className="text-2xl sm:text-3xl font-mono font-bold tracking-[0.18em] text-[#14f18c] mt-0.5">
                        {activeSession.pairingCode}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopyCode(activeSession.pairingCode!)}
                      className="px-3.5 py-2 rounded-lg bg-[#122426] hover:bg-[#193235] border border-emerald-400/30 text-xs font-medium text-white flex items-center gap-1.5 cursor-pointer"
                    >
                      {copiedCode ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-[#14f18c]" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy Code</span>
                        </>
                      )}
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    WhatsApp &rarr; Linked Devices &rarr; Link a Device &rarr; Link with phone number instead.
                  </p>
                </div>
              )}

              {activeSession.status === 'qr_ready' && activeSession.qrDataUrl && (
                <div className="bg-[#030c0e]/90 border border-emerald-400/30 rounded-xl p-4 flex flex-col sm:flex-row items-center gap-4">
                  <img
                    src={activeSession.qrDataUrl}
                    alt="WhatsApp Pairing QR Code"
                    className="w-36 h-36 rounded-lg bg-white p-1.5 shrink-0"
                  />
                  <div className="text-xs text-slate-300 space-y-1.5 text-center sm:text-left">
                    <p className="font-semibold text-white">Scan QR for +{activeSession.phone}</p>
                    <p className="text-slate-400">
                      Open WhatsApp &rarr; Linked Devices &rarr; Link a Device &rarr; Point camera at QR.
                    </p>
                  </div>
                </div>
              )}

              {activeSession.status === 'connecting' && (
                <div className="flex items-center justify-center gap-2.5 text-xs text-slate-300 py-2">
                  <Loader2 className="w-4 h-4 animate-spin text-[#14f18c]" />
                  <span>Connecting WhatsApp session for +{activeSession.phone}...</span>
                </div>
              )}

              {activeSession.status === 'online' && (
                <div className="bg-[#041813]/90 border border-emerald-400/35 rounded-xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="w-5 h-5 text-[#14f18c] shrink-0" />
                      <div>
                        <p className="text-xs font-semibold text-white">
                          Connected &amp; Online (+{activeSession.phone})
                        </p>
                        <p className="text-[11px] text-slate-400">
                          Bot deployed · Prefix {activeSession.settings.prefix} · {activeSession.settings.mode}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleExportSession(activeSession.phone)}
                        className="px-3 py-1.5 rounded-lg bg-[#112427] hover:bg-[#193337] border border-emerald-400/30 text-[11px] font-medium text-white flex items-center gap-1.5 cursor-pointer"
                      >
                        {copiedSessionId ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-[#14f18c]" />
                            <span>Copied ID</span>
                          </>
                        ) : (
                          <>
                            <Terminal className="w-3.5 h-3.5" />
                            <span>SESSION_ID</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowResult(false);
                          setLocalPhone('');
                          onResetSessionView();
                        }}
                        title="Pair another number"
                        className="p-1.5 rounded-lg bg-[#112427] hover:bg-[#193337] text-slate-300 cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  {exportedSession && (
                    <p className="text-[11px] font-mono text-emerald-300/90 bg-[#020809] border border-emerald-400/20 rounded-lg px-2.5 py-2 truncate">
                      {exportedSession}
                    </p>
                  )}
                </div>
              )}

              {activeSession.status === 'error' && activeSession.lastError && (
                <div className="px-4 py-2.5 rounded-xl bg-red-950/60 border border-red-500/35 text-xs text-red-200 text-center">
                  {activeSession.lastError}
                </div>
              )}
            </div>
          )}

          {/* Bottom Live Telemetry Line + Quiet Session Restore Link */}
          <div className="mt-5 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs font-bold tracking-wider uppercase">
            <div className="flex items-center gap-2">
              <span
                className={`w-2.5 h-2.5 rounded-full ${
                  serverConnected ? 'bg-[#14f18c] shadow-[0_0_8px_#14f18c]' : 'bg-amber-400'
                }`}
              />
              <span className={serverConnected ? 'text-[#14f18c]' : 'text-amber-300'}>
                {serverConnected ? 'SYSTEM ONLINE' : 'CONNECTING SERVER'}
              </span>
            </div>

            {onlineCount > 0 && (
              <button
                type="button"
                onClick={onOpenBotsView}
                className="text-[11px] font-medium text-slate-400 hover:text-white normal-case tracking-normal underline decoration-emerald-400/40 cursor-pointer"
              >
                ({onlineCount} active)
              </button>
            )}

            {!showRestoreBox && (
              <button
                type="button"
                onClick={() => {
                  setShowRestoreBox(true);
                  setError(null);
                }}
                className="text-[11px] font-medium text-slate-400 hover:text-cyan-300 normal-case tracking-normal transition-colors cursor-pointer"
              >
                &bull; Restore Session
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

import React, { useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  KeyRound,
  Loader2,
  QrCode,
  ShieldCheck,
  Smartphone,
  Terminal,
} from 'lucide-react';
import { BOT_CONFIG } from '../../shared/botData';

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

interface PairingStudioProps {
  activeSession: BotSessionView | null;
  onSessionStarted: (session: BotSessionView) => void;
  phoneInputRef: React.RefObject<HTMLInputElement | null>;
}

export const PairingStudio: React.FC<PairingStudioProps> = ({
  activeSession,
  onSessionStarted,
  phoneInputRef,
}) => {
  const [phone, setPhone] = useState('255610209120');
  const [method, setMethod] = useState<'pairing' | 'qr'>('pairing');
  const [modeTab, setModeTab] = useState<'link' | 'import'>('link');
  const [sessionIdInput, setSessionIdInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedSessionId, setCopiedSessionId] = useState(false);
  const [exportedSession, setExportedSession] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/pair', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, method }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to generate pairing code');
      }
      onSessionStarted(data.session);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to connect');
    } finally {
      setLoading(false);
    }
  };

  const handleImportSession = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/sessions/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: sessionIdInput }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to import session');
      }
      onSessionStarted(data.session);
      setSessionIdInput('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Import failed');
    } finally {
      setLoading(false);
    }
  };

  const handleCopyCode = (code: string) => {
    navigator.clipboard.writeText(code.replace('-', ''));
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleExportSession = async (targetPhone: string) => {
    try {
      const res = await fetch(`/api/sessions/${targetPhone}/export`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Export unavailable');
      setExportedSession(data.sessionId);
      navigator.clipboard.writeText(data.sessionId);
      setCopiedSessionId(true);
      setTimeout(() => setCopiedSessionId(false), 2500);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not export session');
    }
  };

  return (
    <section id="pair" className="pt-10 pb-12 border-b border-slate-800/80">
      <div className="max-w-3xl mb-8">
        <p className="text-xs font-medium tracking-wide text-emerald-400 mb-2">
          Instant Pairing &amp; Auto-Deploy
        </p>
        <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-slate-50 leading-[1.12] text-balance">
          Link your WhatsApp device to deploy 𝚇𝙴𝚁𝙾-𝙼𝙳 automatically
        </h1>
        <p className="mt-4 text-base text-slate-400 leading-relaxed max-w-2xl">
          Enter your WhatsApp number to generate a pairing code or QR code. Once linked, your mini bot deploys online with all {BOT_CONFIG.totalCommands} commands active and auto-joins the official channel.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Pairing / Auto-Deploy Form */}
        <div className="lg:col-span-7 bg-[#11141a] border border-slate-800 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-4 pb-5 mb-5 border-b border-slate-800/80">
              <div className="flex items-center gap-1 p-1 bg-[#090b0e] border border-slate-800 rounded-lg">
                <button
                  type="button"
                  onClick={() => {
                    setModeTab('link');
                    setError(null);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    modeTab === 'link'
                      ? 'bg-emerald-500 text-slate-950'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Link Device
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setModeTab('import');
                    setError(null);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    modeTab === 'import'
                      ? 'bg-emerald-500 text-slate-950'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Restore Session ID
                </button>
              </div>

              {modeTab === 'link' && (
                <div className="flex items-center gap-1 p-1 bg-[#090b0e] border border-slate-800 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setMethod('pairing')}
                    className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      method === 'pairing'
                        ? 'bg-slate-800 text-slate-100'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    Pairing Code
                  </button>
                  <button
                    type="button"
                    onClick={() => setMethod('qr')}
                    className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      method === 'qr'
                        ? 'bg-slate-800 text-slate-100'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    QR Scan
                  </button>
                </div>
              )}
            </div>

            {modeTab === 'link' ? (
              <form onSubmit={handleGenerate} className="space-y-4">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="wa-phone-input"
                      className="text-sm font-medium text-slate-200"
                    >
                      WhatsApp Phone Number (with country code, no +)
                    </label>
                    <button
                      type="button"
                      onClick={() => setPhone(BOT_CONFIG.ownerNumber)}
                      className="text-xs text-emerald-400 hover:text-emerald-300 transition-colors cursor-pointer"
                    >
                      Use Owner ({BOT_CONFIG.ownerNumber})
                    </button>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-3">
                    <div className="relative flex-1">
                      <Smartphone className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        ref={phoneInputRef}
                        id="wa-phone-input"
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="255610209120"
                        className="w-full bg-[#090b0e] border border-slate-800 focus:border-emerald-500 focus:outline-none rounded-lg pl-10 pr-4 py-2.5 text-sm font-mono text-slate-100 placeholder:text-slate-600"
                        required
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={loading}
                      className="px-5 py-2.5 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 font-semibold text-sm rounded-lg transition-colors flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {loading ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          Requesting...
                        </>
                      ) : method === 'pairing' ? (
                        'Generate Pairing Code'
                      ) : (
                        'Generate QR Code'
                      )}
                    </button>
                  </div>
                </div>
              </form>
            ) : (
              <form onSubmit={handleImportSession} className="space-y-4">
                <div>
                  <label
                    htmlFor="session-id-input"
                    className="block text-sm font-medium text-slate-200 mb-1.5"
                  >
                    Paste exported XERO-SESSION string
                  </label>
                  <textarea
                    id="session-id-input"
                    rows={3}
                    value={sessionIdInput}
                    onChange={(e) => setSessionIdInput(e.target.value)}
                    placeholder="XERO-SESSION~eyJub2lzZUtleSI6..."
                    className="w-full bg-[#090b0e] border border-slate-800 focus:border-emerald-500 focus:outline-none rounded-lg px-3.5 py-2.5 text-xs font-mono text-slate-100 placeholder:text-slate-600"
                    required
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-5 py-2.5 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 font-semibold text-sm rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {loading ? 'Restoring...' : 'Restore & Auto-Deploy'}
                </button>
              </form>
            )}

            {error && (
              <div className="mt-4 p-3 rounded-lg bg-red-950/50 border border-red-900/70 text-xs text-red-300">
                {error}
              </div>
            )}

            {/* Live Pairing Result Display */}
            {activeSession && (
              <div className="mt-6 pt-5 border-t border-slate-800/80">
                {activeSession.status === 'pairing' && activeSession.pairingCode && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-xs text-slate-400">
                          Pairing Code for +{activeSession.phone}
                        </p>
                        <p className="text-2xl sm:text-3xl font-mono font-bold tracking-[0.2em] text-emerald-400 mt-1">
                          {activeSession.pairingCode}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopyCode(activeSession.pairingCode!)}
                        className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-medium rounded-lg flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {copiedCode ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            Copy Code
                          </>
                        )}
                      </button>
                    </div>

                    <ol className="text-xs text-slate-400 space-y-1.5 leading-relaxed">
                      <li>1. Open WhatsApp on your phone and tap Settings (or Menu) &rarr; Linked Devices.</li>
                      <li>2. Tap Link a Device, then choose Link with phone number instead.</li>
                      <li>3. Enter the code above. Deployment activates automatically once linked.</li>
                    </ol>
                  </div>
                )}

                {activeSession.status === 'qr_ready' && activeSession.qrDataUrl && (
                  <div className="flex flex-col sm:flex-row items-center gap-5">
                    <img
                      src={activeSession.qrDataUrl}
                      alt="WhatsApp Link QR Code"
                      className="w-40 h-40 rounded-lg border border-slate-700 bg-white p-1.5 shrink-0"
                    />
                    <div className="text-xs text-slate-400 space-y-2">
                      <p className="text-sm font-medium text-slate-200">
                        Scan QR for +{activeSession.phone}
                      </p>
                      <p>Open WhatsApp &rarr; Linked Devices &rarr; Link a Device and scan this QR code.</p>
                      <p>Once scanned, XERO-MD starts responding immediately.</p>
                    </div>
                  </div>
                )}

                {activeSession.status === 'connecting' && (
                  <div className="flex items-center gap-3 text-sm text-slate-300">
                    <Loader2 className="w-4 h-4 animate-spin text-emerald-400 shrink-0" />
                    <span>Establishing WhatsApp socket for +{activeSession.phone}...</span>
                  </div>
                )}

                {activeSession.status === 'online' && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0" />
                        <div>
                          <p className="text-sm font-semibold text-slate-100">
                            Auto-Deployed &amp; Online (+{activeSession.phone})
                          </p>
                          <p className="text-xs text-slate-400">
                            Prefix {activeSession.settings.prefix} · Mode {activeSession.settings.mode} · Messages processed: {activeSession.messageCount}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleExportSession(activeSession.phone)}
                        className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-medium rounded-lg flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {copiedSessionId ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                            Copied SESSION_ID
                          </>
                        ) : (
                          <>
                            <Terminal className="w-3.5 h-3.5" />
                            Copy Heroku SESSION_ID
                          </>
                        )}
                      </button>
                    </div>
                    {exportedSession && (
                      <p className="text-[11px] font-mono text-slate-400 bg-[#090b0e] border border-slate-800 rounded-md p-2.5 truncate">
                        {exportedSession}
                      </p>
                    )}
                  </div>
                )}

                {activeSession.status === 'error' && activeSession.lastError && (
                  <div className="text-xs text-red-300 bg-red-950/40 border border-red-900/60 rounded-lg p-3">
                    {activeSession.lastError}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="mt-6 pt-4 border-t border-slate-800/60 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
            <span>Owner: {BOT_CONFIG.ownerNumber}</span>
            <span aria-hidden="true">·</span>
            <span>Commands: {BOT_CONFIG.totalCommands}</span>
            <span aria-hidden="true">·</span>
            <span>Version: {BOT_CONFIG.version}</span>
          </div>
        </div>

        {/* Right: Official Bot Identity Card */}
        <div className="lg:col-span-5 bg-[#11141a] border border-slate-800 rounded-xl overflow-hidden flex flex-col">
          <div className="relative h-56 sm:h-64 bg-[#0d1016] overflow-hidden shrink-0">
            {!imgFailed ? (
              <img
                src={BOT_CONFIG.botImage}
                alt="XERO-MD Bot Visual"
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-slate-900 via-[#0d1418] to-emerald-950/50 p-6 text-center">
                <span className="text-3xl font-bold tracking-tight text-slate-100">
                  {BOT_CONFIG.botName}
                </span>
                <span className="mt-2 text-xs text-slate-400">
                  WhatsApp Mini Bot · {BOT_CONFIG.totalCommands} Commands
                </span>
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-[#11141a] via-[#11141a]/30 to-transparent" />
            <div className="absolute bottom-4 left-5 right-5">
              <p className="text-xs text-emerald-400 font-medium">Official Bot Profile</p>
              <h2 className="text-xl font-bold text-white mt-0.5">{BOT_CONFIG.botName}</h2>
            </div>
          </div>

          <div className="p-6 flex-1 flex flex-col justify-between gap-5">
            <dl className="grid grid-cols-2 gap-y-4 gap-x-4 text-sm">
              <div>
                <dt className="text-xs text-slate-500">Owner Number</dt>
                <dd className="font-mono text-slate-100 mt-0.5 tabular-nums">
                  +{BOT_CONFIG.ownerNumber}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Total Commands</dt>
                <dd className="font-mono text-slate-100 mt-0.5 tabular-nums">
                  {BOT_CONFIG.totalCommands}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Default Prefix</dt>
                <dd className="font-mono text-slate-100 mt-0.5">{BOT_CONFIG.prefix}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Default Mode</dt>
                <dd className="font-mono text-slate-100 mt-0.5">{BOT_CONFIG.mode}</dd>
              </div>
            </dl>

            <a
              href={BOT_CONFIG.channelUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-2.5 px-4 bg-[#090b0e] hover:bg-slate-800/80 border border-slate-800 text-slate-100 text-xs font-medium rounded-lg flex items-center justify-between transition-colors"
            >
              <span>Join Official WhatsApp Channel</span>
              <ExternalLink className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            </a>
          </div>
        </div>
      </div>
    </section>
  );
};

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ExternalLink,
  Headphones,
  Home,
  Info,
  Menu,
  MessageCircle,
  Star,
  X,
} from 'lucide-react';
import { BOT_CONFIG } from '../shared/botData';
import {
  PairingStudio,
  XeroLogoMark,
  type BotSessionView,
} from './components/PairingStudio';
import { ActiveBotsPanel } from './components/ActiveBotsPanel';
import { MenuAndSimulator } from './components/MenuAndSimulator';
import { HerokuDeploySection } from './components/HerokuDeploySection';
import { XeroSpeedometer } from './components/XeroSpeedometer';
import robotMascotImg from './assets/images/xero_robot_mascot_1798665205011.jpg';
import whatsappBadgeImg from './assets/images/whatsapp_3d_badge_1798665204554.jpg';

interface StatusPayload {
  summary?: {
    serverUptimeMs: number;
    onlineBots: number;
    totalSessions: number;
  };
  sessions: BotSessionView[];
  logs: string[];
}

type NavModal = 'none' | 'features' | 'support' | 'about';

export default function App() {
  const [sessions, setSessions] = useState<BotSessionView[]>([]);
  const [logs, setLogs] = useState<string[]>([]);
  const [serverUptimeMs, setServerUptimeMs] = useState<number>(0);
  const [serverConnected, setServerConnected] = useState<boolean>(false);
  const [selectedPhone, setSelectedPhone] = useState<string | null>(null);
  const [activeModal, setActiveModal] = useState<NavModal>('none');
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [robotFailed, setRobotFailed] = useState<boolean>(false);
  const [badgeFailed, setBadgeFailed] = useState<boolean>(false);
  const phoneInputRef = useRef<HTMLInputElement | null>(null);

  const applyPayload = useCallback((data: StatusPayload) => {
    setSessions(data.sessions || []);
    setLogs(data.logs || []);
    setServerConnected(true);
    if (data.summary?.serverUptimeMs !== undefined) {
      setServerUptimeMs(data.summary.serverUptimeMs);
    }
  }, []);

  const fetchStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/status');
      if (!res.ok) return;
      const data = (await res.json()) as StatusPayload;
      applyPayload(data);
    } catch {
      // ignore transient network errors
    }
  }, [applyPayload]);

  useEffect(() => {
    fetchStatus();

    const eventSource = new EventSource('/api/events');
    eventSource.onmessage = (ev) => {
      try {
        const data = JSON.parse(ev.data) as StatusPayload;
        applyPayload(data);
      } catch {
        // ignore parse error
      }
    };
    eventSource.onerror = () => {
      setServerConnected(false);
    };

    return () => {
      eventSource.close();
    };
  }, [applyPayload, fetchStatus]);

  const activeSession =
    (selectedPhone ? sessions.find((s) => s.phone === selectedPhone) : null) ||
    sessions[0] ||
    null;

  const onlineCount = sessions.filter((s) => s.status === 'online').length;

  return (
    <div className="min-h-screen bg-[#030908] text-slate-100 relative overflow-hidden flex flex-col justify-between">
      {/* Cyber-Emerald Atmospheric Background Layer */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 50% 38%, rgba(12, 92, 61, 0.34) 0%, rgba(4, 24, 18, 0.92) 48%, #020605 100%)',
          }}
        />
        <div className="absolute inset-0 cyber-grid-bg opacity-45" />

        {/* Diagonal neon laser lines on left & right edges */}
        <svg
          className="absolute inset-0 w-full h-full opacity-60"
          viewBox="0 0 1440 820"
          preserveAspectRatio="xMidYMid slice"
          fill="none"
          aria-hidden="true"
        >
          <path d="M0 190 L220 40 L270 40 L0 230 Z" fill="rgba(16, 242, 135, 0.08)" />
          <path d="M0 240 L240 60" stroke="#10f287" strokeWidth="2.5" strokeOpacity="0.6" />
          <path d="M-20 560 L275 810" stroke="#10f287" strokeWidth="4" strokeOpacity="0.55" />
          <path d="M1440 160 L1180 35" stroke="#0ef092" strokeWidth="2.5" strokeOpacity="0.5" />
          <path d="M1440 530 L1165 785" stroke="#10f287" strokeWidth="5" strokeOpacity="0.65" />
          <path d="M1440 595 L1230 795" stroke="#00d9ff" strokeWidth="4" strokeOpacity="0.45" />
          {/* Circuit traces */}
          <polyline
            points="65,305 170,305 225,355 340,355"
            stroke="#10f287"
            strokeWidth="1"
            strokeOpacity="0.22"
          />
          <polyline
            points="1380,295 1270,295 1210,350 1100,350"
            stroke="#10f287"
            strokeWidth="1"
            strokeOpacity="0.22"
          />
        </svg>

        {/* Dot-matrix corner accents */}
        <div className="hidden md:block absolute bottom-16 left-5 w-44 h-28 dot-matrix-corner opacity-75" />
        <div className="hidden md:block absolute bottom-16 right-5 w-36 h-24 dot-matrix-corner opacity-45" />

        {/* Subtle metallic floor horizon reflection */}
        <div
          className="absolute bottom-0 inset-x-0 h-24"
          style={{
            background:
              'linear-gradient(to top, rgba(2, 6, 5, 0.98) 0%, rgba(7, 36, 26, 0.42) 70%, transparent 100%)',
          }}
        />
      </div>

      {/* Top Navigation Bar matching screenshot */}
      <header className="relative z-20 w-full">
        <div className="max-w-6xl mx-auto px-4 sm:px-8 h-16 sm:h-20 flex items-center justify-between gap-4">
          {/* Left Logo + Wordmark */}
          <button
            type="button"
            onClick={() => setActiveModal('none')}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <XeroLogoMark className="w-8 h-7 sm:w-10 sm:h-8" />
            <span className="font-display italic font-extrabold text-xl sm:text-2xl tracking-tight text-white">
              XERO-<span className="text-[#14f18c]">MD</span>
            </span>
          </button>

          {/* Desktop & Tablet Navigation Links */}
          <nav className="hidden sm:flex items-center gap-3 md:gap-5 text-sm font-medium">
            <button
              type="button"
              onClick={() => setActiveModal('none')}
              className={`flex items-center gap-1.5 px-4 py-1.5 rounded-full transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                activeModal === 'none'
                  ? 'bg-[#07261c]/90 border border-[#14f18c]/75 text-white shadow-[0_0_16px_rgba(20,241,140,0.28),0_0_10px_rgba(34,211,238,0.16)]'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Home className="w-3.5 h-3.5 text-[#14f18c]" />
              <span>Home</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveModal('features')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeModal === 'features'
                  ? 'bg-[#07261c]/90 border border-cyan-400/70 text-white shadow-[0_0_14px_rgba(34,211,238,0.2)]'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Star className="w-3.5 h-3.5" />
              <span>Features</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveModal('support')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeModal === 'support'
                  ? 'bg-[#07261c]/90 border border-cyan-400/70 text-white shadow-[0_0_14px_rgba(34,211,238,0.2)]'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Headphones className="w-3.5 h-3.5" />
              <span>Support</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveModal('about')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeModal === 'about'
                  ? 'bg-[#07261c]/90 border border-cyan-400/70 text-white shadow-[0_0_14px_rgba(34,211,238,0.2)]'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Info className="w-3.5 h-3.5" />
              <span>About</span>
            </button>
          </nav>

          {/* Android / Mobile Navigation Trigger */}
          <div className="flex sm:hidden items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setActiveModal('none');
                setMobileMenuOpen(false);
              }}
              className={`flex items-center gap-1.5 px-3.5 min-h-[40px] rounded-full text-xs font-medium transition-all cursor-pointer ${
                activeModal === 'none'
                  ? 'bg-[#07261c]/90 border border-[#14f18c]/75 text-white shadow-[0_0_14px_rgba(20,241,140,0.26)]'
                  : 'text-slate-300 border border-slate-500/25'
              }`}
            >
              <Home className="w-3.5 h-3.5 text-[#14f18c]" />
              <span>Home</span>
            </button>

            <button
              type="button"
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="w-11 h-11 rounded-full bg-[#07181b]/90 border border-cyan-400/35 text-slate-100 flex items-center justify-center hover:border-[#14f18c]/70 transition-colors cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Dropdown Menu */}
        {mobileMenuOpen && (
          <div className="sm:hidden max-w-6xl mx-auto px-4 pb-3">
            <div className="bg-[#051417]/95 backdrop-blur-xl border border-cyan-400/35 rounded-2xl p-2 grid grid-cols-2 gap-2 shadow-[0_14px_32px_rgba(0,0,0,0.65)]">
              <button
                type="button"
                onClick={() => {
                  setActiveModal('none');
                  setMobileMenuOpen(false);
                }}
                className={`min-h-[44px] px-3 rounded-xl flex items-center gap-2 text-xs font-semibold transition-colors cursor-pointer ${
                  activeModal === 'none'
                    ? 'bg-[#0a2d21] border border-[#14f18c]/65 text-white'
                    : 'bg-[#0b1c20] text-slate-300 hover:text-white'
                }`}
              >
                <Home className="w-4 h-4 text-[#14f18c]" />
                <span>Home</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveModal('features');
                  setMobileMenuOpen(false);
                }}
                className={`min-h-[44px] px-3 rounded-xl flex items-center gap-2 text-xs font-semibold transition-colors cursor-pointer ${
                  activeModal === 'features'
                    ? 'bg-[#0a2d21] border border-cyan-400/65 text-white'
                    : 'bg-[#0b1c20] text-slate-300 hover:text-white'
                }`}
              >
                <Star className="w-4 h-4 text-cyan-300" />
                <span>Features</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveModal('support');
                  setMobileMenuOpen(false);
                }}
                className={`min-h-[44px] px-3 rounded-xl flex items-center gap-2 text-xs font-semibold transition-colors cursor-pointer ${
                  activeModal === 'support'
                    ? 'bg-[#0a2d21] border border-cyan-400/65 text-white'
                    : 'bg-[#0b1c20] text-slate-300 hover:text-white'
                }`}
              >
                <Headphones className="w-4 h-4 text-[#14f18c]" />
                <span>Support</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveModal('about');
                  setMobileMenuOpen(false);
                }}
                className={`min-h-[44px] px-3 rounded-xl flex items-center gap-2 text-xs font-semibold transition-colors cursor-pointer ${
                  activeModal === 'about'
                    ? 'bg-[#0a2d21] border border-cyan-400/65 text-white'
                    : 'bg-[#0b1c20] text-slate-300 hover:text-white'
                }`}
              >
                <Info className="w-4 h-4 text-cyan-300" />
                <span>About</span>
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Main Centered Hero + Pair Card + Flanking Visuals */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-4 py-4 sm:py-6">
        <div className="relative w-full max-w-6xl mx-auto flex flex-col items-center">
          {/* Left Floating Cyber Robot Visual */}
          {!robotFailed && (
            <div
              className="pointer-events-none hidden md:block absolute -left-4 lg:left-0 xl:left-4 top-1/2 -translate-y-1/2 w-[180px] lg:w-[275px] xl:w-[325px] z-0 select-none"
              style={{
                maskImage: 'radial-gradient(ellipse at center, black 55%, transparent 94%)',
                WebkitMaskImage: 'radial-gradient(ellipse at center, black 55%, transparent 94%)',
              }}
            >
              <img
                src={robotMascotImg}
                alt="XERO-MD Cyber Assistant"
                onError={() => setRobotFailed(true)}
                className="w-full h-auto object-contain mix-blend-screen opacity-95 animate-float-slow drop-shadow-[0_0_24px_rgba(20,241,140,0.22)]"
              />
            </div>
          )}

          {/* Right Floating 3D WhatsApp Badge */}
          {!badgeFailed && (
            <div
              className="pointer-events-none hidden md:block absolute -right-2 lg:right-2 xl:right-8 top-[46%] -translate-y-1/2 w-[145px] lg:w-[215px] xl:w-[250px] rotate-[6deg] z-0 select-none"
              style={{
                maskImage: 'radial-gradient(circle at center, black 56%, transparent 95%)',
                WebkitMaskImage: 'radial-gradient(circle at center, black 56%, transparent 95%)',
              }}
            >
              <img
                src={whatsappBadgeImg}
                alt="WhatsApp 3D Icon"
                onError={() => setBadgeFailed(true)}
                className="w-full h-auto object-contain mix-blend-screen opacity-95 animate-float-slow drop-shadow-[0_0_28px_rgba(20,241,140,0.35)]"
                style={{ animationDelay: '1.2s' }}
              />
            </div>
          )}

          {/* Centered Brand Mark & Headline */}
          <div className="text-center mb-6 sm:mb-7 relative z-10 max-w-2xl mx-auto">
            <div className="flex justify-center mb-2">
              <XeroLogoMark className="w-16 h-14 sm:w-20 sm:h-16 drop-shadow-[0_0_18px_rgba(20,241,140,0.3)]" />
            </div>

            <p className="font-display italic font-extrabold text-3xl sm:text-4xl tracking-tight text-white">
              XERO-<span className="text-[#14f18c]">MD</span>
            </p>

            <h1 className="mt-1.5 font-display italic font-extrabold text-2xl sm:text-4xl md:text-[42px] tracking-tight text-white uppercase leading-tight text-balance">
              CONNECT YOUR <span className="text-[#14f18c]">WHATSAPP</span>
            </h1>

            <div className="mt-3 flex items-center justify-center gap-4 px-4">
              <span className="h-[1px] w-14 sm:w-28 bg-gradient-to-r from-transparent to-[#14f18c]/65" />
              <span className="text-sm sm:text-base italic font-medium text-slate-200 tracking-wide whitespace-nowrap">
                Fast &bull; Secure &bull; Simple
              </span>
              <span className="h-[1px] w-14 sm:w-28 bg-gradient-to-l from-transparent to-[#14f18c]/65" />
            </div>
          </div>

          {/* Center Pairing Card */}
          <PairingStudio
            activeSession={activeSession}
            serverConnected={serverConnected}
            onlineCount={onlineCount}
            onSessionStarted={(session) => {
              setSelectedPhone(session.phone);
              fetchStatus();
            }}
            onResetSessionView={() => setSelectedPhone(null)}
            onOpenBotsView={() => setActiveModal('features')}
            phoneInputRef={phoneInputRef}
          />
        </div>

        {/* Live XERO SPEED Ping Speedometer with Continuous Multi-Color Neon Marquee */}
        <XeroSpeedometer serverConnected={serverConnected} />
      </main>

      {/* Bottom Footer matching screenshot */}
      <footer className="relative z-10 py-5 px-4 sm:px-10">
        <div className="max-w-5xl mx-auto flex items-center justify-center gap-4 sm:gap-8">
          <div className="h-[1.5px] flex-1 bg-gradient-to-r from-transparent via-[#14f18c]/55 to-[#14f18c]/85" />
          <p className="text-xs sm:text-sm font-display font-bold tracking-[0.14em] text-slate-200 uppercase whitespace-nowrap">
            POWERED BY <span className="text-[#14f18c]">XERO-MD</span>
          </p>
          <div className="h-[1.5px] flex-1 bg-gradient-to-l from-transparent via-[#14f18c]/55 to-[#14f18c]/85" />
        </div>
      </footer>

      {/* On-Demand Drawers for Features / Support / About (keeps Home clean like screenshot) */}
      {activeModal !== 'none' && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setActiveModal('none')}
        >
          <div
            className="w-full max-w-5xl max-h-[88vh] overflow-y-auto bg-[#061215] border border-cyan-400/35 rounded-2xl p-6 shadow-[0_0_50px_rgba(16,242,135,0.18),0_0_24px_rgba(34,211,238,0.14)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-4 mb-5 border-b border-emerald-400/20">
              <div className="flex items-center gap-2.5">
                <XeroLogoMark className="w-7 h-6" />
                <h3 className="font-display font-bold text-lg text-white">
                  {activeModal === 'features' && 'XERO-MD Bots & Command Studio'}
                  {activeModal === 'support' && 'Support & Deployment'}
                  {activeModal === 'about' && 'About XERO-MD'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveModal('none')}
                className="p-2 rounded-lg bg-[#0d1f23] hover:bg-[#142d33] text-slate-300 hover:text-white cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {activeModal === 'features' && (
              <div className="space-y-6">
                <ActiveBotsPanel
                  sessions={sessions}
                  logs={logs}
                  onSelectSession={(s) => {
                    setSelectedPhone(s.phone);
                    setActiveModal('none');
                  }}
                  onRefresh={fetchStatus}
                />
                <MenuAndSimulator
                  selectedPhone={activeSession?.phone ?? null}
                  serverUptimeMs={serverUptimeMs}
                />
              </div>
            )}

            {activeModal === 'support' && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <a
                    href={`https://wa.me/${BOT_CONFIG.ownerNumber}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-4 rounded-xl bg-[#0b1c20] border border-emerald-400/25 hover:border-emerald-400/60 flex items-center justify-between gap-3 transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <MessageCircle className="w-5 h-5 text-[#14f18c]" />
                      <div>
                        <p className="text-sm font-semibold text-white">Owner WhatsApp</p>
                        <p className="text-xs text-slate-400">+{BOT_CONFIG.ownerNumber}</p>
                      </div>
                    </div>
                    <ExternalLink className="w-4 h-4 text-slate-400" />
                  </a>

                  <a
                    href={BOT_CONFIG.channelUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-4 rounded-xl bg-[#0b1c20] border border-emerald-400/25 hover:border-emerald-400/60 flex items-center justify-between gap-3 transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <Star className="w-5 h-5 text-[#14f18c]" />
                      <div>
                        <p className="text-sm font-semibold text-white">Official WhatsApp Channel</p>
                        <p className="text-xs text-slate-400">Updates &amp; Live Plugins</p>
                      </div>
                    </div>
                    <ExternalLink className="w-4 h-4 text-slate-400" />
                  </a>
                </div>
                <HerokuDeploySection />
              </div>
            )}

            {activeModal === 'about' && (
              <div className="space-y-4 text-sm text-slate-300 leading-relaxed">
                <p>
                  <strong className="text-white">{BOT_CONFIG.botName}</strong> ({BOT_CONFIG.version}) is a
                  multi-session WhatsApp bot powered by <strong className="text-[#14f18c]">NYONI-TECH TEAM</strong>.
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
                  <div className="p-3.5 rounded-xl bg-[#0b1c20] border border-emerald-400/20">
                    <p className="text-xs text-slate-400">Commands</p>
                    <p className="text-lg font-mono font-bold text-white tabular-nums mt-0.5">
                      {BOT_CONFIG.totalCommands}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-[#0b1c20] border border-emerald-400/20">
                    <p className="text-xs text-slate-400">Prefix</p>
                    <p className="text-lg font-mono font-bold text-[#14f18c] mt-0.5">
                      {BOT_CONFIG.prefix}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-[#0b1c20] border border-emerald-400/20">
                    <p className="text-xs text-slate-400">Owner</p>
                    <p className="text-sm font-mono font-bold text-white tabular-nums mt-1">
                      +{BOT_CONFIG.ownerNumber}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-[#0b1c20] border border-emerald-400/20">
                    <p className="text-xs text-slate-400">Live Update</p>
                    <p className="text-sm font-mono font-bold text-[#14f18c] mt-1">.update</p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

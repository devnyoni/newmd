import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BOT_CONFIG } from '../shared/botData';
import { PairingStudio, type BotSessionView } from './components/PairingStudio';
import { ActiveBotsPanel } from './components/ActiveBotsPanel';
import { MenuAndSimulator } from './components/MenuAndSimulator';
import { HerokuDeploySection } from './components/HerokuDeploySection';

interface StatusPayload {
  summary?: {
    serverUptimeMs: number;
    onlineBots: number;
    totalSessions: number;
  };
  sessions: BotSessionView[];
  logs: string[];
}

export default function App() {
  const [sessions, setSessions] = useState<BotSessionView[]>([]);
  const [logs, setLogs] = useState<string[]>([]);
  const [serverUptimeMs, setServerUptimeMs] = useState<number>(0);
  const [selectedPhone, setSelectedPhone] = useState<string | null>(null);
  const phoneInputRef = useRef<HTMLInputElement | null>(null);

  const applyPayload = useCallback((data: StatusPayload) => {
    setSessions(data.sessions || []);
    setLogs(data.logs || []);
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
      // EventSource automatically retries; keep periodic status refresh as backup
    };

    return () => {
      eventSource.close();
    };
  }, [applyPayload, fetchStatus]);

  const activeSession =
    (selectedPhone
      ? sessions.find((s) => s.phone === selectedPhone)
      : null) ||
    sessions[0] ||
    null;

  const focusLinkDevice = () => {
    const el = document.getElementById('pair');
    el?.scrollIntoView({ behavior: 'smooth' });
    setTimeout(() => phoneInputRef.current?.focus(), 300);
  };

  return (
    <div className="min-h-screen bg-[#090b0e] text-slate-100 flex flex-col">
      {/* 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 bg-[#090b0e]/90 backdrop-blur border-b border-slate-800/80">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#pair"
            className="text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            {BOT_CONFIG.botName}
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-400">
            <a
              href="#pair"
              className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              Pair &amp; Deploy
            </a>
            <a
              href="#bots"
              className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              Active Bots
            </a>
            <a
              href="#menu"
              className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              Command Menu
            </a>
            <a
              href="#heroku"
              className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              Heroku Guide
            </a>
          </nav>

          <button
            type="button"
            onClick={focusLinkDevice}
            className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Link Device
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6">
        <PairingStudio
          activeSession={activeSession}
          onSessionStarted={(session) => {
            setSelectedPhone(session.phone);
            fetchStatus();
          }}
          phoneInputRef={phoneInputRef}
        />

        <ActiveBotsPanel
          sessions={sessions}
          logs={logs}
          onSelectSession={(s) => {
            setSelectedPhone(s.phone);
            document.getElementById('pair')?.scrollIntoView({ behavior: 'smooth' });
          }}
          onRefresh={fetchStatus}
        />

        <MenuAndSimulator
          selectedPhone={activeSession?.phone ?? null}
          serverUptimeMs={serverUptimeMs}
        />

        <HerokuDeploySection />
      </main>

      <footer className="border-t border-slate-800/80 py-6">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <span>
            {BOT_CONFIG.botName} · Owner +{BOT_CONFIG.ownerNumber} · {BOT_CONFIG.version}
          </span>
          <a
            href={BOT_CONFIG.channelUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-slate-400 hover:text-emerald-400 transition-colors"
          >
            Official WhatsApp Channel
          </a>
        </div>
      </footer>
    </div>
  );
}

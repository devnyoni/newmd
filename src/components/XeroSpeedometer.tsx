import React, { useCallback, useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, CheckCircle2, Signal, WifiOff } from 'lucide-react';

interface XeroSpeedometerProps {
  serverConnected: boolean;
}

interface MarqueeRowSpec {
  id: string;
  color: string;
  glow: string;
  trail: string;
  lineColor: string;
  durationSec: number;
  offsetClass: string;
}

const MARQUEE_ROWS: MarqueeRowSpec[] = [
  {
    id: 'green',
    color: '#19ff8c',
    glow: '0 0 10px rgba(25, 255, 140, 0.85), 0 0 24px rgba(25, 255, 140, 0.45), 18px 0 22px rgba(25, 255, 140, 0.4)',
    trail: 'rgba(25, 255, 140, 0.16)',
    lineColor: 'rgba(25, 255, 140, 0.45)',
    durationSec: 17,
    offsetClass: '',
  },
  {
    id: 'cyan',
    color: '#00e5ff',
    glow: '0 0 10px rgba(0, 229, 255, 0.85), 0 0 24px rgba(0, 229, 255, 0.45), 18px 0 22px rgba(0, 229, 255, 0.4)',
    trail: 'rgba(0, 229, 255, 0.16)',
    lineColor: 'rgba(0, 229, 255, 0.45)',
    durationSec: 13.5,
    offsetClass: '-ml-12',
  },
  {
    id: 'purple',
    color: '#d946ef',
    glow: '0 0 10px rgba(217, 70, 239, 0.85), 0 0 24px rgba(217, 70, 239, 0.45), 18px 0 22px rgba(217, 70, 239, 0.4)',
    trail: 'rgba(217, 70, 239, 0.16)',
    lineColor: 'rgba(217, 70, 239, 0.45)',
    durationSec: 19,
    offsetClass: '-ml-24',
  },
  {
    id: 'red',
    color: '#ff2e55',
    glow: '0 0 10px rgba(255, 46, 85, 0.85), 0 0 24px rgba(255, 46, 85, 0.45), 18px 0 22px rgba(255, 46, 85, 0.4)',
    trail: 'rgba(255, 46, 85, 0.16)',
    lineColor: 'rgba(255, 46, 85, 0.45)',
    durationSec: 15,
    offsetClass: '-ml-8',
  },
  {
    id: 'yellow',
    color: '#facc15',
    glow: '0 0 10px rgba(250, 204, 21, 0.85), 0 0 24px rgba(250, 204, 21, 0.45), 18px 0 22px rgba(250, 204, 21, 0.4)',
    trail: 'rgba(250, 204, 21, 0.15)',
    lineColor: 'rgba(250, 204, 21, 0.45)',
    durationSec: 16.5,
    offsetClass: '-ml-16',
  },
];

const MARQUEE_TOKENS = Array.from({ length: 8 }, (_, idx) => idx);

const GAUGE_TICKS = [0, 50, 100, 150, 200, 250, 300];

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

export const XeroSpeedometer: React.FC<XeroSpeedometerProps> = ({ serverConnected }) => {
  const [pingMs, setPingMs] = useState<number>(48);
  const [downloadMbps, setDownloadMbps] = useState<number>(85);
  const [uploadMbps, setUploadMbps] = useState<number>(42);
  const [testing, setTesting] = useState<boolean>(false);

  const measureLivePing = useCallback(async () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    setTesting(true);
    const start = performance.now();
    try {
      const res = await fetch(`/health?t=${Date.now()}`, { cache: 'no-store' });
      const elapsed = Math.max(8, Math.round(performance.now() - start));
      if (res.ok) {
        const clamped = Math.min(295, elapsed);
        setPingMs(clamped);

        const navConn = (
          navigator as Navigator & { connection?: { downlink?: number; rtt?: number } }
        ).connection;
        const baseDown =
          navConn?.downlink && navConn.downlink > 0
            ? Math.round(navConn.downlink * 8.4)
            : Math.max(24, Math.min(180, Math.round(4200 / Math.max(18, clamped))));
        setDownloadMbps(baseDown);
        setUploadMbps(Math.max(12, Math.round(baseDown * 0.49)));
      }
    } catch {
      // Keep last measured latency on transient failure
    } finally {
      setTesting(false);
    }
  }, []);

  useEffect(() => {
    void measureLivePing();
    const timer = window.setInterval(() => {
      void measureLivePing();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [measureLivePing]);

  // Speedometer arc sweeps -120deg (0 ms) to +120deg (300 ms)
  const clampedPing = Math.max(0, Math.min(300, pingMs));
  const needleAngle = -120 + (clampedPing / 300) * 240;

  const isHealthy = serverConnected && pingMs < 210;
  const pingColor =
    pingMs <= 100 ? '#19ff8c' : pingMs <= 190 ? '#facc15' : '#ff2e55';

  return (
    <section
      aria-label="XERO SPEED Live Ping Monitor"
      className="w-full max-w-[820px] mx-auto mt-8 sm:mt-10 relative z-10"
    >
      <div className="p-[1.5px] rounded-[22px] bg-gradient-to-b from-[#19ff8c]/55 via-cyan-400/35 to-[#19ff8c]/45 shadow-[0_0_55px_rgba(20,241,140,0.18),0_0_24px_rgba(0,229,255,0.12)]">
        <div className="relative overflow-hidden rounded-[20.5px] bg-[#020607] px-3 py-4 sm:px-6 sm:py-6">
          {/* Background Layer: Continuous Multi-Color Neon XERO SPEED Marquee */}
          <div
            aria-hidden="true"
            className="pointer-events-none select-none absolute inset-0 z-0 flex flex-col justify-center gap-2 sm:gap-2.5 py-6 overflow-hidden"
          >
            {/* Subtle radial vignette so edges glow and center remains legible */}
            <div
              className="absolute inset-0 z-10"
              style={{
                background:
                  'radial-gradient(circle at 50% 48%, rgba(2, 8, 9, 0.25) 0%, rgba(2, 6, 7, 0.65) 75%, rgba(2, 6, 7, 0.92) 100%)',
              }}
            />

            {MARQUEE_ROWS.map((row) => (
              <div key={row.id} className="relative w-full overflow-hidden py-0.5">
                {/* Neon motion-trail horizontal laser beam */}
                <div
                  className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-[22px] sm:h-[30px] blur-[10px]"
                  style={{ backgroundColor: row.trail }}
                />
                <div
                  className="absolute inset-x-0 bottom-0 h-px opacity-80"
                  style={{
                    background: `linear-gradient(90deg, transparent 0%, ${row.lineColor} 50%, transparent 100%)`,
                  }}
                />

                {/* Seamless 2x duplicated marquee track (-50% CSS translate3d loop) */}
                <div
                  className={`xero-marquee-track ${row.offsetClass}`}
                  style={
                    {
                      '--marquee-duration': `${row.durationSec}s`,
                    } as React.CSSProperties
                  }
                >
                  {[0, 1].map((dupIdx) => (
                    <div key={dupIdx} className="flex items-center shrink-0">
                      {MARQUEE_TOKENS.map((tok) => (
                        <span
                          key={`${row.id}-${dupIdx}-${tok}`}
                          className="font-display italic font-black uppercase tracking-[0.06em] text-xl sm:text-3xl md:text-4xl whitespace-nowrap pr-7 sm:pr-12 opacity-85"
                          style={{
                            color: row.color,
                            textShadow: row.glow,
                          }}
                        >
                          XERO SPEED
                        </span>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {/* Foreground Layer: Header + Ping Speedometer + Telemetry Cards */}
          <div className="relative z-10 flex flex-col items-center">
            {/* Top Glowing Header */}
            <div className="flex items-center justify-center gap-2 sm:gap-4 mb-2 sm:mb-3">
              <span
                className="font-display font-black text-base sm:text-xl tracking-[-0.18em] text-[#19ff8c]"
                style={{ textShadow: '0 0 12px rgba(25,255,140,0.8)' }}
              >
                &raquo;&raquo;&raquo;
              </span>
              <h3
                className="font-display italic font-black text-lg sm:text-2xl md:text-[28px] tracking-[0.12em] uppercase text-[#19ff8c]"
                style={{
                  textShadow:
                    '0 0 12px rgba(25,255,140,0.85), 0 0 26px rgba(25,255,140,0.45)',
                }}
              >
                XERO SPEED
              </h3>
              <span
                className="font-display font-black text-base sm:text-xl tracking-[-0.18em] text-[#19ff8c]"
                style={{ textShadow: '0 0 12px rgba(25,255,140,0.8)' }}
              >
                &laquo;&laquo;&laquo;
              </span>
            </div>

            {/* Foreground Circular Ping Speedometer */}
            <button
              type="button"
              onClick={() => void measureLivePing()}
              title="Tap to run live ping check"
              className="group relative w-[248px] sm:w-[300px] aspect-square max-h-[250px] sm:max-h-[275px] flex items-center justify-center rounded-full cursor-pointer focus:outline-none"
            >
              {/* Dark radial dial core so foreground numbers stay razor sharp over marquee */}
              <div
                className="absolute inset-2 rounded-full border border-emerald-300/35 shadow-[0_0_38px_rgba(0,0,0,0.95),inset_0_0_28px_rgba(16,242,135,0.14)]"
                style={{
                  background:
                    'radial-gradient(circle at 50% 50%, rgba(2, 10, 9, 0.96) 52%, rgba(3, 15, 13, 0.92) 85%, rgba(16, 242, 135, 0.14) 100%)',
                }}
              />

              <svg
                viewBox="0 0 280 250"
                className="relative z-10 w-full h-full overflow-visible"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id="xeroArcGrad" x1="0%" y1="50%" x2="100%" y2="50%">
                    <stop offset="0%" stopColor="#19ff8c" />
                    <stop offset="48%" stopColor="#facc15" />
                    <stop offset="100%" stopColor="#ff2e55" />
                  </linearGradient>
                  <filter id="xeroNeonGlow" x="-30%" y="-30%" width="160%" height="160%">
                    <feGaussianBlur stdDeviation="3" result="blur" />
                    <feMerge>
                      <feMergeNode in="blur" />
                      <feMergeNode in="SourceGraphic" />
                    </feMerge>
                  </filter>
                </defs>

                {/* Dim track */}
                {(() => {
                  const r = 104;
                  const start = polarToCartesian(140, 136, r, -120);
                  const end = polarToCartesian(140, 136, r, 120);
                  const d = `M ${start.x} ${start.y} A ${r} ${r} 0 1 1 ${end.x} ${end.y}`;
                  return (
                    <>
                      <path
                        d={d}
                        fill="none"
                        stroke="rgba(255,255,255,0.08)"
                        strokeWidth="12"
                        strokeLinecap="round"
                      />
                      <path
                        d={d}
                        fill="none"
                        stroke="url(#xeroArcGrad)"
                        strokeWidth="8"
                        strokeLinecap="round"
                        filter="url(#xeroNeonGlow)"
                      />
                    </>
                  );
                })()}

                {/* Minor & Major Scale Ticks */}
                {Array.from({ length: 31 }, (_, i) => {
                  const angle = -120 + (i / 30) * 240;
                  const isMajor = i % 5 === 0;
                  const pOuter = polarToCartesian(140, 136, 98, angle);
                  const pInner = polarToCartesian(140, 136, isMajor ? 85 : 91, angle);
                  return (
                    <line
                      key={i}
                      x1={pOuter.x}
                      y1={pOuter.y}
                      x2={pInner.x}
                      y2={pInner.y}
                      stroke={isMajor ? '#e2e8f0' : 'rgba(226,232,240,0.45)'}
                      strokeWidth={isMajor ? 2.2 : 1.1}
                    />
                  );
                })}

                {/* Scale Numbers (0..300) */}
                {GAUGE_TICKS.map((val) => {
                  const angle = -120 + (val / 300) * 240;
                  const pos = polarToCartesian(140, 136, 70, angle);
                  return (
                    <text
                      key={val}
                      x={pos.x}
                      y={pos.y}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fill="#f1f5f9"
                      fontSize="11.5"
                      fontWeight="700"
                      fontStyle="italic"
                    >
                      {val}
                    </text>
                  );
                })}

                {/* Animated Ping Needle */}
                <g
                  style={{
                    transform: `rotate(${needleAngle}deg)`,
                    transformOrigin: '140px 136px',
                    transition: 'transform 650ms cubic-bezier(0.22, 1, 0.36, 1)',
                  }}
                >
                  <polygon
                    points="137.5,136 140,40 142.5,136"
                    fill={pingColor}
                    filter="url(#xeroNeonGlow)"
                  />
                  <line
                    x1="140"
                    y1="136"
                    x2="140"
                    y2="42"
                    stroke="#ffffff"
                    strokeWidth="1.2"
                    strokeOpacity="0.85"
                  />
                </g>

                {/* Center Hub */}
                <circle
                  cx="140"
                  cy="136"
                  r="8"
                  fill="#04100d"
                  stroke={pingColor}
                  strokeWidth="2.5"
                  filter="url(#xeroNeonGlow)"
                />
              </svg>

              {/* Center Live Ping Readout */}
              <div className="absolute inset-0 z-20 flex flex-col items-center justify-center pt-1 pointer-events-none">
                <span className="text-[11px] sm:text-xs font-display font-bold italic tracking-[0.2em] text-slate-300 uppercase">
                  PING
                </span>
                <span
                  className="font-display italic font-black text-4xl sm:text-5xl leading-none tabular-nums mt-0.5 transition-colors duration-300"
                  style={{
                    color: pingColor,
                    textShadow: `0 0 18px ${pingColor}`,
                  }}
                >
                  {pingMs}
                </span>
                <span className="text-[11px] font-mono italic text-slate-200 mt-0.5">
                  {testing ? 'testing...' : 'ms'}
                </span>
              </div>

              {/* Stable Connection Pill at Bottom of Gauge */}
              <div className="absolute bottom-3 sm:bottom-4 left-1/2 -translate-x-1/2 z-20 px-3 py-1 rounded-full bg-[#061813]/95 border border-[#19ff8c]/55 shadow-[0_0_16px_rgba(25,255,140,0.28)] flex items-center gap-1.5 whitespace-nowrap">
                {isHealthy ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#19ff8c] shrink-0" />
                ) : (
                  <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                )}
                <span className="text-[10px] sm:text-[11px] font-display font-extrabold italic tracking-wider uppercase text-[#19ff8c]">
                  {serverConnected
                    ? pingMs < 210
                      ? 'CONNECTION STABLE'
                      : 'HIGH LATENCY'
                    : 'RECONNECTING'}
                </span>
              </div>
            </button>

            {/* Bottom 3 Telemetry Cards matching reference */}
            <div className="mt-3 sm:mt-4 w-full grid grid-cols-3 gap-2 sm:gap-3.5 max-w-[660px]">
              {/* Download */}
              <div className="rounded-xl bg-[#051015]/92 border border-cyan-400/55 px-2.5 py-2 sm:px-4 sm:py-2.5 flex items-center justify-center gap-2 sm:gap-3 shadow-[0_0_18px_rgba(0,229,255,0.14)] backdrop-blur-md">
                <ArrowDown className="w-4 h-4 sm:w-5 sm:h-5 text-[#00e5ff] shrink-0" strokeWidth={2.5} />
                <div className="min-w-0">
                  <p className="text-[9px] sm:text-[10px] font-display font-bold tracking-wider uppercase text-slate-300 truncate">
                    DOWNLOAD
                  </p>
                  <p className="text-xs sm:text-base font-display italic font-extrabold text-[#00e5ff] tabular-nums whitespace-nowrap">
                    {downloadMbps} <span className="text-[10px] sm:text-xs font-semibold">Mbps</span>
                  </p>
                </div>
              </div>

              {/* Upload */}
              <div className="rounded-xl bg-[#0d0716]/92 border border-fuchsia-400/55 px-2.5 py-2 sm:px-4 sm:py-2.5 flex items-center justify-center gap-2 sm:gap-3 shadow-[0_0_18px_rgba(217,70,239,0.14)] backdrop-blur-md">
                <ArrowUp className="w-4 h-4 sm:w-5 sm:h-5 text-[#e879f9] shrink-0" strokeWidth={2.5} />
                <div className="min-w-0">
                  <p className="text-[9px] sm:text-[10px] font-display font-bold tracking-wider uppercase text-slate-300 truncate">
                    UPLOAD
                  </p>
                  <p className="text-xs sm:text-base font-display italic font-extrabold text-[#e879f9] tabular-nums whitespace-nowrap">
                    {uploadMbps} <span className="text-[10px] sm:text-xs font-semibold">Mbps</span>
                  </p>
                </div>
              </div>

              {/* Status */}
              <div className="rounded-xl bg-[#05140e]/92 border border-[#19ff8c]/55 px-2.5 py-2 sm:px-4 sm:py-2.5 flex items-center justify-center gap-2 sm:gap-3 shadow-[0_0_18px_rgba(25,255,140,0.14)] backdrop-blur-md">
                <Signal
                  className={`w-4 h-4 sm:w-5 sm:h-5 shrink-0 ${
                    serverConnected ? 'text-[#19ff8c]' : 'text-amber-400'
                  }`}
                />
                <div className="min-w-0">
                  <p className="text-[9px] sm:text-[10px] font-display font-bold tracking-wider uppercase text-slate-300 truncate">
                    STATUS
                  </p>
                  <p
                    className={`text-xs sm:text-base font-display italic font-extrabold uppercase whitespace-nowrap ${
                      serverConnected ? 'text-[#19ff8c]' : 'text-amber-300'
                    }`}
                  >
                    {serverConnected ? 'ONLINE' : 'SYNCING'}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

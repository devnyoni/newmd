import { execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

export interface PingCardInput {
  botName: string;
  pingMs: number;
  runtimeText: string;
  mode: string;
  connectionStatus: string;
}

function cleanMvgText(value: string, maxLen = 28): string {
  return String(value || '')
    .replace(/[^a-zA-Z0-9 .,:;_/+|-]/g, '')
    .trim()
    .slice(0, maxLen);
}

function polar(cx: number, cy: number, radius: number, deg: number): [number, number] {
  const rad = ((deg - 90) * Math.PI) / 180;
  return [
    Number((cx + radius * Math.cos(rad)).toFixed(1)),
    Number((cy + radius * Math.sin(rad)).toFixed(1)),
  ];
}

function buildArcLines(
  cx: number,
  cy: number,
  a0: number,
  a1: number,
  radius: number,
  color: string,
  width: number,
  step = 4
): string {
  const cmds = [`fill none stroke ${color} stroke-width ${width} stroke-linecap round`];
  let prev = polar(cx, cy, radius, a0);
  for (let a = a0 + step; a <= a1 + 0.01; a += step) {
    const cur = polar(cx, cy, radius, Math.min(a, a1));
    cmds.push(`line ${prev[0]},${prev[1]} ${cur[0]},${cur[1]}`);
    prev = cur;
  }
  return cmds.join(' ');
}

export function buildCompactPingCaption(input: PingCardInput): string {
  const safeName = (input.botName || 'XERO-MD').trim();
  const modeLabel = (input.mode || 'public').toUpperCase() === 'PRIVATE' ? 'Private' : 'Public';
  const statusUpper = (input.connectionStatus || 'ONLINE').toUpperCase();
  const statusIcon =
    statusUpper.includes('ONLINE') || statusUpper.includes('CONNECTED')
      ? '🟢'
      : statusUpper.includes('STEALTH')
      ? '⚫'
      : '🟡';

  return [
    `⚡ *XERO SPEED* • *${safeName}*`,
    `🏎️ *Ping:* \`${input.pingMs} ms\`  |  ⏱️ *Runtime:* ${input.runtimeText}`,
    `🛡️ *Mode:* ${modeLabel}  |  ${statusIcon} *Status:* ${statusUpper}`,
  ].join('\n');
}

export async function renderXeroPingCardBuffer(input: PingCardInput): Promise<Buffer | undefined> {
  const W = 560;
  const H = 280;
  const cx = 148;
  const cy = 158;
  const r = 92;

  const pingMs = Math.max(1, Math.round(input.pingMs));
  const clamped = Math.min(300, pingMs);
  const angleDeg = -120 + (clamped / 300) * 240;

  const pingColor =
    pingMs <= 100 ? '#19ff8c' : pingMs <= 190 ? '#facc15' : '#ff2e55';
  const speedTier =
    pingMs <= 60 ? 'ULTRA' : pingMs <= 120 ? 'FAST' : pingMs <= 200 ? 'STABLE' : 'SLOW';

  const statusUpper = cleanMvgText((input.connectionStatus || 'ONLINE').toUpperCase(), 20) || 'ONLINE';
  const statusColor =
    statusUpper.includes('ONLINE') || statusUpper.includes('CONNECTED')
      ? '#19ff8c'
      : statusUpper.includes('STEALTH')
      ? '#cbd5e1'
      : '#facc15';

  const botTitle = cleanMvgText((input.botName || 'XERO-MD').toUpperCase(), 16) || 'XERO-MD';
  const runtimeClean = cleanMvgText(input.runtimeText, 20) || '0s';
  const modeClean = cleanMvgText((input.mode || 'public').toUpperCase(), 12) || 'PUBLIC';
  const pingLabel = `${pingMs} ms`;
  const pingLabelX = Math.max(66, Math.round(cx - (pingLabel.length * 14.5) / 2));

  const nTip = polar(cx, cy, 74, angleDeg);
  const nBaseL = polar(cx, cy, 6, angleDeg - 90);
  const nBaseR = polar(cx, cy, 6, angleDeg + 90);

  const bgMvg = [
    `viewbox 0 0 ${W} ${H}`,
    'stroke none fill rgba(25,255,140,0.09) font JetBrains-Mono-ExtraBold-Italic font-size 32 text 8,92 "XERO SPEED  XERO SPEED"',
    'fill rgba(0,229,255,0.09) text -38,144 "XERO SPEED  XERO SPEED"',
    'fill rgba(217,70,239,0.09) text 14,196 "XERO SPEED  XERO SPEED"',
    'fill rgba(255,46,85,0.09) text -22,248 "XERO SPEED  XERO SPEED"',
    'fill rgba(250,204,21,0.09) text 36,274 "XERO SPEED  XERO SPEED"',
  ].join('\n');

  const glowMvg = [
    `viewbox 0 0 ${W} ${H}`,
    buildArcLines(cx, cy, -120, -48, r, '#19ff8c', 13, 6),
    buildArcLines(cx, cy, -48, 0, r, '#00e5ff', 13, 6),
    buildArcLines(cx, cy, 0, 48, r, '#facc15', 13, 6),
    buildArcLines(cx, cy, 48, 84, r, '#d946ef', 13, 6),
    buildArcLines(cx, cy, 84, 120, r, '#ff2e55', 13, 6),
    `stroke none fill ${pingColor} polygon ${nBaseL[0]},${nBaseL[1]} ${nTip[0]},${nTip[1]} ${nBaseR[0]},${nBaseR[1]}`,
  ].join('\n');

  const ticksMvg = [0, 50, 100, 150, 200, 250, 300].map((v) => {
    const a = -120 + (v / 300) * 240;
    const p1 = polar(cx, cy, 82, a);
    const p2 = polar(cx, cy, 73, a);
    const pt = polar(cx, cy, 58, a);
    const tw = String(v).length * 6;
    return (
      `stroke #e2e8f0 stroke-width 2 line ${p1[0]},${p1[1]} ${p2[0]},${p2[1]} ` +
      `stroke none fill #e2e8f0 font JetBrains-Mono-Bold font-size 10 text ${(pt[0] - tw / 2).toFixed(1)},${(pt[1] + 4).toFixed(1)} "${v}"`
    );
  });

  const titleEndOffset = Math.min(230, 26 + botTitle.length * 12.5);

  const sharpMvg = [
    `viewbox 0 0 ${W} ${H}`,
    // Top multicolor neon racing stripe
    'fill #19ff8c rectangle 22,12 126,15',
    'fill #00e5ff rectangle 130,12 234,15',
    'fill #d946ef rectangle 238,12 342,15',
    'fill #ff2e55 rectangle 346,12 450,15',
    'fill #facc15 rectangle 454,12 538,15',
    // Clean Header Branding
    `fill #19ff8c font JetBrains-Mono-ExtraBold-Italic font-size 20 text 22,42 "${botTitle}"`,
    `fill #00e5ff font JetBrains-Mono-Bold-Italic font-size 13 text ${Math.round(titleEndOffset)},41 "// XERO SPEED"`,
    'fill #94a3b8 font JetBrains-Mono-Bold font-size 10 text 448,40 "LIVE MONITOR"',
    // Dial Core & Scale
    'fill #030e10 stroke rgba(0,229,255,0.45) stroke-width 2 circle 148,158 148,52',
    buildArcLines(cx, cy, -120, 120, r, 'rgba(255,255,255,0.12)', 10, 6),
    buildArcLines(cx, cy, -120, -48, r, '#19ff8c', 7, 4),
    buildArcLines(cx, cy, -48, 0, r, '#00e5ff', 7, 4),
    buildArcLines(cx, cy, 0, 48, r, '#facc15', 7, 4),
    buildArcLines(cx, cy, 48, 84, r, '#d946ef', 7, 4),
    buildArcLines(cx, cy, 84, 120, r, '#ff2e55', 7, 4),
    ...ticksMvg,
    // Dynamic Ping Needle
    `stroke none fill ${pingColor} polygon ${nBaseL[0]},${nBaseL[1]} ${nTip[0]},${nTip[1]} ${nBaseR[0]},${nBaseR[1]}`,
    `stroke #ffffff stroke-width 1.2 line ${cx},${cy} ${nTip[0]},${nTip[1]}`,
    `fill #03120e stroke ${pingColor} stroke-width 2.5 circle 148,158 148,150`,
    // Center Dial Ping Value
    'stroke none fill #94a3b8 font JetBrains-Mono-Bold font-size 10 text 136,193 "PING"',
    `fill ${pingColor} font JetBrains-Mono-ExtraBold-Italic font-size 24 text ${pingLabelX},221 "${pingLabel}"`,
    // Right Live Telemetry Cards (solid dark tints for clean PNG8 compression)
    'fill #061812 stroke #19ff8c stroke-width 1.5 roundrectangle 280,60 538,104 10,10',
    'stroke none fill #94a3b8 font JetBrains-Mono-Bold font-size 9 text 294,76 "LATENCY"',
    `fill ${pingColor} font JetBrains-Mono-ExtraBold-Italic font-size 16 text 294,96 "${pingLabel}  |  ${speedTier}"`,
    'fill #04141c stroke #00e5ff stroke-width 1.5 roundrectangle 280,112 538,156 10,10',
    'stroke none fill #94a3b8 font JetBrains-Mono-Bold font-size 9 text 294,128 "RUNTIME"',
    `fill #00e5ff font JetBrains-Mono-Bold font-size 16 text 294,148 "${runtimeClean}"`,
    'fill #14081a stroke #d946ef stroke-width 1.5 roundrectangle 280,164 538,208 10,10',
    'stroke none fill #94a3b8 font JetBrains-Mono-Bold font-size 9 text 294,180 "BOT MODE"',
    `fill #e879f9 font JetBrains-Mono-Bold font-size 16 text 294,200 "${modeClean}"`,
    'fill #161104 stroke #facc15 stroke-width 1.5 roundrectangle 280,216 538,260 10,10',
    'stroke none fill #94a3b8 font JetBrains-Mono-Bold font-size 9 text 294,232 "STATUS"',
    `fill ${statusColor} font JetBrains-Mono-ExtraBold font-size 15 text 294,252 "${statusUpper}"`,
    // Outer Border
    'fill none stroke #19ff8c stroke-width 2 roundrectangle 1,1 558,278 16,16',
  ].join('\n');

  try {
    const { stdout } = await execFileAsync(
      'convert',
      [
        '-size',
        `${W}x${H}`,
        'xc:#03090b',
        '-draw',
        bgMvg,
        '(',
        '-size',
        `${W}x${H}`,
        'xc:none',
        '-draw',
        glowMvg,
        '-blur',
        '0x6',
        ')',
        '-compose',
        'screen',
        '-composite',
        '-compose',
        'over',
        '-draw',
        sharpMvg,
        '-strip',
        '-colors',
        '256',
        'PNG8:-',
      ],
      { encoding: 'buffer', maxBuffer: 512 * 1024, timeout: 3000 }
    );
    return stdout && stdout.length > 500 ? stdout : undefined;
  } catch {
    return undefined;
  }
}

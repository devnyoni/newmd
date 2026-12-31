import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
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

function lerpHex(hexA: string, hexB: string, t: number): string {
  const a = parseInt(hexA.slice(1), 16);
  const b = parseInt(hexB.slice(1), 16);
  const ar = (a >> 16) & 255;
  const ag = (a >> 8) & 255;
  const ab = a & 255;
  const br = (b >> 16) & 255;
  const bg = (b >> 8) & 255;
  const bb = b & 255;
  const r = Math.round(ar + (br - ar) * t);
  const g = Math.round(ag + (bg - ag) * t);
  const bl = Math.round(ab + (bb - ab) * t);
  return `#${((1 << 24) + (r << 16) + (g << 8) + bl).toString(16).slice(1)}`;
}

function buildGradientArc(cx: number, cy: number, radius: number, width: number): string {
  const stops: Array<[number, string]> = [
    [-120, '#19ff8c'],
    [-60, '#6eff3b'],
    [0, '#facc15'],
    [60, '#ff6a00'],
    [120, '#ff2e55'],
  ];
  const colorAt = (deg: number) => {
    for (let i = 0; i < stops.length - 1; i++) {
      const [d0, c0] = stops[i];
      const [d1, c1] = stops[i + 1];
      if (deg >= d0 && deg <= d1) {
        return lerpHex(c0, c1, (deg - d0) / (d1 - d0));
      }
    }
    return '#ff2e55';
  };

  const cmds: string[] = [];
  const step = 4;
  for (let a = -120; a < 120; a += step) {
    const aNext = Math.min(120, a + step);
    const p0 = polar(cx, cy, radius, a);
    const p1 = polar(cx, cy, radius, aNext);
    const col = colorAt((a + aNext) / 2);
    cmds.push(
      `fill none stroke ${col} stroke-width ${width} stroke-linecap round line ${p0[0]},${p0[1]} ${p1[0]},${p1[1]}`
    );
  }
  return cmds.join('\n');
}

function chevronGroup(xStart: number, yCenter: number, dir: 1 | -1, color: string): string {
  const cmds: string[] = [
    `fill none stroke ${color} stroke-width 3.2 stroke-linecap round stroke-linejoin round`,
  ];
  for (let i = 0; i < 3; i++) {
    const ox = xStart + i * 11 * dir;
    const tipX = ox + 8 * dir;
    cmds.push(`polyline ${ox},${yCenter - 10} ${tipX},${yCenter} ${ox},${yCenter + 10}`);
  }
  return cmds.join('\n');
}

function easeOutCubic(t: number): number {
  const u = 1 - Math.max(0, Math.min(1, t));
  return 1 - u * u * u;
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

function buildFrameMvgParts(
  input: PingCardInput,
  displayPingMs: number,
  scrollOffsetPx: number
): { bandsGlowMvg: string; bandsSharpMvg: string; fgMvg: string } {
  const W = 640;
  const H = 360;
  const cx = 320;
  const cy = 176;
  const arcR = 104;

  const clamped = Math.max(0, Math.min(300, displayPingMs));
  const angleDeg = -120 + (clamped / 300) * 240;

  const botTitle = cleanMvgText((input.botName || 'XERO-MD').toUpperCase(), 16) || 'XERO-MD';
  const runtimeClean = cleanMvgText(input.runtimeText, 18) || '0s';
  const modeClean = cleanMvgText((input.mode || 'public').toUpperCase(), 10) || 'PUBLIC';
  const statusUpper = cleanMvgText((input.connectionStatus || 'ONLINE').toUpperCase(), 16) || 'ONLINE';

  const statusColor =
    statusUpper.includes('ONLINE') || statusUpper.includes('CONNECTED')
      ? '#19ff8c'
      : statusUpper.includes('STEALTH')
      ? '#cbd5e1'
      : '#facc15';

  const stabilityBanner =
    statusUpper.includes('HIGH')
      ? 'HIGH LATENCY'
      : statusUpper.includes('STEALTH')
      ? 'STEALTH MODE'
      : statusUpper.includes('CONNECTING') || statusUpper.includes('RECONNECTING')
      ? 'RECONNECTING'
      : 'CONNECTION STABLE';

  const hubX = 320;
  const hubY = 238;
  const nTip = polar(cx, cy, 86, angleDeg);
  const dx = nTip[0] - hubX;
  const dy = nTip[1] - hubY;
  const nLen = Math.max(1, Math.hypot(dx, dy));
  const px = (-dy / nLen) * 5;
  const py = (dx / nLen) * 5;
  const nBaseL: [number, number] = [Number((hubX + px).toFixed(1)), Number((hubY + py).toFixed(1))];
  const nBaseR: [number, number] = [Number((hubX - px).toFixed(1)), Number((hubY - py).toFixed(1))];

  const pingVal = Math.max(1, Math.round(displayPingMs));
  const pingStr = String(pingVal);
  const pingNumX = Math.round(cx - pingStr.length * 14.5);

  // Seamless marquee tiling width = 280px per "XERO SPEED" token
  const tileW = 280;
  const shift = ((scrollOffsetPx % tileW) + tileW) % tileW;
  const repeatedBandText = (y: number, extraShift = 0) => {
    const startX = -tileW - ((shift + extraShift) % tileW);
    const parts: string[] = [];
    for (let x = startX; x < W + tileW; x += tileW) {
      parts.push(`text ${Math.round(x)},${y} "XERO SPEED"`);
    }
    return parts.join(' ');
  };

  const bandsGlowMvg = [
    `viewbox 0 0 ${W} ${H}`,
    'stroke none fill #19ff8c font JetBrains-Mono-ExtraBold-Italic font-size 34 text 212,42 "XERO SPEED"',
    chevronGroup(156, 30, 1, '#19ff8c'),
    chevronGroup(484, 30, -1, '#19ff8c'),
    'fill #19ff8c rectangle 0,53 640,56',

    `stroke none fill #00e5ff font JetBrains-Mono-ExtraBold-Italic font-size 40 ${repeatedBandText(105, 0)}`,
    'fill rgba(0,229,255,0.6) rectangle 0,113 640,116',

    `fill #d946ef ${repeatedBandText(161, 70)}`,
    'fill rgba(217,70,239,0.6) rectangle 0,169 640,172',

    `fill #ff2e55 ${repeatedBandText(217, 140)}`,
    'fill rgba(255,46,85,0.6) rectangle 0,225 640,228',

    `fill #facc15 ${repeatedBandText(273, 210)}`,
    'fill rgba(250,204,21,0.6) rectangle 0,281 640,284',

    buildGradientArc(cx, cy, arcR, 14),
    `stroke none fill #19ff8c polygon ${nBaseL[0]},${nBaseL[1]} ${nTip[0]},${nTip[1]} ${nBaseR[0]},${nBaseR[1]}`,

    'fill #19ff8c rectangle 14,347 210,350',
    'fill #00e5ff rectangle 210,347 320,350',
    'fill #d946ef rectangle 320,347 450,350',
    'fill #19ff8c rectangle 450,347 626,350',
  ].join('\n');

  const bandsSharpMvg = [
    `viewbox 0 0 ${W} ${H}`,
    'stroke none fill rgba(0,229,255,0.08) rectangle 0,60 640,113',
    'fill rgba(217,70,239,0.08) rectangle 0,116 640,169',
    'fill rgba(255,46,85,0.08) rectangle 0,172 640,225',
    'fill rgba(250,204,21,0.08) rectangle 0,228 640,281',

    `stroke #00e5ff stroke-width 0.8 fill rgba(0,229,255,0.65) font JetBrains-Mono-ExtraBold-Italic font-size 40 ${repeatedBandText(105, 0)}`,
    'stroke none fill rgba(0,229,255,0.75) rectangle 0,113 640,115',

    `stroke #d946ef stroke-width 0.8 fill rgba(217,70,239,0.65) ${repeatedBandText(161, 70)}`,
    'stroke none fill rgba(217,70,239,0.75) rectangle 0,169 640,171',

    `stroke #ff2e55 stroke-width 0.8 fill rgba(255,46,85,0.65) ${repeatedBandText(217, 140)}`,
    'stroke none fill rgba(255,46,85,0.75) rectangle 0,225 640,227',

    `stroke #facc15 stroke-width 0.8 fill rgba(250,204,21,0.65) ${repeatedBandText(273, 210)}`,
    'stroke none fill rgba(250,204,21,0.75) rectangle 0,281 640,283',
  ].join('\n');

  const ticksMvg: string[] = [];
  for (let i = 0; i <= 30; i++) {
    const a = -120 + (i / 30) * 240;
    const isMajor = i % 5 === 0;
    const pOuter = polar(cx, cy, 97, a);
    const pInner = polar(cx, cy, isMajor ? 85 : 91, a);
    ticksMvg.push(
      `fill none stroke ${isMajor ? '#f8fafc' : 'rgba(226,232,240,0.55)'} stroke-width ${isMajor ? 2.2 : 1.1} line ${pOuter[0]},${pOuter[1]} ${pInner[0]},${pInner[1]}`
    );
  }
  for (const v of [0, 50, 100, 150, 200, 250, 300]) {
    const a = -120 + (v / 300) * 240;
    const pos = polar(cx, cy, 71, a);
    const tw = String(v).length * 7;
    ticksMvg.push(
      `stroke none fill #f8fafc font JetBrains-Mono-Bold-Italic font-size 12 text ${(pos[0] - tw / 2).toFixed(1)},${(pos[1] + 4.5).toFixed(1)} "${v}"`
    );
  }

  const fgMvg = [
    `viewbox 0 0 ${W} ${H}`,
    chevronGroup(156, 30, 1, '#19ff8c'),
    chevronGroup(484, 30, -1, '#19ff8c'),
    'stroke #19ff8c stroke-width 1.5 fill #063d1e font JetBrains-Mono-ExtraBold-Italic font-size 34 text 212,42 "XERO SPEED"',
    'stroke none fill #2bff98 font JetBrains-Mono-ExtraBold-Italic font-size 34 text 212,42 "XERO SPEED"',
    'fill rgba(25,255,140,0.65) rectangle 0,54 640,55',

    'fill #020807 stroke rgba(25,255,140,0.45) stroke-width 2.5 circle 320,176 320,56',
    'fill none stroke rgba(250,204,21,0.45) stroke-width 1.2 circle 320,176 320,58',
    buildGradientArc(cx, cy, arcR, 8),
    ...ticksMvg,

    'fill #19ff8c rectangle 216,237 424,239',

    `stroke none fill #19ff8c polygon ${nBaseL[0]},${nBaseL[1]} ${nTip[0]},${nTip[1]} ${nBaseR[0]},${nBaseR[1]}`,
    `stroke #ffffff stroke-width 1.3 line ${hubX},${hubY} ${nTip[0]},${nTip[1]}`,
    'fill #03110d stroke #19ff8c stroke-width 2.8 circle 320,238 320,229',

    'stroke #020807 stroke-width 4 fill #e2e8f0 font JetBrains-Mono-Bold-Italic font-size 15 text 300,148 "PING"',
    'stroke none fill #e2e8f0 font JetBrains-Mono-Bold-Italic font-size 15 text 300,148 "PING"',
    `stroke #020807 stroke-width 5 fill #19ff8c font JetBrains-Mono-ExtraBold-Italic font-size 48 text ${pingNumX},198 "${pingStr}"`,
    `stroke none fill #19ff8c font JetBrains-Mono-ExtraBold-Italic font-size 48 text ${pingNumX},198 "${pingStr}"`,
    'stroke #020807 stroke-width 3 fill #f8fafc font JetBrains-Mono-Bold-Italic font-size 14 text 311,218 "ms"',
    'stroke none fill #f8fafc font JetBrains-Mono-Bold-Italic font-size 14 text 311,218 "ms"',

    'fill #04130d stroke #19ff8c stroke-width 1.8 polygon 218,252 422,252 436,265 422,278 218,278 204,265',
    'stroke none fill #19ff8c circle 226,265 226,257',
    'fill none stroke #020807 stroke-width 2 polyline 222,265 225,268 231,262',
    `stroke none fill #19ff8c font JetBrains-Mono-ExtraBold-Italic font-size 13 text 242,270 "${stabilityBanner}"`,

    chevronGroup(34, 312, -1, '#19ff8c'),
    chevronGroup(606, 312, 1, '#19ff8c'),

    'fill #041118 stroke #00e5ff stroke-width 1.8 roundrectangle 54,290 226,334 10,10',
    'fill none stroke #00e5ff stroke-width 2.2 circle 77,312 77,302',
    'fill none stroke #00e5ff stroke-width 2 polyline 77,306 77,313 82,315',
    'stroke none fill #e2e8f0 font JetBrains-Mono-Bold-Italic font-size 9 text 97,305 "RUNTIME"',
    `fill #00e5ff font JetBrains-Mono-ExtraBold-Italic font-size 15 text 97,325 "${runtimeClean}"`,

    'fill #13061a stroke #d946ef stroke-width 1.8 roundrectangle 238,290 402,334 10,10',
    'stroke none fill #e879f9 polygon 262,301 271,311 266,311 266,322 258,322 258,311 253,311',
    'stroke none fill #e2e8f0 font JetBrains-Mono-Bold-Italic font-size 9 text 282,305 "BOT MODE"',
    `fill #e879f9 font JetBrains-Mono-ExtraBold-Italic font-size 16 text 282,325 "${modeClean}"`,

    'fill #04140d stroke #19ff8c stroke-width 1.8 roundrectangle 414,290 586,334 10,10',
    `stroke none fill ${statusColor} rectangle 431,318 435,325`,
    `fill ${statusColor} rectangle 438,314 442,325`,
    `fill ${statusColor} rectangle 445,309 449,325`,
    `fill ${statusColor} rectangle 452,303 456,325`,
    'stroke none fill #e2e8f0 font JetBrains-Mono-Bold-Italic font-size 9 text 468,305 "STATUS"',
    `fill ${statusColor} font JetBrains-Mono-ExtraBold-Italic font-size 16 text 468,325 "${statusUpper}"`,

    'fill #19ff8c rectangle 14,347 210,349',
    'fill #00e5ff rectangle 210,347 265,349',
    'fill #d946ef rectangle 375,347 450,349',
    'fill #19ff8c rectangle 450,347 626,349',
    'fill #03090a stroke rgba(25,255,140,0.45) stroke-width 1.4 polygon 218,337 422,337 434,358 206,358',
    'stroke none fill #f8fafc font JetBrains-Mono-ExtraBold-Italic font-size 12 text 228,352 "POWERED BY"',
    `fill #e879f9 font JetBrains-Mono-ExtraBold-Italic font-size 12 text 312,352 "${botTitle}"`,
  ].join('\n');

  return { bandsGlowMvg, bandsSharpMvg, fgMvg };
}

export async function renderXeroPingCardBuffer(input: PingCardInput): Promise<Buffer | undefined> {
  const { bandsGlowMvg, bandsSharpMvg, fgMvg } = buildFrameMvgParts(input, input.pingMs, 0);
  try {
    const { stdout } = await execFileAsync(
      'convert',
      [
        '-size',
        '640x360',
        'xc:#020607',
        '(',
        '-size',
        '640x360',
        'xc:none',
        '-draw',
        bandsGlowMvg,
        '-blur',
        '0x6',
        ')',
        '-compose',
        'screen',
        '-composite',
        '-compose',
        'over',
        '-draw',
        bandsSharpMvg,
        '-draw',
        fgMvg,
        '-strip',
        '-quality',
        '86',
        'jpg:-',
      ],
      { encoding: 'buffer', maxBuffer: 512 * 1024, timeout: 3500 }
    );
    return stdout && stdout.length > 500 ? stdout : undefined;
  } catch {
    return undefined;
  }
}

function buildMarqueeStripMvg(
  stripW: number,
  H: number,
  tileW: number
): { stripGlowMvg: string; stripSharpMvg: string } {
  const repeatedBandText = (y: number, extraShift: number) => {
    const parts: string[] = [];
    for (let x = -tileW - extraShift; x < stripW + tileW; x += tileW) {
      parts.push(`text ${Math.round(x)},${y} "XERO SPEED"`);
    }
    return parts.join(' ');
  };

  const stripGlowMvg = [
    `viewbox 0 0 ${stripW} ${H}`,
    'stroke none fill #19ff8c rectangle 0,53 1200,56',
    `fill #00e5ff font JetBrains-Mono-ExtraBold-Italic font-size 40 ${repeatedBandText(105, 0)}`,
    'fill rgba(0,229,255,0.65) rectangle 0,113 1200,116',
    `fill #d946ef ${repeatedBandText(161, 70)}`,
    'fill rgba(217,70,239,0.65) rectangle 0,169 1200,172',
    `fill #ff2e55 ${repeatedBandText(217, 140)}`,
    'fill rgba(255,46,85,0.65) rectangle 0,225 1200,228',
    `fill #facc15 ${repeatedBandText(273, 210)}`,
    'fill rgba(250,204,21,0.65) rectangle 0,281 1200,284',
    'fill #19ff8c rectangle 0,347 1200,350',
  ].join('\n');

  const stripSharpMvg = [
    `viewbox 0 0 ${stripW} ${H}`,
    'stroke none fill rgba(0,229,255,0.08) rectangle 0,60 1200,113',
    'fill rgba(217,70,239,0.08) rectangle 0,116 1200,169',
    'fill rgba(255,46,85,0.08) rectangle 0,172 1200,225',
    'fill rgba(250,204,21,0.08) rectangle 0,228 1200,281',
    `stroke #00e5ff stroke-width 0.8 fill rgba(0,229,255,0.72) font JetBrains-Mono-ExtraBold-Italic font-size 40 ${repeatedBandText(105, 0)}`,
    'stroke none fill rgba(0,229,255,0.8) rectangle 0,113 1200,115',
    `stroke #d946ef stroke-width 0.8 fill rgba(217,70,239,0.72) ${repeatedBandText(161, 70)}`,
    'stroke none fill rgba(217,70,239,0.8) rectangle 0,169 1200,171',
    `stroke #ff2e55 stroke-width 0.8 fill rgba(255,46,85,0.72) ${repeatedBandText(217, 140)}`,
    'stroke none fill rgba(255,46,85,0.8) rectangle 0,225 1200,227',
    `stroke #facc15 stroke-width 0.8 fill rgba(250,204,21,0.72) ${repeatedBandText(273, 210)}`,
    'stroke none fill rgba(250,204,21,0.8) rectangle 0,281 1200,283',
  ].join('\n');

  return { stripGlowMvg, stripSharpMvg };
}

function buildStaticDialOverlayMvg(input: PingCardInput): { dialGlowMvg: string; dialSharpMvg: string } {
  const W = 640;
  const H = 360;
  const cx = 320;
  const cy = 176;
  const arcR = 104;

  const botTitle = cleanMvgText((input.botName || 'XERO-MD').toUpperCase(), 16) || 'XERO-MD';
  const runtimeClean = cleanMvgText(input.runtimeText, 18) || '0s';
  const modeClean = cleanMvgText((input.mode || 'public').toUpperCase(), 10) || 'PUBLIC';
  const statusUpper = cleanMvgText((input.connectionStatus || 'ONLINE').toUpperCase(), 16) || 'ONLINE';

  const statusColor =
    statusUpper.includes('ONLINE') || statusUpper.includes('CONNECTED')
      ? '#19ff8c'
      : statusUpper.includes('STEALTH')
      ? '#cbd5e1'
      : '#facc15';

  const stabilityBanner =
    statusUpper.includes('HIGH')
      ? 'HIGH LATENCY'
      : statusUpper.includes('STEALTH')
      ? 'STEALTH MODE'
      : statusUpper.includes('CONNECTING') || statusUpper.includes('RECONNECTING')
      ? 'RECONNECTING'
      : 'CONNECTION STABLE';

  const dialGlowMvg = [
    `viewbox 0 0 ${W} ${H}`,
    'stroke none fill #19ff8c font JetBrains-Mono-ExtraBold-Italic font-size 34 text 212,42 "XERO SPEED"',
    chevronGroup(156, 30, 1, '#19ff8c'),
    chevronGroup(484, 30, -1, '#19ff8c'),
    buildGradientArc(cx, cy, arcR, 14),
    'fill #19ff8c rectangle 14,347 210,350',
    'fill #00e5ff rectangle 210,347 320,350',
    'fill #d946ef rectangle 320,347 450,350',
    'fill #19ff8c rectangle 450,347 626,350',
  ].join('\n');

  const ticksMvg: string[] = [];
  for (let i = 0; i <= 30; i++) {
    const a = -120 + (i / 30) * 240;
    const isMajor = i % 5 === 0;
    const pOuter = polar(cx, cy, 97, a);
    const pInner = polar(cx, cy, isMajor ? 85 : 91, a);
    ticksMvg.push(
      `fill none stroke ${isMajor ? '#f8fafc' : 'rgba(226,232,240,0.55)'} stroke-width ${isMajor ? 2.2 : 1.1} line ${pOuter[0]},${pOuter[1]} ${pInner[0]},${pInner[1]}`
    );
  }
  for (const v of [0, 50, 100, 150, 200, 250, 300]) {
    const a = -120 + (v / 300) * 240;
    const pos = polar(cx, cy, 71, a);
    const tw = String(v).length * 7;
    ticksMvg.push(
      `stroke none fill #f8fafc font JetBrains-Mono-Bold-Italic font-size 12 text ${(pos[0] - tw / 2).toFixed(1)},${(pos[1] + 4.5).toFixed(1)} "${v}"`
    );
  }

  const dialSharpMvg = [
    `viewbox 0 0 ${W} ${H}`,
    chevronGroup(156, 30, 1, '#19ff8c'),
    chevronGroup(484, 30, -1, '#19ff8c'),
    'stroke #19ff8c stroke-width 1.5 fill #063d1e font JetBrains-Mono-ExtraBold-Italic font-size 34 text 212,42 "XERO SPEED"',
    'stroke none fill #2bff98 font JetBrains-Mono-ExtraBold-Italic font-size 34 text 212,42 "XERO SPEED"',
    'fill rgba(25,255,140,0.65) rectangle 0,54 640,55',

    'fill #020807 stroke rgba(25,255,140,0.45) stroke-width 2.5 circle 320,176 320,56',
    'fill none stroke rgba(250,204,21,0.45) stroke-width 1.2 circle 320,176 320,58',
    buildGradientArc(cx, cy, arcR, 8),
    ...ticksMvg,

    'fill #19ff8c rectangle 216,237 424,239',

    'stroke #020807 stroke-width 4 fill #e2e8f0 font JetBrains-Mono-Bold-Italic font-size 15 text 300,148 "PING"',
    'stroke none fill #e2e8f0 font JetBrains-Mono-Bold-Italic font-size 15 text 300,148 "PING"',
    'stroke #020807 stroke-width 3 fill #f8fafc font JetBrains-Mono-Bold-Italic font-size 14 text 311,218 "ms"',
    'stroke none fill #f8fafc font JetBrains-Mono-Bold-Italic font-size 14 text 311,218 "ms"',

    'fill #04130d stroke #19ff8c stroke-width 1.8 polygon 218,252 422,252 436,265 422,278 218,278 204,265',
    'stroke none fill #19ff8c circle 226,265 226,257',
    'fill none stroke #020807 stroke-width 2 polyline 222,265 225,268 231,262',
    `stroke none fill #19ff8c font JetBrains-Mono-ExtraBold-Italic font-size 13 text 242,270 "${stabilityBanner}"`,

    chevronGroup(34, 312, -1, '#19ff8c'),
    chevronGroup(606, 312, 1, '#19ff8c'),

    'fill #041118 stroke #00e5ff stroke-width 1.8 roundrectangle 54,290 226,334 10,10',
    'fill none stroke #00e5ff stroke-width 2.2 circle 77,312 77,302',
    'fill none stroke #00e5ff stroke-width 2 polyline 77,306 77,313 82,315',
    'stroke none fill #e2e8f0 font JetBrains-Mono-Bold-Italic font-size 9 text 97,305 "RUNTIME"',
    `fill #00e5ff font JetBrains-Mono-ExtraBold-Italic font-size 15 text 97,325 "${runtimeClean}"`,

    'fill #13061a stroke #d946ef stroke-width 1.8 roundrectangle 238,290 402,334 10,10',
    'stroke none fill #e879f9 polygon 262,301 271,311 266,311 266,322 258,322 258,311 253,311',
    'stroke none fill #e2e8f0 font JetBrains-Mono-Bold-Italic font-size 9 text 282,305 "BOT MODE"',
    `fill #e879f9 font JetBrains-Mono-ExtraBold-Italic font-size 16 text 282,325 "${modeClean}"`,

    'fill #04140d stroke #19ff8c stroke-width 1.8 roundrectangle 414,290 586,334 10,10',
    `stroke none fill ${statusColor} rectangle 431,318 435,325`,
    `fill ${statusColor} rectangle 438,314 442,325`,
    `fill ${statusColor} rectangle 445,309 449,325`,
    `fill ${statusColor} rectangle 452,303 456,325`,
    'stroke none fill #e2e8f0 font JetBrains-Mono-Bold-Italic font-size 9 text 468,305 "STATUS"',
    `fill ${statusColor} font JetBrains-Mono-ExtraBold-Italic font-size 16 text 468,325 "${statusUpper}"`,

    'fill #19ff8c rectangle 14,347 210,349',
    'fill #00e5ff rectangle 210,347 265,349',
    'fill #d946ef rectangle 375,347 450,349',
    'fill #19ff8c rectangle 450,347 626,349',
    'fill #03090a stroke rgba(25,255,140,0.45) stroke-width 1.4 polygon 218,337 422,337 434,358 206,358',
    'stroke none fill #f8fafc font JetBrains-Mono-ExtraBold-Italic font-size 12 text 228,352 "POWERED BY"',
    `fill #e879f9 font JetBrains-Mono-ExtraBold-Italic font-size 12 text 312,352 "${botTitle}"`,
  ].join('\n');

  return { dialGlowMvg, dialSharpMvg };
}

function buildDynamicNeedleAndPingMvg(displayPingMs: number): string {
  const cx = 320;
  const cy = 176;
  const clamped = Math.max(0, Math.min(300, displayPingMs));
  const angleDeg = -120 + (clamped / 300) * 240;

  const hubX = 320;
  const hubY = 238;
  const nTip = polar(cx, cy, 86, angleDeg);
  const dx = nTip[0] - hubX;
  const dy = nTip[1] - hubY;
  const nLen = Math.max(1, Math.hypot(dx, dy));
  const px = (-dy / nLen) * 5;
  const py = (dx / nLen) * 5;
  const nBaseL: [number, number] = [Number((hubX + px).toFixed(1)), Number((hubY + py).toFixed(1))];
  const nBaseR: [number, number] = [Number((hubX - px).toFixed(1)), Number((hubY - py).toFixed(1))];

  const pingVal = Math.max(1, Math.round(displayPingMs));
  const pingStr = String(pingVal);
  const pingNumX = Math.round(cx - pingStr.length * 14.5);

  // Soft outer glow polygon + sharp neon needle + hub + bold numeric readout
  const gp = 3.2;
  const gpx = (-dy / nLen) * (5 + gp);
  const gpy = (dx / nLen) * (5 + gp);
  const gBaseL: [number, number] = [Number((hubX + gpx).toFixed(1)), Number((hubY + gpy).toFixed(1))];
  const gBaseR: [number, number] = [Number((hubX - gpx).toFixed(1)), Number((hubY - gpy).toFixed(1))];

  return [
    'viewbox 0 0 640 360',
    `stroke none fill rgba(25,255,140,0.30) polygon ${gBaseL[0]},${gBaseL[1]} ${nTip[0]},${nTip[1]} ${gBaseR[0]},${gBaseR[1]}`,
    `stroke none fill #19ff8c polygon ${nBaseL[0]},${nBaseL[1]} ${nTip[0]},${nTip[1]} ${nBaseR[0]},${nBaseR[1]}`,
    `stroke #ffffff stroke-width 1.4 line ${hubX},${hubY} ${nTip[0]},${nTip[1]}`,
    'fill #03110d stroke #19ff8c stroke-width 2.8 circle 320,238 320,229',
    `stroke rgba(25,255,140,0.28) stroke-width 9 fill none font JetBrains-Mono-ExtraBold-Italic font-size 48 text ${pingNumX},198 "${pingStr}"`,
    `stroke #020807 stroke-width 5 fill #19ff8c font JetBrains-Mono-ExtraBold-Italic font-size 48 text ${pingNumX},198 "${pingStr}"`,
    `stroke none fill #19ff8c font JetBrains-Mono-ExtraBold-Italic font-size 48 text ${pingNumX},198 "${pingStr}"`,
  ].join('\n');
}

/**
 * Generates a compact, seamless looping animated MP4 (sent with gifPlayback: true in WhatsApp)
 * with moving multicolor neon "XERO SPEED" bands AND a sweeping needle settling on the actual measured ping.
 *
 * Performance: Pre-renders the blurred neon scrolling strip & static dial overlay ONCE,
 * then composites each frame lazily in batches of 2 (no CPU storm, no unhandled rejections).
 */
export async function renderXeroPingAnimatedBuffer(input: PingCardInput): Promise<Buffer | undefined> {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'xero-ping-'));
  const W = 640;
  const H = 360;
  const tileW = 280;
  const stripW = W + tileW * 2; // 1200px guarantees seamless edge blur tiling across [280..1200]
  const targetPing = Math.max(1, Math.round(input.pingMs));
  const frameCount = 16; // 16 frames @ 10fps = 1.6s smooth looping GIF-MP4

  try {
    const stripPath = path.join(tmpDir, 'bg_strip.png');
    const dialPath = path.join(tmpDir, 'dial_fg.png');

    const { stripGlowMvg, stripSharpMvg } = buildMarqueeStripMvg(stripW, H, tileW);
    const { dialGlowMvg, dialSharpMvg } = buildStaticDialOverlayMvg(input);

    // Build both static layers in parallel (only 2 ImageMagick calls total with blur)
    await Promise.all([
      execFileAsync(
        'convert',
        [
          '-size',
          `${stripW}x${H}`,
          'xc:#020607',
          '(',
          '-size',
          `${stripW}x${H}`,
          'xc:none',
          '-draw',
          stripGlowMvg,
          '-blur',
          '0x5',
          ')',
          '-compose',
          'screen',
          '-composite',
          '-compose',
          'over',
          '-draw',
          stripSharpMvg,
          '-strip',
          stripPath,
        ],
        { timeout: 6000 }
      ),
      execFileAsync(
        'convert',
        [
          '-size',
          `${W}x${H}`,
          'xc:none',
          '(',
          '-size',
          `${W}x${H}`,
          'xc:none',
          '-draw',
          dialGlowMvg,
          '-blur',
          '0x4',
          ')',
          '-compose',
          'over',
          '-composite',
          '-draw',
          dialSharpMvg,
          '-strip',
          dialPath,
        ],
        { timeout: 6000 }
      ),
    ]);

    const renderFrame = async (i: number) => {
      // Seamless 1-tile right-to-left scroll over 16 frames
      const scrollPx = Math.round((i / frameCount) * tileW);
      const cropX = tileW + scrollPx;

      // Needle sweeps smoothly 0 -> targetPing over first 9 frames, then gently holds & settles
      let displayPing = targetPing;
      if (i < 9) {
        displayPing = Math.max(1, Math.round(targetPing * easeOutCubic((i + 1) / 9)));
      } else {
        const wobble = Math.sin(((i - 9) / 7) * Math.PI * 2) * Math.min(4, Math.max(1, targetPing * 0.03));
        displayPing = Math.max(1, Math.round(targetPing + wobble));
        if (i === frameCount - 1) displayPing = targetPing;
      }

      const dynMvg = buildDynamicNeedleAndPingMvg(displayPing);
      const framePath = path.join(tmpDir, `frame_${String(i).padStart(2, '0')}.png`);
      await execFileAsync(
        'convert',
        [
          stripPath,
          '-crop',
          `${W}x${H}+${cropX}+0`,
          '+repage',
          dialPath,
          '-compose',
          'over',
          '-composite',
          '-draw',
          dynMvg,
          '-strip',
          framePath,
        ],
        { timeout: 5000 }
      );
    };

    // Lazy batching: start ONLY 2 frame jobs at a time (prevents CPU storms & unhandled rejections)
    for (let b = 0; b < frameCount; b += 2) {
      const batch: Promise<void>[] = [];
      for (let i = b; i < Math.min(frameCount, b + 2); i++) {
        batch.push(renderFrame(i));
      }
      await Promise.all(batch);
    }

    const outPath = path.join(tmpDir, 'xero_speed.mp4');
    await execFileAsync(
      'ffmpeg',
      [
        '-y',
        '-framerate',
        '10',
        '-i',
        path.join(tmpDir, 'frame_%02d.png'),
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '26',
        '-pix_fmt',
        'yuv420p',
        '-movflags',
        '+faststart',
        outPath,
      ],
      { timeout: 8000 }
    );

    const mp4Buf = fs.readFileSync(outPath);
    return mp4Buf.length > 2000 ? mp4Buf : undefined;
  } catch {
    return undefined;
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore cleanup error
    }
  }
}

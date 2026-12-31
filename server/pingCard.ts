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
  // Smooth electric green -> yellow -> red arc from -120deg to +120deg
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
  const cmds: string[] = [`fill none stroke ${color} stroke-width 3.2 stroke-linecap round stroke-linejoin round`];
  for (let i = 0; i < 3; i++) {
    const ox = xStart + i * 11 * dir;
    const tipX = ox + 8 * dir;
    cmds.push(
      `polyline ${ox},${yCenter - 10} ${tipX},${yCenter} ${ox},${yCenter + 10}`
    );
  }
  return cmds.join('\n');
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
  const W = 640;
  const H = 360;
  const cx = 320;
  const cy = 176;
  const arcR = 104;

  const pingMs = Math.max(1, Math.round(input.pingMs));
  const clamped = Math.min(300, pingMs);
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

  const pingStr = String(pingMs);
  const pingNumX = Math.round(cx - pingStr.length * 14.5);

  // Layer 1: Background racing neon bands + glowing "XERO SPEED" motion-blurred streaks (cyan, purple, red, yellow)
  const bandsGlowMvg = [
    `viewbox 0 0 ${W} ${H}`,
    // Top electric green header glow
    'stroke none fill #19ff8c font JetBrains-Mono-ExtraBold-Italic font-size 34 text 212,42 "XERO SPEED"',
    chevronGroup(156, 30, 1, '#19ff8c'),
    chevronGroup(484, 30, -1, '#19ff8c'),
    'fill #19ff8c rectangle 0,53 640,56',
    // 4 Multicolor Neon Bands matching reference: Cyan, Purple, Red, Yellow
    'stroke none fill #00e5ff font JetBrains-Mono-ExtraBold-Italic font-size 40 text -18,105 "XERO SPEED"',
    'fill #00e5ff text 432,105 "XERO SPEED"',
    'fill rgba(0,229,255,0.6) rectangle 0,113 640,116',

    'fill #d946ef font JetBrains-Mono-ExtraBold-Italic font-size 40 text -46,161 "XERO SPEED"',
    'fill #d946ef text 456,161 "XERO SPEED"',
    'fill rgba(217,70,239,0.6) rectangle 0,169 640,172',

    'fill #ff2e55 font JetBrains-Mono-ExtraBold-Italic font-size 40 text -30,217 "XERO SPEED"',
    'fill #ff2e55 text 442,217 "XERO SPEED"',
    'fill rgba(255,46,85,0.6) rectangle 0,225 640,228',

    'fill #facc15 font JetBrains-Mono-ExtraBold-Italic font-size 40 text -14,273 "XERO SPEED"',
    'fill #facc15 text 426,273 "XERO SPEED"',
    'fill rgba(250,204,21,0.6) rectangle 0,281 640,284',
    // Gauge arc bloom + green needle bloom
    buildGradientArc(cx, cy, arcR, 14),
    `stroke none fill #19ff8c polygon ${nBaseL[0]},${nBaseL[1]} ${nTip[0]},${nTip[1]} ${nBaseR[0]},${nBaseR[1]}`,
    // Bottom laser bar bloom
    'fill #19ff8c rectangle 14,347 210,350',
    'fill #00e5ff rectangle 210,347 320,350',
    'fill #d946ef rectangle 320,347 450,350',
    'fill #19ff8c rectangle 450,347 626,350',
  ].join('\n');

  // Layer 2: Crisp Neon Background Text Bands (before central dial covers the center)
  const bandsSharpMvg = [
    `viewbox 0 0 ${W} ${H}`,
    // Subtle dark translucent horizontal band strips
    'stroke none fill rgba(0,229,255,0.08) rectangle 0,60 640,113',
    'fill rgba(217,70,239,0.08) rectangle 0,116 640,169',
    'fill rgba(255,46,85,0.08) rectangle 0,172 640,225',
    'fill rgba(250,204,21,0.08) rectangle 0,228 640,281',
    // Crisp multicolor neon XERO SPEED band lettering
    'stroke #00e5ff stroke-width 0.8 fill rgba(0,229,255,0.62) font JetBrains-Mono-ExtraBold-Italic font-size 40 text -18,105 "XERO SPEED"',
    'text 432,105 "XERO SPEED"',
    'stroke none fill rgba(0,229,255,0.75) rectangle 0,113 640,115',

    'stroke #d946ef stroke-width 0.8 fill rgba(217,70,239,0.62) text -46,161 "XERO SPEED"',
    'text 456,161 "XERO SPEED"',
    'stroke none fill rgba(217,70,239,0.75) rectangle 0,169 640,171',

    'stroke #ff2e55 stroke-width 0.8 fill rgba(255,46,85,0.62) text -30,217 "XERO SPEED"',
    'text 442,217 "XERO SPEED"',
    'stroke none fill rgba(255,46,85,0.75) rectangle 0,225 640,227',

    'stroke #facc15 stroke-width 0.8 fill rgba(250,204,21,0.62) text -14,273 "XERO SPEED"',
    'text 426,273 "XERO SPEED"',
    'stroke none fill rgba(250,204,21,0.75) rectangle 0,281 640,283',
  ].join('\n');

  // Tick marks & numbers for 0..300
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

  // Layer 3: Sharp Foreground Header + Central Racing Gauge + Needle + Bottom 3 Telemetry Cards + Footer
  const fgMvg = [
    `viewbox 0 0 ${W} ${H}`,
    // Top Electric Green XERO SPEED Branding & Chevrons
    chevronGroup(156, 30, 1, '#19ff8c'),
    chevronGroup(484, 30, -1, '#19ff8c'),
    'stroke #19ff8c stroke-width 1.5 fill #063d1e font JetBrains-Mono-ExtraBold-Italic font-size 34 text 212,42 "XERO SPEED"',
    'stroke none fill #2bff98 font JetBrains-Mono-ExtraBold-Italic font-size 34 text 212,42 "XERO SPEED"',
    'fill rgba(25,255,140,0.65) rectangle 0,54 640,55',

    // Central Circular Speedometer Bezel & Dark Core
    'fill #020807 stroke rgba(25,255,140,0.45) stroke-width 2.5 circle 320,176 320,56',
    'fill none stroke rgba(250,204,21,0.45) stroke-width 1.2 circle 320,176 320,58',
    buildGradientArc(cx, cy, arcR, 8),
    ...ticksMvg,

    // Horizontal green laser line behind hub
    'fill #19ff8c rectangle 216,237 424,239',

    // Glowing Green Speedometer Needle anchored at bottom hub (320, 238)
    `stroke none fill #19ff8c polygon ${nBaseL[0]},${nBaseL[1]} ${nTip[0]},${nTip[1]} ${nBaseR[0]},${nBaseR[1]}`,
    `stroke #ffffff stroke-width 1.3 line ${hubX},${hubY} ${nTip[0]},${nTip[1]}`,
    'fill #03110d stroke #19ff8c stroke-width 2.8 circle 320,238 320,229',

    // Center Live Ping Number (drawn cleanly on top so digits never get obscured)
    'stroke #020807 stroke-width 4 fill #e2e8f0 font JetBrains-Mono-Bold-Italic font-size 15 text 300,148 "PING"',
    'stroke none fill #e2e8f0 font JetBrains-Mono-Bold-Italic font-size 15 text 300,148 "PING"',
    `stroke #020807 stroke-width 5 fill #19ff8c font JetBrains-Mono-ExtraBold-Italic font-size 48 text ${pingNumX},198 "${pingStr}"`,
    `stroke none fill #19ff8c font JetBrains-Mono-ExtraBold-Italic font-size 48 text ${pingNumX},198 "${pingStr}"`,
    'stroke #020807 stroke-width 3 fill #f8fafc font JetBrains-Mono-Bold-Italic font-size 14 text 311,218 "ms"',
    'stroke none fill #f8fafc font JetBrains-Mono-Bold-Italic font-size 14 text 311,218 "ms"',

    // CONNECTION STABLE Chamfered Pill under Dial
    'fill #04130d stroke #19ff8c stroke-width 1.8 polygon 218,252 422,252 436,265 422,278 218,278 204,265',
    'stroke none fill #19ff8c circle 226,265 226,257',
    'fill none stroke #020807 stroke-width 2 polyline 222,265 225,268 231,262',
    `stroke none fill #19ff8c font JetBrains-Mono-ExtraBold-Italic font-size 13 text 242,270 "${stabilityBanner}"`,

    // Bottom Left & Right Glowing Green Racing Chevrons
    chevronGroup(34, 312, -1, '#19ff8c'),
    chevronGroup(606, 312, 1, '#19ff8c'),

    // Card 1: Cyan Left (RUNTIME)
    'fill #041118 stroke #00e5ff stroke-width 1.8 roundrectangle 54,290 226,334 10,10',
    'fill none stroke #00e5ff stroke-width 2.2 circle 77,312 77,302',
    'fill none stroke #00e5ff stroke-width 2 polyline 77,306 77,313 82,315',
    'stroke none fill #e2e8f0 font JetBrains-Mono-Bold-Italic font-size 9 text 97,305 "RUNTIME"',
    `fill #00e5ff font JetBrains-Mono-ExtraBold-Italic font-size 15 text 97,325 "${runtimeClean}"`,

    // Card 2: Purple Center (BOT MODE)
    'fill #13061a stroke #d946ef stroke-width 1.8 roundrectangle 238,290 402,334 10,10',
    'stroke none fill #e879f9 polygon 262,301 271,311 266,311 266,322 258,322 258,311 253,311',
    'stroke none fill #e2e8f0 font JetBrains-Mono-Bold-Italic font-size 9 text 282,305 "BOT MODE"',
    `fill #e879f9 font JetBrains-Mono-ExtraBold-Italic font-size 16 text 282,325 "${modeClean}"`,

    // Card 3: Green Right (STATUS)
    'fill #04140d stroke #19ff8c stroke-width 1.8 roundrectangle 414,290 586,334 10,10',
    `stroke none fill ${statusColor} rectangle 431,318 435,325`,
    `fill ${statusColor} rectangle 438,314 442,325`,
    `fill ${statusColor} rectangle 445,309 449,325`,
    `fill ${statusColor} rectangle 452,303 456,325`,
    'stroke none fill #e2e8f0 font JetBrains-Mono-Bold-Italic font-size 9 text 468,305 "STATUS"',
    `fill ${statusColor} font JetBrains-Mono-ExtraBold-Italic font-size 16 text 468,325 "${statusUpper}"`,

    // Bottom Footer Plate: POWERED BY XERO-MD
    'fill #19ff8c rectangle 14,347 210,349',
    'fill #00e5ff rectangle 210,347 265,349',
    'fill #d946ef rectangle 375,347 450,349',
    'fill #19ff8c rectangle 450,347 626,349',
    'fill #03090a stroke rgba(25,255,140,0.45) stroke-width 1.4 polygon 218,337 422,337 434,358 206,358',
    'stroke none fill #f8fafc font JetBrains-Mono-ExtraBold-Italic font-size 12 text 228,352 "POWERED BY"',
    `fill #e879f9 font JetBrains-Mono-ExtraBold-Italic font-size 12 text 312,352 "${botTitle}"`,
  ].join('\n');

  try {
    const { stdout } = await execFileAsync(
      'convert',
      [
        '-size',
        `${W}x${H}`,
        'xc:#020607',
        // Soft radial vignette glow behind bands
        '(',
        '-size',
        `${W}x${H}`,
        'xc:none',
        '-draw',
        bandsGlowMvg,
        '-blur',
        '0x6',
        ')',
        '-compose',
        'screen',
        '-composite',
        // Sharp neon background bands
        '-compose',
        'over',
        '-draw',
        bandsSharpMvg,
        // Foreground gauge + cards + branding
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

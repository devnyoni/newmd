import crypto from 'crypto';
import type { BotSessionSettings } from '../shared/botData.ts';
import { askBotAI } from './gemini.ts';

export interface ExtendedCommandReply {
  text: string;
  imageUrl?: string;
}

// ---------- PHONE / CARRIER METADATA HELPER ----------
export interface PhoneLookupInfo {
  clean: string;
  formatted: string;
  country: string;
  flag: string;
  callingCode: string;
  carrier: string;
  lineType: string;
  timezone: string;
  valid: boolean;
}

const COUNTRY_CODES: Array<{ code: string; name: string; flag: string; tz: string }> = [
  { code: '255', name: 'Tanzania', flag: '🇹🇿', tz: 'Africa/Dar_es_Salaam (EAT, UTC+3)' },
  { code: '254', name: 'Kenya', flag: '🇰🇪', tz: 'Africa/Nairobi (EAT, UTC+3)' },
  { code: '256', name: 'Uganda', flag: '🇺🇬', tz: 'Africa/Kampala (EAT, UTC+3)' },
  { code: '250', name: 'Rwanda', flag: '🇷🇼', tz: 'Africa/Kigali (CAT, UTC+2)' },
  { code: '257', name: 'Burundi', flag: '🇧🇮', tz: 'Africa/Bujumbura (CAT, UTC+2)' },
  { code: '243', name: 'DR Congo', flag: '🇨🇩', tz: 'Africa/Kinshasa / Lubumbashi' },
  { code: '260', name: 'Zambia', flag: '🇿🇲', tz: 'Africa/Lusaka (CAT, UTC+2)' },
  { code: '265', name: 'Malawi', flag: '🇲🇼', tz: 'Africa/Blantyre (CAT, UTC+2)' },
  { code: '258', name: 'Mozambique', flag: '🇲🇿', tz: 'Africa/Maputo (CAT, UTC+2)' },
  { code: '251', name: 'Ethiopia', flag: '🇪🇹', tz: 'Africa/Addis_Ababa (EAT, UTC+3)' },
  { code: '252', name: 'Somalia', flag: '🇸🇴', tz: 'Africa/Mogadishu (EAT, UTC+3)' },
  { code: '234', name: 'Nigeria', flag: '🇳🇬', tz: 'Africa/Lagos (WAT, UTC+1)' },
  { code: '233', name: 'Ghana', flag: '🇬🇭', tz: 'Africa/Accra (GMT, UTC+0)' },
  { code: '27', name: 'South Africa', flag: '🇿🇦', tz: 'Africa/Johannesburg (SAST, UTC+2)' },
  { code: '20', name: 'Egypt', flag: '🇪🇬', tz: 'Africa/Cairo (EET, UTC+2)' },
  { code: '971', name: 'United Arab Emirates', flag: '🇦🇪', tz: 'Asia/Dubai (GST, UTC+4)' },
  { code: '966', name: 'Saudi Arabia', flag: '🇸🇦', tz: 'Asia/Riyadh (AST, UTC+3)' },
  { code: '968', name: 'Oman', flag: '🇴🇲', tz: 'Asia/Muscat (GST, UTC+4)' },
  { code: '91', name: 'India', flag: '🇮🇳', tz: 'Asia/Kolkata (IST, UTC+5:30)' },
  { code: '92', name: 'Pakistan', flag: '🇵🇰', tz: 'Asia/Karachi (PKT, UTC+5)' },
  { code: '86', name: 'China', flag: '🇨🇳', tz: 'Asia/Shanghai (CST, UTC+8)' },
  { code: '44', name: 'United Kingdom', flag: '🇬🇧', tz: 'Europe/London (GMT/BST)' },
  { code: '49', name: 'Germany', flag: '🇩🇪', tz: 'Europe/Berlin (CET/CEST)' },
  { code: '33', name: 'France', flag: '🇫🇷', tz: 'Europe/Paris (CET/CEST)' },
  { code: '1', name: 'USA / Canada', flag: '🇺🇸', tz: 'America/New_York – Los_Angeles' },
];

export function lookupPhoneMeta(rawInput: string): PhoneLookupInfo {
  let clean = rawInput.replace(/\D/g, '');
  if (clean.startsWith('00')) clean = clean.slice(2);
  // Convert Tanzanian local format 06/07xxxxxxxx to 255...
  if (/^0[67]\d{8}$/.test(clean)) clean = `255${clean.slice(1)}`;
  const valid = clean.length >= 8 && clean.length <= 15;

  const matched =
    COUNTRY_CODES.find((c) => clean.startsWith(c.code)) || {
      code: clean.slice(0, 3),
      name: 'International',
      flag: '🌍',
      tz: 'Unknown',
    };
  const national = clean.startsWith(matched.code) ? clean.slice(matched.code.length) : clean;
  let carrier = 'Unknown / Ported';
  let lineType = 'Mobile';

  if (matched.code === '255') {
    const p2 = national.slice(0, 2);
    if (['74', '75', '76', '79'].includes(p2)) carrier = 'Vodacom Tanzania';
    else if (['68', '69', '78'].includes(p2)) carrier = 'Airtel Tanzania';
    else if (['65', '67', '71', '77'].includes(p2)) carrier = 'Mixx by Yas (Tigo / Zantel)';
    else if (['61', '62'].includes(p2)) carrier = 'Halotel Tanzania';
    else if (['73'].includes(p2)) carrier = 'TTCL Tanzania';
    else if (['22', '23', '24', '25', '26', '27', '28'].includes(p2)) {
      carrier = 'TTCL Landline';
      lineType = 'Fixed Line';
    }
  } else if (matched.code === '254') {
    const p2 = national.slice(0, 2);
    const p3 = national.slice(0, 3);
    if (['70', '71', '72', '74', '79', '11'].includes(p2) || ['757', '758', '759', '768', '769'].includes(p3))
      carrier = 'Safaricom Kenya';
    else if (['73', '78', '10'].includes(p2) || ['750', '751', '752', '753', '754', '755', '756'].includes(p3))
      carrier = 'Airtel Kenya';
    else if (p2 === '77') carrier = 'Telkom Kenya';
    else if (p2 === '76') carrier = 'Equitel / Finserve';
  } else if (matched.code === '256') {
    const p2 = national.slice(0, 2);
    if (['77', '78', '76', '39'].includes(p2)) carrier = 'MTN Uganda';
    else if (['70', '74', '75', '20'].includes(p2)) carrier = 'Airtel Uganda';
    else if (p2 === '71') carrier = 'UTL Uganda';
    else if (p2 === '79') carrier = 'Lycamobile Uganda';
  } else if (matched.code === '250') {
    const p2 = national.slice(0, 2);
    if (['78', '79'].includes(p2)) carrier = 'MTN Rwanda';
    else if (['72', '73'].includes(p2)) carrier = 'Airtel Rwanda';
  } else if (matched.code === '257') {
    const p2 = national.slice(0, 2);
    if (['61', '62', '65', '66', '67', '68', '69'].includes(p2)) carrier = 'Lumitel Burundi';
    else if (['71', '72', '75', '76', '77', '79'].includes(p2)) carrier = 'Econet Leo Burundi';
  }

  return {
    clean,
    formatted: `+${clean}`,
    country: matched.name,
    flag: matched.flag,
    callingCode: `+${matched.code}`,
    carrier,
    lineType,
    timezone: matched.tz,
    valid,
  };
}

// ---------- SHARED CONSTANTS & TABLES ----------
const AI_PRESETS: Record<string, string> = {
  essay: 'Write a well-structured short essay about:',
  story: 'Write an engaging creative short story about:',
  poem: 'Write a beautiful short poem about:',
  speech: 'Write a clear, inspiring short speech about:',
  bioai: 'Write 3 catchy WhatsApp/Instagram bios for:',
  captionai: 'Write 3 viral social media captions with hashtags for:',
  emailai: 'Write a professional, concise email for:',
  interview: 'Give 5 common job interview questions and strong sample answers for:',
  swahili: 'Translate naturally to fluent Swahili:',
  english: 'Translate naturally to fluent English:',
  fixgrammar: 'Correct grammar, spelling, and clarity (keep meaning & language):',
  rewrite: 'Rewrite this more clearly, naturally, and professionally:',
  bullets: 'Turn this into concise bullet points:',
  proscons: 'List clear pros and cons for:',
  quizme: 'Create a 5-question multiple choice quiz (with answer key at bottom) on:',
  studyplan: 'Create a focused 7-day study plan for:',
  workout: 'Create a practical workout routine for:',
  recipe: 'Give a simple step-by-step recipe with ingredients for:',
  debug: 'Find the bug and give the fixed code with a short explanation:',
  sql: 'Write a clean SQL query for:',
  regexai: 'Write a regular expression and explain how it matches:',
  businessplan: 'Write a crisp 1-page business plan outline for:',
  marketing: 'Give 5 practical low-budget marketing ideas for:',
  slogan: 'Generate 7 catchy slogans for:',
  jokeai: 'Tell a clever, clean joke about:',
  roastai: 'Write a playful, lighthearted friendly roast about:',
  formalletter: 'Write a formal letter for:',
  apology: 'Write a sincere, respectful apology message for:',
  cv: 'Write a sharp CV summary & key skills section for:',
  tagline: 'Generate 6 memorable brand taglines for:',
};

const ELEMENTS: Record<string, { n: number; sym: string; name: string; mass: string; cat: string }> = {
  h: { n: 1, sym: 'H', name: 'Hydrogen', mass: '1.008', cat: 'Nonmetal' },
  he: { n: 2, sym: 'He', name: 'Helium', mass: '4.0026', cat: 'Noble Gas' },
  li: { n: 3, sym: 'Li', name: 'Lithium', mass: '6.94', cat: 'Alkali Metal' },
  be: { n: 4, sym: 'Be', name: 'Beryllium', mass: '9.0122', cat: 'Alkaline Earth' },
  b: { n: 5, sym: 'B', name: 'Boron', mass: '10.81', cat: 'Metalloid' },
  c: { n: 6, sym: 'C', name: 'Carbon', mass: '12.011', cat: 'Nonmetal' },
  n: { n: 7, sym: 'N', name: 'Nitrogen', mass: '14.007', cat: 'Nonmetal' },
  o: { n: 8, sym: 'O', name: 'Oxygen', mass: '15.999', cat: 'Nonmetal' },
  f: { n: 9, sym: 'F', name: 'Fluorine', mass: '18.998', cat: 'Halogen' },
  ne: { n: 10, sym: 'Ne', name: 'Neon', mass: '20.180', cat: 'Noble Gas' },
  na: { n: 11, sym: 'Na', name: 'Sodium', mass: '22.990', cat: 'Alkali Metal' },
  mg: { n: 12, sym: 'Mg', name: 'Magnesium', mass: '24.305', cat: 'Alkaline Earth' },
  al: { n: 13, sym: 'Al', name: 'Aluminum', mass: '26.982', cat: 'Post-transition' },
  si: { n: 14, sym: 'Si', name: 'Silicon', mass: '28.085', cat: 'Metalloid' },
  p: { n: 15, sym: 'P', name: 'Phosphorus', mass: '30.974', cat: 'Nonmetal' },
  s: { n: 16, sym: 'S', name: 'Sulfur', mass: '32.06', cat: 'Nonmetal' },
  cl: { n: 17, sym: 'Cl', name: 'Chlorine', mass: '35.45', cat: 'Halogen' },
  ar: { n: 18, sym: 'Ar', name: 'Argon', mass: '39.948', cat: 'Noble Gas' },
  k: { n: 19, sym: 'K', name: 'Potassium', mass: '39.098', cat: 'Alkali Metal' },
  ca: { n: 20, sym: 'Ca', name: 'Calcium', mass: '40.078', cat: 'Alkaline Earth' },
  fe: { n: 26, sym: 'Fe', name: 'Iron', mass: '55.845', cat: 'Transition Metal' },
  cu: { n: 29, sym: 'Cu', name: 'Copper', mass: '63.546', cat: 'Transition Metal' },
  zn: { n: 30, sym: 'Zn', name: 'Zinc', mass: '65.38', cat: 'Transition Metal' },
  ag: { n: 47, sym: 'Ag', name: 'Silver', mass: '107.87', cat: 'Transition Metal' },
  sn: { n: 50, sym: 'Sn', name: 'Tin', mass: '118.71', cat: 'Post-transition' },
  i: { n: 53, sym: 'I', name: 'Iodine', mass: '126.90', cat: 'Halogen' },
  au: { n: 79, sym: 'Au', name: 'Gold', mass: '196.97', cat: 'Transition Metal' },
  hg: { n: 80, sym: 'Hg', name: 'Mercury', mass: '200.59', cat: 'Transition Metal' },
  pb: { n: 82, sym: 'Pb', name: 'Lead', mass: '207.2', cat: 'Post-transition' },
  u: { n: 92, sym: 'U', name: 'Uranium', mass: '238.03', cat: 'Actinide' },
};

const PLANETS: Record<string, string> = {
  mercury: '☿️ *Mercury* — Smallest planet, closest to the Sun. Orbit: 88 days. Distance: 57.9M km.',
  venus: '♀️ *Venus* — Hottest planet (~465°C), thick CO₂ atmosphere. Orbit: 225 days.',
  earth: '🌍 *Earth* — Only known world with life. 1 moon. Orbit: 365.25 days. Diameter: 12,742 km.',
  mars: '♂️ *Mars* — The Red Planet. 2 moons (Phobos, Deimos). Home to Olympus Mons.',
  jupiter: '♃ *Jupiter* — Largest planet (gas giant). 95 known moons. Famous Great Red Spot.',
  saturn: '♄ *Saturn* — Iconic ice/rock rings. 146 known moons (Titan, Enceladus).',
  uranus: '⛢ *Uranus* — Ice giant tilted 98° on its side. Coldest planetary atmosphere.',
  neptune: '♆ *Neptune* — Farthest major planet. Fastest winds in the solar system (>2,000 km/h).',
};

const CAPITALS: Record<string, string> = {
  tanzania: 'Dodoma (Commercial: Dar es Salaam)', kenya: 'Nairobi', uganda: 'Kampala',
  rwanda: 'Kigali', burundi: 'Gitega (Economic: Bujumbura)', drc: 'Kinshasa',
  zambia: 'Lusaka', malawi: 'Lilongwe', mozambique: 'Maputo', ethiopia: 'Addis Ababa',
  somalia: 'Mogadishu', nigeria: 'Abuja', ghana: 'Accra', 'south africa': 'Pretoria / Cape Town / Bloemfontein',
  egypt: 'Cairo', morocco: 'Rabat', algeria: 'Algiers', usa: 'Washington, D.C.',
  uk: 'London', france: 'Paris', germany: 'Berlin', italy: 'Rome', spain: 'Madrid',
  china: 'Beijing', japan: 'Tokyo', india: 'New Delhi', brazil: 'Brasília',
  canada: 'Ottawa', australia: 'Canberra', uae: 'Abu Dhabi', 'saudi arabia': 'Riyadh',
  qatar: 'Doha', oman: 'Muscat', turkey: 'Ankara', russia: 'Moscow',
};

const CURRENCIES: Record<string, string> = {
  tzs: 'Tanzanian Shilling (🇹🇿 Tanzania)', kes: 'Kenyan Shilling (🇰🇪 Kenya)',
  ugx: 'Ugandan Shilling (🇺🇬 Uganda)', rwf: 'Rwandan Franc (🇷🇼 Rwanda)',
  bif: 'Burundian Franc (🇧🇮 Burundi)', usd: 'US Dollar (🇺🇸 United States)',
  eur: 'Euro (🇪🇺 Eurozone)', gbp: 'British Pound (🇬🇧 UK)',
  zar: 'South African Rand (🇿🇦 South Africa)', ngn: 'Nigerian Naira (🇳🇬 Nigeria)',
  aed: 'UAE Dirham (🇦🇪 UAE)', sar: 'Saudi Riyal (🇸🇦 Saudi Arabia)',
  inr: 'Indian Rupee (🇮🇳 India)', cny: 'Chinese Yuan (🇨🇳 China)',
  jpy: 'Japanese Yen (🇯🇵 Japan)', cad: 'Canadian Dollar (🇨🇦 Canada)',
};

const DIAL_CODES: Record<string, string> = {
  tanzania: '+255', kenya: '+254', uganda: '+256', rwanda: '+250', burundi: '+257',
  zambia: '+260', malawi: '+265', mozambique: '+258', drc: '+243', ethiopia: '+251',
  nigeria: '+234', ghana: '+233', 'south africa': '+27', egypt: '+20', usa: '+1',
  canada: '+1', uk: '+44', germany: '+49', france: '+33', uae: '+971',
  'saudi arabia': '+966', oman: '+968', india: '+91', china: '+86', japan: '+81',
};

const AIRPORTS: Record<string, string> = {
  dar: 'Julius Nyerere Int. Airport — Dar es Salaam, TZ',
  jro: 'Kilimanjaro Int. Airport — Arusha/Moshi, TZ',
  znz: 'Abeid Amani Karume Int. Airport — Zanzibar, TZ',
  mwz: 'Mwanza Airport — Mwanza, TZ',
  dod: 'Dodoma Airport — Dodoma, TZ',
  nbo: 'Jomo Kenyatta Int. Airport — Nairobi, KE',
  mba: 'Moi Int. Airport — Mombasa, KE',
  ebb: 'Entebbe Int. Airport — Kampala, UG',
  kgl: 'Kigali Int. Airport — Kigali, RW',
  dxb: 'Dubai Int. Airport — Dubai, UAE',
  doh: 'Hamad Int. Airport — Doha, Qatar',
  lhr: 'Heathrow Airport — London, UK',
  jfk: 'John F. Kennedy Int. Airport — New York, USA',
  jnb: 'O.R. Tambo Int. Airport — Johannesburg, ZA',
  add: 'Bole Int. Airport — Addis Ababa, ET',
  ist: 'Istanbul Airport — Istanbul, Turkey',
  bom: 'Chhatrapati Shivaji Int. Airport — Mumbai, India',
};

const HTTP_CODES: Record<string, string> = {
  '200': 'OK — Request succeeded.',
  '201': 'Created — Resource created successfully.',
  '204': 'No Content — Success, empty response body.',
  '301': 'Moved Permanently — Permanent redirect.',
  '302': 'Found — Temporary redirect.',
  '304': 'Not Modified — Use cached copy.',
  '400': 'Bad Request — Invalid syntax or parameters.',
  '401': 'Unauthorized — Authentication required.',
  '403': 'Forbidden — Access denied.',
  '404': 'Not Found — Resource does not exist.',
  '405': 'Method Not Allowed — HTTP method unsupported.',
  '408': 'Request Timeout — Server timed out waiting.',
  '409': 'Conflict — Request conflicts with current state.',
  '429': 'Too Many Requests — Rate limit exceeded.',
  '500': 'Internal Server Error — Unexpected server failure.',
  '502': 'Bad Gateway — Invalid upstream response.',
  '503': 'Service Unavailable — Server overloaded or down.',
  '504': 'Gateway Timeout — Upstream timed out.',
};

const MIME_TYPES: Record<string, string> = {
  html: 'text/html', css: 'text/css', js: 'application/javascript', ts: 'application/typescript',
  json: 'application/json', xml: 'application/xml', txt: 'text/plain', csv: 'text/csv',
  pdf: 'application/pdf', zip: 'application/zip', png: 'image/png', jpg: 'image/jpeg',
  jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml',
  mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', m4a: 'audio/mp4',
  mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', mkv: 'video/x-matroska',
};

const NATO_MAP: Record<string, string> = {
  a: 'Alfa', b: 'Bravo', c: 'Charlie', d: 'Delta', e: 'Echo', f: 'Foxtrot',
  g: 'Golf', h: 'Hotel', i: 'India', j: 'Juliett', k: 'Kilo', l: 'Lima',
  m: 'Mike', n: 'November', o: 'Oscar', p: 'Papa', q: 'Quebec', r: 'Romeo',
  s: 'Sierra', t: 'Tango', u: 'Uniform', v: 'Victor', w: 'Whiskey', x: 'X-ray',
  y: 'Yankee', z: 'Zulu', '0': 'Zero', '1': 'One', '2': 'Two', '3': 'Three',
  '4': 'Four', '5': 'Five', '6': 'Six', '7': 'Seven', '8': 'Eight', '9': 'Nine',
};

const MORSE_MAP: Record<string, string> = {
  a: '.-', b: '-...', c: '-.-.', d: '-..', e: '.', f: '..-.', g: '--.', h: '....',
  i: '..', j: '.---', k: '-.-', l: '.-..', m: '--', n: '-.', o: '---', p: '.--.',
  q: '--.-', r: '.-.', s: '...', t: '-', u: '..-', v: '...-', w: '.--', x: '-..-',
  y: '-.--', z: '--..', '0': '-----', '1': '.----', '2': '..---', '3': '...--',
  '4': '....-', '5': '.....', '6': '-....', '7': '--...', '8': '---..', '9': '----.',
};

const BRAILLE_MAP: Record<string, string> = {
  a: '⠁', b: '⠃', c: '⠉', d: '⠙', e: '⠑', f: '⠋', g: '⠛', h: '⠓', i: '⠊', j: '⠚',
  k: '⠅', l: '⠇', m: '⠍', n: '⠝', o: '⠕', p: '⠏', q: '⠟', r: '⠗', s: '⠎', t: '⠞',
  u: '⠥', v: '⠧', w: '⠺', x: '⠭', y: '⠽', z: '⠵', ' ': ' ',
};

const TZ_REGIONS: Record<string, string> = {
  'dar es salaam': 'Commercial capital • Coastal Hub • Districts: Ilala, Kinondoni, Temeke, Ubungo, Kigamboni',
  arusha: 'Safari Capital • Near Mt. Meru & Serengeti • Tourism & Diplomacy hub',
  dodoma: 'Official National Capital of Tanzania • Central plateau',
  mwanza: 'Rock City • Southern shore of Lake Victoria • Gold & fishing hub',
  zanzibar: 'Unguja & Pemba • Spice Islands • Historic Stone Town & beaches',
  mbeya: 'Green City • Southern Highlands • Agriculture & trade',
  morogoro: 'Town of Growth • Near Uluguru Mountains & Mikumi NP',
  tanga: 'Northern coastal port city • Sisal & historic caves',
  kilimanjaro: 'Moshi • Home of Mt. Kilimanjaro (5,895m) — highest peak in Africa',
  kigoma: 'Western hub • Lake Tanganyika • Gombe & Mahale National Parks',
  iringa: 'Southern Highlands • Near Ruaha National Park • Cool climate',
  tabora: 'Historic central railway & honey-producing region',
  shinyanga: 'Lake Zone • Mining (Williamson diamond mine) & livestock',
  singida: 'Central region • Wind energy & sunflower farming',
  manyara: 'Home to Tarangire & Lake Manyara National Parks',
  mara: 'Musoma • Bordering Lake Victoria & Serengeti',
  kagera: 'Bukoba • Western Lake Victoria • Coffee & bananas',
  geita: 'Major gold mining region in northwestern Tanzania',
  simiyu: 'Cotton & livestock hub near Serengeti',
  ruvuma: 'Songea • Southern border • Coffee & agriculture',
  mtwara: 'Southern port • Natural gas & cashew nut capital',
  lindi: 'Coastal southern region • Cashews & Kilwa ruins',
  pwani: 'Kibaha • Surrounding Dar es Salaam • Coastal agriculture',
  katavi: 'Mpanda • Katavi National Park & farming',
  rukwa: 'Sumbawanga • Southwest plateau • Maize basket',
  njombe: 'Cool highlands • Tea, timber & potatoes',
  songwe: 'Vwawa • Border region (Tunduma) with Zambia',
};

const METHALI = [
  'Haraka haraka haina baraka. — Haste has no blessing.',
  'Haba na haba hujaza kibaba. — Little by little fills the measure.',
  'Penye nia pana njia. — Where there is a will, there is a way.',
  'Asiyesikia la mkuu huvunjika guu. — One who ignores elders gets into trouble.',
  'Mvumilivu hula mbivu. — The patient one eats the ripe fruit.',
  'Kidole kimoja hakivunji chawa. — One finger cannot crush a louse (unity is strength).',
  'Mgeni njoo mwenyeji apone. — A guest brings blessings to the host.',
  'Umoja ni nguvu, utengano ni udhaifu. — Unity is strength, division is weakness.',
  'Subira huvuta heri. — Patience brings goodness.',
  'Mcheza kwao hutuzwa. — One who plays at home is rewarded.',
];

const NAHAU = [
  'Kupiga debe — Kumsifia au kumpigia mtu kampeni.',
  'Kufunga mkanda — Kujikaza na kuvumilia shida.',
  'Kupiga moyo konde — Kujipa ujasiri.',
  'Kuvaa miwani ya mbao — Kutokubali ukweli / kujifanya haoni.',
  'Kula chumvi nyingi — Kuishi miaka mingi.',
  'Kutia chumvi — Kuongeza uongo au maneno mengi katika hadithi.',
  'Kushika tama — Kushangaa au kuwa na huzuni.',
  'Kutoa jasho — Kufanya kazi kwa bidii sana.',
];

const MISEMO = [
  'Kazi iendelee — Let the good work continue.',
  'Maisha ni kupambana, usikate tamaa.',
  'Heshima si utumwa — Respect is not slavery.',
  'Leo ni siku yako ya kushinda — Today is your day to win.',
  'Usilale na ndoto, amka uzikimbize.',
  'Akili ni mali — Wisdom is true wealth.',
];

const ASMA_99 = [
  '1. Ar-Rahman — The Most Merciful', '2. Ar-Rahim — The Most Compassionate',
  '3. Al-Malik — The King', '4. Al-Quddus — The Most Sacred',
  '5. As-Salam — The Source of Peace', '6. Al-Mu’min — The Granter of Security',
  '7. Al-Muhaymin — The Guardian', '8. Al-Aziz — The Almighty',
  '9. Al-Jabbar — The Compeller', '10. Al-Mutakabbir — The Supreme',
  '11. Al-Khaliq — The Creator', '12. Al-Bari — The Evolver',
  '13. Al-Musawwir — The Fashioner', '14. Al-Ghaffar — The Ever-Forgiving',
  '15. Al-Qahhar — The Subduer', '16. Al-Wahhab — The Bestower',
  '17. Ar-Razzaq — The Provider', '18. Al-Fattah — The Opener',
  '19. Al-Alim — The All-Knowing', '20. Al-Qabid — The Withholder',
  '21. Al-Basit — The Expander', '22. Al-Hafiz — The Preserver',
  '23. Al-Hakim — The All-Wise', '24. Al-Wadud — The Most Loving',
  '25. Al-Majid — The Glorious', '26. Al-Wakil — The Trustee',
  '27. Al-Qawiyy — The All-Strong', '28. Al-Matin — The Firm',
  '29. Al-Waliyy — The Protecting Friend', '30. Al-Hamid — The Praiseworthy',
];

const HADITH_LIST = [
  '"The best among you are those who have the best manners and character." — Sahih al-Bukhari',
  '"Speak good or remain silent." — Sahih al-Bukhari & Muslim',
  '"Actions are judged by intentions." — Sahih al-Bukhari',
  '"A smile in the face of your brother is charity." — Jami at-Tirmidhi',
  '"The strong person is not the one who wrestles well, but the one who controls himself in anger." — Sahih al-Bukhari',
  '"Make things easy and do not make them difficult." — Sahih al-Bukhari',
];

const AYAH_LIST = [
  '"Indeed, with hardship comes ease." — Surah Ash-Sharh (94:6)',
  '"So remember Me; I will remember you." — Surah Al-Baqarah (2:152)',
  '"And He is with you wherever you are." — Surah Al-Hadid (57:4)',
  '"Allah does not burden a soul beyond that it can bear." — Surah Al-Baqarah (2:286)',
  '"And whoever relies upon Allah — then He is sufficient for him." — Surah At-Talaq (65:3)',
];

const pick = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];

// ---------- UNICODE TEXT STYLERS ----------
function mapChars(text: string, upperStart: number, lowerStart: number, digitStart?: number): string {
  return text
    .split('')
    .map((ch) => {
      const code = ch.charCodeAt(0);
      if (code >= 65 && code <= 90) return String.fromCodePoint(upperStart + code - 65);
      if (code >= 97 && code <= 122) return String.fromCodePoint(lowerStart + code - 97);
      if (digitStart !== undefined && code >= 48 && code <= 57) return String.fromCodePoint(digitStart + code - 48);
      return ch;
    })
    .join('');
}

const UPSIDE_MAP: Record<string, string> = {
  a: 'ɐ', b: 'q', c: 'ɔ', d: 'p', e: 'ǝ', f: 'ɟ', g: 'ƃ', h: 'ɥ', i: 'ı', j: 'ɾ',
  k: 'ʞ', l: 'l', m: 'ɯ', n: 'u', o: 'o', p: 'd', q: 'b', r: 'ɹ', s: 's', t: 'ʇ',
  u: 'n', v: 'ʌ', w: 'ʍ', x: 'x', y: 'ʎ', z: 'z', '1': 'Ɩ', '2': 'ᄅ', '3': 'Ɛ',
  '4': 'ㄣ', '5': 'ϛ', '6': '9', '7': 'ㄥ', '8': '8', '9': '6', '0': '0', '?': '¿', '!': '¡',
};

const SMALL_MAP: Record<string, string> = {
  a: 'ᴀ', b: 'ʙ', c: 'ᴄ', d: 'ᴅ', e: 'ᴇ', f: 'ғ', g: 'ɢ', h: 'ʜ', i: 'ɪ', j: 'ᴊ',
  k: 'ᴋ', l: 'ʟ', m: 'ᴍ', n: 'ɴ', o: 'ᴏ', p: 'ᴘ', q: 'ǫ', r: 'ʀ', s: 's', t: 'ᴛ',
  u: 'ᴜ', v: 'ᴠ', w: 'ᴡ', x: 'x', y: 'ʏ', z: 'ᴢ',
};

const ROMAN_PAIRS: Array<[number, string]> = [
  [1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'],
  [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I'],
];

function toRoman(num: number): string {
  let n = Math.floor(num);
  if (n <= 0 || n > 3999) return 'Range: 1–3999';
  let out = '';
  for (const [val, sym] of ROMAN_PAIRS) {
    while (n >= val) { out += sym; n -= val; }
  }
  return out;
}

function fromRoman(str: string): number {
  const vals: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
  const s = str.toUpperCase().trim();
  let total = 0;
  for (let i = 0; i < s.length; i++) {
    const cur = vals[s[i]] || 0;
    const next = vals[s[i + 1]] || 0;
    total += cur < next ? -cur : cur;
  }
  return total;
}

function gcd(a: number, b: number): number {
  let x = Math.abs(Math.floor(a));
  let y = Math.abs(Math.floor(b));
  while (y !== 0) { const t = y; y = x % y; x = t; }
  return x || 1;
}

function factorial(n: number): number {
  if (n < 0 || n > 170) return NaN;
  let r = 1;
  for (let i = 2; i <= n; i++) r *= i;
  return r;
}

function isPrime(n: number): boolean {
  if (n < 2) return false;
  if (n === 2) return true;
  if (n % 2 === 0) return false;
  for (let i = 3; i * i <= n; i += 2) {
    if (n % i === 0) return false;
  }
  return true;
}

export async function runExtendedCommand(params: {
  cmd: string;
  args: string[];
  rawArgs: string;
  settings: BotSessionSettings;
}): Promise<ExtendedCommandReply | null> {
  const { cmd, args, rawArgs, settings } = params;
  const p = settings.prefix || '.';
  const nums = args.map((a) => parseFloat(a)).filter((n) => !Number.isNaN(n));
  const a = nums[0];
  const b = nums[1];
  const c = nums[2];

  // -------------------- AI PRESETS (30) --------------------
  if (AI_PRESETS[cmd]) {
    if (!rawArgs) {
      return { text: `Usage: *${p}${cmd} <your topic/text>*` };
    }
    const ans = await askBotAI(cmd, `${AI_PRESETS[cmd]}\n\n${rawArgs}`);
    return { text: `*〔 ${settings.botName} · ${cmd.toUpperCase()} 〕*\n\n${ans}` };
  }

  // -------------------- CALCULATORS (50) --------------------
  if (cmd === 'add') return Number.isFinite(a) && Number.isFinite(b) ? { text: `➕ *${a} + ${b} = ${a + b}*` } : { text: `Usage: *${p}add 12 8*` };
  if (cmd === 'sub') return Number.isFinite(a) && Number.isFinite(b) ? { text: `➖ *${a} - ${b} = ${a - b}*` } : { text: `Usage: *${p}sub 20 7*` };
  if (cmd === 'mul') return Number.isFinite(a) && Number.isFinite(b) ? { text: `✖️ *${a} × ${b} = ${a * b}*` } : { text: `Usage: *${p}mul 6 9*` };
  if (cmd === 'div') return Number.isFinite(a) && Number.isFinite(b) && b !== 0 ? { text: `➗ *${a} ÷ ${b} = ${(a / b).toFixed(4)}*` } : { text: `Usage: *${p}div 50 4*` };
  if (cmd === 'pow') return Number.isFinite(a) && Number.isFinite(b) ? { text: `^ *${a}^${b} = ${Math.pow(a, b)}*` } : { text: `Usage: *${p}pow 2 10*` };
  if (cmd === 'sqrt') return Number.isFinite(a) && a >= 0 ? { text: `√ *√${a} = ${Math.sqrt(a).toFixed(6)}*` } : { text: `Usage: *${p}sqrt 144*` };
  if (cmd === 'cbrt') return Number.isFinite(a) ? { text: `∛ *∛${a} = ${Math.cbrt(a).toFixed(6)}*` } : { text: `Usage: *${p}cbrt 27*` };
  if (cmd === 'abs') return Number.isFinite(a) ? { text: `|*${a}*| = *${Math.abs(a)}*` } : { text: `Usage: *${p}abs -42*` };
  if (cmd === 'mod') return Number.isFinite(a) && Number.isFinite(b) && b !== 0 ? { text: `*${a} mod ${b} = ${a % b}*` } : { text: `Usage: *${p}mod 17 5*` };
  if (cmd === 'log') return Number.isFinite(a) && a > 0 ? { text: `*log₁₀(${a}) = ${Math.log10(a).toFixed(6)}*` } : { text: `Usage: *${p}log 1000*` };
  if (cmd === 'ln') return Number.isFinite(a) && a > 0 ? { text: `*ln(${a}) = ${Math.log(a).toFixed(6)}*` } : { text: `Usage: *${p}ln 2.718*` };
  if (cmd === 'sin') return Number.isFinite(a) ? { text: `*sin(${a}°) = ${Math.sin((a * Math.PI) / 180).toFixed(6)}*` } : { text: `Usage: *${p}sin 30*` };
  if (cmd === 'cos') return Number.isFinite(a) ? { text: `*cos(${a}°) = ${Math.cos((a * Math.PI) / 180).toFixed(6)}*` } : { text: `Usage: *${p}cos 60*` };
  if (cmd === 'tan') return Number.isFinite(a) ? { text: `*tan(${a}°) = ${Math.tan((a * Math.PI) / 180).toFixed(6)}*` } : { text: `Usage: *${p}tan 45*` };
  if (cmd === 'asin') return Number.isFinite(a) && a >= -1 && a <= 1 ? { text: `*asin(${a}) = ${((Math.asin(a) * 180) / Math.PI).toFixed(2)}°*` } : { text: `Usage: *${p}asin 0.5*` };
  if (cmd === 'acos') return Number.isFinite(a) && a >= -1 && a <= 1 ? { text: `*acos(${a}) = ${((Math.acos(a) * 180) / Math.PI).toFixed(2)}°*` } : { text: `Usage: *${p}acos 0.5*` };
  if (cmd === 'atan') return Number.isFinite(a) ? { text: `*atan(${a}) = ${((Math.atan(a) * 180) / Math.PI).toFixed(2)}°*` } : { text: `Usage: *${p}atan 1*` };
  if (cmd === 'factorial') return Number.isFinite(a) && a >= 0 && a <= 170 ? { text: `*${Math.floor(a)}! = ${factorial(Math.floor(a))}*` } : { text: `Usage: *${p}factorial 6*` };
  if (cmd === 'fib') {
    const n = Math.min(40, Math.max(1, Math.floor(a || 10)));
    const seq = [0, 1];
    for (let i = 2; i < n; i++) seq.push(seq[i - 1] + seq[i - 2]);
    return { text: `*Fibonacci (${n}):*\n${seq.slice(0, n).join(', ')}` };
  }
  if (cmd === 'prime') return Number.isFinite(a) ? { text: isPrime(Math.floor(a)) ? `✅ *${Math.floor(a)}* is a *PRIME* number.` : `❌ *${Math.floor(a)}* is NOT prime.` } : { text: `Usage: *${p}prime 29*` };
  if (cmd === 'factors') {
    const n = Math.floor(Math.abs(a || 0));
    if (!n || n > 100000) return { text: `Usage: *${p}factors 60*` };
    const f: number[] = [];
    for (let i = 1; i * i <= n; i++) {
      if (n % i === 0) { f.push(i); if (i !== n / i) f.push(n / i); }
    }
    return { text: `*Factors of ${n}:*\n${f.sort((x, y) => x - y).join(', ')}` };
  }
  if (cmd === 'gcd') return Number.isFinite(a) && Number.isFinite(b) ? { text: `*GCD(${a}, ${b}) = ${gcd(a, b)}*` } : { text: `Usage: *${p}gcd 24 36*` };
  if (cmd === 'lcm') return Number.isFinite(a) && Number.isFinite(b) ? { text: `*LCM(${a}, ${b}) = ${Math.abs((a * b) / gcd(a, b))}*` } : { text: `Usage: *${p}lcm 12 18*` };
  if (cmd === 'ncr') return Number.isFinite(a) && Number.isFinite(b) && a >= b && b >= 0 ? { text: `*C(${a}, ${b}) = ${Math.round(factorial(a) / (factorial(b) * factorial(a - b)))}*` } : { text: `Usage: *${p}ncr 10 3*` };
  if (cmd === 'npr') return Number.isFinite(a) && Number.isFinite(b) && a >= b && b >= 0 ? { text: `*P(${a}, ${b}) = ${Math.round(factorial(a) / factorial(a - b))}*` } : { text: `Usage: *${p}npr 10 3*` };
  if (cmd === 'mean') return nums.length ? { text: `*Mean:* ${(nums.reduce((s, v) => s + v, 0) / nums.length).toFixed(4)}` } : { text: `Usage: *${p}mean 10 20 30*` };
  if (cmd === 'median') {
    if (!nums.length) return { text: `Usage: *${p}median 5 1 9 3*` };
    const s = [...nums].sort((x, y) => x - y);
    const m = Math.floor(s.length / 2);
    const med = s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
    return { text: `*Median:* ${med}` };
  }
  if (cmd === 'modecalc') {
    if (!nums.length) return { text: `Usage: *${p}modecalc 2 3 3 5 7*` };
    const freq = new Map<number, number>();
    let best = nums[0], bestC = 0;
    for (const v of nums) {
      const cnt = (freq.get(v) || 0) + 1;
      freq.set(v, cnt);
      if (cnt > bestC) { bestC = cnt; best = v; }
    }
    return { text: `*Mode:* ${best} _(appears ${bestC}x)_` };
  }
  if (cmd === 'stddev' || cmd === 'variance') {
    if (nums.length < 2) return { text: `Usage: *${p}${cmd} 10 12 23 23 16*` };
    const avg = nums.reduce((s, v) => s + v, 0) / nums.length;
    const variance = nums.reduce((s, v) => s + Math.pow(v - avg, 2), 0) / nums.length;
    return cmd === 'variance'
      ? { text: `*Variance:* ${variance.toFixed(4)} (Mean: ${avg.toFixed(2)})` }
      : { text: `*Std Dev:* ${Math.sqrt(variance).toFixed(4)} (Mean: ${avg.toFixed(2)})` };
  }
  if (cmd === 'sumlist') return nums.length ? { text: `*Sum:* ${nums.reduce((s, v) => s + v, 0)}` } : { text: `Usage: *${p}sumlist 10 25 40*` };
  if (cmd === 'minlist') return nums.length ? { text: `*Min:* ${Math.min(...nums)}` } : { text: `Usage: *${p}minlist 5 2 9 1*` };
  if (cmd === 'maxlist') return nums.length ? { text: `*Max:* ${Math.max(...nums)}` } : { text: `Usage: *${p}maxlist 5 2 9 1*` };
  if (cmd === 'rangelist') return nums.length ? { text: `*Range:* ${Math.max(...nums) - Math.min(...nums)}` } : { text: `Usage: *${p}rangelist 5 2 9 1*` };
  if (cmd === 'quadratic') {
    if (!Number.isFinite(a) || !Number.isFinite(b) || !Number.isFinite(c) || a === 0) return { text: `Usage: *${p}quadratic <a> <b> <c>* (e.g. *${p}quadratic 1 -5 6*)` };
    const d = b * b - 4 * a * c;
    if (d < 0) return { text: `*No real roots* (Discriminant = ${d})` };
    const r1 = (-b + Math.sqrt(d)) / (2 * a);
    const r2 = (-b - Math.sqrt(d)) / (2 * a);
    return { text: `*Quadratic Roots:*\n• x₁ = *${r1.toFixed(4)}*\n• x₂ = *${r2.toFixed(4)}*\n• D = ${d}` };
  }
  if (cmd === 'pythag' || cmd === 'hypotenuse') return Number.isFinite(a) && Number.isFinite(b) ? { text: `*Hypotenuse:* √(${a}² + ${b}²) = *${Math.hypot(a, b).toFixed(4)}*` } : { text: `Usage: *${p}${cmd} 3 4*` };
  if (cmd === 'slope') {
    if (nums.length < 4) return { text: `Usage: *${p}slope x1 y1 x2 y2*` };
    const dx = nums[2] - nums[0];
    if (dx === 0) return { text: `*Slope:* Undefined (vertical line)` };
    return { text: `*Slope:* ${((nums[3] - nums[1]) / dx).toFixed(4)}` };
  }
  if (cmd === 'midpoint') {
    if (nums.length < 4) return { text: `Usage: *${p}midpoint x1 y1 x2 y2*` };
    return { text: `*Midpoint:* (${(nums[0] + nums[2]) / 2}, ${(nums[1] + nums[3]) / 2})` };
  }
  if (cmd === 'area_circle') return Number.isFinite(a) ? { text: `*Circle Area (r=${a}):* ${(Math.PI * a * a).toFixed(4)}` } : { text: `Usage: *${p}area_circle <radius>*` };
  if (cmd === 'area_rect') return Number.isFinite(a) && Number.isFinite(b) ? { text: `*Rectangle Area:* ${a * b}` } : { text: `Usage: *${p}area_rect <w> <h>*` };
  if (cmd === 'area_tri') return Number.isFinite(a) && Number.isFinite(b) ? { text: `*Triangle Area:* ${0.5 * a * b}` } : { text: `Usage: *${p}area_tri <base> <height>*` };
  if (cmd === 'area_trap') return Number.isFinite(a) && Number.isFinite(b) && Number.isFinite(c) ? { text: `*Trapezoid Area:* ${((a + b) / 2) * c}` } : { text: `Usage: *${p}area_trap <a> <b> <h>*` };
  if (cmd === 'perim_rect') return Number.isFinite(a) && Number.isFinite(b) ? { text: `*Rectangle Perimeter:* ${2 * (a + b)}` } : { text: `Usage: *${p}perim_rect <w> <h>*` };
  if (cmd === 'perim_circle') return Number.isFinite(a) ? { text: `*Circumference (r=${a}):* ${(2 * Math.PI * a).toFixed(4)}` } : { text: `Usage: *${p}perim_circle <radius>*` };
  if (cmd === 'vol_cube') return Number.isFinite(a) ? { text: `*Cube Volume (s=${a}):* ${Math.pow(a, 3)}` } : { text: `Usage: *${p}vol_cube <side>*` };
  if (cmd === 'vol_sphere') return Number.isFinite(a) ? { text: `*Sphere Volume (r=${a}):* ${((4 / 3) * Math.PI * Math.pow(a, 3)).toFixed(4)}` } : { text: `Usage: *${p}vol_sphere <radius>*` };
  if (cmd === 'vol_cyl') return Number.isFinite(a) && Number.isFinite(b) ? { text: `*Cylinder Volume:* ${(Math.PI * a * a * b).toFixed(4)}` } : { text: `Usage: *${p}vol_cyl <r> <h>*` };
  if (cmd === 'vol_cone') return Number.isFinite(a) && Number.isFinite(b) ? { text: `*Cone Volume:* ${((1 / 3) * Math.PI * a * a * b).toFixed(4)}` } : { text: `Usage: *${p}vol_cone <r> <h>*` };
  if (cmd === 'ratio') return Number.isFinite(a) && Number.isFinite(b) ? { text: `*Simplified Ratio:* ${a / gcd(a, b)} : ${b / gcd(a, b)}` } : { text: `Usage: *${p}ratio 1920 1080*` };

  // -------------------- CONVERTERS (45) --------------------
  const convMap: Record<string, [string, string, (v: number) => number]> = {
    km2mi: ['km', 'mi', (v) => v * 0.621371],
    mi2km: ['mi', 'km', (v) => v * 1.60934],
    m2ft: ['m', 'ft', (v) => v * 3.28084],
    ft2m: ['ft', 'm', (v) => v * 0.3048],
    cm2in: ['cm', 'in', (v) => v / 2.54],
    in2cm: ['in', 'cm', (v) => v * 2.54],
    kg2lb: ['kg', 'lb', (v) => v * 2.20462],
    lb2kg: ['lb', 'kg', (v) => v * 0.453592],
    g2oz: ['g', 'oz', (v) => v * 0.035274],
    oz2g: ['oz', 'g', (v) => v * 28.3495],
    c2f: ['°C', '°F', (v) => (v * 9) / 5 + 32],
    f2c: ['°F', '°C', (v) => ((v - 32) * 5) / 9],
    c2k: ['°C', 'K', (v) => v + 273.15],
    k2c: ['K', '°C', (v) => v - 273.15],
    l2gal: ['L', 'gal', (v) => v * 0.264172],
    gal2l: ['gal', 'L', (v) => v * 3.78541],
    ml2oz: ['mL', 'fl oz', (v) => v * 0.033814],
    oz2ml: ['fl oz', 'mL', (v) => v * 29.5735],
    mb2gb: ['MB', 'GB', (v) => v / 1024],
    gb2mb: ['GB', 'MB', (v) => v * 1024],
    gb2tb: ['GB', 'TB', (v) => v / 1024],
    tb2gb: ['TB', 'GB', (v) => v * 1024],
    kb2mb: ['KB', 'MB', (v) => v / 1024],
    mb2kb: ['MB', 'KB', (v) => v * 1024],
    b2kb: ['B', 'KB', (v) => v / 1024],
    kmh2mph: ['km/h', 'mph', (v) => v * 0.621371],
    mph2kmh: ['mph', 'km/h', (v) => v * 1.60934],
    ms2kmh: ['m/s', 'km/h', (v) => v * 3.6],
    kmh2ms: ['km/h', 'm/s', (v) => v / 3.6],
    hr2min: ['hr', 'min', (v) => v * 60],
    min2sec: ['min', 'sec', (v) => v * 60],
    day2hr: ['days', 'hr', (v) => v * 24],
    wk2day: ['weeks', 'days', (v) => v * 7],
    yr2day: ['years', 'days', (v) => v * 365.25],
    deg2rad: ['°', 'rad', (v) => (v * Math.PI) / 180],
    rad2deg: ['rad', '°', (v) => (v * 180) / Math.PI],
    sqm2sqft: ['m²', 'ft²', (v) => v * 10.7639],
    sqft2sqm: ['ft²', 'm²', (v) => v / 10.7639],
    acre2sqm: ['acres', 'm²', (v) => v * 4046.86],
    ha2acre: ['ha', 'acres', (v) => v * 2.47105],
    bar2psi: ['bar', 'psi', (v) => v * 14.5038],
    psi2bar: ['psi', 'bar', (v) => v / 14.5038],
    j2cal: ['J', 'cal', (v) => v * 0.239006],
    cal2j: ['cal', 'J', (v) => v * 4.184],
    w2hp: ['W', 'hp', (v) => v / 745.7],
  };
  if (convMap[cmd]) {
    if (!Number.isFinite(a)) return { text: `Usage: *${p}${cmd} <value>*` };
    const [from, to, fn] = convMap[cmd];
    return { text: `🔄 *${a} ${from} = ${fn(a).toFixed(4)} ${to}*` };
  }

  // -------------------- DEVELOPER (45) --------------------
  if (['sha1', 'sha256', 'sha512', 'md5'].includes(cmd)) {
    if (!rawArgs) return { text: `Usage: *${p}${cmd} <text>*` };
    return { text: `*${cmd.toUpperCase()}:*\n\`\`\`${crypto.createHash(cmd).update(rawArgs).digest('hex')}\`\`\`` };
  }
  if (cmd === 'uuidv4') return { text: `*UUID v4:*\n\`\`\`${crypto.randomUUID()}\`\`\`` };
  if (cmd === 'urlenc') return rawArgs ? { text: encodeURIComponent(rawArgs) } : { text: `Usage: *${p}urlenc <text>*` };
  if (cmd === 'urldec') {
    if (!rawArgs) return { text: `Usage: *${p}urldec <encoded>*` };
    try { return { text: decodeURIComponent(rawArgs) }; } catch { return { text: 'Invalid URL encoding.' }; }
  }
  if (cmd === 'htmlesc') return rawArgs ? { text: rawArgs.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;') } : { text: `Usage: *${p}htmlesc <b>hi</b>*` };
  if (cmd === 'htmlunesc') return rawArgs ? { text: rawArgs.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&') } : { text: `Usage: *${p}htmlunesc &lt;b&gt;hi&lt;/b&gt;*` };
  if (cmd === 'jsonfmt' || cmd === 'jsonmin' || cmd === 'jsoncheck') {
    if (!rawArgs) return { text: `Usage: *${p}${cmd} {"a":1}*` };
    try {
      const parsed = JSON.parse(rawArgs);
      if (cmd === 'jsoncheck') return { text: '✅ Valid JSON!' };
      return { text: `\`\`\`${cmd === 'jsonfmt' ? JSON.stringify(parsed, null, 2) : JSON.stringify(parsed)}\`\`\`` };
    } catch (e: unknown) {
      return { text: `❌ Invalid JSON: ${e instanceof Error ? e.message : String(e)}` };
    }
  }
  if (cmd === 'jwtdec') {
    const parts = rawArgs.trim().split('.');
    if (parts.length < 2) return { text: `Usage: *${p}jwtdec <header.payload.sig>*` };
    try {
      const h = Buffer.from(parts[0], 'base64url').toString('utf-8');
      const pl = Buffer.from(parts[1], 'base64url').toString('utf-8');
      return { text: `*JWT Header:*\n\`\`\`${h}\`\`\`\n*Payload:*\n\`\`\`${pl}\`\`\`` };
    } catch { return { text: 'Invalid JWT token.' }; }
  }
  if (cmd === 'regextest') {
    const segs = rawArgs.split('|');
    if (segs.length < 2) return { text: `Usage: *${p}regextest <pattern> | <text>*` };
    try {
      const re = new RegExp(segs[0].trim(), 'g');
      const matches = segs.slice(1).join('|').match(re);
      return { text: matches ? `✅ *Matches (${matches.length}):*\n${matches.join(', ')}` : '❌ No match.' };
    } catch (e: unknown) { return { text: `Regex error: ${e instanceof Error ? e.message : String(e)}` }; }
  }
  if (cmd === 'slug' || cmd === 'slugify') return rawArgs ? { text: rawArgs.toLowerCase().trim().replace(/[^\w\s-]/g, '').replace(/[\s_-]+/g, '-').replace(/^-+|-+$/g, '') } : { text: `Usage: *${p}${cmd} Hello World!*` };
  if (cmd === 'camel') return rawArgs ? { text: rawArgs.toLowerCase().replace(/[^a-zA-Z0-9]+(.)/g, (_m, ch: string) => ch.toUpperCase()) } : { text: `Usage: *${p}camel hello world*` };
  if (cmd === 'snake') return rawArgs ? { text: rawArgs.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') } : { text: `Usage: *${p}snake Hello World*` };
  if (cmd === 'kebab') return rawArgs ? { text: rawArgs.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') } : { text: `Usage: *${p}kebab Hello World*` };
  if (cmd === 'pascal') return rawArgs ? { text: rawArgs.toLowerCase().replace(/(?:^|[^a-zA-Z0-9]+)(.)/g, (_m, ch: string) => ch.toUpperCase()) } : { text: `Usage: *${p}pascal hello world*` };
  if (cmd === 'ascii') return rawArgs ? { text: rawArgs.split('').map((ch) => ch.charCodeAt(0)).join(' ') } : { text: `Usage: *${p}ascii XERO*` };
  if (cmd === 'fromascii') return nums.length ? { text: nums.map((n) => String.fromCharCode(n)).join('') } : { text: `Usage: *${p}fromascii 88 69 82 79*` };
  if (cmd === 'dec2hex') return Number.isFinite(a) ? { text: `0x${Math.floor(a).toString(16).toUpperCase()}` } : { text: `Usage: *${p}dec2hex 255*` };
  if (cmd === 'hex2dec') return args[0] ? { text: `${parseInt(args[0].replace(/^0x/i, ''), 16)}` } : { text: `Usage: *${p}hex2dec FF*` };
  if (cmd === 'dec2bin') return Number.isFinite(a) ? { text: Math.floor(a).toString(2) } : { text: `Usage: *${p}dec2bin 42*` };
  if (cmd === 'bin2dec') return args[0] ? { text: `${parseInt(args[0], 2)}` } : { text: `Usage: *${p}bin2dec 101010*` };
  if (cmd === 'dec2oct') return Number.isFinite(a) ? { text: `0o${Math.floor(a).toString(8)}` } : { text: `Usage: *${p}dec2oct 64*` };
  if (cmd === 'oct2dec') return args[0] ? { text: `${parseInt(args[0].replace(/^0o/i, ''), 8)}` } : { text: `Usage: *${p}oct2dec 100*` };
  if (cmd === 'hex2rgb') {
    const h = (args[0] || '').replace('#', '');
    if (!/^[0-9a-fA-F]{6}$/.test(h)) return { text: `Usage: *${p}hex2rgb #10b981*` };
    return { text: `rgb(${parseInt(h.slice(0, 2), 16)}, ${parseInt(h.slice(2, 4), 16)}, ${parseInt(h.slice(4, 6), 16)})` };
  }
  if (cmd === 'rgb2hex') {
    if (nums.length < 3) return { text: `Usage: *${p}rgb2hex 16 185 129*` };
    return { text: `#${nums.slice(0, 3).map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase()}` };
  }
  if (cmd === 'hex2hsl') {
    const h = (args[0] || '').replace('#', '');
    if (!/^[0-9a-fA-F]{6}$/.test(h)) return { text: `Usage: *${p}hex2hsl #10b981*` };
    const r = parseInt(h.slice(0, 2), 16) / 255, g = parseInt(h.slice(2, 4), 16) / 255, bl = parseInt(h.slice(4, 6), 16) / 255;
    const max = Math.max(r, g, bl), min = Math.min(r, g, bl);
    let hue = 0, sat = 0; const lum = (max + min) / 2;
    if (max !== min) {
      const d = max - min;
      sat = lum > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === r) hue = ((g - bl) / d + (g < bl ? 6 : 0)) / 6;
      else if (max === g) hue = ((bl - r) / d + 2) / 6;
      else hue = ((r - g) / d + 4) / 6;
    }
    return { text: `hsl(${Math.round(hue * 360)}, ${Math.round(sat * 100)}%, ${Math.round(lum * 100)}%)` };
  }
  if (cmd === 'unix') return { text: `*Unix Timestamp:* \`${Math.floor(Date.now() / 1000)}\`` };
  if (cmd === 'fromunix') return Number.isFinite(a) ? { text: `*Date:* ${new Date(a * (a < 1e12 ? 1000 : 1)).toISOString()}` } : { text: `Usage: *${p}fromunix 1700000000*` };
  if (cmd === 'cron') {
    const parts = args;
    if (parts.length < 5) return { text: `Usage: *${p}cron */5 * * * ** (min hr dom mon dow)` };
    return { text: `*Cron Expression:* \`${parts.slice(0, 5).join(' ')}\`\n• Minute: ${parts[0]}\n• Hour: ${parts[1]}\n• Day of Month: ${parts[2]}\n• Month: ${parts[3]}\n• Day of Week: ${parts[4]}` };
  }
  if (cmd === 'http') return args[0] && HTTP_CODES[args[0]] ? { text: `*HTTP ${args[0]}:* ${HTTP_CODES[args[0]]}` } : { text: `Usage: *${p}http 404*` };
  if (cmd === 'mime') {
    const ext = (args[0] || '').toLowerCase().replace(/^\./, '');
    return MIME_TYPES[ext] ? { text: `*.${ext}:* \`${MIME_TYPES[ext]}\`` } : { text: `Usage: *${p}mime mp4*` };
  }
  if (cmd === 'cidr') {
    const m = (args[0] || '').match(/^(\d+\.\d+\.\d+\.\d+)\/(\d{1,2})$/);
    if (!m) return { text: `Usage: *${p}cidr 192.168.1.0/24*` };
    const prefix = Math.min(32, Math.max(0, parseInt(m[2], 10)));
    const total = Math.pow(2, 32 - prefix);
    const usable = prefix >= 31 ? total : total - 2;
    return { text: `*CIDR ${m[0]}*\n• Total IPs: *${total.toLocaleString()}*\n• Usable Hosts: *${usable.toLocaleString()}*` };
  }
  if (cmd === 'ipint') {
    const octs = (args[0] || '').split('.').map(Number);
    if (octs.length !== 4 || octs.some((o) => isNaN(o) || o < 0 || o > 255)) return { text: `Usage: *${p}ipint 192.168.1.1*` };
    return { text: `*Integer:* ${((octs[0] << 24) >>> 0) + (octs[1] << 16) + (octs[2] << 8) + octs[3]}` };
  }
  if (cmd === 'intip') {
    const n = Number(args[0]) >>> 0;
    if (!args[0] || isNaN(Number(args[0]))) return { text: `Usage: *${p}intip 3232235777*` };
    return { text: `*IPv4:* ${(n >>> 24) & 255}.${(n >>> 16) & 255}.${(n >>> 8) & 255}.${n & 255}` };
  }
  if (cmd === 'semver') {
    if (!args[0]) return { text: `Usage: *${p}semver 1.4.2*` };
    const m = args[0].match(/^(\d+)\.(\d+)\.(\d+)/);
    if (!m) return { text: 'Invalid SemVer format (expected MAJOR.MINOR.PATCH).' };
    return { text: `*SemVer ${args[0]}*\n• Next Patch: *${m[1]}.${m[2]}.${+m[3] + 1}*\n• Next Minor: *${m[1]}.${+m[2] + 1}.0*\n• Next Major: *${+m[1] + 1}.0.0*` };
  }
  if (cmd === 'csscolor') return { text: `*CSS Snippet:*\n\`\`\`color: ${args[0] || '#10b981'}; background: linear-gradient(135deg, ${args[0] || '#10b981'}, #0f172a);\`\`\`` };
  if (cmd === 'gitignore') return { text: `\`\`\`node_modules/\ndist/\n.env*\n!.env.example\nsessions/\n*.log\n.DS_Store\`\`\`` };
  if (cmd === 'readme') return { text: `# ${rawArgs || 'My Project'}\n\n## Setup\n\`\`\`bash\nnpm install\nnpm start\n\`\`\`` };
  if (cmd === 'dockerfile') return { text: `\`\`\`FROM node:22-alpine\nWORKDIR /app\nCOPY package*.json ./\nRUN npm ci --omit=dev\nCOPY . .\nEXPOSE 3000\nCMD ["npm","start"]\`\`\`` };
  if (cmd === 'sqlfmt') return rawArgs ? { text: `\`\`\`${rawArgs.replace(/\b(select|from|where|group by|order by|limit|join|and|or|insert into|update|set|delete from)\b/gi, (m) => `\n${m.toUpperCase()}`).trim()}\`\`\`` } : { text: `Usage: *${p}sqlfmt select * from users where id=1*` };
  if (cmd === 'htmltpl') return { text: `\`\`\`<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><title>${rawArgs || 'Page'}</title></head><body><h1>${rawArgs || 'Hello'}</h1></body></html>\`\`\`` };

  // -------------------- TEXT TOOLS (45) --------------------
  if (cmd === 'revtext') return rawArgs ? { text: rawArgs.split('').reverse().join('') } : { text: `Usage: *${p}revtext <text>*` };
  if (cmd === 'palindrome') {
    if (!rawArgs) return { text: `Usage: *${p}palindrome racecar*` };
    const clean = rawArgs.toLowerCase().replace(/[^a-z0-9]/g, '');
    return { text: clean === clean.split('').reverse().join('') ? `✅ *"${rawArgs}"* is a palindrome!` : `❌ *"${rawArgs}"* is NOT a palindrome.` };
  }
  if (cmd === 'anagramchk') {
    const segs = rawArgs.split('|');
    if (segs.length < 2) return { text: `Usage: *${p}anagramchk listen | silent*` };
    const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '').split('').sort().join('');
    return { text: norm(segs[0]) === norm(segs[1]) ? `✅ They are *anagrams*!` : `❌ Not anagrams.` };
  }
  if (cmd === 'wordfreq') {
    if (!rawArgs) return { text: `Usage: *${p}wordfreq <text>*` };
    const freq = new Map<string, number>();
    for (const w of rawArgs.toLowerCase().match(/[a-z0-9]+/g) || []) freq.set(w, (freq.get(w) || 0) + 1);
    const top = [...freq.entries()].sort((x, y) => y[1] - x[1]).slice(0, 10);
    return { text: `*Word Frequency:*\n${top.map(([w, n]) => `• ${w}: *${n}*`).join('\n')}` };
  }
  if (cmd === 'readtime') {
    const wc = (rawArgs.match(/\S+/g) || []).length;
    return rawArgs ? { text: `⏱️ *${wc} words* ≈ *${Math.max(1, Math.ceil(wc / 200))} min* read.` } : { text: `Usage: *${p}readtime <text>*` };
  }
  if (cmd === 'charcount') return rawArgs ? { text: `*Characters:* ${rawArgs.length} (No spaces: ${rawArgs.replace(/\s+/g, '').length})` } : { text: `Usage: *${p}charcount <text>*` };
  if (cmd === 'linecount') return rawArgs ? { text: `*Lines:* ${rawArgs.split(/\r?\n/).length}` } : { text: `Usage: *${p}linecount <text>*` };
  if (cmd === 'sentcount') return rawArgs ? { text: `*Sentences:* ${(rawArgs.match(/[.!?]+/g) || []).length || 1}` } : { text: `Usage: *${p}sentcount <text>*` };
  if (cmd === 'vowelcount') return rawArgs ? { text: `*Vowels:* ${(rawArgs.match(/[aeiou]/gi) || []).length}` } : { text: `Usage: *${p}vowelcount <text>*` };
  if (cmd === 'conscount') return rawArgs ? { text: `*Consonants:* ${(rawArgs.match(/[bcdfghjklmnpqrstvwxyz]/gi) || []).length}` } : { text: `Usage: *${p}conscount <text>*` };
  if (cmd === 'boldtext') return rawArgs ? { text: mapChars(rawArgs, 0x1d400, 0x1d41a, 0x1d7ce) } : { text: `Usage: *${p}boldtext <text>*` };
  if (cmd === 'italictext') return rawArgs ? { text: mapChars(rawArgs, 0x1d434, 0x1d44e) } : { text: `Usage: *${p}italictext <text>*` };
  if (cmd === 'monotext') return rawArgs ? { text: mapChars(rawArgs, 0x1d670, 0x1d68a, 0x1d7f6) } : { text: `Usage: *${p}monotext <text>*` };
  if (cmd === 'scripttext') return rawArgs ? { text: mapChars(rawArgs, 0x1d4d0, 0x1d4ea) } : { text: `Usage: *${p}scripttext <text>*` };
  if (cmd === 'bubbletext') return rawArgs ? { text: mapChars(rawArgs, 0x24b6, 0x24d0) } : { text: `Usage: *${p}bubbletext <text>*` };
  if (cmd === 'striketext') return rawArgs ? { text: rawArgs.split('').map((ch) => ch === ' ' ? ' ' : `${ch}\u0336`).join('') } : { text: `Usage: *${p}striketext <text>*` };
  if (cmd === 'undertext') return rawArgs ? { text: rawArgs.split('').map((ch) => ch === ' ' ? ' ' : `${ch}\u0332`).join('') } : { text: `Usage: *${p}undertext <text>*` };
  if (cmd === 'upsidedown') return rawArgs ? { text: rawArgs.toLowerCase().split('').reverse().map((ch) => UPSIDE_MAP[ch] ?? ch).join('') } : { text: `Usage: *${p}upsidedown <text>*` };
  if (cmd === 'boxedtext') return rawArgs ? { text: rawArgs.split('').map((ch) => ch === ' ' ? ' ' : `[${ch}]`).join('') } : { text: `Usage: *${p}boxedtext XERO*` };
  if (cmd === 'smalltext') return rawArgs ? { text: rawArgs.toLowerCase().split('').map((ch) => SMALL_MAP[ch] ?? ch).join('') } : { text: `Usage: *${p}smalltext XERO-MD*` };
  if (cmd === 'dedup') return rawArgs ? { text: Array.from(new Set(rawArgs.split(/\r?\n/))).join('\n') } : { text: `Usage: *${p}dedup <lines>*` };
  if (cmd === 'sortlines') return rawArgs ? { text: rawArgs.split(/\r?\n/).sort().join('\n') } : { text: `Usage: *${p}sortlines <lines>*` };
  if (cmd === 'revlines') return rawArgs ? { text: rawArgs.split(/\r?\n/).reverse().join('\n') } : { text: `Usage: *${p}revlines <lines>*` };
  if (cmd === 'shufflelines') return rawArgs ? { text: rawArgs.split(/\r?\n/).sort(() => Math.random() - 0.5).join('\n') } : { text: `Usage: *${p}shufflelines <lines>*` };
  if (cmd === 'numlines') return rawArgs ? { text: rawArgs.split(/\r?\n/).map((l, i) => `${i + 1}. ${l}`).join('\n') } : { text: `Usage: *${p}numlines <lines>*` };
  if (cmd === 'trimtext') return rawArgs ? { text: rawArgs.replace(/\s+/g, ' ').trim() } : { text: `Usage: *${p}trimtext <text>*` };
  if (cmd === 'strippunct') return rawArgs ? { text: rawArgs.replace(/[^\w\s]/g, '') } : { text: `Usage: *${p}strippunct <text>*` };
  if (cmd === 'stripdigits') return rawArgs ? { text: rawArgs.replace(/\d+/g, '') } : { text: `Usage: *${p}stripdigits <text>*` };
  if (cmd === 'onlydigits') return rawArgs ? { text: rawArgs.replace(/\D+/g, '') || '(no digits)' } : { text: `Usage: *${p}onlydigits <text>*` };
  if (cmd === 'onlyalpha') return rawArgs ? { text: rawArgs.replace(/[^a-zA-Z\s]+/g, '') } : { text: `Usage: *${p}onlyalpha <text>*` };
  if (cmd === 'getemails') return { text: (rawArgs.match(/[\w.+-]+@[\w-]+\.[\w.-]+/g) || []).join('\n') || 'No emails found.' };
  if (cmd === 'geturls') return { text: (rawArgs.match(/https?:\/\/[^\s]+/gi) || []).join('\n') || 'No URLs found.' };
  if (cmd === 'getphones') return { text: (rawArgs.match(/\+?\d[\d\s-]{7,15}\d/g) || []).join('\n') || 'No phone numbers found.' };
  if (cmd === 'gettags') return { text: (rawArgs.match(/#[a-zA-Z0-9_]+/g) || []).join(' ') || 'No hashtags found.' };
  if (cmd === 'getnums') return { text: (rawArgs.match(/-?\d+(\.\d+)?/g) || []).join(', ') || 'No numbers found.' };
  if (cmd === 'wrap') return rawArgs ? { text: rawArgs.replace(/(.{1,30})(\s|$)/g, '$1\n').trim() } : { text: `Usage: *${p}wrap <text>*` };
  if (cmd === 'trunc') {
    const len = parseInt(args[0] || '40', 10) || 40;
    const body = args.slice(1).join(' ');
    return body ? { text: body.length > len ? `${body.slice(0, len)}...` : body } : { text: `Usage: *${p}trunc 20 <text>*` };
  }
  if (cmd === 'censor') return rawArgs ? { text: rawArgs.replace(/\b(bad|spam|scam|fake)\b/gi, (m) => '*'.repeat(m.length)) } : { text: `Usage: *${p}censor <text>*` };
  if (cmd === 'leet') return rawArgs ? { text: rawArgs.replace(/a/gi, '4').replace(/e/gi, '3').replace(/i/gi, '1').replace(/o/gi, '0').replace(/s/gi, '5').replace(/t/gi, '7') } : { text: `Usage: *${p}leet <text>*` };
  if (cmd === 'rot13') return rawArgs ? { text: rawArgs.replace(/[a-zA-Z]/g, (ch) => { const base = ch <= 'Z' ? 65 : 97; return String.fromCharCode(((ch.charCodeAt(0) - base + 13) % 26) + base); }) } : { text: `Usage: *${p}rot13 <text>*` };
  if (cmd === 'caesar' || cmd === 'uncaesar') {
    const shift = parseInt(args[0] || '3', 10) || 3;
    const eff = cmd === 'uncaesar' ? (26 - (shift % 26)) % 26 : ((shift % 26) + 26) % 26;
    const body = args.slice(1).join(' ');
    if (!body) return { text: `Usage: *${p}${cmd} 3 <text>*` };
    return { text: body.replace(/[a-zA-Z]/g, (ch) => { const base = ch <= 'Z' ? 65 : 97; return String.fromCharCode(((ch.charCodeAt(0) - base + eff) % 26) + base); }) };
  }
  if (cmd === 'repeat') {
    const n = Math.min(20, Math.max(1, parseInt(args[0] || '3', 10) || 3));
    const body = args.slice(1).join(' ') || 'XERO-MD';
    return { text: Array(n).fill(body).join('\n') };
  }
  if (cmd === 'spaceout') return rawArgs ? { text: rawArgs.split('').join(' ') } : { text: `Usage: *${p}spaceout XERO*` };

  // -------------------- GENERATORS (40) --------------------
  if (cmd === 'pin') {
    const len = Math.min(12, Math.max(4, parseInt(args[0] || '4', 10) || 4));
    let out = ''; for (let i = 0; i < len; i++) out += crypto.randomInt(0, 10);
    return { text: `🔐 *Random PIN:* \`${out}\`` };
  }
  if (cmd === 'otp') return { text: `🔑 *OTP Code:* \`${crypto.randomInt(100000, 999999)}\`` };
  if (cmd === 'username') {
    const base = (args[0] || 'xero').replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
    return { text: `*Usernames:*\n• ${base}_${crypto.randomInt(10, 999)}\n• real_${base}\n• its_${base}x\n• ${base}.official` };
  }
  if (cmd === 'wifiname') return { text: `*WiFi Names:*\n• ${pick(['FastNet_5G', 'XeroFiber_TZ', 'NoFreeWiFi', 'LoadingPleaseWait', 'HyperLink_Home', 'LAN_Before_Time'])}\n*Password Suggestion:* \`${crypto.randomBytes(6).toString('base64url')}\`` };
  if (cmd === 'bizname') {
    const kw = rawArgs || 'Tech';
    return { text: `*Business Name Ideas:*\n• ${kw} Hub TZ\n• Nova ${kw}\n• Prime${kw} Studio\n• Apex ${kw} Solutions\n• ${kw}Lab Africa` };
  }
  if (cmd === 'gamertag') return { text: `*Gamer Tag:* \`${pick(['Shadow', 'Ghost', 'Vortex', 'Blaze', 'Cyber', 'Zero'])}${pick(['Wolf', 'Sniper', 'Titan', 'Ninja', 'Striker', 'King'])}${crypto.randomInt(10, 99)}\`` };
  if (cmd === 'nickname') return { text: `*Nicknames:* ${pick(['Boss', 'Chief', 'Ace', 'Legend', 'Champ', 'Mkuu', 'Simba', 'Star'])} ${rawArgs || ''}`.trim() };
  if (cmd === 'bio') return { text: `*Bio Idea:*\n${pick(['Building dreams in silence 🚀', 'Powered by ambition & coffee ☕', 'Create. Innovate. Repeat. ⚡', 'Living life one goal at a time ✨', 'Less talk, more action 💯'])}` };
  if (cmd === 'hashtags') {
    const kw = (args[0] || 'trending').replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
    return { text: `#${kw} #${kw}tz #${kw}daily #viral #explore #fyp #tanzania #eastafrica #trending #xeromod` };
  }
  if (cmd === 'teams') {
    const items = rawArgs.split(',').map((s) => s.trim()).filter(Boolean);
    if (items.length < 2) return { text: `Usage: *${p}teams Alice, Bob, John, Sara*` };
    const shuffled = [...items].sort(() => Math.random() - 0.5);
    const mid = Math.ceil(shuffled.length / 2);
    return { text: `*Team A:* ${shuffled.slice(0, mid).join(', ')}\n*Team B:* ${shuffled.slice(mid).join(', ')}` };
  }
  if (cmd === 'randnum') {
    const min = Number.isFinite(a) ? Math.floor(a) : 1;
    const max = Number.isFinite(b) ? Math.floor(b) : 100;
    const lo = Math.min(min, max), hi = Math.max(min, max);
    return { text: `🎲 *Random (${lo}–${hi}):* *${crypto.randomInt(lo, hi + 1)}*` };
  }
  if (cmd === 'lottery') {
    const set = new Set<number>();
    while (set.size < 6) set.add(crypto.randomInt(1, 50));
    return { text: `🎰 *Lottery Picks:* ${Array.from(set).sort((x, y) => x - y).join(' - ')}` };
  }
  if (cmd === 'palette') {
    const cols = Array.from({ length: 5 }, () => `#${crypto.randomBytes(3).toString('hex').toUpperCase()}`);
    return { text: `*🎨 Color Palette:*\n${cols.map((col, i) => `${i + 1}. \`${col}\``).join('\n')}` };
  }
  if (cmd === 'gradientcss') {
    const c1 = `#${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const c2 = `#${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    return { text: `\`\`\`background: linear-gradient(135deg, ${c1}, ${c2});\`\`\`` };
  }
  if (cmd === 'asciibox') {
    const txt = rawArgs || 'XERO-MD';
    const line = '═'.repeat(txt.length + 4);
    return { text: `\`\`\`╔${line}╗\n║  ${txt}  ║\n╚${line}╝\`\`\`` };
  }
  if (cmd === 'drawcard') return { text: `🃏 *Card:* *${pick(['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'])}${pick(['♠️', '♥️', '♦️', '♣️'])}*` };
  if (cmd === 'bingo') return { text: `🎱 *Bingo Call:* *${pick(['B', 'I', 'N', 'G', 'O'])}-${crypto.randomInt(1, 76)}*` };
  if (cmd === 'randdate') return { text: `📅 *Random Date:* ${crypto.randomInt(2000, 2030)}-${String(crypto.randomInt(1, 13)).padStart(2, '0')}-${String(crypto.randomInt(1, 29)).padStart(2, '0')}` };
  if (cmd === 'randtime') return { text: `🕒 *Random Time:* ${String(crypto.randomInt(0, 24)).padStart(2, '0')}:${String(crypto.randomInt(0, 60)).padStart(2, '0')}` };
  if (cmd === 'randcountry') return { text: `🌍 *Country:* ${pick(['Tanzania', 'Kenya', 'Uganda', 'Japan', 'Brazil', 'Canada', 'Germany', 'Egypt', 'Morocco', 'Australia', 'Norway', 'UAE'])}` };
  if (cmd === 'randcity') return { text: `🏙️ *City:* ${pick(['Dar es Salaam', 'Nairobi', 'Zanzibar', 'Tokyo', 'London', 'Dubai', 'Paris', 'Cape Town', 'Toronto', 'Singapore'])}` };
  if (cmd === 'randanimal') return { text: `🐾 *Animal:* ${pick(['Lion', 'Cheetah', 'Elephant', 'Eagle', 'Dolphin', 'Wolf', 'Tiger', 'Falcon', 'Panda', 'Giraffe'])}` };
  if (cmd === 'randemoji') return { text: Array.from({ length: 6 }, () => pick(['🔥', '⚡', '🚀', '✨', '😎', '💎', '👑', '🎯', '🌟', '🎉', '❤️', '🦁'])).join(' ') };
  if (cmd === 'randcolor') return { text: `🎨 *Color:* \`#${crypto.randomBytes(3).toString('hex').toUpperCase()}\`` };
  if (cmd === 'affirmation') return { text: `✨ ${pick(['I am capable of achieving great things today.', 'My focus and consistency create my success.', 'Every small step forward counts.', 'I attract positive energy and opportunities.'])}` };
  if (cmd === 'motivation') return { text: `🔥 ${pick(['Discipline beats motivation every single day.', 'Start where you are. Use what you have. Do what you can.', 'Hard work silently builds loud results.', 'Your future self is watching your habits right now.'])}` };
  if (cmd === 'pickup2') return { text: `😏 ${pick(['Do you believe in love at first text, or should I send another?', 'If charm was a currency, you’d be a billionaire.', 'Are you a charger? Because my day powers up around you.'])}` };
  if (cmd === 'excuse') return { text: `😅 ${pick(['My phone froze right when I pressed send!', 'Network dropped right in the middle of my sentence.', 'I was literally about to text you when you texted me.', 'Battery hit 1% right before I could finish typing.'])}` };
  if (cmd === 'compliment2') return { text: `🌟 ${pick(['Your mindset is seriously inspiring.', 'You make hard things look effortless.', 'People genuinely enjoy having you around.', 'You have great taste and sharp judgment.'])}` };
  if (cmd === 'dare2') return { text: `🔥 *Dare:* ${pick(['Drop your funniest voice note in the chat.', 'Send a compliment to the last person who texted you.', 'Change your bio to "Team XERO-MD" for 1 hour.', 'Share your most recent wallpaper screenshot.'])}` };
  if (cmd === 'truth2') return { text: `👀 *Truth:* ${pick(['What app do you spend the most hours on?', 'What is your biggest hidden talent?', 'Who makes you laugh the hardest?', 'What goal are you secretly working on?'])}` };
  if (cmd === 'topic') return { text: `💬 *Topic:* ${pick(['If you won $1M tomorrow, what is the first thing you’d build?', 'What skill should everyone learn before age 25?', 'Best movie or series you watched this year?', 'City life or peaceful village life?'])}` };
  if (cmd === 'icebreaker') return { text: `🧊 *Icebreaker:* ${pick(['Two truths and one lie — go!', 'What song is stuck in your head right now?', 'Tea, coffee, or juice?', 'Morning person or night owl?'])}` };
  if (cmd === 'storyprompt') return { text: `📖 *Prompt:* ${pick(['You wake up in Dar es Salaam 50 years in the future.', 'An old phone receives one text from tomorrow.', 'A stranger hands you a key that opens any locked door once.'])}` };
  if (cmd === 'pollq') return { text: `📊 *Poll Idea:* ${pick(['Android vs iPhone?', 'Weekend: Chill at home or Go out?', 'Ugali vs Pilau?', 'Football vs Basketball?'])}` };
  if (cmd === 'macgen') return { text: `🖧 *MAC:* \`${Array.from({ length: 6 }, () => crypto.randomBytes(1).toString('hex').toUpperCase()).join(':')}\`` };
  if (cmd === 'ipv4gen') return { text: `🌐 *IPv4:* \`${crypto.randomInt(10, 224)}.${crypto.randomInt(0, 256)}.${crypto.randomInt(0, 256)}.${crypto.randomInt(1, 255)}\`` };
  if (cmd === 'hexgen') return { text: `\`${crypto.randomBytes(Math.min(32, Math.max(4, parseInt(args[0] || '8', 10) || 8))).toString('hex')}\`` };
  if (cmd === 'passphrase') {
    const words = ['solar', 'tiger', 'river', 'orbit', 'flame', 'cloud', 'stone', 'spark', 'cedar', 'crown', 'nova', 'delta'];
    return { text: `🔐 *Passphrase:* \`${Array.from({ length: 4 }, () => pick(words)).join('-')}-${crypto.randomInt(10, 99)}\`` };
  }
  if (cmd === 'codename') return { text: `🕵️ *Codename:* *${pick(['OPERATION', 'PROJECT', 'ALPHA', 'VECTOR', 'CIPHER'])} ${pick(['FALCON', 'VIPER', 'ORION', 'PHOENIX', 'TITAN'])}*` };

  // -------------------- FINANCE (35) --------------------
  if (cmd === 'loan' || cmd === 'emi') {
    if (!Number.isFinite(a) || !Number.isFinite(b) || !Number.isFinite(c) || c <= 0) return { text: `Usage: *${p}${cmd} <principal> <annual_rate%> <months>*` };
    const r = b / 100 / 12;
    const emi = r === 0 ? a / c : (a * r * Math.pow(1 + r, c)) / (Math.pow(1 + r, c) - 1);
    const total = emi * c;
    return { text: `*🏦 Loan / EMI Summary*\n• Monthly: *${emi.toFixed(2)}*\n• Total Interest: *${(total - a).toFixed(2)}*\n• Total Paid: *${total.toFixed(2)}*` };
  }
  if (cmd === 'compound') {
    if (!Number.isFinite(a) || !Number.isFinite(b) || !Number.isFinite(c)) return { text: `Usage: *${p}compound <principal> <rate%> <years>*` };
    const total = a * Math.pow(1 + b / 100, c);
    return { text: `*📈 Compound Interest*\n• Final Value: *${total.toFixed(2)}*\n• Profit: *${(total - a).toFixed(2)}*` };
  }
  if (cmd === 'simpleint') {
    if (!Number.isFinite(a) || !Number.isFinite(b) || !Number.isFinite(c)) return { text: `Usage: *${p}simpleint <principal> <rate%> <years>*` };
    const int = (a * b * c) / 100;
    return { text: `*Simple Interest:* *${int.toFixed(2)}*\n• Total: *${(a + int).toFixed(2)}*` };
  }
  if (cmd === 'roi') return Number.isFinite(a) && Number.isFinite(b) && a !== 0 ? { text: `*ROI:* *${(((b - a) / a) * 100).toFixed(2)}%* (Net: ${(b - a).toFixed(2)})` } : { text: `Usage: *${p}roi <cost> <revenue>*` };
  if (cmd === 'vat' || cmd === 'tax') {
    const rate = Number.isFinite(b) ? b : 18;
    return Number.isFinite(a) ? { text: `*${cmd.toUpperCase()} (${rate}%)*\n• Tax: *${((a * rate) / 100).toFixed(2)}*\n• Total: *${(a + (a * rate) / 100).toFixed(2)}*` } : { text: `Usage: *${p}${cmd} <amount> [rate%]*` };
  }
  if (cmd === 'margin') return Number.isFinite(a) && Number.isFinite(b) && b !== 0 ? { text: `*Gross Margin:* *${(((b - a) / b) * 100).toFixed(2)}%*` } : { text: `Usage: *${p}margin <cost> <price>*` };
  if (cmd === 'markup') return Number.isFinite(a) && Number.isFinite(b) && a !== 0 ? { text: `*Markup:* *${(((b - a) / a) * 100).toFixed(2)}%*` } : { text: `Usage: *${p}markup <cost> <price>*` };
  if (cmd === 'profit') return Number.isFinite(a) && Number.isFinite(b) ? { text: `${b >= a ? '📈 *Profit:*' : '📉 *Loss:*'} *${(b - a).toFixed(2)}*` } : { text: `Usage: *${p}profit <cost> <revenue>*` };
  if (cmd === 'breakeven') return Number.isFinite(a) && Number.isFinite(b) && Number.isFinite(c) && b > c ? { text: `*Break-even Units:* *${Math.ceil(a / (b - c))} units*` } : { text: `Usage: *${p}breakeven <fixed_cost> <price> <unit_cost>*` };
  if (cmd === 'discount') return Number.isFinite(a) && Number.isFinite(b) ? { text: `*Save:* *${((a * b) / 100).toFixed(2)}*\n*Final Price:* *${(a - (a * b) / 100).toFixed(2)}*` } : { text: `Usage: *${p}discount <price> <percent>*` };
  if (cmd === 'salaryhr') return Number.isFinite(a) ? { text: `*Hourly Salary:* ${(a / 2080).toFixed(2)}/hr _(from ${a}/yr)_` } : { text: `Usage: *${p}salaryhr <annual_salary>*` };
  if (cmd === 'salaryday') return Number.isFinite(a) ? { text: `*Daily Salary:* ${(a / 260).toFixed(2)}/day` } : { text: `Usage: *${p}salaryday <annual_salary>*` };
  if (cmd === 'salarywk') return Number.isFinite(a) ? { text: `*Weekly Salary:* ${(a / 52).toFixed(2)}/wk` } : { text: `Usage: *${p}salarywk <annual_salary>*` };
  if (cmd === 'salarymo') return Number.isFinite(a) ? { text: `*Monthly Salary:* ${(a / 12).toFixed(2)}/mo` } : { text: `Usage: *${p}salarymo <annual_salary>*` };
  if (cmd === 'salaryyr') return Number.isFinite(a) ? { text: `*Annual Salary:* ${(a * 12).toFixed(2)}/yr _(from ${a}/mo)_` } : { text: `Usage: *${p}salaryyr <monthly_salary>*` };
  if (cmd === 'savings') return Number.isFinite(a) && Number.isFinite(b) && b > 0 ? { text: `🎯 At *${b}/month*, you reach *${a}* in *${Math.ceil(a / b)} months* (${(a / b / 12).toFixed(1)} yrs).` } : { text: `Usage: *${p}savings <goal> <monthly_save>*` };
  if (cmd === 'inflation') return Number.isFinite(a) && Number.isFinite(b) && Number.isFinite(c) ? { text: `*Future Equivalent:* *${(a * Math.pow(1 + b / 100, c)).toFixed(2)}*` } : { text: `Usage: *${p}inflation <amount> <rate%> <years>*` };
  if (cmd === 'deprec') return Number.isFinite(a) && Number.isFinite(b) && Number.isFinite(c) ? { text: `*Book Value (yr ${c}):* *${(a * Math.pow(1 - b / 100, c)).toFixed(2)}*` } : { text: `Usage: *${p}deprec <cost> <rate%> <years>*` };
  if (cmd === 'splitbill') return Number.isFinite(a) && Number.isFinite(b) && b > 0 ? { text: `🧾 *${a} ÷ ${b} = ${(a / b).toFixed(2)} each*` } : { text: `Usage: *${p}splitbill <total> <people>*` };
  if (cmd === 'budget') return Number.isFinite(a) ? { text: `*50/30/20 Budget (${a})*\n• Needs (50%): *${(a * 0.5).toFixed(0)}*\n• Wants (30%): *${(a * 0.3).toFixed(0)}*\n• Savings (20%): *${(a * 0.2).toFixed(0)}*` } : { text: `Usage: *${p}budget <monthly_income>*` };
  if (cmd === 'networth') return Number.isFinite(a) && Number.isFinite(b) ? { text: `*Net Worth:* *${(a - b).toFixed(2)}*` } : { text: `Usage: *${p}networth <assets> <debts>*` };
  if (cmd === 'debtpay') return Number.isFinite(a) && Number.isFinite(b) && b > 0 ? { text: `Debt of *${a}* paid at *${b}/mo* ≈ *${Math.ceil(a / b)} months* (0% int).` } : { text: `Usage: *${p}debtpay <debt> <monthly_payment>*` };
  if (cmd === 'rule72') return Number.isFinite(a) && a > 0 ? { text: `Money doubles in ≈ *${(72 / a).toFixed(1)} years* at *${a}%/yr*.` } : { text: `Usage: *${p}rule72 <annual_rate%>*` };
  if (cmd === 'cagr') return Number.isFinite(a) && Number.isFinite(b) && Number.isFinite(c) && a > 0 && c > 0 ? { text: `*CAGR:* *${((Math.pow(b / a, 1 / c) - 1) * 100).toFixed(2)}%/yr*` } : { text: `Usage: *${p}cagr <start> <end> <years>*` };
  if (cmd === 'fv') return Number.isFinite(a) && Number.isFinite(b) && Number.isFinite(c) ? { text: `*Future Value:* *${(a * Math.pow(1 + b / 100, c)).toFixed(2)}*` } : { text: `Usage: *${p}fv <pv> <rate%> <years>*` };
  if (cmd === 'pv') return Number.isFinite(a) && Number.isFinite(b) && Number.isFinite(c) ? { text: `*Present Value:* *${(a / Math.pow(1 + b / 100, c)).toFixed(2)}*` } : { text: `Usage: *${p}pv <fv> <rate%> <years>*` };
  if (cmd === 'invoice') return { text: `*INVOICE*\nClient: ${rawArgs || '[Client Name]'}\nDate: ${new Date().toISOString().slice(0, 10)}\nRef: INV-${crypto.randomInt(1000, 9999)}\nItem: [Service]\nAmount Due: [Amount]\nPayment: +${settings.ownerNumber}` };
  if (cmd === 'receipt') return { text: `*PAYMENT RECEIPT*\nReceived From: ${rawArgs || '[Name]'}\nDate: ${new Date().toISOString().slice(0, 10)}\nReceipt #: RCP-${crypto.randomInt(1000, 9999)}\nStatus: PAID ✓` };
  if (cmd === 'agenda') return { text: `*MEETING AGENDA: ${rawArgs || 'Team Sync'}*\n1. Opening & Goals (5m)\n2. Progress Updates (15m)\n3. Blockers & Decisions (15m)\n4. Action Items & Owners (10m)` };
  if (cmd === 'pitch') return { text: `*Elevator Pitch Template:*\n"We help *[audience]* solve *[problem]* using *${rawArgs || '[product]'}*, so they get *[key result]* without *[pain]*."` };
  if (cmd === 'quotation') return { text: `*QUOTATION*\nFor: ${rawArgs || '[Client]'}\nValid: 14 days\nSubtotal: [Amount]\nVAT (18%): [Tax]\nTotal: [Total]` };
  if (cmd === 'contract') return { text: `*Simple Agreement Outline*\n1. Parties: [Client] & [Provider]\n2. Scope: ${rawArgs || '[Deliverables]'}\n3. Fee & Timeline: [Details]\n4. Termination: 14-day written notice` };
  if (cmd === 'resignation') return { text: `Dear Manager,\n\nPlease accept this as my formal notice of resignation, effective ${rawArgs || '[last working day]'}. Thank you for the opportunity to grow with the team.\n\nSincerely,\n[Your Name]` };

  // -------------------- HEALTH (25) --------------------
  if (cmd === 'bmr') return Number.isFinite(a) && Number.isFinite(b) && Number.isFinite(c) ? { text: `*BMR (Mifflin-St Jeor)*\n• Male: *${Math.round(10 * a + 6.25 * b - 5 * c + 5)} kcal/day*\n• Female: *${Math.round(10 * a + 6.25 * b - 5 * c - 161)} kcal/day*` } : { text: `Usage: *${p}bmr <kg> <cm> <age>*` };
  if (cmd === 'tdee' || cmd === 'calories') return Number.isFinite(a) ? { text: `*Daily Maintenance (from BMR ${a}):*\n• Sedentary: *${Math.round(a * 1.2)}*\n• Light: *${Math.round(a * 1.375)}*\n• Moderate: *${Math.round(a * 1.55)}*\n• Active: *${Math.round(a * 1.725)}*` } : { text: `Usage: *${p}${cmd} <bmr>*` };
  if (cmd === 'water' || cmd === 'hydration') return Number.isFinite(a) ? { text: `💧 *Daily Water Target:* *${(a * 0.035).toFixed(2)} L* (~${Math.round((a * 0.035) / 0.25)} glasses)` } : { text: `Usage: *${p}${cmd} <weight_kg>*` };
  if (cmd === 'idealwt') return Number.isFinite(a) ? { text: `*Healthy Weight Range (${a} cm):* *${(18.5 * Math.pow(a / 100, 2)).toFixed(1)}–${(24.9 * Math.pow(a / 100, 2)).toFixed(1)} kg*` } : { text: `Usage: *${p}idealwt <height_cm>*` };
  if (cmd === 'bodyfat') return Number.isFinite(a) && Number.isFinite(b) && Number.isFinite(c) ? { text: `*Approx Body Fat % (BMI method):* *${(1.2 * (a / Math.pow(b / 100, 2)) + 0.23 * c - 16.2).toFixed(1)}%* _(male est.)_` } : { text: `Usage: *${p}bodyfat <kg> <cm> <age>*` };
  if (cmd === 'whr') return Number.isFinite(a) && Number.isFinite(b) && b > 0 ? { text: `*Waist-to-Hip Ratio:* *${(a / b).toFixed(2)}*` } : { text: `Usage: *${p}whr <waist_cm> <hip_cm>*` };
  if (cmd === 'hrzone') {
    if (!Number.isFinite(a)) return { text: `Usage: *${p}hrzone <age>*` };
    const max = 220 - a;
    return { text: `❤️ *Heart Rate Zones (Max ${max} bpm)*\n• Fat Burn: ${Math.round(max * 0.6)}–${Math.round(max * 0.7)}\n• Cardio: ${Math.round(max * 0.7)}–${Math.round(max * 0.85)}\n• Peak: ${Math.round(max * 0.85)}–${max}` };
  }
  if (cmd === 'pace') return Number.isFinite(a) && Number.isFinite(b) && a > 0 ? { text: `🏃 *Pace:* *${(b / a).toFixed(2)} min/km*` } : { text: `Usage: *${p}pace <km> <minutes>*` };
  if (cmd === 'steps') return Number.isFinite(a) ? { text: `👟 *${a} steps* ≈ *${(a * 0.00076).toFixed(2)} km* | ≈ *${Math.round(a * 0.04)} kcal*` } : { text: `Usage: *${p}steps 8000*` };
  if (cmd === 'protein') return Number.isFinite(a) ? { text: `*Protein Target:* *${Math.round(a * 1.6)}g/day* _(range ${Math.round(a * 1.2)}–${Math.round(a * 2.0)}g)_` } : { text: `Usage: *${p}protein <weight_kg>*` };
  if (cmd === 'carbs') return Number.isFinite(a) ? { text: `*Carbs Target (${a} kcal, 45%):* *${Math.round((a * 0.45) / 4)}g/day*` } : { text: `Usage: *${p}carbs <calories>*` };
  if (cmd === 'fats') return Number.isFinite(a) ? { text: `*Fats Target (${a} kcal, 25%):* *${Math.round((a * 0.25) / 9)}g/day*` } : { text: `Usage: *${p}fats <calories>*` };
  if (cmd === 'macros') return Number.isFinite(a) ? { text: `*Balanced Macros (${a} kcal)*\n• Protein (30%): *${Math.round((a * 0.3) / 4)}g*\n• Carbs (45%): *${Math.round((a * 0.45) / 4)}g*\n• Fats (25%): *${Math.round((a * 0.25) / 9)}g*` } : { text: `Usage: *${p}macros 2000*` };
  if (cmd === 'sleepcalc') return { text: `😴 *Optimal Sleep Cycles (from now):*\n• 4 cycles (6h): ${new Date(Date.now() + 6 * 3600000).toTimeString().slice(0, 5)}\n• 5 cycles (7.5h): ${new Date(Date.now() + 7.5 * 3600000).toTimeString().slice(0, 5)}\n• 6 cycles (9h): ${new Date(Date.now() + 9 * 3600000).toTimeString().slice(0, 5)}` };
  if (cmd === 'due') {
    const d = new Date(args[0] || '');
    if (isNaN(d.getTime())) return { text: `Usage: *${p}due <LMP YYYY-MM-DD>*` };
    return { text: `🤰 *Est. Due Date (Naegele):* *${new Date(d.getTime() + 280 * 86400000).toISOString().slice(0, 10)}*` };
  }
  if (cmd === 'ovulation') {
    const d = new Date(args[0] || '');
    if (isNaN(d.getTime())) return { text: `Usage: *${p}ovulation <LMP YYYY-MM-DD>*` };
    return { text: `📅 *Est. Ovulation:* *${new Date(d.getTime() + 14 * 86400000).toISOString().slice(0, 10)}*` };
  }
  if (cmd === 'bloodcompat') {
    const t = (args[0] || '').toUpperCase();
    const map: Record<string, string> = {
      'O-': 'Can give to: ALL | Can receive: O-', 'O+': 'Give: O+, A+, B+, AB+ | Receive: O+, O-',
      'A-': 'Give: A-, A+, AB-, AB+ | Receive: A-, O-', 'A+': 'Give: A+, AB+ | Receive: A+, A-, O+, O-',
      'B-': 'Give: B-, B+, AB-, AB+ | Receive: B-, O-', 'B+': 'Give: B+, AB+ | Receive: B+, B-, O+, O-',
      'AB-': 'Give: AB-, AB+ | Receive: AB-, A-, B-, O-', 'AB+': 'Give: AB+ | Receive: ALL',
    };
    return map[t] ? { text: `🩸 *Blood Type ${t}:*\n${map[t]}` } : { text: `Usage: *${p}bloodcompat O+*` };
  }
  if (cmd === 'burnrate') return Number.isFinite(a) ? { text: `🔥 Walking 30m at *${a} kg* burns ≈ *${Math.round(3.5 * a * 0.5)} kcal*` } : { text: `Usage: *${p}burnrate <weight_kg>*` };
  if (cmd === 'vo2') return Number.isFinite(a) && Number.isFinite(b) && b > 0 ? { text: `*Est. VO₂ Max:* *${(15.3 * (a / b)).toFixed(1)} mL/kg/min*` } : { text: `Usage: *${p}vo2 <maxHR> <restHR>*` };
  if (cmd === 'onerm') return Number.isFinite(a) && Number.isFinite(b) ? { text: `*Est. 1RM (Epley):* *${(a * (1 + b / 30)).toFixed(1)} kg*` } : { text: `Usage: *${p}onerm <weight> <reps>*` };
  if (cmd === 'deficit') return Number.isFinite(a) ? { text: `*Cut Target (500 kcal deficit):* *${Math.max(1200, a - 500)} kcal/day* (~0.45 kg/wk)` } : { text: `Usage: *${p}deficit <tdee>*` };
  if (cmd === 'surplus') return Number.isFinite(a) ? { text: `*Bulk Target (+300 kcal surplus):* *${a + 300} kcal/day*` } : { text: `Usage: *${p}surplus <tdee>*` };
  if (cmd === 'medremind') return { text: `💊 *Medication Note:* Take *${rawArgs || 'your dose'}* on schedule with water.` };

  // -------------------- EDUCATION & SCIENCE (35) --------------------
  if (cmd === 'element' || cmd === 'periodic') {
    const q = (args[0] || 'au').toLowerCase();
    const el = ELEMENTS[q] || Object.values(ELEMENTS).find((e) => e.name.toLowerCase() === q || String(e.n) === q);
    return el ? { text: `⚛️ *${el.name} (${el.sym})*\n• Atomic #: *${el.n}*\n• Mass: *${el.mass} u*\n• Category: *${el.cat}*` } : { text: `Element not found. Try *${p}${cmd} Au*, *Fe*, *O*, or *6*.` };
  }
  if (cmd === 'planet') return PLANETS[(args[0] || 'mars').toLowerCase()] ? { text: PLANETS[(args[0] || 'mars').toLowerCase()] } : { text: `Usage: *${p}planet <name>* (mercury..neptune)` };
  if (cmd === 'continent') return { text: `*7 Continents:*\n• Asia (4.7B+)\n• Africa (1.4B+)\n• Europe (740M+)\n• North America (600M+)\n• South America (440M+)\n• Oceania (45M+)\n• Antarctica (research)` };
  if (cmd === 'capital') { const k = rawArgs.toLowerCase(); return CAPITALS[k] ? { text: `🏛️ *Capital of ${rawArgs}:* *${CAPITALS[k]}*` } : { text: `Usage: *${p}capital Tanzania*` }; }
  if (cmd === 'curcode') { const k = rawArgs.toLowerCase(); return CURRENCIES[k] ? { text: `💱 *${k.toUpperCase()}:* ${CURRENCIES[k]}` } : { text: `Usage: *${p}curcode TZS*` }; }
  if (cmd === 'dialcode') { const k = rawArgs.toLowerCase(); return DIAL_CODES[k] ? { text: `☎️ *${rawArgs}:* *${DIAL_CODES[k]}*` } : { text: `Usage: *${p}dialcode Tanzania*` }; }
  if (cmd === 'airport') { const k = (args[0] || '').toLowerCase(); return AIRPORTS[k] ? { text: `✈️ *${k.toUpperCase()}:* ${AIRPORTS[k]}` } : { text: `Usage: *${p}airport DAR* (DAR, JRO, ZNZ, NBO, DXB...)` }; }
  if (cmd === 'nato') return rawArgs ? { text: rawArgs.toLowerCase().split('').map((ch) => NATO_MAP[ch] || ch).join(' · ') } : { text: `Usage: *${p}nato XERO*` };
  if (cmd === 'roman') return Number.isFinite(a) ? { text: `*Roman (${Math.floor(a)}):* *${toRoman(a)}*` } : { text: `Usage: *${p}roman 2026*` };
  if (cmd === 'unroman') return args[0] ? { text: `*Decimal (${args[0].toUpperCase()}):* *${fromRoman(args[0])}*` } : { text: `Usage: *${p}unroman MMXXVI*` };
  if (cmd === 'braille') return rawArgs ? { text: rawArgs.toLowerCase().split('').map((ch) => BRAILLE_MAP[ch] ?? ch).join('') } : { text: `Usage: *${p}braille hello*` };
  if (cmd === 'zodiac') {
    const m = Math.floor(a || 0), d = Math.floor(b || 0);
    if (m < 1 || m > 12 || d < 1 || d > 31) return { text: `Usage: *${p}zodiac <month> <day>*` };
    const signs = ['Capricorn', 'Aquarius', 'Pisces', 'Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo', 'Libra', 'Scorpio', 'Sagittarius', 'Capricorn'];
    const cuts = [20, 19, 21, 20, 21, 21, 23, 23, 23, 23, 22, 22];
    return { text: `♈ *Zodiac:* *${d < cuts[m - 1] ? signs[m - 1] : signs[m]}*` };
  }
  if (cmd === 'czodiac') {
    const y = Math.floor(a || new Date().getFullYear());
    const animals = ['Rat', 'Ox', 'Tiger', 'Rabbit', 'Dragon', 'Snake', 'Horse', 'Goat', 'Monkey', 'Rooster', 'Dog', 'Pig'];
    return { text: `🐉 *${y}:* *${animals[((y - 4) % 12 + 12) % 12]}*` };
  }
  if (cmd === 'morse2') return rawArgs ? { text: rawArgs.toLowerCase().split('').map((ch) => ch === ' ' ? '/' : (MORSE_MAP[ch] || '')).filter(Boolean).join(' ') } : { text: `Usage: *${p}morse2 SOS*` };
  if (cmd === 'binary2') return rawArgs ? { text: rawArgs.split('').map((ch) => ch.charCodeAt(0).toString(2).padStart(8, '0')).join(' ') } : { text: `Usage: *${p}binary2 Hi*` };
  if (cmd === 'ohms') return Number.isFinite(a) && Number.isFinite(b) ? { text: `*Voltage (V = I × R):* *${(a * b).toFixed(3)} V*\n*Power (P = I²R):* *${(a * a * b).toFixed(3)} W*` } : { text: `Usage: *${p}ohms <current_A> <resistance_Ω>*` };
  if (cmd === 'kinetic') return Number.isFinite(a) && Number.isFinite(b) ? { text: `*KE = ½mv²:* *${(0.5 * a * b * b).toFixed(2)} J*` } : { text: `Usage: *${p}kinetic <mass_kg> <velocity_ms>*` };
  if (cmd === 'potential') return Number.isFinite(a) && Number.isFinite(b) ? { text: `*PE = mgh:* *${(a * 9.81 * b).toFixed(2)} J*` } : { text: `Usage: *${p}potential <mass_kg> <height_m>*` };
  if (cmd === 'force') return Number.isFinite(a) && Number.isFinite(b) ? { text: `*F = ma:* *${(a * b).toFixed(2)} N*` } : { text: `Usage: *${p}force <mass_kg> <accel_ms2>*` };
  if (cmd === 'pressure') return Number.isFinite(a) && Number.isFinite(b) && b > 0 ? { text: `*P = F/A:* *${(a / b).toFixed(2)} Pa*` } : { text: `Usage: *${p}pressure <force_N> <area_m2>*` };
  if (cmd === 'density') return Number.isFinite(a) && Number.isFinite(b) && b > 0 ? { text: `*ρ = m/V:* *${(a / b).toFixed(3)} kg/m³*` } : { text: `Usage: *${p}density <mass_kg> <vol_m3>*` };
  if (cmd === 'velocity') return Number.isFinite(a) && Number.isFinite(b) && b > 0 ? { text: `*v = d/t:* *${(a / b).toFixed(2)} m/s*` } : { text: `Usage: *${p}velocity <dist_m> <time_s>*` };
  if (cmd === 'accel') return Number.isFinite(a) && Number.isFinite(b) && Number.isFinite(c) && c > 0 ? { text: `*a = (v-u)/t:* *${((b - a) / c).toFixed(2)} m/s²*` } : { text: `Usage: *${p}accel <u_ms> <v_ms> <t_s>*` };
  if (cmd === 'wavelength') return Number.isFinite(a) && a > 0 ? { text: `*λ = c/f:* *${(299792458 / a).toExponential(3)} m*` } : { text: `Usage: *${p}wavelength <freq_Hz>*` };
  if (cmd === 'ph') return Number.isFinite(a) && a > 0 ? { text: `*pH = -log[H⁺]:* *${(-Math.log10(a)).toFixed(2)}*` } : { text: `Usage: *${p}ph 0.001*` };
  if (cmd === 'molarity') return Number.isFinite(a) && Number.isFinite(b) && b > 0 ? { text: `*M = n/V:* *${(a / b).toFixed(3)} mol/L*` } : { text: `Usage: *${p}molarity <moles> <liters>*` };
  if (cmd === 'gravity') return Number.isFinite(a) && Number.isFinite(b) && Number.isFinite(c) && c > 0 ? { text: `*F = Gm₁m₂/r²:* *${((6.674e-11 * a * b) / (c * c)).toExponential(3)} N*` } : { text: `Usage: *${p}gravity <m1> <m2> <r>*` };
  if (cmd === 'coulomb') return Number.isFinite(a) && Number.isFinite(b) && Number.isFinite(c) && c > 0 ? { text: `*F = kq₁q₂/r²:* *${((8.988e9 * a * b) / (c * c)).toExponential(3)} N*` } : { text: `Usage: *${p}coulomb <q1> <q2> <r>*` };
  if (cmd === 'snell') return Number.isFinite(a) && Number.isFinite(b) && Number.isFinite(c) && c > 0 ? { text: `*θ₂:* *${((Math.asin(Math.min(1, (a / c) * Math.sin((b * Math.PI) / 180))) * 180) / Math.PI).toFixed(2)}°*` } : { text: `Usage: *${p}snell <n1> <angle1_deg> <n2>*` };
  if (cmd === 'gpa' || cmd === 'cgpa') return nums.length ? { text: `*${cmd.toUpperCase()}:* *${(nums.reduce((s, v) => s + v, 0) / nums.length).toFixed(2)}*` } : { text: `Usage: *${p}${cmd} 3.5 4.0 3.2 3.8*` };
  if (cmd === 'grade') {
    if (!Number.isFinite(a)) return { text: `Usage: *${p}grade 84*` };
    const g = a >= 80 ? 'A (Distinction)' : a >= 70 ? 'B+ (Very Good)' : a >= 60 ? 'B (Good)' : a >= 50 ? 'C (Pass)' : a >= 40 ? 'D (Weak Pass)' : 'F (Fail)';
    return { text: `*Score ${a}%:* *${g}*` };
  }
  if (cmd === 'flashcard') return { text: `🧠 *Quick Study Tip:* Read for 25 min, recall from memory for 5 min (Pomodoro + Active Recall).` };
  if (cmd === 'study') return { text: `📚 *Pomodoro Timer Plan:*\n1. 25 min focus\n2. 5 min break\n3. Repeat 4× → 20 min long break\nTopic: *${rawArgs || 'Your Subject'}*` };

  // -------------------- TANZANIA & EAST AFRICA (30) --------------------
  if (cmd === 'mkoa') {
    const key = rawArgs.toLowerCase().trim();
    return TZ_REGIONS[key] ? { text: `🇹🇿 *${rawArgs.toUpperCase()}*\n${TZ_REGIONS[key]}` } : { text: `Usage: *${p}mkoa Arusha* (or *${p}mikoa* for list)` };
  }
  if (cmd === 'mikoa') return { text: `🇹🇿 *Mikoa ya Tanzania (Sample):*\n${Object.keys(TZ_REGIONS).map((k) => `• ${k.replace(/\b\w/g, (m) => m.toUpperCase())}`).join('\n')}` };
  if (cmd === 'carrier') {
    if (!rawArgs) return { text: `Usage: *${p}carrier 255712345678*` };
    const info = lookupPhoneMeta(rawArgs);
    return { text: `${info.flag} *${info.formatted}*\n• Country: *${info.country}*\n• Carrier: *${info.carrier}*\n• Type: *${info.lineType}*` };
  }
  if (cmd === 'tzcode') return { text: `🇹🇿 *Tanzania Dialing Code:* *+255*\n• Timezone: Africa/Dar_es_Salaam (UTC+3)\n• ISO: TZ / TZA\n• Currency: TZS` };
  if (cmd === 'tzemergency') return { text: `🚨 *Tanzania Emergency Numbers:*\n• Police: *112* / *111*\n• Fire & Rescue: *114*\n• Ambulance / Emergency: *112*\n• Child Helpline: *116*\n• Traffic Police: *0734 800 000*` };
  if (cmd === 'tzholidays') return { text: `🇹🇿 *Tanzania Public Holidays:*\n• Jan 1 — New Year\n• Jan 12 — Zanzibar Revolution Day\n• Apr 7 — Karume Day\n• Apr 26 — Union Day\n• May 1 — Labour Day\n• Jul 7 — Saba Saba\n• Aug 8 — Nane Nane\n• Oct 14 — Nyerere Day\n• Dec 9 — Independence Day\n• Dec 25 — Christmas\n• Eid al-Fitr / Eid al-Adha / Maulid (lunar)` };
  if (cmd === 'methali') return { text: `📜 *Methali:*\n${pick(METHALI)}` };
  if (cmd === 'nahau') return { text: `✍️ *Nahau:*\n${pick(NAHAU)}` };
  if (cmd === 'misemo') return { text: `💡 *Msemo:*\n${pick(MISEMO)}` };
  if (cmd === 'salama') return { text: `👋 *Salamu za Kiswahili:*\n• Habari yako? — Mzuri sana\n• Mambo vipi? — Poa / Safi\n• Shikamoo — Marahaba\n• Hujambo? — Sijambo\n• Hamjambo? — Hatujambo` };
  if (cmd === 'swanum') return { text: `*Namba za Kiswahili (1–10):*\n1 Moja · 2 Mbili · 3 Tatu · 4 Nne · 5 Tano\n6 Sita · 7 Saba · 8 Nane · 9 Tisa · 10 Kumi\n100 Mia · 1,000 Elfu · 1,000,000 Milioni` };
  if (cmd === 'swadays') return { text: `*Siku za Wiki:*\n• Jumamosi (Sat)\n• Jumapili (Sun)\n• Jumatatu (Mon)\n• Jumanne (Tue)\n• Jumatano (Wed)\n• Alhamisi (Thu)\n• Ijumaa (Fri)` };
  if (cmd === 'swamonths') return { text: `*Miezi ya Mwaka:*\nJanuari · Februari · Machi · Aprili · Mei · Juni\nJulai · Agosti · Septemba · Oktoba · Novemba · Desemba` };
  if (cmd === 'eacapitals') return { text: `🌍 *East Africa Capitals:*\n• 🇹🇿 Tanzania: Dodoma (Commercial: Dar)\n• 🇰🇪 Kenya: Nairobi\n• 🇺🇬 Uganda: Kampala\n• 🇷🇼 Rwanda: Kigali\n• 🇧🇮 Burundi: Gitega\n• 🇸🇸 South Sudan: Juba\n• 🇨🇩 DRC: Kinshasa` };
  if (cmd === 'eacurrency') return { text: `💱 *East Africa Currencies:*\n• TZ: TZS · KE: KES · UG: UGX · RW: RWF · BI: BIF · DRC: CDF` };
  if (cmd === 'payetz') {
    if (!Number.isFinite(a)) return { text: `Usage: *${p}payetz <monthly_gross_TZS>*` };
    let tax = 0;
    if (a > 1000000) tax = (a - 1000000) * 0.30 + 250000 * 0.25 + 240000 * 0.20 + 240000 * 0.08;
    else if (a > 760000) tax = (a - 760000) * 0.25 + 240000 * 0.20 + 240000 * 0.08;
    else if (a > 520000) tax = (a - 520000) * 0.20 + 240000 * 0.08;
    else if (a > 270000) tax = (a - 270000) * 0.08;
    return { text: `🇹🇿 *Est. PAYE TZ (Gross ${a.toLocaleString()} TZS):*\n• Tax: *${Math.round(tax).toLocaleString()} TZS*\n• After PAYE: *${Math.round(a - tax).toLocaleString()} TZS*` };
  }
  if (cmd === 'nssf') return Number.isFinite(a) ? { text: `🇹🇿 *NSSF Estimate (Gross ${a.toLocaleString()} TZS):*\n• Employee (10%): *${Math.round(a * 0.1).toLocaleString()} TZS*\n• Employer (10%): *${Math.round(a * 0.1).toLocaleString()} TZS*` } : { text: `Usage: *${p}nssf <monthly_gross_TZS>*` };
  if (cmd === 'vatz') return Number.isFinite(a) ? { text: `🇹🇿 *Tanzania VAT (18%):*\n• VAT: *${Math.round(a * 0.18).toLocaleString()} TZS*\n• Total: *${Math.round(a * 1.18).toLocaleString()} TZS*` } : { text: `Usage: *${p}vatz <amount_TZS>*` };
  if (cmd === 'ussdtz') return { text: `📱 *Tanzania Quick USSD:*\n• M-Pesa: *\\*150\\*00#* (Vodacom)\n• Mixx by Yas: *\\*150\\*01#* (Tigo)\n• Airtel Money: *\\*150\\*60#*\n• HaloPesa: *\\*150\\*88#*\n• T-Pesa: *\\*150\\*71#*` };
  if (cmd === 'mpesafee' || cmd === 'tigofee' || cmd === 'airtelfee' || cmd === 'halopesa') return { text: `💸 *Mobile Money Info (${cmd.toUpperCase()}):*\nCheck live tariff sheet directly on USSD:\n• Vodacom M-Pesa: *\\*150\\*00#*\n• Mixx by Yas: *\\*150\\*01#*\n• Airtel Money: *\\*150\\*60#*\n• HaloPesa: *\\*150\\*88#*` };
  if (cmd === 'simba') return { text: `🔴⚪ *Simba SC* — Wekundu wa Msimbazi (Dar es Salaam, TZ). Home: Benjamin Mkapa Stadium.` };
  if (cmd === 'yanga') return { text: `🟡🟢 *Young Africans SC (Yanga)* — Wananchi (Dar es Salaam, TZ). Home: Benjamin Mkapa Stadium.` };
  if (cmd === 'tanzania') return { text: `🇹🇿 *Tanzania*\n• Capital: Dodoma · Largest City: Dar es Salaam\n• Dial: +255 · Currency: TZS · Pop: ~67M\n• Highlights: Serengeti, Kilimanjaro, Zanzibar` };
  if (cmd === 'kenya') return { text: `🇰🇪 *Kenya*\n• Capital: Nairobi · Dial: +254 · Currency: KES · Pop: ~55M` };
  if (cmd === 'uganda') return { text: `🇺🇬 *Uganda*\n• Capital: Kampala · Dial: +256 · Currency: UGX · Pop: ~48M` };
  if (cmd === 'rwanda') return { text: `🇷🇼 *Rwanda*\n• Capital: Kigali · Dial: +250 · Currency: RWF · Pop: ~14M` };
  if (cmd === 'burundi') return { text: `🇧🇮 *Burundi*\n• Capital: Gitega · Dial: +257 · Currency: BIF · Pop: ~13M` };

  // -------------------- ISLAMIC (24) --------------------
  if (cmd === 'asma') return { text: `🌙 *Asma ul Husna:*\n*${pick(ASMA_99)}*` };
  if (cmd === 'asma99') return { text: `🌙 *Names of Allah (1–30):*\n${ASMA_99.join('\n')}` };
  if (cmd === 'dua' || cmd === 'morningdua' || cmd === 'eveningdua') return { text: `🤲 *Dua:*\n_Rabbana atina fid-dunya hasanatan wa fil-akhirati hasanatan wa qina 'adhaban-nar._\n(Our Lord, grant us good in this world and good in the Hereafter, and protect us from the punishment of the Fire.)` };
  if (cmd === 'dhikr' || cmd === 'tasbih') return { text: `📿 *Daily Dhikr:*\n• SubhanAllah ×33\n• Alhamdulillah ×33\n• Allahu Akbar ×34` };
  if (cmd === 'hijri') {
    try {
      return { text: `🌙 *Hijri Date:* *${new Intl.DateTimeFormat('en-TN-u-ca-islamic', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date())}*` };
    } catch { return { text: `🌙 Could not format Hijri calendar on this host.` }; }
  }
  if (cmd === 'hadith') return { text: `📖 *Hadith:*\n${pick(HADITH_LIST)}` };
  if (cmd === 'ayah') return { text: `📗 *Quran Ayah:*\n${pick(AYAH_LIST)}` };
  if (cmd === 'zakat') return Number.isFinite(a) ? { text: `🌙 *Zakat (2.5% of ${a.toLocaleString()}):*\n*${(a * 0.025).toLocaleString()}*` } : { text: `Usage: *${p}zakat <total_eligible_wealth>*` };
  if (cmd === 'ramadan') return { text: `🌙 *Ramadan:* 9th month of the Islamic lunar calendar — fasting from Fajr to Maghrib. Check local moon sighting for exact start date.` };
  if (cmd === 'jumuah') return { text: `🕌 *Jumu'ah Mubarak!* Send salawat upon the Prophet ﷺ, read Surah Al-Kahf, and make sincere dua.` };
  if (cmd === 'surahlist') return { text: `📖 *Notable Surahs:*\n1. Al-Fatiha · 2. Al-Baqarah · 18. Al-Kahf · 36. Ya-Sin · 55. Ar-Rahman · 67. Al-Mulk · 112. Al-Ikhlas · 113. Al-Falaq · 114. An-Nas` };
  if (cmd === 'qibla') return { text: `🧭 *Qibla Direction (from East Africa):*\nFrom Dar es Salaam / Nairobi: roughly *North-Northwest (~0° to 6° N)* toward Makkah (21.4225°N, 39.8262°E).` };
  if (cmd === 'wudu') return { text: `💧 *Steps of Wudu:*\n1. Intention & Bismillah\n2. Wash hands (3×)\n3. Rinse mouth (3×) & nose (3×)\n4. Wash face (3×)\n5. Wash arms to elbows (3×)\n6. Wipe head & ears\n7. Wash feet to ankles (3×)` };
  if (cmd === 'salah') return { text: `🕌 *5 Daily Prayers:*\n• Fajr (2 rak'ah)\n• Dhuhr (4 rak'ah)\n• Asr (4 rak'ah)\n• Maghrib (3 rak'ah)\n• Isha (4 rak'ah)\n_Use *${p}praytime Dar es Salaam* for live times._` };
  if (cmd === 'pillars') return { text: `🌙 *5 Pillars of Islam:*\n1. Shahada (Faith)\n2. Salah (Prayer)\n3. Zakat (Charity)\n4. Sawm (Fasting)\n5. Hajj (Pilgrimage)` };
  if (cmd === 'iman') return { text: `✨ *6 Articles of Iman:*\n1. Allah · 2. Angels · 3. Revealed Books · 4. Prophets · 5. Day of Judgment · 6. Divine Decree (Qadr)` };
  if (cmd === 'prophets') return { text: `📜 *Ulul 'Azm (Resolute Prophets):*\nNuh, Ibrahim, Musa, Isa, and Muhammad (peace be upon them all).` };
  if (cmd === 'months_hi') return { text: `🌙 *Islamic Months:*\n1. Muharram · 2. Safar · 3. Rabi' I · 4. Rabi' II · 5. Jumada I · 6. Jumada II · 7. Rajab · 8. Sha'ban · 9. Ramadan · 10. Shawwal · 11. Dhu al-Qi'dah · 12. Dhu al-Hijjah` };
  if (cmd === 'sadaqah') return { text: `🤲 *Sadaqah:* Charity never decreases wealth — even a kind word or a smile is charity.` };
  if (cmd === 'istighfar') return { text: `📿 *Astaghfirullah al-Azim wa atubu ilayh* — I seek forgiveness from Allah the Almighty and turn to Him in repentance.` };
  if (cmd === 'salawat') return { text: `💚 *Allahumma salli 'ala Muhammad wa 'ala ali Muhammad.*` };

  // -------------------- SIMULATOR FALLBACK FOR .phone / .thm --------------------
  if (cmd === 'phone') {
    if (!rawArgs) return { text: `Usage: *${p}phone 255712345678* (or reply to someone in WhatsApp)` };
    const info = lookupPhoneMeta(rawArgs);
    return {
      text: [
        `*╭┈〔 📱 PHONE INFO 〕┈⊷*`,
        `*├✦ Number:* ${info.formatted}`,
        `*├✦ Country:* ${info.flag} ${info.country}`,
        `*├✦ Carrier (Est.):* ${info.carrier}`,
        `*├✦ Line Type:* ${info.lineType}`,
        `*├✦ Timezone:* ${info.timezone}`,
        `*├✦ Device Model:* _Hidden by WhatsApp privacy_`,
        `*╰───────────────────⊷*`,
        `_Run inside WhatsApp for live registration, bio & Business Profile._`,
      ].join('\n'),
    };
  }
  if (cmd === 'thm') {
    return { text: `Reply to any image inside WhatsApp with *${p}thm* to set it as the bot theme (or *${p}thm reset* to restore default).` };
  }

  return null;
}

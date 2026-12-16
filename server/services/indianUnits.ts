/**
 * Indian Kirana unit normalization, unit conversion, canonical multilingual item
 * synonyms (Marathi / Hindi / English), deterministic spoken number parsing,
 * Indian currency formatting, and number-preserving translation guards.
 */

const DEVANAGARI_DIGITS: Record<string, string> = {
  '०': '0',
  '१': '1',
  '२': '2',
  '३': '3',
  '४': '4',
  '५': '5',
  '६': '6',
  '७': '7',
  '८': '8',
  '९': '9',
};

export function normalizeDevanagariDigits(input: string): string {
  return input.replace(/[०-९]/g, (ch) => DEVANAGARI_DIGITS[ch] ?? ch);
}

const CURRENCY_SYMBOLS: Record<string, string> = {
  INR: '₹',
  USD: '$',
  AED: 'AED ',
  GBP: '£',
};

/**
 * Formats numbers in Indian numbering style (e.g. ₹1,25,000).
 * Always keeps international digits unchanged.
 */
export function formatIndianCurrencyServer(amount: number, currency: string = 'INR'): string {
  const symbol = CURRENCY_SYMBOLS[currency] ?? '₹';
  const safe = Number.isFinite(amount) ? amount : 0;
  const sign = safe < 0 ? '-' : '';
  const abs = Math.abs(safe);
  const hasDecimals = Math.round(abs * 100) % 100 !== 0;
  return `${sign}${symbol}${abs.toLocaleString('en-IN', {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  })}`;
}

export function formatIndianNumberServer(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  const hasDecimals = Math.round(Math.abs(safe) * 100) % 100 !== 0;
  return safe.toLocaleString('en-IN', {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  });
}

const UNIT_ALIASES: Record<string, string> = {
  kg: 'kg',
  kgs: 'kg',
  kilo: 'kg',
  kilos: 'kg',
  kilogram: 'kg',
  kilograms: 'kg',
  किलो: 'kg',
  किलोग्रॅम: 'kg',
  किलोग्राम: 'kg',
  g: 'g',
  gm: 'g',
  gms: 'g',
  gram: 'g',
  grams: 'g',
  ग्रॅम: 'g',
  ग्राम: 'g',
  l: 'L',
  ltr: 'L',
  ltrs: 'L',
  liter: 'L',
  liters: 'L',
  litre: 'L',
  litres: 'L',
  लिटर: 'L',
  लीटर: 'L',
  ml: 'ml',
  मिली: 'ml',
  dozen: 'dozen',
  dozens: 'dozen',
  dz: 'dozen',
  डझन: 'dozen',
  दर्जन: 'dozen',
  packet: 'packet',
  packets: 'packet',
  pkt: 'packet',
  pkts: 'packet',
  pack: 'packet',
  packs: 'packet',
  पॅकेट: 'packet',
  पैकेट: 'packet',
  पुडा: 'packet',
  पुडे: 'packet',
  pcs: 'pcs',
  pc: 'pcs',
  piece: 'pcs',
  pieces: 'pcs',
  नग: 'pcs',
  पीस: 'pcs',
  bottle: 'bottle',
  bottles: 'bottle',
  बाटली: 'bottle',
  बोतल: 'bottle',
  box: 'box',
  boxes: 'box',
  bag: 'bag',
  bags: 'bag',
  पोते: 'bag',
  बोरी: 'bag',
};

export function normalizeIndianUnit(rawUnit: string | null | undefined, fallback = 'pcs'): string {
  if (!rawUnit || !rawUnit.trim()) return fallback;
  const cleaned = rawUnit.trim().toLowerCase().replace(/\.$/, '');
  return UNIT_ALIASES[cleaned] ?? rawUnit.trim().slice(0, 20);
}

/**
 * Converts a spoken quantity + unit into the inventory product's stored unit
 * whenever compatible (e.g., 500 g -> 0.5 kg, 250 ml -> 0.25 L, 1 dozen -> 12 pcs).
 */
export function convertQuantityToProductUnit(
  quantity: number,
  spokenUnitRaw: string | null | undefined,
  productUnitRaw: string
): { quantity: number; unit: string } {
  const spokenUnit = normalizeIndianUnit(spokenUnitRaw, productUnitRaw);
  const productUnit = normalizeIndianUnit(productUnitRaw, 'pcs');

  if (!Number.isFinite(quantity) || quantity <= 0) {
    return { quantity, unit: productUnit };
  }

  if (spokenUnit === productUnit) {
    return { quantity, unit: productUnit };
  }

  // Weight conversions
  if (spokenUnit === 'g' && productUnit === 'kg') {
    return { quantity: Math.round((quantity / 1000) * 1000) / 1000, unit: 'kg' };
  }
  if (spokenUnit === 'kg' && productUnit === 'g') {
    return { quantity: Math.round(quantity * 1000 * 1000) / 1000, unit: 'g' };
  }

  // Volume conversions
  if (spokenUnit === 'ml' && productUnit === 'L') {
    return { quantity: Math.round((quantity / 1000) * 1000) / 1000, unit: 'L' };
  }
  if (spokenUnit === 'L' && productUnit === 'ml') {
    return { quantity: Math.round(quantity * 1000 * 1000) / 1000, unit: 'ml' };
  }

  // Count conversions
  if (spokenUnit === 'dozen' && productUnit === 'pcs') {
    return { quantity: Math.round(quantity * 12 * 1000) / 1000, unit: 'pcs' };
  }
  if (spokenUnit === 'pcs' && productUnit === 'dozen') {
    return { quantity: Math.round((quantity / 12) * 1000) / 1000, unit: 'dozen' };
  }

  return { quantity, unit: productUnit };
}

/**
 * Canonical Kirana item synonym groups across Marathi, Hindi, English & Romanized speech.
 * Used alongside `products.aliases` so "Sugar" = "साखर" = "चीनी" automatically matches!
 */
export const KIRANA_ITEM_SYNONYMS: Record<string, string[]> = {
  sugar: ['sugar', 'साखर', 'चीनी', 'शक्कर', 'sakhar', 'saakhar', 'chini', 'cheeni', 'shakkar'],
  rice: ['rice', 'तांदूळ', 'तांदुळ', 'चावल', 'tandul', 'taandul', 'chawal', 'chaval', 'basmati', 'kolam'],
  dal: ['dal', 'daal', 'डाळ', 'दाल', 'toor dal', 'tur dal', 'तूर डाळ', 'तूरडाळ', 'अरहर दाल', 'moong dal', 'मूग डाळ', 'चणा डाळ'],
  oil: ['oil', 'cooking oil', 'edible oil', 'तेल', 'tel', 'गोडे तेल', 'खाद्यतेल', 'sunflower oil', 'groundnut oil', 'mustard oil'],
  tea: ['tea', 'tea powder', 'tea leaves', 'चहा', 'चहा पावडर', 'चहापत्ती', 'चाय', 'चायपत्ती', 'chaha', 'chai', 'chay'],
  wheat: ['wheat', 'गहू', 'गहु', 'गेहूं', 'गेहूँ', 'gahu', 'gehu', 'gehun'],
  salt: ['salt', 'मीठ', 'मिठ', 'नमक', 'meeth', 'mith', 'namak'],
  milk: ['milk', 'दूध', 'दुध', 'doodh', 'dudh'],
  flour: ['atta', 'flour', 'wheat flour', 'पीठ', 'गव्हाचे पीठ', 'आटा', 'aata', 'peeth'],
  ghee: ['ghee', 'तूप', 'तुप', 'घी', 'toop', 'tup'],
  jaggery: ['jaggery', 'गूळ', 'गुळ', 'गुड़', 'गुड', 'gul', 'gud'],
  poha: ['poha', 'पोहे', 'पोहा', 'pohe'],
  rava: ['rava', 'sooji', 'suji', 'semolina', 'रवा', 'सूजी'],
  besan: ['besan', 'gram flour', 'बेसन', 'डाळीचे पीठ'],
  maida: ['maida', 'refined flour', 'मैदा'],
  soap: ['soap', 'साबण', 'साबुन', 'saban', 'sabun'],
  potato: ['potato', 'potatoes', 'बटाटा', 'बटाटे', 'आलू', 'batata', 'aloo'],
  onion: ['onion', 'onions', 'कांदा', 'कांदे', 'प्याज', 'प्याज़', 'kanda', 'pyaj', 'pyaz'],
  turmeric: ['turmeric', 'haldi', 'हळद', 'हल्दी', 'halad'],
  chilli: ['chilli', 'chilli powder', 'mirchi', 'मिरची', 'मिरची पावडर', 'मिर्च', 'लाल तिखट'],
  biscuit: ['biscuit', 'biscuits', 'बिस्किट', 'बिस्कीट', 'बिस्कुट'],
};

const TERM_TO_CANONICAL_GROUP = new Map<string, string>();
for (const [canonical, variants] of Object.entries(KIRANA_ITEM_SYNONYMS)) {
  for (const variant of variants) {
    TERM_TO_CANONICAL_GROUP.set(variant.trim().toLowerCase(), canonical);
  }
}

export function findKiranaSynonymGroup(rawTerm: string): string | null {
  const cleaned = rawTerm.trim().toLowerCase();
  if (!cleaned) return null;

  const exact = TERM_TO_CANONICAL_GROUP.get(cleaned);
  if (exact) return exact;

  // Check if any token in a multi-word name like "1 kg साखर" or "Tata Salt" maps to a canonical staple
  const tokens = cleaned.split(/[\s,/\-()]+/).filter(Boolean);
  for (const token of tokens) {
    const match = TERM_TO_CANONICAL_GROUP.get(token);
    if (match) return match;
  }

  return null;
}

export function doItemNamesShareKiranaGroup(a: string, b: string): boolean {
  const groupA = findKiranaSynonymGroup(a);
  if (!groupA) return false;
  const groupB = findKiranaSynonymGroup(b);
  return groupB !== null && groupA === groupB;
}

/**
 * Deterministic spoken number word dictionary (Marathi, Hindi, English).
 * Ordered longest-first so compound expressions ("five hundred", "दो सौ", "पाचशे",
 * "अडीचशे", "एक हजार") resolve before single words.
 */
const SPOKEN_NUMBER_PHRASES: Array<[string, number]> = [
  // Multi-word English
  ['ten thousand', 10000],
  ['five thousand', 5000],
  ['four thousand', 4000],
  ['three thousand', 3000],
  ['two thousand', 2000],
  ['one thousand', 1000],
  ['nine hundred', 900],
  ['eight hundred', 800],
  ['seven hundred', 700],
  ['six hundred', 600],
  ['five hundred', 500],
  ['four hundred', 400],
  ['three hundred', 300],
  ['two hundred', 200],
  ['one hundred', 100],
  ['one and a half', 1.5],
  ['two and a half', 2.5],

  // Multi-word Hindi hundreds & thousands
  ['दस हजार', 10000],
  ['दस हज़ार', 10000],
  ['पांच हजार', 5000],
  ['पाँच हजार', 5000],
  ['पांच हज़ार', 5000],
  ['पाँच हज़ार', 5000],
  ['दो हजार', 2000],
  ['दो हज़ार', 2000],
  ['एक हजार', 1000],
  ['एक हज़ार', 1000],
  ['नौ सौ', 900],
  ['आठ सौ', 800],
  ['सात सौ', 700],
  ['छह सौ', 600],
  ['छे सौ', 600],
  ['पांच सौ', 500],
  ['पाँच सौ', 500],
  ['चार सौ', 400],
  ['तीन सौ', 300],
  ['ढाई सौ', 250],
  ['अढाई सौ', 250],
  ['दो सौ', 200],
  ['डेढ़ सौ', 150],
  ['डेढ सौ', 150],
  ['सवा सौ', 125],
  ['एक सौ', 100],

  // Multi-word Marathi thousands & hundreds
  ['दहा हजार', 10000],
  ['पाच हजार', 5000],
  ['तीन हजार', 3000],
  ['दोन हजार', 2000],
  ['एक हजार', 1000],
  ['साडे तीनशे', 350],
  ['साडे दोनशे', 250],
  ['साडे तीन', 3.5],
  ['साडे चार', 4.5],
  ['साडे पाच', 5.5],

  // Single-word Marathi hundreds
  ['नऊशे', 900],
  ['आठशे', 800],
  ['सातशे', 700],
  ['सहाशे', 600],
  ['पाचशे', 500],
  ['पांचशे', 500],
  ['चारशे', 400],
  ['तीनशे', 300],
  ['अडीचशे', 250],
  ['दोनशे', 200],
  ['दीडशे', 150],
  ['सव्वाशे', 125],
  ['सवाशे', 125],
  ['एकशे', 100],
  ['शंभर', 100],

  // Single-word Marathi / Hindi / English tens, fractions & bases
  ['हजार', 1000],
  ['हज़ार', 1000],
  ['thousand', 1000],
  ['सौ', 100],
  ['hundred', 100],
  ['नव्वद', 90],
  ['नब्बे', 90],
  ['ninety', 90],
  ['ऐंशी', 80],
  ['अस्सी', 80],
  ['eighty', 80],
  ['पंचाहत्तर', 75],
  ['पचहत्तर', 75],
  ['सत्तर', 70],
  ['seventy', 70],
  ['साठ', 60],
  ['sixty', 60],
  ['पन्नास', 50],
  ['पचास', 50],
  ['fifty', 50],
  ['चाळीस', 40],
  ['चालीस', 40],
  ['forty', 40],
  ['पस्तीस', 35],
  ['पैंतीस', 35],
  ['तीस', 30],
  ['thirty', 30],
  ['पंचवीस', 25],
  ['पच्चीस', 25],
  ['वीस', 20],
  ['बीस', 20],
  ['twenty', 20],
  ['पंधरा', 15],
  ['पंद्रह', 15],
  ['fifteen', 15],
  ['बारा', 12],
  ['बारह', 12],
  ['twelve', 12],
  ['दहा', 10],
  ['दस', 10],
  ['ten', 10],
  ['नऊ', 9],
  ['नौ', 9],
  ['nine', 9],
  ['आठ', 8],
  ['eight', 8],
  ['सात', 7],
  ['seven', 7],
  ['सहा', 6],
  ['छह', 6],
  ['six', 6],
  ['पाच', 5],
  ['पांच', 5],
  ['पाँच', 5],
  ['five', 5],
  ['चार', 4],
  ['four', 4],
  ['तीन', 3],
  ['three', 3],
  ['अडीच', 2.5],
  ['ढाई', 2.5],
  ['दोन', 2],
  ['दो', 2],
  ['two', 2],
  ['दीड', 1.5],
  ['डेढ़', 1.5],
  ['डेढ', 1.5],
  ['सव्वा', 1.25],
  ['सवा', 1.25],
  ['एक', 1],
  ['one', 1],
  ['पाऊण', 0.75],
  ['पौन', 0.75],
  ['अर्धा', 0.5],
  ['अर्धी', 0.5],
  ['आधा', 0.5],
  ['आधी', 0.5],
  ['half', 0.5],
  ['पाव', 0.25],
  ['quarter', 0.25],
];

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Parses a standalone Marathi, Hindi, or English spoken number phrase into a JS number.
 * Examples: "पाचशे" -> 500, "दो सौ" -> 200, "five hundred" -> 500, "अर्धा" -> 0.5.
 */
export function parseSpokenNumber(input: string): number | null {
  const normalized = normalizeDevanagariDigits(input).trim().toLowerCase();
  if (!normalized) return null;

  const directNum = Number(normalized.replace(/,/g, ''));
  if (Number.isFinite(directNum)) {
    return directNum;
  }

  for (const [phrase, val] of SPOKEN_NUMBER_PHRASES) {
    if (normalized === phrase) {
      return val;
    }
  }

  // Compound sums like "पाचशे पन्नास" (550), "दो सौ पचास" (250), "two hundred fifty" (250)
  const replaced = normalizeSpokenNumbersForExtraction(normalized);
  const parts = replaced
    .split(/\s+/)
    .map((tok) => Number(tok))
    .filter((n) => Number.isFinite(n));
  if (parts.length >= 2 && parts.length <= 3) {
    const sum = parts.reduce((acc, n) => acc + n, 0);
    if (Number.isFinite(sum) && sum > 0) return sum;
  }
  if (parts.length === 1) return parts[0];

  return null;
}

/**
 * Replaces Marathi, Hindi, and English spoken number phrases in a transcript with
 * exact international digits while preserving surrounding words.
 * Used as a deterministic extraction hint alongside the original transcript.
 */
export function normalizeSpokenNumbersForExtraction(input: string): string {
  let text = normalizeDevanagariDigits(input);

  for (const [phrase, val] of SPOKEN_NUMBER_PHRASES) {
    const isAscii = /^[a-z\s]+$/i.test(phrase);
    const pattern = isAscii
      ? new RegExp(`\\b${escapeRegex(phrase)}\\b`, 'gi')
      : new RegExp(`(^|[\\s,.;:!?()'"/-])${escapeRegex(phrase)}(?=$|[\\s,.;:!?()'"/-])`, 'g');

    if (isAscii) {
      text = text.replace(pattern, String(val));
    } else {
      text = text.replace(pattern, `$1${val}`);
    }
  }

  // Combine adjacent hundred/thousand + tens like "500 50" -> "550" or "1000 200" -> "1200"
  text = text.replace(/\b(1000|[1-9]000)\s+([1-9]00)\b/g, (_, a: string, b: string) =>
    String(Number(a) + Number(b))
  );
  text = text.replace(/\b([1-9]00)\s+([1-9][0-9]?)\b/g, (_, a: string, b: string) =>
    String(Number(a) + Number(b))
  );

  return text;
}

/**
 * Masks exact numbers and currency amounts before calling any machine translation API
 * so database figures (e.g. ₹1,25,000, 12.5%, 450) are NEVER altered or mistranslated.
 */
const PROTECTED_NUMBER_REGEX =
  /(?:[₹$£]|AED\s*)?-?\d{1,3}(?:,\d{2,3})*(?:\.\d+)?%?/g;

export function protectNumbersForTranslation(text: string): {
  maskedText: string;
  tokens: string[];
} {
  const tokens: string[] = [];
  const maskedText = text.replace(PROTECTED_NUMBER_REGEX, (match) => {
    const idx = tokens.length;
    tokens.push(match);
    return `NUMTOKEN${idx}END`;
  });
  return { maskedText, tokens };
}

export function restoreNumbersAfterTranslation(
  translatedText: string,
  tokens: string[]
): string {
  if (tokens.length === 0) return translatedText;
  return translatedText.replace(/NUMTOKEN\s*(\d+)\s*END/gi, (full, rawIndex: string) => {
    const idx = Number(rawIndex);
    return Number.isInteger(idx) && idx >= 0 && idx < tokens.length ? tokens[idx] : full;
  });
}

/**
 * Reference guide passed to Sarvam-105B so local Marathi/Hindi/English kirana items,
 * aliases, Indian units, and spoken numbers are extracted accurately.
 */
export const INDIAN_UNITS_AND_NUMBERS_PROMPT_GUIDE = `Local Indian Kirana Items, Aliases, Units & Spoken Numbers:
- Common local kirana items (ALWAYS match against inventory name OR aliases across languages):
  * Sugar = साखर = चीनी = शक्कर (sakhar / chini)
  * Rice = तांदूळ = चावल (tandul / chawal)
  * Dal = डाळ = दाल (toor dal / moong dal / चणा डाळ)
  * Oil = तेल = खाद्यतेल (cooking oil / tel)
  * Tea = चहा = चाय = चहापत्ती (chaha / chai)
  * Wheat = गहू = गेहूं (gahu / gehu)
  * Salt = मीठ = नमक (meeth / namak)
  * Milk = दूध = दुध (doodh)
- Units: kilo/kg/किलो -> "kg", gram/gm/ग्रॅम/ग्राम -> "g", litre/liter/लिटर/लीटर -> "L", ml/मिली -> "ml", dozen/डझन/दर्जन -> "dozen" (1 dozen = 12 pcs), packet/pkt/पॅकेट/पैकेट/पुडा/पुडे -> "packet", piece/pcs/नग -> "pcs".
- If a product in inventory is stored in "kg" and the user speaks grams (e.g., "500 gram" or "अर्धा किलो" / "आधा किलो"), set quantity to 0.5 and unit to "kg" (or keep 500 with unit "g" — backend will also convert).
- Marathi spoken numbers: अर्धा=0.5, पाव=0.25, पाऊण=0.75, सव्वा=1.25, दीड=1.5, अडीच=2.5, एक=1, दोन=2, तीन=3, चार=4, पाच=5, सहा=6, सात=7, आठ=8, नऊ=9, दहा=10, वीस=20, तीस=30, चाळीस=40, पन्नास=50, शंभर=100, सव्वाशे=125, दीडशे=150, दोनशे=200, अडीचशे=250, तीनशे=300, चारशे=400, पाचशे=500, सहाशे=600, सातशे=700, आठशे=800, नऊशे=900, हजार=1000.
- Hindi spoken numbers: आधा=0.5, पाव=0.25, पौन=0.75, सवा=1.25, डेढ़=1.5, ढाई=2.5, पचास=50, सौ=100, डेढ़ सौ=150, दो सौ=200, ढाई सौ=250, तीन सौ=300, चार सौ=400, पांच सौ/पाँच सौ=500, हज़ार/हजार=1000.
- English spoken numbers: half=0.5, quarter=0.25, dozen=12, fifty=50, hundred=100, two hundred=200, five hundred=500, thousand=1000.
- Always convert Devanagari digits (०-९) and spoken number words into exact JSON numbers. Use "normalized_number_hint" if provided to verify numeric values.`;

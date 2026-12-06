const DEVANAGARI_WORD_MAP: Record<string, string> = {
  "मैं": "main",
  "मेरा": "mera",
  "मेरी": "meri",
  "मेरे": "mere",
  "मुझे": "mujhe",
  "मुझको": "mujhko",
  "हम": "hum",
  "हमारा": "hamara",
  "हमें": "humein",
  "तुम": "tum",
  "तुम्हारा": "tumhara",
  "तुम्हें": "tumhein",
  "तू": "tu",
  "तेरा": "tera",
  "तेरी": "teri",
  "तेरे": "tere",
  "तुझे": "tujhe",
  "तुझको": "tujhko",
  "आप": "aap",
  "आपका": "aapka",
  "वो": "wo",
  "वह": "woh",
  "ये": "ye",
  "यह": "yeh",
  "इस": "is",
  "उस": "us",
  "इसे": "ise",
  "उसे": "use",
  "इन": "in",
  "उन": "un",
  "कौन": "kaun",
  "क्या": "kya",
  "क्यों": "kyun",
  "कैसे": "kaise",
  "कैसा": "kaisa",
  "कैसी": "kaisi",
  "कब": "kab",
  "कहाँ": "kahan",
  "कहां": "kahan",
  "यहाँ": "yahan",
  "यहां": "yahan",
  "वहाँ": "wahan",
  "वहां": "wahan",
  "जहाँ": "jahan",
  "जहां": "jahan",
  "हाँ": "haan",
  "हां": "haan",
  "नहीं": "nahi",
  "नही": "nahi",
  "ना": "na",
  "मत": "mat",
  "है": "hai",
  "हैं": "hain",
  "हूँ": "hoon",
  "हूं": "hoon",
  "हो": "ho",
  "था": "tha",
  "थी": "thee",
  "थे": "the",
  "थीं": "theen",
  "गा": "ga",
  "गी": "gi",
  "गे": "ge",
  "रहा": "raha",
  "रही": "rahi",
  "रहे": "rahe",
  "कर": "kar",
  "करो": "karo",
  "करना": "karna",
  "करता": "karta",
  "करती": "karti",
  "करते": "karte",
  "किया": "kiya",
  "बोल": "bol",
  "बोलो": "bolo",
  "बोलना": "bolna",
  "बता": "bata",
  "बताओ": "batao",
  "बताना": "batana",
  "देख": "dekh",
  "देखो": "dekho",
  "देखना": "dekhna",
  "सुन": "sun",
  "सुनो": "suno",
  "सुनना": "sunna",
  "समझ": "samajh",
  "समझा": "samjha",
  "भाई": "bhai",
  "यार": "yaar",
  "अबे": "abe",
  "अरे": "arre",
  "दोस्त": "dost",
  "दोनों": "dono",
  "सब": "sab",
  "कुछ": "kuch",
  "बहुत": "bahut",
  "थोड़ा": "thoda",
  "ज्यादा": "zyada",
  "अच्छा": "achha",
  "अच्छी": "achhi",
  "अच्छे": "achhe",
  "ठीक": "thik",
  "बढ़िया": "badhiya",
  "मस्त": "mast",
  "सही": "sahi",
  "गलत": "galat",
  "अभी": "abhi",
  "अब": "ab",
  "तब": "tab",
  "फिर": "phir",
  "और": "aur",
  "पर": "par",
  "लेकिन": "lekin",
  "मगर": "magar",
  "अगर": "agar",
  "तो": "toh",
  "भी": "bhi",
  "ही": "hi",
  "से": "se",
  "को": "ko",
  "का": "ka",
  "की": "ki",
  "के": "ke",
  "में": "mein",
  "पे": "pe",
  "ने": "ne",
  "लिए": "liye",
  "साथ": "saath",
  "पास": "paas",
  "बाद": "baad",
  "पहले": "pehle",
  "कोई": "koi",
  "कुछु": "kuch",
  "एक": "ek",
  "दो": "do",
  "तीन": "teen",
  "आज": "aaj",
  "कल": "kal",
  "रात": "raat",
  "दिन": "din",
  "सुबह": "subah",
  "शाम": "shaam",
  "खाना": "khana",
  "पानी": "paani",
  "चाय": "chai",
  "रूम": "room",
  "हॉस्टल": "hostel",
  "स्क्रीन": "screen",
  "कैमरा": "camera",
  "वॉइस": "voice",
  "आवाज़": "awaaz",
  "आवाज": "awaaz",
  "गुस्सा": "gussa",
  "हँस": "hans",
  "हंस": "hans",
  "ख़ुश": "khush",
  "खुश": "khush",
  "पागल": "pagal",
  "मज़ाक": "mazaak",
  "मजाक": "mazaak",
  "चुप": "chup",
  "जल्दी": "jaldi",
  "धीरे": "dheere",
  "पता": "pata",
  "चला": "chala",
  "चल": "chal",
  "आजा": "aaja",
  "जा": "jaa",
  "आ": "aa",
  "दे": "de",
  "ले": "le",
  "रख": "rakh",
  "होगा": "hoga",
  "होगी": "hogi",
  "होंगे": "honge",
  "सकता": "sakta",
  "सकती": "sakti",
  "सकते": "sakte",
  "चाहिए": "chahiye",
  "पड़ेगा": "padega",
  "गया": "gaya",
  "गई": "gayi",
  "गए": "gaye",
  "हुआ": "hua",
  "हुई": "hui",
  "हुए": "hue",
  "वाला": "wala",
  "वाली": "wali",
  "वाले": "wale",
};

const INDEPENDENT_VOWELS: Record<string, string> = {
  "अ": "a",
  "आ": "aa",
  "इ": "i",
  "ई": "ee",
  "उ": "u",
  "ऊ": "oo",
  "ऋ": "ri",
  "ए": "e",
  "ऐ": "ai",
  "ओ": "o",
  "औ": "au",
  "ऑ": "o",
  "ऍ": "e",
};

const CONSONANTS: Record<string, string> = {
  "क": "k",
  "ख": "kh",
  "ग": "g",
  "घ": "gh",
  "ङ": "ng",
  "च": "ch",
  "छ": "chh",
  "ज": "j",
  "झ": "jh",
  "ञ": "ny",
  "ट": "t",
  "ठ": "th",
  "ड": "d",
  "ढ": "dh",
  "ण": "n",
  "त": "t",
  "थ": "th",
  "द": "d",
  "ध": "dh",
  "न": "n",
  "प": "p",
  "फ": "ph",
  "ब": "b",
  "भ": "bh",
  "म": "m",
  "य": "y",
  "र": "r",
  "ल": "l",
  "व": "v",
  "श": "sh",
  "ष": "sh",
  "स": "s",
  "ह": "h",
  "ळ": "l",
  "क़": "q",
  "ख़": "kh",
  "ग़": "gh",
  "ज़": "z",
  "ड़": "d",
  "ढ़": "dh",
  "फ़": "f",
  "य़": "y",
};

const MATRAS: Record<string, string> = {
  "ा": "aa",
  "ि": "i",
  "ी": "ee",
  "ु": "u",
  "ू": "oo",
  "ृ": "ri",
  "े": "e",
  "ै": "ai",
  "ो": "o",
  "ौ": "au",
  "ॉ": "o",
  "ॅ": "e",
};

const DIGITS: Record<string, string> = {
  "०": "0",
  "१": "1",
  "२": "2",
  "३": "3",
  "४": "4",
  "५": "5",
  "६": "6",
  "७": "7",
  "८": "8",
  "९": "9",
};

function transliterateDevanagariWord(word: string): string {
  if (DEVANAGARI_WORD_MAP[word]) {
    return DEVANAGARI_WORD_MAP[word];
  }

  let out = "";
  const chars = Array.from(word);
  let i = 0;

  while (i < chars.length) {
    const ch = chars[i];
    const next = chars[i + 1];

    // Handle nukta-combined consonant
    if (next === "़" && CONSONANTS[ch + next]) {
      const base = CONSONANTS[ch + next];
      const after = chars[i + 2];
      if (after === "्") {
        out += base;
        i += 3;
        continue;
      }
      if (after && MATRAS[after]) {
        out += base + MATRAS[after];
        i += 3;
        continue;
      }
      const isLast = i + 2 >= chars.length;
      out += isLast ? base : base + "a";
      i += 2;
      continue;
    }

    if (CONSONANTS[ch]) {
      const base = CONSONANTS[ch];
      if (next === "्") {
        out += base;
        i += 2;
        continue;
      }
      if (next && MATRAS[next]) {
        out += base + MATRAS[next];
        i += 2;
        continue;
      }
      const isWordEnd = i + 1 >= chars.length || chars[i + 1] === "ं" || chars[i + 1] === "ँ";
      out += isWordEnd ? base : base + "a";
      i += 1;
      continue;
    }

    if (INDEPENDENT_VOWELS[ch]) {
      out += INDEPENDENT_VOWELS[ch];
      i += 1;
      continue;
    }

    if (ch === "ं" || ch === "ँ") {
      const after = chars[i + 1];
      if (after && "पफबभम".includes(after)) {
        out += "m";
      } else {
        out += "n";
      }
      i += 1;
      continue;
    }

    if (ch === "ः") {
      out += "h";
      i += 1;
      continue;
    }

    if (ch === "्" || ch === "़") {
      i += 1;
      continue;
    }

    if (DIGITS[ch]) {
      out += DIGITS[ch];
      i += 1;
      continue;
    }

    if (ch === "।") {
      out += ".";
      i += 1;
      continue;
    }

    out += ch;
    i += 1;
  }

  return out;
}

export function toHinglish(text: string): string {
  if (!/[\u0900-\u097F]/.test(text)) {
    return text;
  }

  return text.replace(/[\u0900-\u097F]+/g, (segment) =>
    transliterateDevanagariWord(segment)
  );
}

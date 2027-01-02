/**
 * Hindi names for castings and products, written the way they are spoken in the shop: "Small Flood Light Body" is "स्मॉल फ्लड लाइट बॉडी".
 * A name typed in the office always wins. It is kept as its own line in the casting's description.
 */
const WORDS: Record<string, string> = Object.fromEntries(`
body बॉडी|cover कवर|box बॉक्स|junction जंक्शन|dia डाया|diameter डाया|ring रिंग|light लाइट|small स्मॉल|big बिग|large लार्ज|medium मीडियम|mini मिनी|switch स्विच|fitting फिटिंग|lamp लैंप
openable ओपनेबल|open ओपन|close क्लोज|cable केबल|cablebox केबल बॉक्स|spare स्पेयर|reactor रिएक्टर|vessel वेसल|flood फ्लड|glass ग्लास|bottom बॉटम|top टॉप|middle मिडल|push पुश|pushbutton पुश बटन|button बटन
bulkhead बल्कहेड|bulk बल्क|head हेड|control कंट्रोल|controller कंट्रोलर|socket सॉकेट|clock क्लॉक|well वेल|wellglass वेल ग्लास|bolt बोल्ट|bolting बोल्टिंग|boltin बोल्टिंग|bolted बोल्टेड|street स्ट्रीट|panel पैनल|non नॉन
square स्क्वेयर|round राउंड|tube ट्यूब|tubelight ट्यूबलाइट|limit लिमिट|clean क्लीन|room रूम|operation ऑपरेशन|side साइड|gland ग्लैंड|fan फैन|rod रॉड|rotary रोटरी|stop स्टॉप|start स्टार्ट|starter स्टार्टर|stopping स्टॉपिंग
spindle स्पिंडल|spindal स्पिंडल|heater हीटर|heat हीट|sink सिंक|heatsink हीट सिंक|plain प्लेन|ferrule फेरूल|ferule फेरूल|ferol फेरूल|camera कैमरा|collar कॉलर|unit यूनिट|plug प्लग|enclosure एनक्लोजर|type टाइप|emergency इमरजेंसी
sensor सेंसर|indicating इंडिकेटिंग|indicator इंडिकेटर|indication इंडिकेशन|hand हैंड|only ओनली|exhaust एग्जॉस्ट|hooter हूटर|human ह्यूमन|static स्टैटिक|station स्टेशन|direct डायरेक्ट|entry एंट्री|area एरिया|detector डिटेक्टर
torch टॉर्च|star स्टार|delta डेल्टा|exit एग्जिट|insect इंसेक्ट|killer किलर|hood हुड|chamber चैंबर|regulator रेगुलेटर|proximity प्रॉक्सिमिटी|standard स्टैंडर्ड|meter मीटर|wall वॉल|holder होल्डर|forward फॉरवर्ड|reverse रिवर्स
battery बैटरी|multi मल्टी|temp टेंप|temperature टेंपरेचर|transformer ट्रांसफॉर्मर|manual मैनुअल|call कॉल|point पॉइंट|axial एक्सियल|flow फ्लो|reducer रिड्यूसर|double डबल|single सिंगल|triple ट्रिपल|adhesive एडहेसिव|digital डिजिटल
local लोकल|canopy कैनोपी|earthing अर्थिंग|earth अर्थ|ground ग्राउंड|relay रिले|smoke स्मोक|knob नॉब|driver ड्राइवर|blade ब्लेड|discharge डिस्चार्ज|telephone टेलीफोन|pedestal पेडेस्टल|brass ब्रास|part पार्ट|circuit सर्किट
breaker ब्रेकर|louver लूवर|louvre लूवर|kit किट|rating रेटिंग|touch टच|rechargeable रिचार्जेबल|assembly असेंबली|aluminium एल्युमिनियम|aluminum एल्युमिनियम|steel स्टील|iron आयरन|cast कास्ट|casting कास्टिंग|copper कॉपर|rubber रबर
gasket गैस्केट|screw स्क्रू|nut नट|washer वॉशर|plate प्लेट|base बेस|lid लिड|cap कैप|door डोर|window विंडो|handle हैंडल|hinge हिंज|bracket ब्रैकेट|clamp क्लैंप|hook हुक|pipe पाइप|elbow एल्बो|bend बेंड|tee टी|flange फ्लैंज
bush बुश|bearing बेयरिंग|shaft शाफ्ट|housing हाउसिंग|adaptor एडाप्टर|adapter एडाप्टर|lens लेंस|reflector रिफ्लेक्टर|guard गार्ड|cage केज|wire वायर|terminal टर्मिनल|connector कनेक्टर|motor मोटर|pump पंप|valve वाल्व|gear गियर
lever लीवर|spring स्प्रिंग|pin पिन|key की|lock लॉक|stand स्टैंड|mount माउंट|mounting माउंटिंग|support सपोर्ट|frame फ्रेम|front फ्रंट|back बैक|rear रियर|left लेफ्ट|right राइट|upper अपर|lower लोअर|inner इनर|outer आउटर|center सेंटर
centre सेंटर|corner कॉर्नर|long लॉन्ग|short शॉर्ट|new न्यू|old ओल्ड|heavy हेवी|thick थिक|thin थिन|deep डीप|flat फ्लैट|half हाफ|full फुल|extra एक्स्ट्रा|special स्पेशल|model मॉडल|size साइज|way वे|hole होल|thread थ्रेड
female फीमेल|male मेल|blank ब्लैंक|dummy डमी|operator ऑपरेटर|actuator एक्चुएटर|selector सेलेक्टर|isolator आइसोलेटर|contactor कॉन्टैक्टर|distribution डिस्ट्रीब्यूशन|board बोर्ड|bus बस|bar बार|bell बेल|siren सायरन|speaker स्पीकर
camlock कैमलॉक|pressure प्रेशर|level लेवल|gauge गेज|high हाई|low लो|bay बे|highbay हाई बे|post पोस्ट|pole पोल|gate गेट|garden गार्डन|ceiling सीलिंग|pendant पेंडेंट|aviation एविएशन|warning वॉर्निंग|signal सिग्नल|lighting लाइटिंग
with विद|without विदाउट|and और|for फॉर|of ऑफ|in इन|out आउट|one वन|two टू|three थ्री|four फोर|red रेड|green ग्रीन|blue ब्लू|yellow येलो|black ब्लैक|white व्हाइट|grey ग्रे|gray ग्रे|datta दत्ता
plastic प्लास्टिक|ceramic सिरेमिक|set सेट|piece पीस|pair पेयर|feeder फीडर|flame फ्लेम|weather वेदर|water वॉटर|dust डस्ट|gas गैस|flameproof फ्लेमप्रूफ|weatherproof वेदरप्रूफ|proof प्रूफ|explosion एक्सप्लोजन|cooling कूलिंग|fin फिन|vertical वर्टिकल|horizontal हॉरिजॉन्टल
machine मशीन|hanging हैंगिंग|hanger हैंगर|eye आई|neck नेक|seat सीट|sleeve स्लीव|spacer स्पेसर|stud स्टड|tray ट्रे|tank टैंक|oval ओवल|rectangular रेक्टेंगुलर|rectangle रेक्टेंगल|angle एंगल|cross क्रॉस|union यूनियन|nipple निप्पल|coupling कपलिंग
chhota छोटा|chota छोटा|chhoti छोटी|choti छोटी|bada बड़ा|badi बड़ी|dhakkan ढक्कन|patti पट्टी|gola गोला|gol गोल|lamba लंबा|wala वाला|wali वाली|dabba डब्बा|naya नया|purana पुराना|jali जाली|peti पेटी
hp एचपी|led एलईडी|watt वॉट|mm एमएम|inch इंच|kg किलो|no नंबर|nos नंबर
`.split(/[|\n]/).filter(Boolean).map((row) => { const at = row.indexOf(" "); return [row.slice(0, at), row.slice(at + 1)]; }));

const LETTERS: Record<string, string> = { a: "ए", b: "बी", c: "सी", d: "डी", e: "ई", f: "एफ", g: "जी", h: "एच", i: "आई", j: "जे", k: "के", l: "एल", m: "एम", n: "एन", o: "ओ", p: "पी", q: "क्यू", r: "आर", s: "एस", t: "टी", u: "यू", v: "वी", w: "डब्ल्यू", x: "एक्स", y: "वाई", z: "जेड" };
const spell = (word: string) => [...word.toLowerCase()].map((letter) => LETTERS[letter]).join("");

/** Words that are not in the list stay in English letters, so nothing wrong is ever shown. */
export function toHindi(name: string): string {
  const shouting = name === name.toUpperCase();
  return name.replace(/[A-Za-z]+/g, (word, at: number) => {
    const small = word.toLowerCase();
    const known = WORDS[small] ?? (small.endsWith("s") ? WORDS[small.slice(0, -1)] : undefined);
    if (known) return known;
    // Sizes such as 200 x 250, and watts such as 45W.
    const afterNumber = /\d\s*$/.test(name.slice(0, at));
    if (small === "x" && afterNumber && /^\s*\d/.test(name.slice(at + 1))) return "x";
    if (small === "w" && afterNumber) return " वॉट";
    // Short forms are read letter by letter: FLP, MCB, LED.
    const letters = word.length === 1 || !/[aeiouy]/.test(small) || (!shouting && word.length <= 4 && word === word.toUpperCase());
    return letters && word.length <= 5 ? spell(word) : word;
  }).replace(/ {2,}/g, " ");
}

const LINE = /^[ \t]*Hindi name:[ \t]*(.*)$/im;
/** What the office typed, if anything. */
export const typedHindi = (description: string | null | undefined) => LINE.exec(description ?? "")?.[1].trim() || null;
export const hindiName = (casting: { castingItemName: string; description?: string | null }) => typedHindi(casting.description) ?? toHindi(casting.castingItemName);

/** The description with this Hindi name in it. Leaving it empty, or as it would be anyway, goes back to the automatic name. */
export function withHindi(casting: { castingItemName: string; description?: string | null }, hindi: string): string | null {
  const typed = hindi.replace(/\s+/g, " ").trim().slice(0, 120);
  const rest = (casting.description ?? "").split(/\r?\n/).filter((line) => !LINE.test(line)).join("\n").trim();
  return [rest, typed && typed !== toHindi(casting.castingItemName) && `Hindi name: ${typed}`].filter(Boolean).join("\n") || null;
}

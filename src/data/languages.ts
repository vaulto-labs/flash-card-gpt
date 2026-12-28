export interface LanguageOption {
    code: string;
    name: string;
    flag: string;
    englishName: string;
}

// Module-level so it is not rebuilt on every CreateCard render, which is where this
// list used to live — inside the component body, defeating the useMemo filters below it.
export const ALL_LANGUAGES: LanguageOption[] = [
    { code: 'ru', name: 'Русский', flag: '🇷🇺', englishName: 'Russian' },
    { code: 'en', name: 'English', flag: '🇬🇧', englishName: 'English' },
    { code: 'es', name: 'Español', flag: '🇪🇸', englishName: 'Spanish' },
    { code: 'fr', name: 'Français', flag: '🇫🇷', englishName: 'French' },
    { code: 'de', name: 'Deutsch', flag: '🇩🇪', englishName: 'German' },
    { code: 'it', name: 'Italiano', flag: '🇮🇹', englishName: 'Italian' },
    { code: 'pt', name: 'Português', flag: '🇵🇹', englishName: 'Portuguese' },
    { code: 'ja', name: '日本語', flag: '🇯🇵', englishName: 'Japanese' },
    { code: 'ko', name: '한국어', flag: '🇰🇷', englishName: 'Korean' },
    { code: 'zh', name: '中文', flag: '🇨🇳', englishName: 'Chinese' },
    { code: 'ar', name: 'العربية', flag: '🇦🇪', englishName: 'Arabic' },
    { code: 'hi', name: 'हिंदी', flag: '🇮🇳', englishName: 'Hindi' },
    { code: 'bn', name: 'বাংলা', flag: '🇧🇩', englishName: 'Bengali' },
    { code: 'tr', name: 'Türkçe', flag: '🇹🇷', englishName: 'Turkish' },
    { code: 'pl', name: 'Polski', flag: '🇵🇱', englishName: 'Polish' },
    { code: 'nl', name: 'Nederlands', flag: '🇳🇱', englishName: 'Dutch' },
    { code: 'cs', name: 'Čeština', flag: '🇨🇿', englishName: 'Czech' },
    { code: 'sv', name: 'Svenska', flag: '🇸🇪', englishName: 'Swedish' },
    { code: 'vi', name: 'Tiếng Việt', flag: '🇻🇳', englishName: 'Vietnamese' },
    { code: 'th', name: 'ภาษาไทย', flag: '🇹🇭', englishName: 'Thai' },
    { code: 'he', name: 'עִבְרִית', flag: '🇮🇱', englishName: 'Hebrew' },
    { code: 'id', name: 'Bahasa Indonesia', flag: '🇮🇩', englishName: 'Indonesian' },
    { code: 'uk', name: 'Українська', flag: '🇺🇦', englishName: 'Ukrainian' },
    { code: 'el', name: 'Ελληνικά', flag: '🇬🇷', englishName: 'Greek' },
    { code: 'ro', name: 'Română', flag: '🇷🇴', englishName: 'Romanian' },
    { code: 'hu', name: 'Magyar', flag: '🇭🇺', englishName: 'Hungarian' },
    { code: 'fi', name: 'Suomi', flag: '🇫🇮', englishName: 'Finnish' },
    { code: 'da', name: 'Dansk', flag: '🇩🇰', englishName: 'Danish' },
    { code: 'no', name: 'Norsk', flag: '🇳🇴', englishName: 'Norwegian' },
    { code: 'sk', name: 'Slovenčina', flag: '🇸🇰', englishName: 'Slovak' },
    { code: 'lt', name: 'Lietuvių', flag: '🇱🇹', englishName: 'Lithuanian' },
    { code: 'lv', name: 'Latviešu', flag: '🇱🇻', englishName: 'Latvian' },
    { code: 'bg', name: 'Български', flag: '🇧🇬', englishName: 'Bulgarian' },
    { code: 'hr', name: 'Hrvatski', flag: '🇭🇷', englishName: 'Croatian' },
    { code: 'sr', name: 'Српски', flag: '🇷🇸', englishName: 'Serbian' },
    { code: 'et', name: 'Eesti', flag: '🇪🇪', englishName: 'Estonian' },
    { code: 'sl', name: 'Slovenščina', flag: '🇸🇮', englishName: 'Slovenian' },
];

// ISO 639-1, with familiar entries above kept first.
// Chromium ships a reduced set of display names in some locales.
const labels:Record<string,[string,string]> = {
    aa: ["Afar", "афарский"],
    ab: ["Abkhazian", "абхазский"],
    ae: ["Avestan", "авестийский"],
    af: ["Afrikaans", "африкаанс"],
    ak: ["Akan", "акан"],
    am: ["Amharic", "амхарский"],
    an: ["Aragonese", "арагонский"],
    ar: ["Arabic", "арабский"],
    as: ["Assamese", "ассамский"],
    av: ["Avaric", "аварский"],
    ay: ["Aymara", "аймара"],
    az: ["Azerbaijani", "азербайджанский"],
    ba: ["Bashkir", "башкирский"],
    be: ["Belarusian", "белорусский"],
    bg: ["Bulgarian", "болгарский"],
    bh: ["Bhojpuri", "бходжпури"],
    bi: ["Bislama", "бислама"],
    bm: ["Bambara", "бамбара"],
    bn: ["Bangla", "бенгальский"],
    bo: ["Tibetan", "тибетский"],
    br: ["Breton", "бретонский"],
    bs: ["Bosnian", "боснийский"],
    ca: ["Catalan", "каталанский"],
    ce: ["Chechen", "чеченский"],
    ch: ["Chamorro", "чаморро"],
    co: ["Corsican", "корсиканский"],
    cr: ["Cree", "кри"],
    cs: ["Czech", "чешский"],
    cu: ["Church Slavic", "церковнославянский"],
    cv: ["Chuvash", "чувашский"],
    cy: ["Welsh", "валлийский"],
    da: ["Danish", "датский"],
    de: ["German", "немецкий"],
    dv: ["Divehi", "мальдивский"],
    dz: ["Dzongkha", "дзонг-кэ"],
    ee: ["Ewe", "эве"],
    el: ["Greek", "греческий"],
    en: ["English", "английский"],
    eo: ["Esperanto", "эсперанто"],
    es: ["Spanish", "испанский"],
    et: ["Estonian", "эстонский"],
    eu: ["Basque", "баскский"],
    fa: ["Persian", "персидский"],
    ff: ["Fula", "фулах"],
    fi: ["Finnish", "финский"],
    fj: ["Fijian", "фиджи"],
    fo: ["Faroese", "фарерский"],
    fr: ["French", "французский"],
    fy: ["Western Frisian", "западнофризский"],
    ga: ["Irish", "ирландский"],
    gd: ["Scottish Gaelic", "гэльский"],
    gl: ["Galician", "галисийский"],
    gn: ["Guarani", "гуарани"],
    gu: ["Gujarati", "гуджарати"],
    gv: ["Manx", "мэнский"],
    ha: ["Hausa", "хауса"],
    he: ["Hebrew", "иврит"],
    hi: ["Hindi", "хинди"],
    ho: ["Hiri Motu", "хиримоту"],
    hr: ["Croatian", "хорватский"],
    ht: ["Haitian Creole", "гаитянский"],
    hu: ["Hungarian", "венгерский"],
    hy: ["Armenian", "армянский"],
    hz: ["Herero", "гереро"],
    ia: ["Interlingua", "интерлингва"],
    id: ["Indonesian", "индонезийский"],
    ie: ["Interlingue", "интерлингве"],
    ig: ["Igbo", "игбо"],
    ii: ["Sichuan Yi", "носу"],
    ik: ["Inupiaq", "инупиак"],
    io: ["Ido", "идо"],
    is: ["Icelandic", "исландский"],
    it: ["Italian", "итальянский"],
    iu: ["Inuktitut", "инуктитут"],
    ja: ["Japanese", "японский"],
    jv: ["Javanese", "яванский"],
    ka: ["Georgian", "грузинский"],
    kg: ["Kongo", "конго"],
    ki: ["Kikuyu", "кикуйю"],
    kj: ["Kuanyama", "кунама"],
    kk: ["Kazakh", "казахский"],
    kl: ["Kalaallisut", "гренландский"],
    km: ["Khmer", "кхмерский"],
    kn: ["Kannada", "каннада"],
    ko: ["Korean", "корейский"],
    kr: ["Kanuri", "канури"],
    ks: ["Kashmiri", "кашмири"],
    ku: ["Kurdish", "курдский"],
    kv: ["Komi", "коми"],
    kw: ["Cornish", "корнский"],
    ky: ["Kyrgyz", "киргизский"],
    la: ["Latin", "латинский"],
    lb: ["Luxembourgish", "люксембургский"],
    lg: ["Ganda", "ганда"],
    li: ["Limburgish", "лимбургский"],
    ln: ["Lingala", "лингала"],
    lo: ["Lao", "лаосский"],
    lt: ["Lithuanian", "литовский"],
    lu: ["Luba-Katanga", "луба-катанга"],
    lv: ["Latvian", "латышский"],
    mg: ["Malagasy", "малагасийский"],
    mh: ["Marshallese", "маршалльский"],
    mi: ["Māori", "маори"],
    mk: ["Macedonian", "македонский"],
    ml: ["Malayalam", "малаялам"],
    mn: ["Mongolian", "монгольский"],
    mr: ["Marathi", "маратхи"],
    ms: ["Malay", "малайский"],
    mt: ["Maltese", "мальтийский"],
    my: ["Burmese", "бирманский"],
    na: ["Nauru", "науру"],
    nb: ["Norwegian Bokmål", "норвежский букмол"],
    nd: ["North Ndebele", "северный ндебеле"],
    ne: ["Nepali", "непальский"],
    ng: ["Ndonga", "ндонга"],
    nl: ["Dutch", "нидерландский"],
    nn: ["Norwegian Nynorsk", "нюнорск"],
    no: ["Norwegian", "норвежский"],
    nr: ["South Ndebele", "южный ндебеле"],
    nv: ["Navajo", "навахо"],
    ny: ["Nyanja", "ньянджа"],
    oc: ["Occitan", "окситанский"],
    oj: ["Ojibwa", "оджибва"],
    om: ["Oromo", "оромо"],
    or: ["Odia", "ория"],
    os: ["Ossetic", "осетинский"],
    pa: ["Punjabi", "панджаби"],
    pi: ["Pali", "пали"],
    pl: ["Polish", "польский"],
    ps: ["Pashto", "пушту"],
    pt: ["Portuguese", "португальский"],
    qu: ["Quechua", "кечуа"],
    rm: ["Romansh", "романшский"],
    rn: ["Rundi", "рунди"],
    ro: ["Romanian", "румынский"],
    ru: ["Russian", "русский"],
    rw: ["Kinyarwanda", "киньяруанда"],
    sa: ["Sanskrit", "санскрит"],
    sc: ["Sardinian", "сардинский"],
    sd: ["Sindhi", "синдхи"],
    se: ["Northern Sami", "северносаамский"],
    sg: ["Sango", "санго"],
    si: ["Sinhala", "сингальский"],
    sk: ["Slovak", "словацкий"],
    sl: ["Slovenian", "словенский"],
    sm: ["Samoan", "самоанский"],
    sn: ["Shona", "шона"],
    so: ["Somali", "сомали"],
    sq: ["Albanian", "албанский"],
    sr: ["Serbian", "сербский"],
    ss: ["Swati", "свази"],
    st: ["Southern Sotho", "южный сото"],
    su: ["Sundanese", "сунданский"],
    sv: ["Swedish", "шведский"],
    sw: ["Swahili", "суахили"],
    ta: ["Tamil", "тамильский"],
    te: ["Telugu", "телугу"],
    tg: ["Tajik", "таджикский"],
    th: ["Thai", "тайский"],
    ti: ["Tigrinya", "тигринья"],
    tk: ["Turkmen", "туркменский"],
    tl: ["Filipino", "филиппинский"],
    tn: ["Tswana", "тсвана"],
    to: ["Tongan", "тонганский"],
    tr: ["Turkish", "турецкий"],
    ts: ["Tsonga", "тсонга"],
    tt: ["Tatar", "татарский"],
    tw: ["Akan", "акан"],
    ty: ["Tahitian", "таитянский"],
    ug: ["Uyghur", "уйгурский"],
    uk: ["Ukrainian", "украинский"],
    ur: ["Urdu", "урду"],
    uz: ["Uzbek", "узбекский"],
    ve: ["Venda", "венда"],
    vi: ["Vietnamese", "вьетнамский"],
    vo: ["Volapük", "волапюк"],
    wa: ["Walloon", "валлонский"],
    wo: ["Wolof", "волоф"],
    xh: ["Xhosa", "коса"],
    yi: ["Yiddish", "идиш"],
    yo: ["Yoruba", "йоруба"],
    za: ["Zhuang", "чжуань"],
    zh: ["Chinese", "китайский"],
    zu: ["Zulu", "зулу"],
};
const locale=typeof navigator==='undefined'?'en':navigator.language;
const localized=new Intl.DisplayNames(locale,{type:'language'});
export const languageLabel=(code:string)=>{
    const label=localized.of(code);
    return label && label!==code ? label : labels[code]?.[/^ru\b/.test(locale)?1:0] || code;
};
for(const [code,[englishName]] of Object.entries(labels)){
    if(ALL_LANGUAGES.some(x=>x.code===code))continue;
    const nativeName=new Intl.DisplayNames([code,'en'],{type:'language'}).of(code);
    ALL_LANGUAGES.push({code,englishName,flag:'🌐',name:nativeName && nativeName!==code ? nativeName : englishName});
}

export const findLanguage = (code: string | null | undefined): LanguageOption | null =>
    code ? ALL_LANGUAGES.find((lang) => lang.code === code) || null : null;

/** Used only for fresh settings; a saved choice still wins during hydration. */
export const getDefaultTranslationLanguage = (
    locales: readonly string[] = typeof navigator !== 'undefined'
        ? (navigator.languages?.length ? navigator.languages : [navigator.language])
        : ['en'],
): string => {
    for (const locale of locales) {
        const base = locale.toLowerCase().split(/[-_]/)[0];
        const code = ({ nb: 'no', nn: 'no', iw: 'he', in: 'id' } as Record<string, string>)[base] || base;
        if (findLanguage(code)) return code;
    }
    return 'en';
};

export const filterLanguages = (search: string): LanguageOption[] => {
    const query = search.trim().toLowerCase();
    if (!query) return ALL_LANGUAGES;
    return ALL_LANGUAGES.filter(
        (lang) =>
            languageLabel(lang.code).toLowerCase().includes(query) ||
            lang.name.toLowerCase().includes(query) ||
            lang.englishName.toLowerCase().includes(query) ||
            lang.code.toLowerCase().includes(query)
    );
};

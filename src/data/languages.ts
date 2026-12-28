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
const codes = 'aa ab ae af ak am an ar as av ay az ba be bg bh bi bm bn bo br bs ca ce ch co cr cs cu cv cy da de dv dz ee el en eo es et eu fa ff fi fj fo fr fy ga gd gl gn gu gv ha he hi ho hr ht hu hy hz ia id ie ig ii ik io is it iu ja jv ka kg ki kj kk kl km kn ko kr ks ku kv kw ky la lb lg li ln lo lt lu lv mg mh mi mk ml mn mr ms mt my na nb nd ne ng nl nn no nr nv ny oc oj om or os pa pi pl ps pt qu rm rn ro ru rw sa sc sd se sg si sk sl sm sn so sq sr ss st su sv sw ta te tg th ti tk tl tn to tr ts tt tw ty ug uk ur uz ve vi vo wa wo xh yi yo za zh zu'.split(' ');
const english = new Intl.DisplayNames(['en'],{type:'language'});
const localized = new Intl.DisplayNames(typeof navigator==='undefined'?'en':navigator.language,{type:'language'});
export const languageLabel=(code:string)=>localized.of(code)||code;
for (const code of codes) {
    if (ALL_LANGUAGES.some(x=>x.code===code)) continue;
    const englishName=english.of(code) || code;
    ALL_LANGUAGES.push({code,englishName,flag:'🌐',name:new Intl.DisplayNames([code,'en'],{type:'language'}).of(code) || englishName});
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
            (localized.of(lang.code)||'').toLowerCase().includes(query) ||
            lang.name.toLowerCase().includes(query) ||
            lang.englishName.toLowerCase().includes(query) ||
            lang.code.toLowerCase().includes(query)
    );
};

/**
 * Moteur d'Internationalisation Multi-Langues (i18n) — Kaona Darkroom v1.0.0
 * - Langue par défaut : Anglais (`en`) lorsqu'aucune langue OS prise en charge n'est détectée.
 * - Mode par défaut : `'auto'` (détection automatique de la langue du système d'exploitation / installateur).
 * - Pack Étendu Kaona Suite — 15 langues officielles :
 *   English (`en`), Français (`fr`), Español (`es`), Deutsch (`de`), Italiano (`it`),
 *   Português (`pt`), Nederlands (`nl`), Polski (`pl`), Türkçe (`tr`), Русский (`ru`),
 *   العربية (`ar` — RTL), Svenska (`sv`), 日本語 (`ja`), 한국어 (`ko`), 简体中文 (`zh`).
 */

export const LANG_STORAGE_KEY = 'kaona:locale';
const LEGACY_LANG_STORAGE_KEY = 'kaona_darkroom_lang_pref_v1';
export const DEFAULT_FALLBACK_LANGUAGE = 'en';

export const SUPPORTED_LANGUAGES = [
    { code: 'en', nativeName: 'English', englishName: 'English (Default)', flag: '🇬🇧', nsis: 'English', rtl: false },
    { code: 'fr', nativeName: 'Français', englishName: 'French', flag: '🇫🇷', nsis: 'French', rtl: false },
    { code: 'es', nativeName: 'Español', englishName: 'Spanish', flag: '🇪🇸', nsis: 'SpanishInternational', rtl: false },
    { code: 'de', nativeName: 'Deutsch', englishName: 'German', flag: '🇩🇪', nsis: 'German', rtl: false },
    { code: 'it', nativeName: 'Italiano', englishName: 'Italian', flag: '🇮🇹', nsis: 'Italian', rtl: false },
    { code: 'pt', nativeName: 'Português', englishName: 'Portuguese', flag: '🇵🇹', nsis: 'PortugueseBR', rtl: false },
    { code: 'nl', nativeName: 'Nederlands', englishName: 'Dutch', flag: '🇳🇱', nsis: 'Dutch', rtl: false },
    { code: 'pl', nativeName: 'Polski', englishName: 'Polish', flag: '🇵🇱', nsis: 'Polish', rtl: false },
    { code: 'tr', nativeName: 'Türkçe', englishName: 'Turkish', flag: '🇹🇷', nsis: 'Turkish', rtl: false },
    { code: 'ru', nativeName: 'Русский', englishName: 'Russian', flag: '🇷🇺', nsis: 'Russian', rtl: false },
    { code: 'ar', nativeName: 'العربية', englishName: 'Arabic (RTL)', flag: '🇸🇦', nsis: 'Arabic', rtl: true },
    { code: 'sv', nativeName: 'Svenska', englishName: 'Swedish', flag: '🇸🇪', nsis: 'Swedish', rtl: false },
    { code: 'ja', nativeName: '日本語', englishName: 'Japanese', flag: '🇯🇵', nsis: 'Japanese', rtl: false },
    { code: 'ko', nativeName: '한국어', englishName: 'Korean', flag: '🇰🇷', nsis: 'Korean', rtl: false },
    { code: 'zh', nativeName: '简体中文', englishName: 'Simplified Chinese', flag: '🇨🇳', nsis: 'SimpChinese', rtl: false },
];

const SUPPORTED_CODE_SET = new Set(SUPPORTED_LANGUAGES.map((l) => l.code));

let currentPreference = 'auto';
let detectedOsLocale = '';
let activeLanguage = DEFAULT_FALLBACK_LANGUAGE;

/**
 * Normalise un identifiant de locale (ex. "fr-FR", "es_MX.UTF-8", "zh-Hans-CN", "pt-BR")
 * vers un code supporté (`en`, `fr`, `es`, `de`, `it`, `pt`, `ja`, `ko`, `zh`, `nl`, `pl`) ou `null`.
 */
export function matchSupportedLocale(rawLocale) {
    if (!rawLocale || typeof rawLocale !== 'string') return null;
    const cleaned = rawLocale.trim().toLowerCase().replace(/_/g, '-').split('.')[0];
    if (!cleaned || cleaned === 'c' || cleaned === 'posix') return null;
    const primary = cleaned.split('-')[0];
    if (SUPPORTED_CODE_SET.has(primary)) return primary;
    return null;
}

/**
 * Résout la langue active de l'application :
 * - Si `preference` est un code explicite supporté (`'en'`, `'fr'`, `'ja'`, etc.), le retourne directement.
 * - Si `preference === 'auto'` (ou invalide), inspecte dans l'ordre les locales détectées (OS Rust Win32 / POSIX, puis `navigator.languages`).
 * - Par défaut absolu, retourne `'en'` (Anglais) si aucune locale supportée ne correspond.
 */
export function resolveAppLanguage(preference = 'auto', candidateLocales = []) {
    if (preference && preference !== 'auto' && SUPPORTED_CODE_SET.has(preference)) {
        return preference;
    }
    const list = Array.isArray(candidateLocales) ? candidateLocales : [candidateLocales];
    for (const loc of list) {
        const matched = matchSupportedLocale(loc);
        if (matched) return matched;
    }
    return DEFAULT_FALLBACK_LANGUAGE; // 'en'
}

export function getLanguageMeta(code) {
    return SUPPORTED_LANGUAGES.find((l) => l.code === code) || SUPPORTED_LANGUAGES[0];
}

export function getLanguagePreference() {
    return currentPreference;
}

export function getDetectedOsLanguage() {
    return matchSupportedLocale(detectedOsLocale) || DEFAULT_FALLBACK_LANGUAGE;
}

export function getCurrentLanguage() {
    return activeLanguage;
}

function collectBrowserLocales(extraOsLocale = '') {
    const out = [];
    if (extraOsLocale) out.push(extraOsLocale);
    if (typeof navigator !== 'undefined') {
        if (Array.isArray(navigator.languages)) out.push(...navigator.languages);
        if (navigator.language) out.push(navigator.language);
    }
    return out;
}

function applyDocumentLangAndDir(code) {
    if (typeof document !== 'undefined' && document.documentElement) {
        document.documentElement.lang = code;
        document.documentElement.dir = code === 'ar' ? 'rtl' : 'ltr';
    }
}

/**
 * Initialise la langue au démarrage à partir du `localStorage` (`kaona:locale`) et de la locale système OS (`get_system_locale`).
 */
export function initI18n(osLocale = '') {
    if (osLocale) detectedOsLocale = osLocale;
    let savedPref = 'auto';
    try {
        if (typeof localStorage !== 'undefined') {
            const raw = localStorage.getItem(LANG_STORAGE_KEY) || localStorage.getItem(LEGACY_LANG_STORAGE_KEY);
            if (raw && (raw === 'auto' || SUPPORTED_CODE_SET.has(raw))) {
                savedPref = raw;
                localStorage.setItem(LANG_STORAGE_KEY, raw);
            }
        }
    } catch {
        // Environnement sans localStorage (tests Node)
    }
    currentPreference = savedPref;
    activeLanguage = resolveAppLanguage(currentPreference, collectBrowserLocales(detectedOsLocale));
    applyDocumentLangAndDir(activeLanguage);
    return activeLanguage;
}

/**
 * Change la préférence de langue (`'auto'` ou code ISO supporté), la persiste sous `kaona:locale` et met à jour `<html lang dir>`.
 */
export function setLanguagePreference(nextPref = 'auto') {
    const validPref = (nextPref === 'auto' || SUPPORTED_CODE_SET.has(nextPref)) ? nextPref : DEFAULT_FALLBACK_LANGUAGE;
    currentPreference = validPref;
    try {
        if (typeof localStorage !== 'undefined') {
            localStorage.setItem(LANG_STORAGE_KEY, validPref);
        }
    } catch {
        // Ignorer en mode headless
    }
    activeLanguage = resolveAppLanguage(validPref, collectBrowserLocales(detectedOsLocale));
    applyDocumentLangAndDir(activeLanguage);
    return activeLanguage;
}

// ---------------------------------------------------------------------------
// Dictionnaire Clés UI Directes (`t(key)`) pour les nouveaux composants
// ---------------------------------------------------------------------------

const KEY_TRANSLATIONS = {
    'settings.language.section': {
        en: 'Interface Language & Regional Detection',
        fr: 'Langue de l’interface & Détection système',
        es: 'Idioma de la interfaz y detección del sistema',
        de: 'Oberflächensprache & Systemerkennung',
        it: 'Lingua dell’interfaccia e rilevamento di sistema',
        pt: 'Idioma da interface e deteção do sistema',
        nl: 'Interfacetaal & systeemdetectie',
        pl: 'Język interfejsu i wykrywanie systemu',
        tr: 'Arayüz Dili ve Sistem Algılama',
        ru: 'Язык интерфейса и автоопределение ОС',
        ar: 'لغة الواجهة والاكتشاف التلقائي للنظام',
        sv: 'Gränssnittsspråk & systemdetektering',
        ja: 'インターフェース言語とOS自動検出',
        ko: '인터페이스 언어 및 OS 자동 감지',
        zh: '界面语言与系统自动检测',
    },
    'settings.language.desc': {
        en: 'Default language is English, with automatic OS language detection on first launch.',
        fr: 'L’anglais est la langue par défaut, avec détection automatique de la langue du système à l’installation.',
        es: 'El inglés es el idioma predeterminado, con detección automática del idioma del sistema al instalar.',
        de: 'Standardsprache ist Englisch, mit automatischer Erkennung der Betriebssystemsprache bei der Installation.',
        it: 'L’inglese è la lingua predefinita, con rilevamento automatico della lingua del sistema all’installazione.',
        pt: 'O inglês é o idioma padrão, com deteção automática do idioma do sistema na instalação.',
        nl: 'Standaardtaal is Engels, met automatische detectie van de systeemtaal bij installatie.',
        pl: 'Domyślnym językiem jest angielski, z automatycznym wykrywaniem języka systemu podczas instalacji.',
        tr: 'Varsayılan dil İngilizcedir ve kurulumda işletim sistemi dili otomatik olarak algılanır.',
        ru: 'Язык по умолчанию — английский, с автоматическим определением языка системы при установке.',
        ar: 'اللغة الافتراضية هي الإنجليزية، مع اكتشاف تلقائي للغة نظام التشغيل عند التثبيت.',
        sv: 'Standardspråket är engelska, med automatisk detektering av systemets språk vid installation.',
        ja: 'デフォルト言語は英語で、インストール・初回起動時にOSの言語を自動検出します。',
        ko: '기본 언어는 영어이며 설치 및 첫 실행 시 운영체제 언어를 자동으로 감지합니다.',
        zh: '默认语言为英语，安装及首次启动时会自动检测操作系统语言。',
    },
    'settings.language.auto': {
        en: '🌐 Automatic (OS Detection — {detected})',
        fr: '🌐 Automatique (Détection OS — {detected})',
        es: '🌐 Automático (Detección SO — {detected})',
        de: '🌐 Automatisch (OS-Erkennung — {detected})',
        it: '🌐 Automatico (Rilevamento OS — {detected})',
        pt: '🌐 Automático (Deteção SO — {detected})',
        nl: '🌐 Automatisch (OS-detectie — {detected})',
        pl: '🌐 Automatycznie (Wykrywanie OS — {detected})',
        tr: '🌐 Otomatik (İS Algılama — {detected})',
        ru: '🌐 Автоматически (Язык ОС — {detected})',
        ar: '🌐 تلقائي (اكتشاف النظام — {detected})',
        sv: '🌐 Automatisk (OS-detektering — {detected})',
        ja: '🌐 自動検出 (OS言語 — {detected})',
        ko: '🌐 자동 감지 (OS 언어 — {detected})',
        zh: '🌐 自动检测 (系统语言 — {detected})',
    },
    'settings.language.applied': {
        en: 'Language switched to {lang}',
        fr: 'Langue basculée vers {lang}',
        es: 'Idioma cambiado a {lang}',
        de: 'Sprache geändert auf {lang}',
        it: 'Lingua cambiata in {lang}',
        pt: 'Idioma alterado para {lang}',
        nl: 'Taal gewijzigd naar {lang}',
        pl: 'Zmieniono język na {lang}',
        tr: 'Dil {lang} olarak değiştirildi',
        ru: 'Язык переключён на {lang}',
        ar: 'تم تغيير اللغة إلى {lang}',
        sv: 'Språk ändrat till {lang}',
        ja: '表示言語を {lang} に切り替えました',
        ko: '언어가 {lang}(으)로 변경되었습니다',
        zh: '界面语言已切换为 {lang}',
    },
    'topbar.facet.darkroom': {
        en: 'Develop',
        fr: 'Develop',
        es: 'Cuarto Oscuro',
        de: 'Dunkelkammer',
        it: 'Camera Oscura',
        pt: 'Câmara Escura',
        nl: 'Donkere Kamer',
        pl: 'Ciemnia',
        tr: 'Karanlık Oda',
        ru: 'Фотолаборатория',
        ar: 'الغرفة المظلمة',
        sv: 'Mörkrum',
        ja: '現像ルーム',
        ko: '다크룸',
        zh: '暗房工作室',
    },
    'topbar.facet.kalk': {
        en: 'Layer Studio',
        fr: 'Atelier Calques',
        es: 'Estudio de Capas',
        de: 'Ebenen-Studio',
        it: 'Studio Livelli',
        pt: 'Estúdio de Camadas',
        nl: 'Lagenstudio',
        pl: 'Studio Warstw',
        tr: 'Katman Stüdyosu',
        ru: 'Студия слоёв',
        ar: 'استوديو الطبقات',
        sv: 'Lagerstudio',
        ja: 'レイヤースタジオ',
        ko: '레이어 스튜디오',
        zh: '图层工作室',
    },
    'bug.button': {
        en: 'Report a Bug',
        fr: 'Signaler un bug',
        es: 'Informar de un error',
        de: 'Fehler melden',
        it: 'Segnala un bug',
        pt: 'Comunicar um erro',
        nl: 'Een bug melden',
        pl: 'Zgłoś błąd',
        tr: 'Hata Bildir',
        ru: 'Сообщить об ошибке',
        ar: 'الإبلاغ عن خطأ',
        sv: 'Rapportera en bugg',
        ja: 'バグを報告',
        ko: '버그 신고',
        zh: '报告错误',
    },
    'bug.modal.title': {
        en: 'Report a Bug — Kaona Frame',
        fr: 'Signaler un bug — Kaona Frame',
        es: 'Informar de un error — Kaona Frame',
        de: 'Fehler melden — Kaona Frame',
        it: 'Segnala un bug — Kaona Frame',
        pt: 'Comunicar um erro — Kaona Frame',
        nl: 'Een bug melden — Kaona Frame',
        pl: 'Zgłoś błąd — Kaona Frame',
        tr: 'Hata Bildir — Kaona Frame',
        ru: 'Сообщить об ошибке — Kaona Frame',
        ar: 'الإبلاغ عن خطأ — Kaona Frame',
        sv: 'Rapportera en bugg — Kaona Frame',
        ja: 'バグを報告 — Kaona Frame',
        ko: '버그 신고 — Kaona Frame',
        zh: '报告错误 — Kaona Frame',
    },
    'bug.modal.subtitle': {
        en: "Describe what happened. The report goes straight to the Kaona team.",
        fr: "Décris ce qui s’est passé. Le rapport part directement à l’équipe Kaona.",
        es: "Describe lo que ha pasado. El informe llega directamente al equipo de Kaona.",
        de: "Beschreibe, was passiert ist. Der Bericht geht direkt an das Kaona-Team.",
        it: "Descrivi cosa è successo. Il rapporto arriva direttamente al team Kaona.",
        pt: "Descreva o que aconteceu. O relatório vai diretamente para a equipa Kaona.",
        nl: "Beschrijf wat er gebeurde. Het rapport gaat direct naar het Kaona-team.",
        pl: "Opisz, co się stało. Zgłoszenie trafi bezpośrednio do zespołu Kaona.",
        tr: "Ne olduğunu anlat. Rapor doğrudan Kaona ekibine gider.",
        ru: "Опишите, что произошло. Отчёт попадёт прямо к команде Kaona.",
        ar: "صف ما حدث. يصل التقرير مباشرة إلى فريق Kaona.",
        sv: "Beskriv vad som hände. Rapporten går direkt till Kaona-teamet.",
        ja: "何が起きたかを説明してください。レポートは Kaona チームに直接届きます。",
        ko: "무슨 일이 있었는지 설명해 주세요. 보고서는 Kaona 팀에 바로 전달됩니다.",
        zh: "请描述发生了什么。报告会直接发送给 Kaona 团队。",
    },
    'bug.modal.category': {
        en: "Category",
        fr: "Catégorie",
        es: "Categoría",
        de: "Kategorie",
        it: "Categoria",
        pt: "Categoria",
        nl: "Categorie",
        pl: "Kategoria",
        tr: "Kategori",
        ru: "Категория",
        ar: "الفئة",
        sv: "Kategori",
        ja: "カテゴリ",
        ko: "분류",
        zh: "类别",
    },
    'bug.cat.bug': {
        en: "Bug",
        fr: "Bug",
        es: "Error",
        de: "Fehler",
        it: "Bug",
        pt: "Erro",
        nl: "Bug",
        pl: "Błąd",
        tr: "Hata",
        ru: "Ошибка",
        ar: "خطأ",
        sv: "Bugg",
        ja: "バグ",
        ko: "버그",
        zh: "错误",
    },
    'bug.cat.crash': {
        en: "Crash or freeze",
        fr: "Plantage ou blocage",
        es: "Cierre o bloqueo",
        de: "Absturz oder Hänger",
        it: "Arresto o blocco",
        pt: "Falha ou bloqueio",
        nl: "Crash of vastloper",
        pl: "Awaria lub zawieszenie",
        tr: "Çökme veya donma",
        ru: "Сбой или зависание",
        ar: "تعطل أو تجمد",
        sv: "Krasch eller frysning",
        ja: "クラッシュ・フリーズ",
        ko: "충돌 또는 멈춤",
        zh: "崩溃或卡死",
    },
    'bug.cat.ui': {
        en: "Interface",
        fr: "Interface",
        es: "Interfaz",
        de: "Oberfläche",
        it: "Interfaccia",
        pt: "Interface",
        nl: "Interface",
        pl: "Interfejs",
        tr: "Arayüz",
        ru: "Интерфейс",
        ar: "الواجهة",
        sv: "Gränssnitt",
        ja: "インターフェース",
        ko: "인터페이스",
        zh: "界面",
    },
    'bug.cat.performance': {
        en: "Performance",
        fr: "Performances",
        es: "Rendimiento",
        de: "Leistung",
        it: "Prestazioni",
        pt: "Desempenho",
        nl: "Prestaties",
        pl: "Wydajność",
        tr: "Performans",
        ru: "Производительность",
        ar: "الأداء",
        sv: "Prestanda",
        ja: "パフォーマンス",
        ko: "성능",
        zh: "性能",
    },
    'bug.cat.other': {
        en: "Other",
        fr: "Autre",
        es: "Otro",
        de: "Sonstiges",
        it: "Altro",
        pt: "Outro",
        nl: "Overig",
        pl: "Inne",
        tr: "Diğer",
        ru: "Другое",
        ar: "أخرى",
        sv: "Övrigt",
        ja: "その他",
        ko: "기타",
        zh: "其他",
    },
    'bug.modal.message': {
        en: "Message",
        fr: "Message",
        es: "Mensaje",
        de: "Nachricht",
        it: "Messaggio",
        pt: "Mensagem",
        nl: "Bericht",
        pl: "Wiadomość",
        tr: "Mesaj",
        ru: "Сообщение",
        ar: "الرسالة",
        sv: "Meddelande",
        ja: "メッセージ",
        ko: "메시지",
        zh: "描述",
    },
    'bug.modal.placeholder': {
        en: "What did you do, what did you expect, what happened?",
        fr: "Ce que tu faisais, ce que tu attendais, ce qui s’est passé…",
        es: "¿Qué hacías, qué esperabas, qué pasó?",
        de: "Was hast du getan, was hast du erwartet, was ist passiert?",
        it: "Cosa stavi facendo, cosa ti aspettavi, cosa è successo?",
        pt: "O que fazia, o que esperava, o que aconteceu?",
        nl: "Wat deed je, wat verwachtte je, wat gebeurde er?",
        pl: "Co robiłeś, czego oczekiwałeś, co się stało?",
        tr: "Ne yapıyordun, ne bekliyordun, ne oldu?",
        ru: "Что вы делали, чего ожидали, что произошло?",
        ar: "ماذا كنت تفعل، وماذا توقعت، وماذا حدث؟",
        sv: "Vad gjorde du, vad förväntade du dig, vad hände?",
        ja: "何をしていたか、何を期待したか、何が起きたか",
        ko: "무엇을 하고 있었고, 무엇을 기대했고, 무슨 일이 있었나요?",
        zh: "你在做什么，预期是什么，实际发生了什么？",
    },
    'bug.modal.contact': {
        en: "Contact (optional)",
        fr: "Contact (facultatif)",
        es: "Contacto (opcional)",
        de: "Kontakt (optional)",
        it: "Contatto (facoltativo)",
        pt: "Contacto (opcional)",
        nl: "Contact (optioneel)",
        pl: "Kontakt (opcjonalnie)",
        tr: "İletişim (isteğe bağlı)",
        ru: "Контакт (необязательно)",
        ar: "جهة الاتصال (اختياري)",
        sv: "Kontakt (valfritt)",
        ja: "連絡先（任意）",
        ko: "연락처 (선택)",
        zh: "联系方式（可选）",
    },
    'bug.modal.contactPlaceholder': {
        en: "Email or Discord handle",
        fr: "E-mail ou pseudo Discord",
        es: "Correo o usuario de Discord",
        de: "E-Mail oder Discord-Name",
        it: "E-mail o nome Discord",
        pt: "E-mail ou utilizador Discord",
        nl: "E-mail of Discord-naam",
        pl: "E-mail lub nazwa Discord",
        tr: "E-posta veya Discord adı",
        ru: "E-mail или ник в Discord",
        ar: "البريد الإلكتروني أو اسم Discord",
        sv: "E-post eller Discord-namn",
        ja: "メールまたは Discord ID",
        ko: "이메일 또는 Discord 아이디",
        zh: "邮箱或 Discord 用户名",
    },
    'bug.modal.cancel': {
        en: "Cancel",
        fr: "Annuler",
        es: "Cancelar",
        de: "Abbrechen",
        it: "Annulla",
        pt: "Cancelar",
        nl: "Annuleren",
        pl: "Anuluj",
        tr: "İptal",
        ru: "Отмена",
        ar: "إلغاء",
        sv: "Avbryt",
        ja: "キャンセル",
        ko: "취소",
        zh: "取消",
    },
    'bug.modal.send': {
        en: "Send",
        fr: "Envoyer",
        es: "Enviar",
        de: "Senden",
        it: "Invia",
        pt: "Enviar",
        nl: "Versturen",
        pl: "Wyślij",
        tr: "Gönder",
        ru: "Отправить",
        ar: "إرسال",
        sv: "Skicka",
        ja: "送信",
        ko: "보내기",
        zh: "发送",
    },
    'bug.modal.sending': {
        en: "Sending…",
        fr: "Envoi…",
        es: "Enviando…",
        de: "Wird gesendet…",
        it: "Invio…",
        pt: "A enviar…",
        nl: "Versturen…",
        pl: "Wysyłanie…",
        tr: "Gönderiliyor…",
        ru: "Отправка…",
        ar: "جارٍ الإرسال…",
        sv: "Skickar…",
        ja: "送信中…",
        ko: "보내는 중…",
        zh: "正在发送…",
    },
    'bug.modal.tooShort': {
        en: "Please write at least 8 characters.",
        fr: "Écris au moins 8 caractères.",
        es: "Escribe al menos 8 caracteres.",
        de: "Bitte mindestens 8 Zeichen schreiben.",
        it: "Scrivi almeno 8 caratteri.",
        pt: "Escreva pelo menos 8 caracteres.",
        nl: "Schrijf minstens 8 tekens.",
        pl: "Napisz co najmniej 8 znaków.",
        tr: "En az 8 karakter yazın.",
        ru: "Напишите не менее 8 символов.",
        ar: "اكتب 8 أحرف على الأقل.",
        sv: "Skriv minst 8 tecken.",
        ja: "8 文字以上入力してください。",
        ko: "8자 이상 입력해 주세요.",
        zh: "请至少输入 8 个字符。",
    },
    'service.notConfigured': {
        en: 'This service is not set up in this build.', fr: 'Ce service n’est pas configuré dans cette version.', es: 'Este servicio no está configurado en esta versión.', de: 'Dieser Dienst ist in dieser Version nicht eingerichtet.', it: 'Questo servizio non è configurato in questa versione.', pt: 'Este serviço não está configurado nesta versão.', nl: 'Deze dienst is in deze versie niet ingesteld.', pl: 'Ta usługa nie jest skonfigurowana w tej wersji.', tr: 'Bu hizmet bu sürümde yapılandırılmamış.', ru: 'Эта служба не настроена в этой версии.', ar: 'هذه الخدمة غير مُعدّة في هذا الإصدار.', sv: 'Den här tjänsten är inte konfigurerad i den här versionen.', ja: 'このサービスはこのバージョンでは設定されていません。', ko: '이 서비스는 이 버전에 설정되어 있지 않습니다.', zh: '此版本未配置该服务。',
    },
    'bug.modal.error': {
        en: "Sending failed. Check your connection and try again.",
        fr: "L’envoi a échoué. Vérifie ta connexion et réessaie.",
        es: "El envío ha fallado. Comprueba tu conexión e inténtalo de nuevo.",
        de: "Senden fehlgeschlagen. Prüfe deine Verbindung und versuche es erneut.",
        it: "Invio non riuscito. Controlla la connessione e riprova.",
        pt: "O envio falhou. Verifique a ligação e tente novamente.",
        nl: "Versturen mislukt. Controleer je verbinding en probeer het opnieuw.",
        pl: "Wysyłanie nie powiodło się. Sprawdź połączenie i spróbuj ponownie.",
        tr: "Gönderilemedi. Bağlantını kontrol edip tekrar dene.",
        ru: "Не удалось отправить. Проверьте соединение и повторите.",
        ar: "فشل الإرسال. تحقق من اتصالك وحاول مرة أخرى.",
        sv: "Det gick inte att skicka. Kontrollera anslutningen och försök igen.",
        ja: "送信に失敗しました。接続を確認してもう一度お試しください。",
        ko: "전송에 실패했습니다. 연결을 확인하고 다시 시도해 주세요.",
        zh: "发送失败。请检查网络连接后重试。",
    },
    'bug.modal.sent': {
        en: 'Thank you! Your report has been delivered to the Kaona team.',
        fr: 'Merci ! Votre signalement a bien été transmis à l’équipe Kaona.',
        es: '¡Gracias! Tu informe ha sido enviado al equipo Kaona.',
        de: 'Danke! Dein Bericht wurde an das Kaona-Team gesendet.',
        it: 'Grazie! La tua segnalazione è stata inviata al team Kaona.',
        pt: 'Obrigado! O seu relatório foi enviado à equipa Kaona.',
        nl: 'Bedankt! Je melding is verzonden naar het Kaona-team.',
        pl: 'Dziękujemy! Twoje zgłoszenie zostało wysłane do zespołu Kaona.',
        tr: 'Teşekkürler! Bildiriminiz Kaona ekibine iletildi.',
        ru: 'Спасибо! Ваш отчёт отправлен команде Kaona.',
        ar: 'شكراً لك! تم إرسال بلاغك إلى فريق Kaona.',
        sv: 'Tack! Din rapport har skickats till Kaona-teamet.',
        ja: 'ありがとうございます！報告が Kaona チームに送信されました。',
        ko: '감사합니다! 신고 내용이 Kaona 팀에 전달되었습니다。',
        zh: '感谢反馈！您的报告已发送至 Kaona 团队。',
    },
    'settings.legacyFreeTransform': {
        en: 'Use Legacy Free Transform (Ctrl+T: free resize by default, hold Shift for proportional scale)',
        fr: 'Utiliser la Transformation libre héritée (Ctrl+T : déformation libre par défaut, maintenir Shift pour conserver les proportions)',
        es: 'Usar Transformación libre heredada (Ctrl+T: libre por defecto, mantener Shift para escala proporcional)',
        de: 'Klassisches Freies Transformieren verwenden (Strg+T: frei standardmäßig, Umschalttaste für proportional)',
        it: 'Usa Trasformazione libera legacy (Ctrl+T: libera per impostazione predefinita, tieni premuto Maiusc per proporzionale)',
        pt: 'Usar Transformação Livre Legada (Ctrl+T: livre por padrão, manter Shift para escala proporcional)',
        nl: 'Verouderde Vrije Transformatie gebruiken (Ctrl+T: standaard vrij, houd Shift ingedrukt voor proportioneel)',
        pl: 'Użyj klasycznego przekształcania swobodnego (Ctrl+T: swobodnie domyślnie, przytrzymaj Shift dla proporcji)',
        tr: 'Eski Serbest Dönüştürmeyi Kullan (Ctrl+T: varsayılan serbest, orantılı ölçek için Shift tuşunu basılı tutun)',
        ru: 'Использовать классическое свободное трансформирование (Ctrl+T: свободное по умолчанию, Shift — пропорционально)',
        ar: 'استخدام التحويل الحر الكلاسيكي (Ctrl+T: تغيير الحجم الحر افتراضيًا، مع الضغط على Shift للحفاظ على النسب)',
        sv: 'Använd klassisk fri omformning (Ctrl+T: fri som standard, håll ned Shift för proportionell skalning)',
        ja: '従来の自由変形を使用 (Ctrl+T: デフォルトで自由変形、Shiftキーを押しながらで縦横比を固定)',
        ko: '레거시 자유 변형 사용 (Ctrl+T: 기본 자유 크기 조절, Shift 키를 누르면 비율 유지)',
        zh: '使用旧版自由变换 (Ctrl+T：默认自由缩放，按住 Shift 键等比例缩放)',
    },
    'menu.file': { en: 'File', fr: 'Fichier', es: 'Archivo', de: 'Datei', it: 'File', pt: 'Ficheiro', nl: 'Bestand', pl: 'Plik', tr: 'Dosya', ru: 'Файл', ar: 'ملف', sv: 'Arkiv', ja: 'ファイル', ko: '파일', zh: '文件' },
    'menu.edit': { en: 'Edit', fr: 'Édition', es: 'Edición', de: 'Bearbeiten', it: 'Modifica', pt: 'Editar', nl: 'Bewerken', pl: 'Edycja', tr: 'Düzen', ru: 'Редактирование', ar: 'تحرير', sv: 'Redigera', ja: '編集', ko: '편집', zh: '编辑' },
    'menu.image': { en: 'Image', fr: 'Image', es: 'Imagen', de: 'Bild', it: 'Immagine', pt: 'Imagem', nl: 'Afbeelding', pl: 'Obraz', tr: 'Görüntü', ru: 'Изображение', ar: 'صورة', sv: 'Bild', ja: 'イメージ', ko: '이미지', zh: '图像' },
    'menu.layer': { en: 'Layer', fr: 'Calque', es: 'Capa', de: 'Ebene', it: 'Livello', pt: 'Camada', nl: 'Laag', pl: 'Warstwa', tr: 'Katman', ru: 'Слои', ar: 'طبقة', sv: 'Lager', ja: 'レイヤー', ko: '레이어', zh: '图层' },
    'menu.type': { en: 'Type', fr: 'Texte', es: 'Texto', de: 'Schrift', it: 'Testo', pt: 'Texto', nl: 'Tekst', pl: 'Tekst', tr: 'Yazım', ru: 'Текст', ar: 'كتابة', sv: 'Text', ja: '書式', ko: '문자', zh: '文字' },
    'menu.select': { en: 'Select', fr: 'Sélection', es: 'Selección', de: 'Auswahl', it: 'Selezione', pt: 'Selecionar', nl: 'Selecteren', pl: 'Zaznaczanie', tr: 'Seç', ru: 'Выделение', ar: 'تحديد', sv: 'Markera', ja: '選択範囲', ko: '선택', zh: '选择' },
    'menu.plugins': { en: 'Plugins', fr: 'Plugins', es: 'Plugins', de: 'Plugins', it: 'Plugin', pt: 'Plugins', nl: 'Plugins', pl: 'Wtyczki', tr: 'Eklentiler', ru: 'Плагины', ar: 'الإضافات', sv: 'Plugins', ja: 'プラグイン', ko: '플러그인', zh: '插件' },
    'menu.filter': { en: 'Filter', fr: 'Filtre', es: 'Filtro', de: 'Filter', it: 'Filtro', pt: 'Filtro', nl: 'Filter', pl: 'Filtr', tr: 'Filtre', ru: 'Фильтр', ar: 'مرشح', sv: 'Filter', ja: 'フィルター', ko: '필터', zh: '滤镜' },
    'menu.view': { en: 'View', fr: 'Affichage', es: 'Vista', de: 'Ansicht', it: 'Visualizza', pt: 'Ver', nl: 'Weergave', pl: 'Widok', tr: 'Görünüm', ru: 'Просмотр', ar: 'عرض', sv: 'Visa', ja: '表示', ko: '보기', zh: '视图' },
    'menu.window': { en: 'Window', fr: 'Fenêtre', es: 'Ventana', de: 'Fenster', it: 'Finestra', pt: 'Janela', nl: 'Venster', pl: 'Okno', tr: 'Pencere', ru: 'Окно', ar: 'نافذة', sv: 'Fönster', ja: 'ウィンドウ', ko: '창', zh: '窗口' },
    'menu.help': { en: 'Help', fr: 'Aide', es: 'Ayuda', de: 'Hilfe', it: 'Aiuto', pt: 'Ajuda', nl: 'Help', pl: 'Pomoc', tr: 'Yardım', ru: 'Справка', ar: 'مساعدة', sv: 'Hjälp', ja: 'ヘルプ', ko: '도움말', zh: '帮助' },
    'status.saved': { en: 'Saved', fr: 'Enregistré', es: 'Guardado', de: 'Gespeichert', it: 'Salvato', pt: 'Guardado', nl: 'Opgeslagen', pl: 'Zapisano', tr: 'Kaydedildi', ru: 'Сохранено', ar: 'تم الحفظ', sv: 'Sparad', ja: '保存済み', ko: '저장됨', zh: '已保存' },
    'status.modified': { en: 'Modified', fr: 'Modifié', es: 'Modificado', de: 'Geändert', it: 'Modificato', pt: 'Modificado', nl: 'Gewijzigd', pl: 'Zmodyfikowano', tr: 'Değiştirildi', ru: 'Изменено', ar: 'مُعدَّل', sv: 'Ändrad', ja: '未保存の変更', ko: '수정됨', zh: '已修改' },
    'settings.uiScale': {
        en: 'Interface Scale (DPI / HiDPI Zoom: 75% – 200%)',
        fr: 'Échelle de l’interface (Zoom HiDPI : 75 % – 200 %)',
        es: 'Escala de interfaz (Zoom HiDPI: 75 % – 200 %)',
        de: 'Oberflächenskalierung (HiDPI-Zoom: 75 % – 200 %)',
        it: 'Scala interfaccia (Zoom HiDPI: 75 % – 200 %)',
        pt: 'Escala da interface (Zoom HiDPI: 75 % – 200 %)',
        nl: 'Interfaceschaal (HiDPI-zoom: 75 % – 200 %)',
        pl: 'Skala interfejsu (Powiększenie HiDPI: 75 % – 200 %)',
        tr: 'Arayüz Ölçeği (HiDPI Yakınlaştırma: %75 – %200)',
        ru: 'Масштаб интерфейса (HiDPI: 75 % – 200 %)',
        ar: 'مقياس الواجهة (تكبير HiDPI: 75% – 200%)',
        sv: 'Gränssnittsskala (HiDPI-zoom: 75 % – 200 %)',
        ja: 'インターフェース倍率 (HiDPI ズーム: 75% – 200%)',
        ko: '인터페이스 배율 (HiDPI 확대: 75% – 200%)',
        zh: '界面缩放比例 (HiDPI 缩放：75% – 200%)',
    },
    'settings.button': {
        en: 'Settings',
        fr: 'Paramètres',
        es: 'Ajustes',
        de: 'Einstellungen',
        it: 'Impostazioni',
        pt: 'Definições',
        nl: 'Instellingen',
        pl: 'Ustawienia',
        tr: 'Ayarlar',
        ru: 'Настройки',
        ar: 'الإعدادات',
        sv: 'Inställningar',
        ja: '設定',
        ko: '설정',
        zh: '设置',
    },
    'settings.reduceMotion': {
        en: 'Reduce animations (results appear straight away)',
        fr: 'Réduire les animations (le résultat s’affiche tout de suite)',
        es: 'Reducir las animaciones (el resultado aparece al instante)',
        de: 'Animationen reduzieren (das Ergebnis erscheint sofort)',
        it: 'Riduci le animazioni (il risultato appare subito)',
        pt: 'Reduzir as animações (o resultado aparece de imediato)',
        nl: 'Animaties beperken (het resultaat verschijnt meteen)',
        pl: 'Ogranicz animacje (wynik pojawia się od razu)',
        tr: 'Animasyonları azalt (sonuç hemen görünür)',
        ru: 'Меньше анимации (результат появляется сразу)',
        ar: 'تقليل الحركة (تظهر النتيجة مباشرةً)',
        sv: 'Minska animationer (resultatet visas direkt)',
        ja: 'アニメーションを減らす（結果をすぐに表示）',
        ko: '애니메이션 줄이기 (결과가 바로 표시됨)',
        zh: '减少动画（结果立即显示）',
    },
    'settings.livingCover': {
        en: 'Animated background',
        fr: 'Fond animé',
        es: 'Fondo animado',
        de: 'Animierter Hintergrund',
        it: 'Sfondo animato',
        pt: 'Fundo animado',
        nl: 'Geanimeerde achtergrond',
        pl: 'Animowane tło',
        tr: 'Animasyonlu arka plan',
        ru: 'Анимированный фон',
        ar: 'خلفية متحركة',
        sv: 'Animerad bakgrund',
        ja: 'アニメーション背景',
        ko: '애니메이션 배경',
        zh: '动态背景',
    },
    'settings.startup': {
        en: 'Startup',
        fr: 'Démarrage',
        es: 'Inicio',
        de: 'Start',
        it: 'Avvio',
        pt: 'Inicialização',
        nl: 'Opstarten',
        pl: 'Uruchamianie',
        tr: 'Başlangıç',
        ru: 'Запуск',
        ar: 'بدء التشغيل',
        sv: 'Start',
        ja: '起動',
        ko: '시작',
        zh: '启动',
    },
    'settings.accent': {
        en: 'Accent color',
        fr: 'Couleur d’accent',
        es: 'Color de acento',
        de: 'Akzentfarbe',
        it: 'Colore di accento',
        pt: 'Cor de destaque',
        nl: 'Accentkleur',
        pl: 'Kolor akcentu',
        tr: 'Vurgu rengi',
        ru: 'Цвет акцента',
        ar: 'لون التمييز',
        sv: 'Accentfärg',
        ja: 'アクセントカラー',
        ko: '강조 색상',
        zh: '强调色',
    },
    'shortcut.notSet': {
        en: 'Not set',
        fr: 'Non défini',
        es: 'Sin definir',
        de: 'Nicht festgelegt',
        it: 'Non definito',
        pt: 'Não definido',
        nl: 'Niet ingesteld',
        pl: 'Nie ustawiono',
        tr: 'Tanımlı değil',
        ru: 'Не задано',
        ar: 'غير محدد',
        sv: 'Inte angiven',
        ja: '未設定',
        ko: '설정 안 됨',
        zh: '未设置',
    },
    'settings.immichBridge': {
        en: 'Show the Immich bridge (mobile photo sync, advanced)',
        fr: 'Afficher le pont Immich (synchro des photos du mobile, avancé)',
        es: 'Mostrar el puente Immich (sincronización de fotos del móvil, avanzado)',
        de: 'Immich-Brücke anzeigen (Handyfoto-Sync, erweitert)',
        it: 'Mostra il ponte Immich (sincronizzazione foto dal telefono, avanzato)',
        pt: 'Mostrar a ponte Immich (sincronização de fotos do telemóvel, avançado)',
        nl: 'Immich-brug tonen (foto’s van telefoon synchroniseren, geavanceerd)',
        pl: 'Pokaż mostek Immich (synchronizacja zdjęć z telefonu, zaawansowane)',
        tr: 'Immich köprüsünü göster (telefon fotoğrafı eşitleme, gelişmiş)',
        ru: 'Показывать мост Immich (синхронизация фото с телефона, для опытных)',
        ar: 'إظهار جسر Immich (مزامنة صور الهاتف، متقدم)',
        sv: 'Visa Immich-bryggan (synk av mobilbilder, avancerat)',
        ja: 'Immich ブリッジを表示（スマホ写真の同期・上級者向け）',
        ko: 'Immich 브리지 표시 (휴대폰 사진 동기화, 고급)',
        zh: '显示 Immich 桥接（手机照片同步，高级）',
    },
    'account.kaonaId': {
        en: 'Kaona ID account',
        fr: 'Compte Kaona ID',
        es: 'Cuenta Kaona ID',
        de: 'Kaona-ID-Konto',
        it: 'Account Kaona ID',
        pt: 'Conta Kaona ID',
        nl: 'Kaona ID-account',
        pl: 'Konto Kaona ID',
        tr: 'Kaona ID hesabı',
        ru: 'Аккаунт Kaona ID',
        ar: 'حساب Kaona ID',
        sv: 'Kaona ID-konto',
        ja: 'Kaona ID アカウント',
        ko: 'Kaona ID 계정',
        zh: 'Kaona ID 账户',
    },
    'settings.shortcuts': {
        en: 'Keyboard shortcuts…',
        fr: 'Raccourcis clavier…',
        es: 'Atajos de teclado…',
        de: 'Tastenkürzel…',
        it: 'Scorciatoie da tastiera…',
        pt: 'Atalhos de teclado…',
        nl: 'Sneltoetsen…',
        pl: 'Skróty klawiszowe…',
        tr: 'Klavye kısayolları…',
        ru: 'Сочетания клавиш…',
        ar: 'اختصارات لوحة المفاتيح…',
        sv: 'Tangentbordsgenvägar…',
        ja: 'キーボードショートカット…',
        ko: '키보드 단축키…',
        zh: '键盘快捷键…',
    },
    'settings.launchAtStartup': {
        en: 'Launch at startup (automatically start Kaona Frame when signing in)',
        fr: 'Lancer au démarrage (ouvrir automatiquement Kaona Frame à l’ouverture de session)',
        es: 'Iniciar al arrancar (abrir Kaona Frame automáticamente al iniciar sesión)',
        de: 'Beim Systemstart öffnen (Kaona Frame automatisch bei der Anmeldung starten)',
        it: 'Avvia all’accesso (apri automaticamente Kaona Frame all’avvio del sistema)',
        pt: 'Iniciar no arranque (abrir automaticamente o Kaona Frame ao iniciar sessão)',
        nl: 'Starten bij opstarten (Kaona Frame automatisch openen bij aanmelden)',
        pl: 'Uruchamiaj przy starcie systemu (automatycznie otwieraj Kaona Frame po zalogowaniu)',
        tr: 'Başlangıçta çalıştır (oturum açıldığında Kaona Frame’u otomatik başlat)',
        ru: 'Запускать при входе в систему (автоматически открывать Kaona Frame)',
        ar: 'التشغيل عند بدء النظام (فتح Kaona Frame تلقائيًا عند تسجيل الدخول)',
        sv: 'Starta vid inloggning (öppna Kaona Frame automatiskt vid systemstart)',
        ja: 'ログイン時に起動（サインイン時に Kaona Frame を自動起動）',
        ko: '시스템 시작 시 실행 (로그인 시 Kaona Frame 자동 실행)',
        zh: '开机自动启动（登录系统时自动打开 Kaona Frame）',
    },
    // --- Coque : barre latérale, panneau de détails, apparence ---
    'shell.photoCount': { en: '{count} photos · {picks} picked', fr: '{count} photos · {picks} retenues', es: '{count} fotos · {picks} elegidas', de: '{count} Fotos · {picks} ausgewählt', it: '{count} foto · {picks} scelte', pt: '{count} fotos · {picks} escolhidas', nl: '{count} foto’s · {picks} gekozen', pl: '{count} zdjęć · {picks} wybranych', tr: '{count} fotoğraf · {picks} seçili', ru: '{count} фото · {picks} отобрано', ar: '{count} صورة · {picks} مختارة', sv: '{count} foton · {picks} valda', ja: '{count} 枚 · {picks} 枚を採用', ko: '사진 {count}장 · {picks}장 선택', zh: '{count} 张照片 · 已选 {picks} 张' },
    'shell.fold': { en: 'Collapse sidebar', fr: 'Replier la barre', es: 'Contraer la barra', de: 'Seitenleiste einklappen', it: 'Comprimi la barra', pt: 'Recolher a barra', nl: 'Zijbalk inklappen', pl: 'Zwiń pasek', tr: 'Kenar çubuğunu daralt', ru: 'Свернуть панель', ar: 'طي الشريط', sv: 'Fäll ihop sidofältet', ja: 'サイドバーを折りたたむ', ko: '사이드바 접기', zh: '折叠侧栏' },
    'shell.unfold': { en: 'Expand sidebar', fr: 'Déplier la barre', es: 'Expandir la barra', de: 'Seitenleiste ausklappen', it: 'Espandi la barra', pt: 'Expandir a barra', nl: 'Zijbalk uitklappen', pl: 'Rozwiń pasek', tr: 'Kenar çubuğunu genişlet', ru: 'Развернуть панель', ar: 'توسيع الشريط', sv: 'Fäll ut sidofältet', ja: 'サイドバーを展開', ko: '사이드바 펼치기', zh: '展开侧栏' },
    'shell.appearance': { en: 'Appearance', fr: 'Apparence', es: 'Apariencia', de: 'Darstellung', it: 'Aspetto', pt: 'Aparência', nl: 'Weergave', pl: 'Wygląd', tr: 'Görünüm', ru: 'Оформление', ar: 'المظهر', sv: 'Utseende', ja: '外観', ko: '모양', zh: '外观' },
    'shell.appearance.dark': { en: 'Dark', fr: 'Sombre', es: 'Oscuro', de: 'Dunkel', it: 'Scuro', pt: 'Escuro', nl: 'Donker', pl: 'Ciemny', tr: 'Koyu', ru: 'Тёмное', ar: 'داكن', sv: 'Mörkt', ja: 'ダーク', ko: '다크', zh: '深色' },
    'shell.appearance.light': { en: 'Soft light', fr: 'Clair adouci', es: 'Claro suave', de: 'Sanft hell', it: 'Chiaro tenue', pt: 'Claro suave', nl: 'Zacht licht', pl: 'Jasny stonowany', tr: 'Yumuşak açık', ru: 'Мягкое светлое', ar: 'فاتح هادئ', sv: 'Mjukt ljust', ja: 'やわらかいライト', ko: '부드러운 라이트', zh: '柔和浅色' },
    'shell.appearance.hint': { en: 'Window colors. Dark is the default.', fr: 'Couleurs de la fenêtre. Le mode sombre est le défaut.', es: 'Colores de la ventana. El modo oscuro es el predeterminado.', de: 'Fensterfarben. Dunkel ist die Voreinstellung.', it: 'Colori della finestra. Il tema scuro è predefinito.', pt: 'Cores da janela. O modo escuro é o predefinido.', nl: 'Vensterkleuren. Donker is de standaard.', pl: 'Kolory okna. Domyślny jest tryb ciemny.', tr: 'Pencere renkleri. Varsayılan koyu moddur.', ru: 'Цвета окна. По умолчанию тёмное оформление.', ar: 'ألوان النافذة. الوضع الداكن هو الافتراضي.', sv: 'Fönstrets färger. Mörkt är standard.', ja: 'ウィンドウの色。既定はダークです。', ko: '창 색상. 기본값은 다크입니다.', zh: '窗口配色。默认为深色。' },
    // --- Kaona Frame : onglets et espaces Motion / Sample (Lot 1 de la fusion) ---
    'frame.tab.develop.hint': { en: 'Catalog & RAW development', fr: 'Catalogue et développement RAW', es: 'Catálogo y revelado RAW', de: 'Katalog & RAW-Entwicklung', it: 'Catalogo e sviluppo RAW', pt: 'Catálogo e revelação RAW', nl: 'Catalogus en RAW-ontwikkeling', pl: 'Katalog i wywoływanie RAW', tr: 'Katalog ve RAW geliştirme', ru: 'Каталог и проявка RAW', ar: 'الفهرس وتحميض RAW', sv: 'Katalog och RAW-framkallning', ja: 'カタログと RAW 現像', ko: '카탈로그 및 RAW 현상', zh: '图库与 RAW 显影' },
    'frame.tab.layers.hint': { en: 'Layers, masks & PSD', fr: 'Calques, masques et PSD', es: 'Capas, máscaras y PSD', de: 'Ebenen, Masken & PSD', it: 'Livelli, maschere e PSD', pt: 'Camadas, máscaras e PSD', nl: 'Lagen, maskers en PSD', pl: 'Warstwy, maski i PSD', tr: 'Katmanlar, maskeler ve PSD', ru: 'Слои, маски и PSD', ar: 'الطبقات والأقنعة وPSD', sv: 'Lager, masker och PSD', ja: 'レイヤー・マスク・PSD', ko: '레이어, 마스크 및 PSD', zh: '图层、蒙版与 PSD' },
    'frame.tab.motion.hint': { en: 'Video & real-time shaders', fr: 'Vidéo et shaders temps réel', es: 'Vídeo y shaders en tiempo real', de: 'Video & Echtzeit-Shader', it: 'Video e shader in tempo reale', pt: 'Vídeo e shaders em tempo real', nl: 'Video en realtime shaders', pl: 'Wideo i shadery w czasie rzeczywistym', tr: 'Video ve gerçek zamanlı shader’lar', ru: 'Видео и шейдеры в реальном времени', ar: 'الفيديو والمظلِّلات في الوقت الفعلي', sv: 'Video och realtidsshaders', ja: '動画とリアルタイムシェーダー', ko: '동영상 및 실시간 셰이더', zh: '视频与实时着色器' },
    'frame.tab.sample.hint': { en: 'Rebuild .cube LUTs from images', fr: 'Reconstruire des LUT .cube à partir d’images', es: 'Reconstruir LUT .cube a partir de imágenes', de: '.cube-LUTs aus Bildern rekonstruieren', it: 'Ricostruire LUT .cube dalle immagini', pt: 'Reconstruir LUTs .cube a partir de imagens', nl: '.cube-LUT’s reconstrueren uit afbeeldingen', pl: 'Odtwarzanie LUT .cube z obrazów', tr: 'Görüntülerden .cube LUT yeniden oluşturma', ru: 'Восстановление LUT .cube по изображениям', ar: 'إعادة بناء جداول LUT من الصور', sv: 'Återskapa .cube-LUT:ar från bilder', ja: '画像から .cube LUT を再構築', ko: '이미지에서 .cube LUT 재구성', zh: '从图像重建 .cube LUT' },
    'frame.loading': { en: 'Loading…', fr: 'Chargement…', es: 'Cargando…', de: 'Wird geladen…', it: 'Caricamento…', pt: 'A carregar…', nl: 'Laden…', pl: 'Ładowanie…', tr: 'Yükleniyor…', ru: 'Загрузка…', ar: 'جارٍ التحميل…', sv: 'Läser in…', ja: '読み込み中…', ko: '불러오는 중…', zh: '正在加载…' },
    'frame.loadError': { en: 'This workspace could not be loaded. Click the tab again to retry.', fr: 'Impossible de charger cet espace. Cliquer à nouveau sur l’onglet pour réessayer.', es: 'No se pudo cargar este espacio. Vuelve a hacer clic en la pestaña para reintentar.', de: 'Dieser Bereich konnte nicht geladen werden. Zum erneuten Versuch noch einmal auf den Tab klicken.', it: 'Impossibile caricare questo spazio. Fai di nuovo clic sulla scheda per riprovare.', pt: 'Não foi possível carregar este espaço. Clique novamente no separador para tentar de novo.', nl: 'Deze werkruimte kon niet worden geladen. Klik opnieuw op het tabblad om het nog eens te proberen.', pl: 'Nie udało się wczytać tej przestrzeni. Kliknij kartę ponownie, aby spróbować jeszcze raz.', tr: 'Bu çalışma alanı yüklenemedi. Yeniden denemek için sekmeye tekrar tıklayın.', ru: 'Не удалось загрузить это пространство. Нажмите на вкладку ещё раз, чтобы повторить.', ar: 'تعذّر تحميل مساحة العمل هذه. انقر على علامة التبويب مرة أخرى لإعادة المحاولة.', sv: 'Arbetsytan kunde inte läsas in. Klicka på fliken igen för att försöka på nytt.', ja: 'このワークスペースを読み込めませんでした。タブをもう一度クリックして再試行してください。', ko: '이 작업 공간을 불러오지 못했습니다. 탭을 다시 클릭해 다시 시도하세요.', zh: '无法加载此工作区。请再次点击该标签页重试。' },
    'motion.drop': { en: 'or drop a file here', fr: 'ou déposer un fichier ici', es: 'o suelta un archivo aquí', de: 'oder eine Datei hier ablegen', it: 'oppure trascina qui un file', pt: 'ou largue um ficheiro aqui', nl: 'of zet hier een bestand neer', pl: 'lub upuść plik tutaj', tr: 'veya bir dosyayı buraya bırakın', ru: 'или перетащите файл сюда', ar: 'أو أفلت ملفًا هنا', sv: 'eller släpp en fil här', ja: 'またはここにファイルをドロップ', ko: '또는 여기에 파일을 놓으세요', zh: '或将文件拖放到此处' },
    'motion.play': { en: 'Play', fr: 'Lecture', es: 'Reproducir', de: 'Abspielen', it: 'Riproduci', pt: 'Reproduzir', nl: 'Afspelen', pl: 'Odtwórz', tr: 'Oynat', ru: 'Воспроизвести', ar: 'تشغيل', sv: 'Spela upp', ja: '再生', ko: '재생', zh: '播放' },
    'motion.pause': { en: 'Pause', fr: 'Pause', es: 'Pausa', de: 'Pause', it: 'Pausa', pt: 'Pausa', nl: 'Pauzeren', pl: 'Wstrzymaj', tr: 'Duraklat', ru: 'Пауза', ar: 'إيقاف مؤقت', sv: 'Pausa', ja: '一時停止', ko: '일시 정지', zh: '暂停' },
    'motion.lutNone': { en: 'No LUT', fr: 'Aucune LUT', es: 'Sin LUT', de: 'Keine LUT', it: 'Nessuna LUT', pt: 'Sem LUT', nl: 'Geen LUT', pl: 'Brak LUT', tr: 'LUT yok', ru: 'Без LUT', ar: 'بدون LUT', sv: 'Ingen LUT', ja: 'LUT なし', ko: 'LUT 없음', zh: '无 LUT' },
    'motion.lutImport': { en: 'Import a .cube…', fr: 'Importer un .cube…', es: 'Importar un .cube…', de: '.cube importieren…', it: 'Importa un .cube…', pt: 'Importar um .cube…', nl: '.cube importeren…', pl: 'Importuj plik .cube…', tr: '.cube içe aktar…', ru: 'Импортировать .cube…', ar: 'استيراد ملف cube…', sv: 'Importera en .cube…', ja: '.cube を読み込む…', ko: '.cube 가져오기…', zh: '导入 .cube…' },
    'motion.lutBundled': { en: 'Kaona looks', fr: 'Looks Kaona', es: 'Looks de Kaona', de: 'Kaona-Looks', it: 'Look Kaona', pt: 'Looks Kaona', nl: 'Kaona-looks', pl: 'Looki Kaona', tr: 'Kaona görünümleri', ru: 'Образы Kaona', ar: 'مظاهر Kaona', sv: 'Kaona-looks', ja: 'Kaona ルック', ko: 'Kaona 룩', zh: 'Kaona 风格' },
    'motion.lutImported': { en: 'Imported', fr: 'Importées', es: 'Importadas', de: 'Importiert', it: 'Importate', pt: 'Importadas', nl: 'Geïmporteerd', pl: 'Zaimportowane', tr: 'İçe aktarılanlar', ru: 'Импортированные', ar: 'المستوردة', sv: 'Importerade', ja: '読み込み済み', ko: '가져온 항목', zh: '已导入' },
    'motion.lutStrength': { en: 'LUT amount', fr: 'Dosage de la LUT', es: 'Intensidad de la LUT', de: 'LUT-Stärke', it: 'Intensità LUT', pt: 'Intensidade da LUT', nl: 'LUT-sterkte', pl: 'Siła LUT', tr: 'LUT yoğunluğu', ru: 'Сила LUT', ar: 'شدة LUT', sv: 'LUT-styrka', ja: 'LUT の適用量', ko: 'LUT 강도', zh: 'LUT 强度' },
    'motion.bloom': { en: 'Bloom', fr: 'Bloom', es: 'Bloom', de: 'Bloom', it: 'Bloom', pt: 'Bloom', nl: 'Bloom', pl: 'Poświata', tr: 'Parlama', ru: 'Свечение', ar: 'التوهج', sv: 'Bloom', ja: 'ブルーム', ko: '블룸', zh: '泛光' },
    'motion.halation': { en: 'Halation', fr: 'Halation', es: 'Halación', de: 'Halation', it: 'Halation', pt: 'Halação', nl: 'Halatie', pl: 'Halacja', tr: 'Halasyon', ru: 'Ореол', ar: 'الهالة', sv: 'Halation', ja: 'ハレーション', ko: '헐레이션', zh: '光晕' },
    'motion.grain': { en: 'Grain', fr: 'Grain', es: 'Grano', de: 'Körnung', it: 'Grana', pt: 'Grão', nl: 'Korrel', pl: 'Ziarno', tr: 'Gren', ru: 'Зерно', ar: 'الحبيبات', sv: 'Korn', ja: '粒子', ko: '그레인', zh: '颗粒' },
    'motion.template': { en: 'Template', fr: 'Modèle', es: 'Plantilla', de: 'Vorlage', it: 'Modello', pt: 'Modelo', nl: 'Sjabloon', pl: 'Szablon', tr: 'Şablon', ru: 'Шаблон', ar: 'قالب', sv: 'Mall', ja: 'テンプレート', ko: '템플릿', zh: '模板' },
    'motion.templateNone': { en: 'None (manual settings)', fr: 'Aucun (réglages libres)', es: 'Ninguna (ajustes libres)', de: 'Keine (freie Einstellungen)', it: 'Nessuno (regolazioni libere)', pt: 'Nenhum (ajustes livres)', nl: 'Geen (vrije instellingen)', pl: 'Brak (ustawienia ręczne)', tr: 'Yok (serbest ayarlar)', ru: 'Нет (ручные настройки)', ar: 'بدون (إعدادات حرة)', sv: 'Ingen (fria inställningar)', ja: 'なし（手動設定）', ko: '없음 (수동 설정)', zh: '无（自由调整）' },
    'motion.templateDetection': { en: 'Detection scan', fr: 'Scan de détection', es: 'Escaneo de detección', de: 'Erkennungs-Scan', it: 'Scansione di rilevamento', pt: 'Varredura de deteção', nl: 'Detectiescan', pl: 'Skan wykrywania', tr: 'Algılama taraması', ru: 'Сканирование', ar: 'مسح الكشف', sv: 'Detekteringsskanning', ja: '検出スキャン', ko: '감지 스캔', zh: '检测扫描' },
    'motion.templateCrt': { en: 'Warm CRT', fr: 'Cathodique chaud', es: 'CRT cálido', de: 'Warmer Röhrenmonitor', it: 'CRT caldo', pt: 'CRT quente', nl: 'Warme beeldbuis', pl: 'Ciepły kineskop', tr: 'Sıcak CRT', ru: 'Тёплый кинескоп', ar: 'شاشة CRT دافئة', sv: 'Varm bildrör', ja: '暖かいブラウン管', ko: '따뜻한 CRT', zh: '暖色显像管' },
    'motion.templateTunnel': { en: 'Spectrum tunnel', fr: 'Tunnel spectre', es: 'Túnel espectro', de: 'Spektrum-Tunnel', it: 'Tunnel spettro', pt: 'Túnel espectro', nl: 'Spectrumtunnel', pl: 'Tunel widma', tr: 'Spektrum tüneli', ru: 'Спектральный туннель', ar: 'نفق الطيف', sv: 'Spektrumtunnel', ja: 'スペクトラムトンネル', ko: '스펙트럼 터널', zh: '光谱隧道' },
    'motion.detect': { en: 'Detection', fr: 'Détection', es: 'Detección', de: 'Erkennung', it: 'Rilevamento', pt: 'Deteção', nl: 'Detectie', pl: 'Wykrywanie', tr: 'Algılama', ru: 'Обнаружение', ar: 'الكشف', sv: 'Detektering', ja: '検出', ko: '감지', zh: '检测' },
    'motion.glitch': { en: 'Glitch', fr: 'Glitch', es: 'Glitch', de: 'Glitch', it: 'Glitch', pt: 'Glitch', nl: 'Glitch', pl: 'Glitch', tr: 'Glitch', ru: 'Глитч', ar: 'تشويش', sv: 'Glitch', ja: 'グリッチ', ko: '글리치', zh: '故障' },
    'motion.crt': { en: 'Warm CRT', fr: 'Cathodique chaud', es: 'CRT cálido', de: 'Röhrenmonitor', it: 'CRT caldo', pt: 'CRT quente', nl: 'Beeldbuis', pl: 'Kineskop', tr: 'CRT', ru: 'Кинескоп', ar: 'شاشة CRT', sv: 'Bildrör', ja: 'ブラウン管', ko: 'CRT', zh: '显像管' },
    'motion.crtDot': { en: 'Dot size', fr: 'Taille des points', es: 'Tamaño de puntos', de: 'Punktgröße', it: 'Dimensione punti', pt: 'Tamanho dos pontos', nl: 'Puntgrootte', pl: 'Rozmiar punktów', tr: 'Nokta boyutu', ru: 'Размер точек', ar: 'حجم النقاط', sv: 'Punktstorlek', ja: 'ドットサイズ', ko: '점 크기', zh: '点大小' },
    'motion.tunnel': { en: 'Tunnel', fr: 'Tunnel', es: 'Túnel', de: 'Tunnel', it: 'Tunnel', pt: 'Túnel', nl: 'Tunnel', pl: 'Tunel', tr: 'Tünel', ru: 'Туннель', ar: 'نفق', sv: 'Tunnel', ja: 'トンネル', ko: '터널', zh: '隧道' },
    'motion.tunnelSpeed': { en: 'Tunnel speed', fr: 'Vitesse du tunnel', es: 'Velocidad del túnel', de: 'Tunnel-Tempo', it: 'Velocità tunnel', pt: 'Velocidade do túnel', nl: 'Tunnelsnelheid', pl: 'Prędkość tunelu', tr: 'Tünel hızı', ru: 'Скорость туннеля', ar: 'سرعة النفق', sv: 'Tunnelhastighet', ja: 'トンネル速度', ko: '터널 속도', zh: '隧道速度' },
    'motion.film': { en: 'Kaona film', fr: 'Film Kaona', es: 'Película Kaona', de: 'Kaona-Film', it: 'Pellicola Kaona', pt: 'Filme Kaona', nl: 'Kaona-film', pl: 'Film Kaona', tr: 'Kaona filmi', ru: 'Плёнка Kaona', ar: 'فيلم Kaona', sv: 'Kaona-film', ja: 'Kaona フィルム', ko: 'Kaona 필름', zh: 'Kaona 胶片' },
    'motion.filmNone': { en: 'No film', fr: 'Sans film', es: 'Sin película', de: 'Kein Film', it: 'Nessuna pellicola', pt: 'Sem filme', nl: 'Geen film', pl: 'Bez filmu', tr: 'Film yok', ru: 'Без плёнки', ar: 'بدون فيلم', sv: 'Ingen film', ja: 'フィルムなし', ko: '필름 없음', zh: '无胶片' },
    'motion.filmMix': { en: 'Film amount', fr: 'Dosage du film', es: 'Intensidad de película', de: 'Filmstärke', it: 'Intensità pellicola', pt: 'Intensidade do filme', nl: 'Filmsterkte', pl: 'Siła filmu', tr: 'Film yoğunluğu', ru: 'Сила плёнки', ar: 'شدة الفيلم', sv: 'Filmstyrka', ja: 'フィルムの強さ', ko: '필름 강도', zh: '胶片强度' },
    'motion.filmGrain': { en: 'Film grain', fr: 'Grain du film', es: 'Grano de película', de: 'Filmkorn', it: 'Grana pellicola', pt: 'Grão do filme', nl: 'Filmkorrel', pl: 'Ziarno filmu', tr: 'Film greni', ru: 'Зерно плёнки', ar: 'حبيبات الفيلم', sv: 'Filmkorn', ja: 'フィルム粒子', ko: '필름 그레인', zh: '胶片颗粒' },
    'motion.filmWeave': { en: 'Gate weave', fr: 'Flottement du cadre', es: 'Vaivén del fotograma', de: 'Bildstandschwankung', it: 'Ondeggiamento del fotogramma', pt: 'Oscilação do quadro', nl: 'Beeldstandwiebel', pl: 'Drganie klatki', tr: 'Kare salınımı', ru: 'Дрожание кадра', ar: 'اهتزاز الإطار', sv: 'Bildvandring', ja: 'ゲートウィーブ', ko: '게이트 위브', zh: '片门晃动' },
    'motion.filmFlicker': { en: 'Flicker', fr: 'Scintillement', es: 'Parpadeo', de: 'Flimmern', it: 'Sfarfallio', pt: 'Cintilação', nl: 'Flikkering', pl: 'Migotanie', tr: 'Titreme', ru: 'Мерцание', ar: 'وميض', sv: 'Flimmer', ja: 'フリッカー', ko: '플리커', zh: '闪烁' },
    'motion.noWebgl': { en: 'WebGL2 is not available on this computer: Animate cannot display the preview.', fr: 'WebGL2 n’est pas disponible sur cet ordinateur : Animate ne peut pas afficher l’aperçu.', es: 'WebGL2 no está disponible en este equipo: Animate no puede mostrar la vista previa.', de: 'WebGL2 ist auf diesem Computer nicht verfügbar: Animate kann keine Vorschau anzeigen.', it: 'WebGL2 non è disponibile su questo computer: Animate non può mostrare l’anteprima.', pt: 'O WebGL2 não está disponível neste computador: o Animate não consegue mostrar a pré-visualização.', nl: 'WebGL2 is niet beschikbaar op deze computer: Animate kan geen voorvertoning tonen.', pl: 'WebGL2 nie jest dostępny na tym komputerze: Animate nie może wyświetlić podglądu.', tr: 'Bu bilgisayarda WebGL2 kullanılamıyor: Animate önizleme gösteremez.', ru: 'WebGL2 недоступен на этом компьютере: Animate не может показать предпросмотр.', ar: 'WebGL2 غير متوفر على هذا الحاسوب: لا يمكن لـ Animate عرض المعاينة.', sv: 'WebGL2 är inte tillgängligt på den här datorn: Animate kan inte visa förhandsgranskningen.', ja: 'このコンピューターでは WebGL2 を利用できないため、Animate はプレビューを表示できません。', ko: '이 컴퓨터에서 WebGL2를 사용할 수 없어 Animate에서 미리보기를 표시할 수 없습니다.', zh: '此电脑不支持 WebGL2，Animate 无法显示预览。' },
    'motion.readError': { en: 'This file can’t be read here.', fr: 'Ce fichier ne peut pas être lu ici.', es: 'Este archivo no se puede leer aquí.', de: 'Diese Datei kann hier nicht gelesen werden.', it: 'Questo file non può essere letto qui.', pt: 'Este ficheiro não pode ser lido aqui.', nl: 'Dit bestand kan hier niet worden gelezen.', pl: 'Tego pliku nie można tu odczytać.', tr: 'Bu dosya burada okunamıyor.', ru: 'Этот файл не удаётся прочитать здесь.', ar: 'لا يمكن قراءة هذا الملف هنا.', sv: 'Filen kan inte läsas här.', ja: 'このファイルはここでは読み込めません。', ko: '이 파일은 여기에서 읽을 수 없습니다.', zh: '无法在此读取该文件。' },
    'motion.subtitle': { en: 'Assemble videos and images, grade them with LUTs and real-time shaders, then export the result.', fr: 'Assembler des vidéos et des images, les étalonner avec des LUT et des shaders temps réel, puis exporter le résultat.', es: 'Monta vídeos e imágenes, corrígelos con LUT y shaders en tiempo real y exporta el resultado.', de: 'Videos und Bilder zusammenstellen, mit LUTs und Echtzeit-Shadern graden und das Ergebnis exportieren.', it: 'Monta video e immagini, correggili con LUT e shader in tempo reale ed esporta il risultato.', pt: 'Monte vídeos e imagens, faça o grading com LUTs e shaders em tempo real e exporte o resultado.', nl: 'Stel video’s en afbeeldingen samen, geef ze een look met LUT’s en realtime shaders en exporteer het resultaat.', pl: 'Łącz wideo i obrazy, koryguj je za pomocą LUT i shaderów w czasie rzeczywistym, a potem eksportuj wynik.', tr: 'Videoları ve görüntüleri birleştirin, LUT’lar ve gerçek zamanlı shader’larla renklendirin, ardından sonucu dışa aktarın.', ru: 'Соберите видео и изображения, настройте цвет с помощью LUT и шейдеров в реальном времени и экспортируйте результат.', ar: 'اجمع مقاطع الفيديو والصور، واضبط ألوانها بجداول LUT والمظلِّلات في الوقت الفعلي، ثم صدِّر النتيجة.', sv: 'Sätt ihop videor och bilder, färgsätt dem med LUT:ar och realtidsshaders och exportera resultatet.', ja: '動画と画像をつなぎ、LUT とリアルタイムシェーダーでカラーグレーディングして書き出します。', ko: '동영상과 이미지를 이어 붙이고 LUT와 실시간 셰이더로 색보정한 뒤 결과를 내보냅니다.', zh: '拼接视频和图像，用 LUT 和实时着色器调色，然后导出成片。' },
    'motion.lutShared': { en: 'My looks', fr: 'Mes looks', es: 'Mis looks', de: 'Meine Looks', it: 'I miei look', pt: 'Os meus looks', nl: 'Mijn looks', pl: 'Moje looki', tr: 'Görünümlerim', ru: 'Мои образы', ar: 'مظاهري', sv: 'Mina looks', ja: 'マイルック', ko: '내 룩', zh: '我的风格' },
    'motion.addClip': { en: 'Add a video or image…', fr: 'Ajouter une vidéo ou une image…', es: 'Añadir un vídeo o una imagen…', de: 'Video oder Bild hinzufügen…', it: 'Aggiungi un video o un’immagine…', pt: 'Adicionar um vídeo ou uma imagem…', nl: 'Video of afbeelding toevoegen…', pl: 'Dodaj wideo lub obraz…', tr: 'Video veya görüntü ekle…', ru: 'Добавить видео или изображение…', ar: 'إضافة فيديو أو صورة…', sv: 'Lägg till en video eller bild…', ja: '動画または画像を追加…', ko: '동영상 또는 이미지 추가…', zh: '添加视频或图像…' },
    'motion.timelineEmpty': { en: 'The timeline is empty: add videos or images.', fr: 'La timeline est vide : ajouter des vidéos ou des images.', es: 'La línea de tiempo está vacía: añade vídeos o imágenes.', de: 'Die Zeitleiste ist leer: Videos oder Bilder hinzufügen.', it: 'La timeline è vuota: aggiungi video o immagini.', pt: 'A linha do tempo está vazia: adicione vídeos ou imagens.', nl: 'De tijdlijn is leeg: voeg video’s of afbeeldingen toe.', pl: 'Oś czasu jest pusta: dodaj wideo lub obrazy.', tr: 'Zaman çizelgesi boş: video veya görüntü ekleyin.', ru: 'Таймлайн пуст: добавьте видео или изображения.', ar: 'الخط الزمني فارغ: أضف مقاطع فيديو أو صورًا.', sv: 'Tidslinjen är tom: lägg till videor eller bilder.', ja: 'タイムラインは空です。動画または画像を追加してください。', ko: '타임라인이 비어 있습니다. 동영상이나 이미지를 추가하세요.', zh: '时间线为空：请添加视频或图像。' },
    'motion.trimIn': { en: 'In', fr: 'Entrée', es: 'Entrada', de: 'Anfang', it: 'Inizio', pt: 'Entrada', nl: 'Begin', pl: 'Początek', tr: 'Giriş', ru: 'Начало', ar: 'البداية', sv: 'Start', ja: 'イン点', ko: '시작점', zh: '入点' },
    'motion.trimOut': { en: 'Out', fr: 'Sortie', es: 'Salida', de: 'Ende', it: 'Fine', pt: 'Saída', nl: 'Einde', pl: 'Koniec', tr: 'Çıkış', ru: 'Конец', ar: 'النهاية', sv: 'Slut', ja: 'アウト点', ko: '끝점', zh: '出点' },
    'motion.imageDuration': { en: 'Duration (s)', fr: 'Durée (s)', es: 'Duración (s)', de: 'Dauer (s)', it: 'Durata (s)', pt: 'Duração (s)', nl: 'Duur (s)', pl: 'Czas trwania (s)', tr: 'Süre (sn)', ru: 'Длительность (с)', ar: 'المدة (ث)', sv: 'Längd (s)', ja: '長さ（秒）', ko: '길이(초)', zh: '时长（秒）' },
    'motion.moveLeft': { en: 'Move earlier', fr: 'Placer avant', es: 'Mover antes', de: 'Nach vorne', it: 'Sposta prima', pt: 'Mover para antes', nl: 'Eerder plaatsen', pl: 'Przesuń wcześniej', tr: 'Öne al', ru: 'Переместить раньше', ar: 'نقل إلى الأمام', sv: 'Flytta tidigare', ja: '前へ移動', ko: '앞으로 이동', zh: '前移' },
    'motion.moveRight': { en: 'Move later', fr: 'Placer après', es: 'Mover después', de: 'Nach hinten', it: 'Sposta dopo', pt: 'Mover para depois', nl: 'Later plaatsen', pl: 'Przesuń później', tr: 'Sona al', ru: 'Переместить позже', ar: 'نقل إلى الخلف', sv: 'Flytta senare', ja: '後ろへ移動', ko: '뒤로 이동', zh: '后移' },
    'motion.removeClip': { en: 'Remove from the timeline', fr: 'Retirer de la timeline', es: 'Quitar de la línea de tiempo', de: 'Aus der Zeitleiste entfernen', it: 'Rimuovi dalla timeline', pt: 'Remover da linha do tempo', nl: 'Uit de tijdlijn verwijderen', pl: 'Usuń z osi czasu', tr: 'Zaman çizelgesinden kaldır', ru: 'Убрать с таймлайна', ar: 'إزالة من الخط الزمني', sv: 'Ta bort från tidslinjen', ja: 'タイムラインから削除', ko: '타임라인에서 제거', zh: '从时间线移除' },
    'motion.format': { en: 'Format', fr: 'Format', es: 'Formato', de: 'Format', it: 'Formato', pt: 'Formato', nl: 'Formaat', pl: 'Format', tr: 'Biçim', ru: 'Формат', ar: 'التنسيق', sv: 'Format', ja: 'フォーマット', ko: '형식', zh: '画幅' },
    'motion.fps': { en: 'Frame rate', fr: 'Images par seconde', es: 'Fotogramas por segundo', de: 'Bildrate', it: 'Fotogrammi al secondo', pt: 'Fotogramas por segundo', nl: 'Beeldsnelheid', pl: 'Klatki na sekundę', tr: 'Kare hızı', ru: 'Частота кадров', ar: 'معدل الإطارات', sv: 'Bildfrekvens', ja: 'フレームレート', ko: '프레임 속도', zh: '帧率' },
    'motion.export': { en: 'Export the video…', fr: 'Exporter la vidéo…', es: 'Exportar el vídeo…', de: 'Video exportieren…', it: 'Esporta il video…', pt: 'Exportar o vídeo…', nl: 'Video exporteren…', pl: 'Eksportuj wideo…', tr: 'Videoyu dışa aktar…', ru: 'Экспортировать видео…', ar: 'تصدير الفيديو…', sv: 'Exportera videon…', ja: '動画を書き出す…', ko: '동영상 내보내기…', zh: '导出视频…' },
    'motion.exporting': { en: 'Exporting… {pct}%', fr: 'Export en cours… {pct} %', es: 'Exportando… {pct} %', de: 'Export läuft… {pct} %', it: 'Esportazione… {pct}%', pt: 'A exportar… {pct}%', nl: 'Exporteren… {pct}%', pl: 'Eksportowanie… {pct}%', tr: 'Dışa aktarılıyor… %{pct}', ru: 'Экспорт… {pct} %', ar: 'جارٍ التصدير… {pct}٪', sv: 'Exporterar… {pct} %', ja: '書き出し中… {pct}%', ko: '내보내는 중… {pct}%', zh: '正在导出… {pct}%' },
    'motion.cancel': { en: 'Cancel', fr: 'Annuler', es: 'Cancelar', de: 'Abbrechen', it: 'Annulla', pt: 'Cancelar', nl: 'Annuleren', pl: 'Anuluj', tr: 'İptal', ru: 'Отмена', ar: 'إلغاء', sv: 'Avbryt', ja: 'キャンセル', ko: '취소', zh: '取消' },
    'motion.exported': { en: 'Video exported: {path}', fr: 'Vidéo exportée : {path}', es: 'Vídeo exportado: {path}', de: 'Video exportiert: {path}', it: 'Video esportato: {path}', pt: 'Vídeo exportado: {path}', nl: 'Video geëxporteerd: {path}', pl: 'Wideo wyeksportowane: {path}', tr: 'Video dışa aktarıldı: {path}', ru: 'Видео экспортировано: {path}', ar: 'تم تصدير الفيديو: {path}', sv: 'Video exporterad: {path}', ja: '動画を書き出しました：{path}', ko: '동영상을 내보냈습니다: {path}', zh: '视频已导出：{path}' },
    'motion.exportCancelled': { en: 'Export cancelled.', fr: 'Export annulé.', es: 'Exportación cancelada.', de: 'Export abgebrochen.', it: 'Esportazione annullata.', pt: 'Exportação cancelada.', nl: 'Export geannuleerd.', pl: 'Eksport anulowany.', tr: 'Dışa aktarma iptal edildi.', ru: 'Экспорт отменён.', ar: 'تم إلغاء التصدير.', sv: 'Exporten avbröts.', ja: '書き出しをキャンセルしました。', ko: '내보내기를 취소했습니다.', zh: '已取消导出。' },
    'motion.exportFailed': { en: 'The export failed. Try a shorter timeline or a smaller format.', fr: 'L’export a échoué. Essayer une timeline plus courte ou un format plus petit.', es: 'La exportación ha fallado. Prueba con una línea de tiempo más corta o un formato más pequeño.', de: 'Der Export ist fehlgeschlagen. Eine kürzere Zeitleiste oder ein kleineres Format versuchen.', it: 'L’esportazione non è riuscita. Prova con una timeline più breve o un formato più piccolo.', pt: 'A exportação falhou. Tente uma linha do tempo mais curta ou um formato menor.', nl: 'De export is mislukt. Probeer een kortere tijdlijn of een kleiner formaat.', pl: 'Eksport się nie powiódł. Spróbuj krótszej osi czasu lub mniejszego formatu.', tr: 'Dışa aktarma başarısız oldu. Daha kısa bir zaman çizelgesi veya daha küçük bir biçim deneyin.', ru: 'Экспорт не удался. Попробуйте более короткий таймлайн или меньший формат.', ar: 'فشل التصدير. جرّب خطًا زمنيًا أقصر أو تنسيقًا أصغر.', sv: 'Exporten misslyckades. Prova en kortare tidslinje eller ett mindre format.', ja: '書き出しに失敗しました。タイムラインを短くするか、小さいフォーマットをお試しください。', ko: '내보내기에 실패했습니다. 더 짧은 타임라인이나 더 작은 형식을 시도하세요.', zh: '导出失败。请尝试缩短时间线或使用更小的画幅。' },
    'motion.noEncoder': { en: 'Video export isn’t available on this computer (no WebCodecs encoder).', fr: 'L’export vidéo n’est pas disponible sur cet ordinateur (aucun encodeur WebCodecs).', es: 'La exportación de vídeo no está disponible en este equipo (sin codificador WebCodecs).', de: 'Videoexport ist auf diesem Computer nicht verfügbar (kein WebCodecs-Encoder).', it: 'L’esportazione video non è disponibile su questo computer (nessun encoder WebCodecs).', pt: 'A exportação de vídeo não está disponível neste computador (sem codificador WebCodecs).', nl: 'Video-export is niet beschikbaar op deze computer (geen WebCodecs-encoder).', pl: 'Eksport wideo jest niedostępny na tym komputerze (brak kodera WebCodecs).', tr: 'Bu bilgisayarda video dışa aktarma kullanılamıyor (WebCodecs kodlayıcısı yok).', ru: 'Экспорт видео недоступен на этом компьютере (нет кодировщика WebCodecs).', ar: 'تصدير الفيديو غير متاح على هذا الحاسوب (لا يوجد مُرمِّز WebCodecs).', sv: 'Videoexport är inte tillgänglig på den här datorn (ingen WebCodecs-kodare).', ja: 'このコンピューターでは動画を書き出せません（WebCodecs エンコーダーがありません）。', ko: '이 컴퓨터에서는 동영상 내보내기를 사용할 수 없습니다(WebCodecs 인코더 없음).', zh: '此电脑无法导出视频（没有 WebCodecs 编码器）。' },
    'motion.noAudio': { en: 'No audio track attached.', fr: 'Aucune piste audio associée.', es: 'Sin pista de audio adjunta.', de: 'Keine Audiospur angehängt.', it: 'Nessuna traccia audio collegata.', pt: 'Sem faixa de áudio associada.', nl: 'Geen audiotrack gekoppeld.', pl: 'Brak dołączonej ścieżki audio.', tr: 'Ses parçası eklenmedi.', ru: 'Аудиодорожка не добавлена.', ar: 'لا يوجد مسار صوتي مرفق.', sv: 'Inget ljudspår bifogat.', ja: '音声トラックが未添付です。', ko: '첨부된 오디오 트랙이 없습니다.', zh: '未附加音频轨道。' },
    'motion.audioReady': { en: 'Audio included in export: {name}', fr: 'Audio inclus à l’export : {name}', es: 'Audio incluido al exportar: {name}', de: 'Ton im Export enthalten: {name}', it: 'Audio incluso nell’esportazione: {name}', pt: 'Áudio incluído na exportação: {name}', nl: 'Audio inbegrepen bij export: {name}', pl: 'Dźwięk włączony w eksport: {name}', tr: 'Dışa aktarmaya ses dahil: {name}', ru: 'Звук включён в экспорт: {name}', ar: 'الصوت مضمّن في التصدير: {name}', sv: 'Ljud ingår i exporten: {name}', ja: '書き出しに音声を含めます：{name}', ko: '내보내기에 오디오 포함: {name}', zh: '导出包含音频：{name}' },
    'motion.addAudio': { en: 'Add audio…', fr: 'Ajouter audio…', es: 'Añadir audio…', de: 'Audio hinzufügen…', it: 'Aggiungi audio…', pt: 'Adicionar áudio…', nl: 'Audio toevoegen…', pl: 'Dodaj audio…', tr: 'Ses ekle…', ru: 'Добавить аудио…', ar: 'إضافة صوت…', sv: 'Lägg till ljud…', ja: '音声を追加…', ko: '오디오 추가…', zh: '添加音频…' },
    'motion.removeAudio': { en: 'Remove audio track', fr: 'Retirer la piste audio', es: 'Quitar la pista de audio', de: 'Audiospur entfernen', it: 'Rimuovi traccia audio', pt: 'Remover faixa de áudio', nl: 'Audiotrack verwijderen', pl: 'Usuń ścieżkę audio', tr: 'Ses parçasını kaldır', ru: 'Убрать аудиодорожку', ar: 'إزالة المسار الصوتي', sv: 'Ta bort ljudspår', ja: '音声トラックを削除', ko: '오디오 트랙 제거', zh: '移除音频轨道' },
    'motion.audioGain': { en: 'Volume', fr: 'Volume', es: 'Volumen', de: 'Lautstärke', it: 'Volume', pt: 'Volume', nl: 'Volume', pl: 'Głośność', tr: 'Ses düzeyi', ru: 'Громкость', ar: 'مستوى الصوت', sv: 'Volym', ja: '音量', ko: '볼륨', zh: '音量' },
    'motion.audioOffset': { en: 'Offset (s)', fr: 'Décalage (s)', es: 'Desfase (s)', de: 'Versatz (s)', it: 'Ritardo (s)', pt: 'Deslocamento (s)', nl: 'Verschuiving (s)', pl: 'Przesunięcie (s)', tr: 'Kaydırma (s)', ru: 'Сдвиг (с)', ar: 'الإزاحة (ث)', sv: 'Förskjutning (s)', ja: '開始オフセット (秒)', ko: '오프셋 (초)', zh: '偏移 (秒)' },
    'motion.audioTrimIn': { en: 'Start (s)', fr: 'Début (s)', es: 'Inicio (s)', de: 'Start (s)', it: 'Inizio (s)', pt: 'Início (s)', nl: 'Start (s)', pl: 'Start (s)', tr: 'Başlangıç (s)', ru: 'Начало (с)', ar: 'البداية (ث)', sv: 'Start (s)', ja: '開始位置 (秒)', ko: '시작 위치 (초)', zh: '起点 (秒)' },
    'motion.saveTimeline': { en: 'Save timeline', fr: 'Enregistrer', es: 'Guardar', de: 'Speichern', it: 'Salva', pt: 'Guardar', nl: 'Opslaan', pl: 'Zapisz', tr: 'Kaydet', ru: 'Сохранить', ar: 'حفظ', sv: 'Spara', ja: '保存', ko: '저장', zh: '保存时间线' },
    'motion.clearTimeline': { en: 'Clear', fr: 'Vider', es: 'Vaciar', de: 'Leeren', it: 'Svuota', pt: 'Limpar', nl: 'Wissen', pl: 'Wyczyść', tr: 'Temizle', ru: 'Очистить', ar: 'مسح', sv: 'Rensa', ja: 'クリア', ko: '비우기', zh: '清空' },
    'motion.saving': { en: 'Saving…', fr: 'Enregistrement…', es: 'Guardando…', de: 'Speichern…', it: 'Salvataggio…', pt: 'A guardar…', nl: 'Opslaan…', pl: 'Zapisywanie…', tr: 'Kaydediliyor…', ru: 'Сохранение…', ar: 'جارٍ الحفظ…', sv: 'Sparar…', ja: '保存中…', ko: '저장 중…', zh: '正在保存…' },
    'motion.saved': { en: 'Timeline saved.', fr: 'Timeline enregistrée.', es: 'Línea de tiempo guardada.', de: 'Zeitleiste gespeichert.', it: 'Timeline salvata.', pt: 'Linha do tempo guardada.', nl: 'Tijdlijn opgeslagen.', pl: 'Oś czasu zapisana.', tr: 'Zaman çizelgesi kaydedildi.', ru: 'Таймлайн сохранён.', ar: 'تم حفظ الخط الزمني.', sv: 'Tidslinje sparad.', ja: 'タイムラインを保存しました。', ko: '타임라인이 저장되었습니다.', zh: '时间线已保存。' },
    'motion.restored': { en: 'Timeline restored.', fr: 'Timeline rechargée.', es: 'Línea de tiempo restaurada.', de: 'Zeitleiste wiederhergestellt.', it: 'Timeline ripristinata.', pt: 'Linha do tempo restaurada.', nl: 'Tijdlijn hersteld.', pl: 'Oś czasu przywrócona.', tr: 'Zaman çizelgesi geri yüklendi.', ru: 'Таймлайн восстановлен.', ar: 'تمت استعادة الخط الزمني.', sv: 'Tidslinje återställd.', ja: 'タイムラインを復元しました。', ko: '타임라인을 복원했습니다.', zh: '时间线已恢复。' },
    'motion.offline': { en: 'Offline', fr: 'Hors-ligne', es: 'Sin conexión', de: 'Offline', it: 'Offline', pt: 'Offline', nl: 'Offline', pl: 'Offline', tr: 'Çevrimdışı', ru: 'Офлайн', ar: 'غير متصل', sv: 'Offline', ja: 'オフライン', ko: '오프라인', zh: '离线' },
    'motion.relocate': { en: 'Relocate…', fr: 'Relocaliser…', es: 'Reubicar…', de: 'Neu verknüpfen…', it: 'Ricollega…', pt: 'Relocalizar…', nl: 'Opnieuw koppelen…', pl: 'Wskaż ponownie…', tr: 'Yeniden bul…', ru: 'Найти файл…', ar: 'إعادة تحديد الموقع…', sv: 'Länka om…', ja: '再リンク…', ko: '다시 연결…', zh: '重新定位…' },
    'sample.addToLooks': { en: 'Add to my looks', fr: 'Ajouter à mes looks', es: 'Añadir a mis looks', de: 'Zu meinen Looks hinzufügen', it: 'Aggiungi ai miei look', pt: 'Adicionar aos meus looks', nl: 'Toevoegen aan mijn looks', pl: 'Dodaj do moich looków', tr: 'Görünümlerime ekle', ru: 'Добавить в мои образы', ar: 'إضافة إلى مظاهري', sv: 'Lägg till i mina looks', ja: 'マイルックに追加', ko: '내 룩에 추가', zh: '添加到我的风格' },
    'sample.close': { en: 'Close Steal The Look', fr: 'Fermer Steal The Look', es: 'Cerrar Steal The Look', de: 'Steal The Look schließen', it: 'Chiudi Steal The Look', pt: 'Fechar Steal The Look', nl: 'Steal The Look sluiten', pl: 'Zamknij Steal The Look', tr: 'Steal The Look kapat', ru: 'Закрыть Steal The Look', ar: 'إغلاق Steal The Look', sv: 'Stäng Steal The Look', ja: 'Steal The Look を閉じる', ko: 'Steal The Look 닫기', zh: '关闭 Steal The Look' },
    'sample.applyDevelop': { en: 'Apply in Develop', fr: 'Appliquer dans Develop', es: 'Aplicar en Develop', de: 'In Develop anwenden', it: 'Applica in Develop', pt: 'Aplicar no Develop', nl: 'Toepassen in Develop', pl: 'Zastosuj w Develop', tr: 'Develop’ta uygula', ru: 'Применить в Develop', ar: 'تطبيق في Develop', sv: 'Använd i Develop', ja: 'Develop で適用', ko: 'Develop에 적용', zh: '在 Develop 中应用' },
    'sample.added': { en: 'Added to your looks: available in Develop and Animate.', fr: 'Ajoutée aux looks : disponible dans Develop et Animate.', es: 'Añadida a tus looks: disponible en Develop y Animate.', de: 'Zu deinen Looks hinzugefügt: in Develop und Animate verfügbar.', it: 'Aggiunta ai tuoi look: disponibile in Develop e Animate.', pt: 'Adicionada aos seus looks: disponível no Develop e no Animate.', nl: 'Toegevoegd aan je looks: beschikbaar in Develop en Animate.', pl: 'Dodano do Twoich looków: dostępne w Develop i Animate.', tr: 'Görünümlerinize eklendi: Develop ve Animate’da kullanılabilir.', ru: 'Добавлено в ваши образы: доступно в Develop и Animate.', ar: 'أُضيف إلى مظاهرك: متاح في Develop وAnimate.', sv: 'Tillagd i dina looks: tillgänglig i Develop och Animate.', ja: 'マイルックに追加しました。Develop と Animate で使えます。', ko: '내 룩에 추가했습니다. Develop과 Animate에서 사용할 수 있습니다.', zh: '已添加到我的风格：可在 Develop 和 Animate 中使用。' },
    'sample.noActivePhoto': { en: 'Select a photo in Develop first.', fr: 'Sélectionner d’abord une photo dans Develop.', es: 'Selecciona primero una foto en Develop.', de: 'Zuerst ein Foto in Develop auswählen.', it: 'Seleziona prima una foto in Develop.', pt: 'Selecione primeiro uma foto no Develop.', nl: 'Selecteer eerst een foto in Develop.', pl: 'Najpierw wybierz zdjęcie w Develop.', tr: 'Önce Develop’ta bir fotoğraf seçin.', ru: 'Сначала выберите фото в Develop.', ar: 'اختر صورة في Develop أولًا.', sv: 'Välj först ett foto i Develop.', ja: '先に Develop で写真を選択してください。', ko: '먼저 Develop에서 사진을 선택하세요.', zh: '请先在 Develop 中选择一张照片。' },
    'sample.applied': { en: 'Look applied to the photo in Develop.', fr: 'Look appliqué à la photo dans Develop.', es: 'Look aplicado a la foto en Develop.', de: 'Look auf das Foto in Develop angewendet.', it: 'Look applicato alla foto in Develop.', pt: 'Look aplicado à foto no Develop.', nl: 'Look toegepast op de foto in Develop.', pl: 'Look zastosowano do zdjęcia w Develop.', tr: 'Görünüm Develop’taki fotoğrafa uygulandı.', ru: 'Образ применён к фото в Develop.', ar: 'طُبِّق المظهر على الصورة في Develop.', sv: 'Look tillämpad på fotot i Develop.', ja: 'Develop の写真にルックを適用しました。', ko: 'Develop의 사진에 룩을 적용했습니다.', zh: '已将风格应用到 Develop 中的照片。' },
    'sample.addedEditable': { en: 'Added to your looks. Its settings stay editable in Develop.', fr: 'Ajouté à vos looks. Ses réglages restent modifiables dans Develop.', es: 'Añadido a tus looks. Sus ajustes siguen editables en Develop.', de: 'Zu deinen Looks hinzugefügt. Die Einstellungen bleiben in Develop änderbar.', it: 'Aggiunto ai tuoi look. Le regolazioni restano modificabili in Develop.', pt: 'Adicionado aos seus looks. Os ajustes continuam editáveis no Develop.', nl: 'Toegevoegd aan je looks. De instellingen blijven aanpasbaar in Develop.', pl: 'Dodano do twoich looków. Ustawienia można dalej zmieniać w Develop.', tr: 'Görünümlerine eklendi. Ayarları Develop’ta düzenlenebilir kalır.', ru: 'Добавлено в ваши образы. Настройки можно менять в Develop.', ar: 'أُضيف إلى مظاهرك. تبقى إعداداته قابلة للتعديل في Develop.', sv: 'Tillagd i dina looks. Inställningarna går att ändra i Develop.', ja: 'マイルックに追加しました。設定は Develop で調整できます。', ko: '내 룩에 추가했습니다. 설정은 Develop에서 계속 조정할 수 있습니다.', zh: '已添加到我的风格。其设置可在 Develop 中继续调整。' },
    'sample.decomposing': { en: 'Turning the LUT into editable settings…', fr: 'Conversion de la LUT en réglages modifiables…', es: 'Convirtiendo la LUT en ajustes editables…', de: 'LUT wird in änderbare Einstellungen umgewandelt…', it: 'Conversione della LUT in regolazioni modificabili…', pt: 'Convertendo a LUT em ajustes editáveis…', nl: 'LUT wordt omgezet in aanpasbare instellingen…', pl: 'Zamiana LUT na edytowalne ustawienia…', tr: 'LUT düzenlenebilir ayarlara dönüştürülüyor…', ru: 'Преобразование LUT в настраиваемые параметры…', ar: 'جارٍ تحويل LUT إلى إعدادات قابلة للتعديل…', sv: 'LUT:en görs om till ändringsbara inställningar…', ja: 'LUT を調整可能な設定に変換しています…', ko: 'LUT를 조정 가능한 설정으로 변환하는 중…', zh: '正在将 LUT 转换为可调整的设置…' },
    'look.editableTag': { en: 'Editable look', fr: 'Look modifiable', es: 'Look editable', de: 'Änderbarer Look', it: 'Look modificabile', pt: 'Look editável', nl: 'Aanpasbare look', pl: 'Edytowalny look', tr: 'Düzenlenebilir görünüm', ru: 'Настраиваемый образ', ar: 'مظهر قابل للتعديل', sv: 'Ändringsbar look', ja: '調整可能なルック', ko: '조정 가능한 룩', zh: '可调整风格' },
    'look.editableHint': { en: 'Its settings are in the sliders, curves and HSL above.', fr: 'Ses réglages sont dans les curseurs, courbes et TSL ci-dessus.', es: 'Sus ajustes están en los controles, curvas y HSL de arriba.', de: 'Die Einstellungen stehen oben in Reglern, Kurven und HSL.', it: 'Le regolazioni sono nei cursori, curve e HSL qui sopra.', pt: 'Os ajustes estão nos controles, curvas e HSL acima.', nl: 'De instellingen staan hierboven in schuifregelaars, curven en HSL.', pl: 'Ustawienia są powyżej: suwaki, krzywe i HSL.', tr: 'Ayarları yukarıdaki kaydırıcılarda, eğrilerde ve HSL’de.', ru: 'Его настройки — в ползунках, кривых и HSL выше.', ar: 'إعداداته في المنزلقات والمنحنيات و HSL أعلاه.', sv: 'Inställningarna finns i reglagen, kurvorna och HSL ovan.', ja: '設定は上のスライダー、カーブ、HSL にあります。', ko: '설정은 위의 슬라이더, 커브, HSL에 있습니다.', zh: '其设置位于上方的滑块、曲线和 HSL 中。' },
    'sample.subtitle': { en: 'Rebuild a .cube LUT from a before/after pair or a reference image, for Develop & Animate.', fr: 'Reconstruire une LUT .cube depuis une paire avant/après ou une image de référence, pour Develop & Animate.', es: 'Reconstruye una LUT .cube a partir de un par antes/después o de una imagen de referencia, para Develop y Animate.', de: 'Eine .cube-LUT aus einem Vorher/Nachher-Paar oder einem Referenzbild erstellen, für Develop & Animate.', it: 'Ricostruisci una LUT .cube da una coppia prima/dopo o da un’immagine di riferimento, per Develop e Animate.', pt: 'Reconstrua uma LUT .cube a partir de um par antes/depois ou de uma imagem de referência, para Develop e Animate.', nl: 'Bouw een .cube-LUT op uit een voor/na-paar of een referentiebeeld, voor Develop & Animate.', pl: 'Odtwórz LUT .cube z pary przed/po lub obrazu referencyjnego, dla Develop i Animate.', tr: 'Önce/sonra çiftinden veya referans görselden Develop ve Animate için .cube LUT oluşturun.', ru: 'Восстановите LUT .cube по паре «до/после» или по референсу — для Develop и Animate.', ar: 'أعد بناء LUT بصيغة ‎.cube من زوج قبل/بعد أو من صورة مرجعية، لـ Develop و Animate.', sv: 'Återskapa en .cube-LUT från ett före/efter-par eller en referensbild, för Develop och Animate.', ja: 'ビフォー/アフターのペアまたは参照画像から .cube LUT を再構築し、Develop と Animate で使います。', ko: '전/후 이미지 쌍 또는 참조 이미지로 .cube LUT를 재구성해 Develop과 Animate에서 사용합니다.', zh: '从前后对比图或参考图像重建 .cube LUT，用于 Develop 和 Animate。' },
    'sample.modePair': { en: 'Before / after pair', fr: 'Paire avant / après', es: 'Par antes / después', de: 'Vorher-/Nachher-Paar', it: 'Coppia prima / dopo', pt: 'Par antes / depois', nl: 'Voor-/na-paar', pl: 'Para przed / po', tr: 'Önce / sonra çifti', ru: 'Пара «до / после»', ar: 'زوج قبل / بعد', sv: 'Före/efter-par', ja: 'ビフォー／アフター', ko: '전 / 후 이미지 쌍', zh: '前 / 后对比' },
    'sample.modeReference': { en: 'Reference look', fr: 'Look de référence', es: 'Look de referencia', de: 'Referenz-Look', it: 'Look di riferimento', pt: 'Look de referência', nl: 'Referentielook', pl: 'Look referencyjny', tr: 'Referans görünüm', ru: 'Эталонный образ', ar: 'مظهر مرجعي', sv: 'Referenslook', ja: '参照ルック', ko: '참조 룩', zh: '参考风格' },
    'sample.before': { en: 'Before (original)', fr: 'Avant (original)', es: 'Antes (original)', de: 'Vorher (Original)', it: 'Prima (originale)', pt: 'Antes (original)', nl: 'Voor (origineel)', pl: 'Przed (oryginał)', tr: 'Önce (orijinal)', ru: 'До (оригинал)', ar: 'قبل (الأصل)', sv: 'Före (original)', ja: 'ビフォー（元画像）', ko: '전 (원본)', zh: '之前（原图）' },
    'sample.after': { en: 'After (graded)', fr: 'Après (étalonnée)', es: 'Después (etalonada)', de: 'Nachher (gegradet)', it: 'Dopo (gradata)', pt: 'Depois (com grading)', nl: 'Na (gegraded)', pl: 'Po (po korekcji)', tr: 'Sonra (renklendirilmiş)', ru: 'После (с цветокоррекцией)', ar: 'بعد (بعد التدريج)', sv: 'Efter (graderad)', ja: 'アフター（グレーディング後）', ko: '후 (색보정)', zh: '之后（调色后）' },
    'sample.reference': { en: 'Reference image', fr: 'Image de référence', es: 'Imagen de referencia', de: 'Referenzbild', it: 'Immagine di riferimento', pt: 'Imagem de referência', nl: 'Referentieafbeelding', pl: 'Obraz referencyjny', tr: 'Referans görüntü', ru: 'Эталонное изображение', ar: 'صورة مرجعية', sv: 'Referensbild', ja: '参照画像', ko: '참조 이미지', zh: '参考图像' },
    'sample.choose': { en: 'Choose…', fr: 'Choisir…', es: 'Elegir…', de: 'Auswählen…', it: 'Scegli…', pt: 'Escolher…', nl: 'Kiezen…', pl: 'Wybierz…', tr: 'Seç…', ru: 'Выбрать…', ar: 'اختيار…', sv: 'Välj…', ja: '選択…', ko: '선택…', zh: '选择…' },
    'sample.build': { en: 'Build the LUT', fr: 'Construire la LUT', es: 'Generar la LUT', de: 'LUT erstellen', it: 'Crea la LUT', pt: 'Criar a LUT', nl: 'LUT maken', pl: 'Utwórz LUT', tr: 'LUT’u oluştur', ru: 'Построить LUT', ar: 'إنشاء LUT', sv: 'Skapa LUT', ja: 'LUT を作成', ko: 'LUT 만들기', zh: '生成 LUT' },
    'sample.save': { en: 'Save the .cube…', fr: 'Enregistrer le .cube…', es: 'Guardar el .cube…', de: '.cube speichern…', it: 'Salva il .cube…', pt: 'Guardar o .cube…', nl: '.cube opslaan…', pl: 'Zapisz plik .cube…', tr: '.cube dosyasını kaydet…', ru: 'Сохранить .cube…', ar: 'حفظ ملف cube…', sv: 'Spara .cube…', ja: '.cube を保存…', ko: '.cube 저장…', zh: '保存 .cube…' },
    'sample.sizeMismatch': { en: 'The before and after images must have the same size.', fr: 'Les images avant et après doivent avoir la même taille.', es: 'Las imágenes de antes y después deben tener el mismo tamaño.', de: 'Vorher- und Nachher-Bild müssen gleich groß sein.', it: 'Le immagini prima e dopo devono avere le stesse dimensioni.', pt: 'As imagens antes e depois têm de ter o mesmo tamanho.', nl: 'De voor- en na-afbeelding moeten even groot zijn.', pl: 'Obrazy przed i po muszą mieć ten sam rozmiar.', tr: 'Önce ve sonra görüntüleri aynı boyutta olmalıdır.', ru: 'Изображения «до» и «после» должны быть одного размера.', ar: 'يجب أن تكون صورتا قبل وبعد بالحجم نفسه.', sv: 'Före- och efterbilden måste ha samma storlek.', ja: 'ビフォーとアフターの画像は同じサイズである必要があります。', ko: '전/후 이미지의 크기가 같아야 합니다.', zh: '前后两张图像的尺寸必须相同。' },
    'sample.coverage': { en: 'LUT ready: {pct}% of the color cube measured, the rest interpolated.', fr: 'LUT prête : {pct} % du cube de couleurs mesuré, le reste interpolé.', es: 'LUT lista: {pct} % del cubo de color medido, el resto interpolado.', de: 'LUT fertig: {pct} % des Farbwürfels gemessen, der Rest interpoliert.', it: 'LUT pronta: {pct}% del cubo colore misurato, il resto interpolato.', pt: 'LUT pronta: {pct}% do cubo de cor medido, o resto interpolado.', nl: 'LUT klaar: {pct}% van de kleurkubus gemeten, de rest geïnterpoleerd.', pl: 'LUT gotowa: zmierzono {pct}% sześcianu barw, resztę interpolowano.', tr: 'LUT hazır: renk küpünün %{pct} kadarı ölçüldü, kalanı enterpole edildi.', ru: 'LUT готова: измерено {pct} % цветового куба, остальное интерполировано.', ar: 'جدول LUT جاهز: تم قياس {pct}٪ من مكعب الألوان، والباقي مُستكمَل.', sv: 'LUT klar: {pct} % av färgkuben uppmätt, resten interpolerat.', ja: 'LUT 完成：カラーキューブの {pct}% を測定し、残りは補間しました。', ko: 'LUT 준비 완료: 색상 큐브의 {pct}%를 측정하고 나머지는 보간했습니다.', zh: 'LUT 已就绪：已测量色彩立方体的 {pct}%，其余部分为插值。' },
    'sample.lookReady': { en: 'Look LUT ready.', fr: 'LUT de look prête.', es: 'LUT de look lista.', de: 'Look-LUT fertig.', it: 'LUT del look pronta.', pt: 'LUT do look pronta.', nl: 'Look-LUT klaar.', pl: 'LUT looku gotowa.', tr: 'Görünüm LUT’u hazır.', ru: 'LUT образа готова.', ar: 'جدول LUT للمظهر جاهز.', sv: 'Look-LUT klar.', ja: 'ルック LUT が完成しました。', ko: '룩 LUT 준비 완료.', zh: '风格 LUT 已就绪。' },
    'sample.saved': { en: 'LUT saved.', fr: 'LUT enregistrée.', es: 'LUT guardada.', de: 'LUT gespeichert.', it: 'LUT salvata.', pt: 'LUT guardada.', nl: 'LUT opgeslagen.', pl: 'LUT zapisano.', tr: 'LUT kaydedildi.', ru: 'LUT сохранена.', ar: 'تم حفظ جدول LUT.', sv: 'LUT sparad.', ja: 'LUT を保存しました。', ko: 'LUT를 저장했습니다.', zh: 'LUT 已保存。' },
    'sample.missingImages': { en: 'Choose the images first.', fr: 'Choisir d’abord les images.', es: 'Elige primero las imágenes.', de: 'Zuerst die Bilder auswählen.', it: 'Scegli prima le immagini.', pt: 'Escolha primeiro as imagens.', nl: 'Kies eerst de afbeeldingen.', pl: 'Najpierw wybierz obrazy.', tr: 'Önce görüntüleri seçin.', ru: 'Сначала выберите изображения.', ar: 'اختر الصور أولًا.', sv: 'Välj bilderna först.', ja: '先に画像を選択してください。', ko: '먼저 이미지를 선택하세요.', zh: '请先选择图像。' },
    'sample.modeGuess': { en: 'Guess the grade', fr: 'Deviner le grade', es: 'Adivinar el etalonaje', de: 'Grading erraten', it: 'Indovina il grading', pt: 'Adivinhar o grading', nl: 'Grading raden', pl: 'Odgadnij korekcję', tr: 'Renklendirmeyi tahmin et', ru: 'Угадать грейдинг', ar: 'تخمين التدريج اللوني', sv: 'Gissa graderingen', ja: 'グレードを推定', ko: '그레이딩 추정', zh: '推测调色' },
    'sample.guessSubtitle': { en: 'Drop a reference image or video: without the original, Steal The Look estimates the colour grade applied and builds a .cube LUT from it.', fr: 'Déposez une image ou une vidéo de référence : sans l’original, Steal The Look estime l’étalonnage appliqué et en tire une LUT .cube.', es: 'Suelta una imagen o un vídeo de referencia: sin el original, Steal The Look estima el etalonaje aplicado y crea una LUT .cube.', de: 'Ein Referenzbild oder -video ablegen: Ohne das Original schätzt Steal The Look das angewendete Grading und erstellt daraus eine .cube-LUT.', it: 'Trascina un’immagine o un video di riferimento: senza l’originale, Steal The Look stima il grading applicato e ne ricava una LUT .cube.', pt: 'Largue uma imagem ou um vídeo de referência: sem o original, o Steal The Look estima o grading aplicado e cria uma LUT .cube.', nl: 'Zet een referentieafbeelding of -video neer: zonder het origineel schat Steal The Look de toegepaste grading en maakt er een .cube-LUT van.', pl: 'Upuść obraz lub wideo referencyjne: bez oryginału Steal The Look oszacuje zastosowaną korekcję barwną i utworzy z niej LUT .cube.', tr: 'Bir referans görüntü veya video bırakın: Steal The Look, orijinali olmadan uygulanan renklendirmeyi tahmin eder ve bir .cube LUT oluşturur.', ru: 'Перетащите эталонное изображение или видео: без оригинала Steal The Look оценит применённый грейдинг и построит из него LUT .cube.', ar: 'أفلت صورة أو فيديو مرجعيًا: من دون الأصل، يقدّر Steal The Look التدريج اللوني المطبَّق وينشئ منه LUT بصيغة ‎.cube.', sv: 'Släpp en referensbild eller referensvideo: utan originalet uppskattar Steal The Look vilken gradering som använts och bygger en .cube-LUT av den.', ja: '参照用の画像や動画をドロップ：元画像がなくても、Steal The Look が適用されたグレードを推定し .cube LUT を作成します。', ko: '참조 이미지나 동영상을 놓으세요. 원본 없이도 Steal The Look이 적용된 그레이딩을 추정해 .cube LUT를 만듭니다.', zh: '拖入参考图片或视频：无需原图，Steal The Look 会推测所用的调色并生成 .cube LUT。' },
    'sample.dropHint': { en: 'Drop or paste (Ctrl+V) a reference image or video', fr: 'Déposez ou collez (Ctrl+V) une image ou une vidéo de référence', es: 'Suelta o pega (Ctrl+V) una imagen o un vídeo de referencia', de: 'Referenzbild oder -video ablegen oder einfügen (Strg+V)', it: 'Trascina o incolla (Ctrl+V) un’immagine o un video di riferimento', pt: 'Largue ou cole (Ctrl+V) uma imagem ou um vídeo de referência', nl: 'Zet neer of plak (Ctrl+V) een referentieafbeelding of -video', pl: 'Upuść lub wklej (Ctrl+V) obraz lub wideo referencyjne', tr: 'Bir referans görüntü veya video bırakın ya da yapıştırın (Ctrl+V)', ru: 'Перетащите или вставьте (Ctrl+V) эталонное изображение или видео', ar: 'أفلت أو الصق (Ctrl+V) صورة أو فيديو مرجعيًا', sv: 'Släpp eller klistra in (Ctrl+V) en referensbild eller referensvideo', ja: '参照用の画像や動画をドロップまたは貼り付け（Ctrl+V）', ko: '참조 이미지나 동영상을 놓거나 붙여넣기(Ctrl+V)', zh: '拖入或粘贴（Ctrl+V）参考图片或视频' },
    'sample.guessing': { en: 'Analysing the grade…', fr: 'Analyse de l’étalonnage…', es: 'Analizando el etalonaje…', de: 'Grading wird analysiert…', it: 'Analisi del grading…', pt: 'A analisar o grading…', nl: 'Grading analyseren…', pl: 'Analiza korekcji…', tr: 'Renklendirme analiz ediliyor…', ru: 'Анализ грейдинга…', ar: 'جارٍ تحليل التدريج…', sv: 'Analyserar graderingen…', ja: 'グレードを解析中…', ko: '그레이딩 분석 중…', zh: '正在分析调色…' },
    'sample.guessReady': { en: 'Grade estimated: LUT ready.', fr: 'Étalonnage estimé : LUT prête.', es: 'Etalonaje estimado: LUT lista.', de: 'Grading geschätzt: LUT fertig.', it: 'Grading stimato: LUT pronta.', pt: 'Grading estimado: LUT pronta.', nl: 'Grading geschat: LUT klaar.', pl: 'Korekcja oszacowana: LUT gotowa.', tr: 'Renklendirme tahmin edildi: LUT hazır.', ru: 'Грейдинг оценён: LUT готова.', ar: 'تم تقدير التدريج: جدول LUT جاهز.', sv: 'Gradering uppskattad: LUT klar.', ja: 'グレードを推定しました：LUT 完成。', ko: '그레이딩 추정 완료: LUT 준비됨.', zh: '已推测调色：LUT 已就绪。' },
    'sample.guessFrames': { en: '{count} frames analysed ({rejected} fades skipped)', fr: '{count} images analysées ({rejected} fondus écartés)', es: '{count} fotogramas analizados ({rejected} fundidos descartados)', de: '{count} Bilder analysiert ({rejected} Blenden übersprungen)', it: '{count} fotogrammi analizzati ({rejected} dissolvenze scartate)', pt: '{count} fotogramas analisados ({rejected} fades ignorados)', nl: '{count} frames geanalyseerd ({rejected} fades overgeslagen)', pl: 'Przeanalizowano klatek: {count} (pominięto przejść: {rejected})', tr: '{count} kare analiz edildi ({rejected} geçiş atlandı)', ru: 'Проанализировано кадров: {count} (пропущено затемнений: {rejected})', ar: 'تم تحليل {count} إطارًا (تم تجاوز {rejected} من التلاشيات)', sv: '{count} bilder analyserade ({rejected} övertoningar hoppades över)', ja: '{count} フレームを解析（フェード {rejected} 件を除外）', ko: '{count}개 프레임 분석 (페이드 {rejected}개 제외)', zh: '已分析 {count} 帧（跳过 {rejected} 个淡入淡出）' },
    'sample.guessEmpty': { en: 'Drop an image to see what the grade does.', fr: 'Déposez une image pour voir ce que fait l’étalonnage.', es: 'Suelta una imagen para ver qué hace el etalonaje.', de: 'Ein Bild ablegen, um zu sehen, was das Grading macht.', it: 'Trascina un’immagine per vedere cosa fa il grading.', pt: 'Largue uma imagem para ver o que o grading faz.', nl: 'Zet een afbeelding neer om te zien wat de grading doet.', pl: 'Upuść obraz, aby zobaczyć, co robi korekcja.', tr: 'Renklendirmenin ne yaptığını görmek için bir görüntü bırakın.', ru: 'Перетащите изображение, чтобы увидеть, что делает грейдинг.', ar: 'أفلت صورة لترى ما يفعله التدريج.', sv: 'Släpp en bild för att se vad graderingen gör.', ja: '画像をドロップすると、グレードの内容が表示されます。', ko: '이미지를 놓으면 그레이딩 내용을 볼 수 있습니다.', zh: '拖入图片即可查看调色效果。' },
    'sample.compareBefore': { en: 'Without the LUT', fr: 'Sans la LUT', es: 'Sin la LUT', de: 'Ohne LUT', it: 'Senza la LUT', pt: 'Sem a LUT', nl: 'Zonder LUT', pl: 'Bez LUT', tr: 'LUT olmadan', ru: 'Без LUT', ar: 'بدون LUT', sv: 'Utan LUT', ja: 'LUT なし', ko: 'LUT 없음', zh: '未应用 LUT' },
    'sample.compareAfter': { en: 'With the LUT', fr: 'Avec la LUT', es: 'Con la LUT', de: 'Mit LUT', it: 'Con la LUT', pt: 'Com a LUT', nl: 'Met LUT', pl: 'Z LUT', tr: 'LUT ile', ru: 'С LUT', ar: 'مع LUT', sv: 'Med LUT', ja: 'LUT あり', ko: 'LUT 적용', zh: '应用 LUT' },
    'sample.previewChart': { en: 'Preview on a photo…', fr: 'Aperçu sur une photo…', es: 'Vista previa en una foto…', de: 'Vorschau auf einem Foto…', it: 'Anteprima su una foto…', pt: 'Pré-visualizar numa foto…', nl: 'Voorbeeld op een foto…', pl: 'Podgląd na zdjęciu…', tr: 'Bir fotoğrafta önizle…', ru: 'Просмотр на фото…', ar: 'معاينة على صورة…', sv: 'Förhandsgranska på ett foto…', ja: '写真でプレビュー…', ko: '사진으로 미리보기…', zh: '在照片上预览…' },
    'sample.previewOwn': { en: 'Change the preview photo…', fr: 'Changer la photo d’aperçu…', es: 'Cambiar la foto de vista previa…', de: 'Vorschaufoto ändern…', it: 'Cambia la foto di anteprima…', pt: 'Mudar a foto de pré-visualização…', nl: 'Voorbeeldfoto wijzigen…', pl: 'Zmień zdjęcie podglądu…', tr: 'Önizleme fotoğrafını değiştir…', ru: 'Сменить фото для просмотра…', ar: 'تغيير صورة المعاينة…', sv: 'Byt förhandsgranskningsfoto…', ja: 'プレビュー写真を変更…', ko: '미리보기 사진 변경…', zh: '更换预览照片…' },
    'sample.replace': { en: 'Replace…', fr: 'Remplacer…', es: 'Reemplazar…', de: 'Ersetzen…', it: 'Sostituisci…', pt: 'Substituir…', nl: 'Vervangen…', pl: 'Zastąp…', tr: 'Değiştir…', ru: 'Заменить…', ar: 'استبدال…', sv: 'Ersätt…', ja: '置き換え…', ko: '바꾸기…', zh: '替换…' },
    'sample.strength': { en: 'Strength', fr: 'Intensité', es: 'Intensidad', de: 'Stärke', it: 'Intensità', pt: 'Intensidade', nl: 'Sterkte', pl: 'Siła', tr: 'Yoğunluk', ru: 'Сила', ar: 'الشدة', sv: 'Styrka', ja: '強さ', ko: '강도', zh: '强度' },
    'sample.detected': { en: 'Detected', fr: 'Détecté', es: 'Detectado', de: 'Erkannt', it: 'Rilevato', pt: 'Detetado', nl: 'Gedetecteerd', pl: 'Wykryto', tr: 'Algılanan', ru: 'Обнаружено', ar: 'ما تم رصده', sv: 'Upptäckt', ja: '検出結果', ko: '감지됨', zh: '检测结果' },
    'sample.videoError': { en: 'This video could not be read here. Try an MP4 (H.264) or WebM file.', fr: 'Cette vidéo n’a pas pu être lue ici. Essayez un fichier MP4 (H.264) ou WebM.', es: 'No se pudo leer este vídeo aquí. Prueba un archivo MP4 (H.264) o WebM.', de: 'Dieses Video konnte hier nicht gelesen werden. Versuche eine MP4- (H.264) oder WebM-Datei.', it: 'Impossibile leggere questo video qui. Prova un file MP4 (H.264) o WebM.', pt: 'Não foi possível ler este vídeo aqui. Experimente um ficheiro MP4 (H.264) ou WebM.', nl: 'Deze video kon hier niet worden gelezen. Probeer een MP4- (H.264) of WebM-bestand.', pl: 'Nie udało się odczytać tego wideo. Spróbuj pliku MP4 (H.264) lub WebM.', tr: 'Bu video burada okunamadı. MP4 (H.264) veya WebM dosyası deneyin.', ru: 'Не удалось прочитать это видео. Попробуйте файл MP4 (H.264) или WebM.', ar: 'تعذّرت قراءة هذا الفيديو هنا. جرّب ملف MP4 (H.264) أو WebM.', sv: 'Videon kunde inte läsas här. Prova en MP4- (H.264) eller WebM-fil.', ja: 'この動画は読み込めませんでした。MP4（H.264）または WebM ファイルをお試しください。', ko: '이 동영상을 읽을 수 없습니다. MP4(H.264) 또는 WebM 파일을 사용해 보세요.', zh: '无法读取此视频。请尝试 MP4（H.264）或 WebM 文件。' },
    'sample.unsupported': { en: 'Drop an image or a video file.', fr: 'Déposez un fichier image ou vidéo.', es: 'Suelta un archivo de imagen o de vídeo.', de: 'Eine Bild- oder Videodatei ablegen.', it: 'Trascina un file immagine o video.', pt: 'Largue um ficheiro de imagem ou de vídeo.', nl: 'Zet een afbeeldings- of videobestand neer.', pl: 'Upuść plik obrazu lub wideo.', tr: 'Bir görüntü veya video dosyası bırakın.', ru: 'Перетащите файл изображения или видео.', ar: 'أفلت ملف صورة أو فيديو.', sv: 'Släpp en bild- eller videofil.', ja: '画像または動画ファイルをドロップしてください。', ko: '이미지 또는 동영상 파일을 놓으세요.', zh: '请拖入图片或视频文件。' },
    'sample.pastedName': { en: 'pasted-image', fr: 'image-collee', es: 'imagen-pegada', de: 'eingefuegtes-bild', it: 'immagine-incollata', pt: 'imagem-colada', nl: 'geplakte-afbeelding', pl: 'wklejony-obraz', tr: 'yapistirilan-gorsel', ru: 'vstavlennoe-izobrazhenie', ar: 'pasted-image', sv: 'inklistrad-bild', ja: 'pasted-image', ko: 'pasted-image', zh: 'pasted-image' },
    'sample.badge.neutral': { en: 'Close to neutral: no strong grade detected.', fr: 'Proche du neutre : pas d’étalonnage marqué.', es: 'Casi neutro: sin etalonaje marcado.', de: 'Nahezu neutral: kein deutliches Grading erkannt.', it: 'Quasi neutro: nessun grading marcato.', pt: 'Quase neutro: sem grading marcado.', nl: 'Bijna neutraal: geen duidelijke grading.', pl: 'Prawie neutralnie: brak wyraźnej korekcji.', tr: 'Nötre yakın: belirgin renklendirme yok.', ru: 'Почти нейтрально: выраженного грейдинга нет.', ar: 'قريب من المحايد: لا يوجد تدريج واضح.', sv: 'Nära neutral: ingen tydlig gradering.', ja: 'ほぼニュートラル：目立つグレードはありません。', ko: '거의 중립: 뚜렷한 그레이딩이 없습니다.', zh: '接近中性：未检测到明显调色。' },
    'sample.badge.fadedBlacks': { en: 'Lifted blacks (fade +{pct}%)', fr: 'Noirs relevés (fade +{pct} %)', es: 'Negros levantados (fade +{pct} %)', de: 'Angehobene Schwarztöne (Fade +{pct} %)', it: 'Neri sollevati (fade +{pct}%)', pt: 'Pretos levantados (fade +{pct}%)', nl: 'Opgetilde zwarten (fade +{pct}%)', pl: 'Podniesione czernie (fade +{pct}%)', tr: 'Kaldırılmış siyahlar (fade +%{pct})', ru: 'Приподнятые чёрные (fade +{pct} %)', ar: 'سواد مرفوع (تلاشٍ ‎+{pct}٪)', sv: 'Lyfta svärtor (fade +{pct} %)', ja: '黒浮き（フェード +{pct}%）', ko: '들뜬 블랙 (페이드 +{pct}%)', zh: '黑位抬升（褪色 +{pct}%）' },
    'sample.badge.crushedBlacks': { en: 'Crushed blacks (−{pct}%)', fr: 'Noirs écrasés (−{pct} %)', es: 'Negros aplastados (−{pct} %)', de: 'Abgesoffene Schwarztöne (−{pct} %)', it: 'Neri schiacciati (−{pct}%)', pt: 'Pretos esmagados (−{pct}%)', nl: 'Dichtgelopen zwarten (−{pct}%)', pl: 'Zgniecione czernie (−{pct}%)', tr: 'Ezilmiş siyahlar (−%{pct})', ru: 'Задавленные чёрные (−{pct} %)', ar: 'سواد مسحوق (−{pct}٪)', sv: 'Krossade svärtor (−{pct} %)', ja: '黒つぶれ（−{pct}%）', ko: '뭉개진 블랙 (−{pct}%)', zh: '黑位压暗（−{pct}%）' },
    'sample.badge.softHighlights': { en: 'Soft highlights (roll-off −{pct}%)', fr: 'Hautes lumières douces (roll-off −{pct} %)', es: 'Luces altas suaves (roll-off −{pct} %)', de: 'Weiche Lichter (Roll-off −{pct} %)', it: 'Alte luci morbide (roll-off −{pct}%)', pt: 'Altas luzes suaves (roll-off −{pct}%)', nl: 'Zachte hoge lichten (roll-off −{pct}%)', pl: 'Miękkie światła (roll-off −{pct}%)', tr: 'Yumuşak parlak tonlar (roll-off −%{pct})', ru: 'Мягкие света (roll-off −{pct} %)', ar: 'إضاءات عالية ناعمة (‎roll-off −{pct}٪)', sv: 'Mjuka högdagrar (roll-off −{pct} %)', ja: '柔らかいハイライト（ロールオフ −{pct}%）', ko: '부드러운 하이라이트 (롤오프 −{pct}%)', zh: '柔和高光（滚降 −{pct}%）' },
    'sample.badge.splitTone': { en: 'Shadows: {shadow} · Highlights: {highlight}', fr: 'Ombres : {shadow} · Hautes lumières : {highlight}', es: 'Sombras: {shadow} · Luces altas: {highlight}', de: 'Schatten: {shadow} · Lichter: {highlight}', it: 'Ombre: {shadow} · Alte luci: {highlight}', pt: 'Sombras: {shadow} · Altas luzes: {highlight}', nl: 'Schaduwen: {shadow} · Hoge lichten: {highlight}', pl: 'Cienie: {shadow} · Światła: {highlight}', tr: 'Gölgeler: {shadow} · Parlak tonlar: {highlight}', ru: 'Тени: {shadow} · Света: {highlight}', ar: 'الظلال: {shadow} · الإضاءات العالية: {highlight}', sv: 'Skuggor: {shadow} · Högdagrar: {highlight}', ja: 'シャドウ：{shadow} · ハイライト：{highlight}', ko: '섀도: {shadow} · 하이라이트: {highlight}', zh: '阴影：{shadow} · 高光：{highlight}' },
    'sample.badge.shadowTint': { en: 'Shadows: {tone}', fr: 'Ombres : {tone}', es: 'Sombras: {tone}', de: 'Schatten: {tone}', it: 'Ombre: {tone}', pt: 'Sombras: {tone}', nl: 'Schaduwen: {tone}', pl: 'Cienie: {tone}', tr: 'Gölgeler: {tone}', ru: 'Тени: {tone}', ar: 'الظلال: {tone}', sv: 'Skuggor: {tone}', ja: 'シャドウ：{tone}', ko: '섀도: {tone}', zh: '阴影：{tone}' },
    'sample.badge.highlightTint': { en: 'Highlights: {tone}', fr: 'Hautes lumières : {tone}', es: 'Luces altas: {tone}', de: 'Lichter: {tone}', it: 'Alte luci: {tone}', pt: 'Altas luzes: {tone}', nl: 'Hoge lichten: {tone}', pl: 'Światła: {tone}', tr: 'Parlak tonlar: {tone}', ru: 'Света: {tone}', ar: 'الإضاءات العالية: {tone}', sv: 'Högdagrar: {tone}', ja: 'ハイライト：{tone}', ko: '하이라이트: {tone}', zh: '高光：{tone}' },
    'sample.badge.warm': { en: 'Warm balance', fr: 'Balance chaude', es: 'Balance cálido', de: 'Warme Balance', it: 'Bilanciamento caldo', pt: 'Equilíbrio quente', nl: 'Warme balans', pl: 'Ciepły balans', tr: 'Sıcak denge', ru: 'Тёплый баланс', ar: 'توازن دافئ', sv: 'Varm balans', ja: '暖色寄りのバランス', ko: '따뜻한 밸런스', zh: '暖色平衡' },
    'sample.badge.cool': { en: 'Cool balance', fr: 'Balance froide', es: 'Balance frío', de: 'Kühle Balance', it: 'Bilanciamento freddo', pt: 'Equilíbrio frio', nl: 'Koele balans', pl: 'Chłodny balans', tr: 'Soğuk denge', ru: 'Холодный баланс', ar: 'توازن بارد', sv: 'Kall balans', ja: '寒色寄りのバランス', ko: '차가운 밸런스', zh: '冷色平衡' },
    'sample.badge.desaturated': { en: 'Desaturated', fr: 'Désaturé', es: 'Desaturado', de: 'Entsättigt', it: 'Desaturato', pt: 'Dessaturado', nl: 'Ontzadigd', pl: 'Odbarwiony', tr: 'Doygunluğu azaltılmış', ru: 'Обесцвечено', ar: 'منخفض التشبّع', sv: 'Avmättad', ja: '彩度控えめ', ko: '채도 낮춤', zh: '低饱和' },
    'sample.badge.saturated': { en: 'Saturated', fr: 'Saturé', es: 'Saturado', de: 'Gesättigt', it: 'Saturato', pt: 'Saturado', nl: 'Verzadigd', pl: 'Nasycony', tr: 'Doygun', ru: 'Насыщено', ar: 'مشبَّع', sv: 'Mättad', ja: '高彩度', ko: '채도 높음', zh: '高饱和' },
    'sample.badge.monochrome': { en: 'Black and white', fr: 'Noir et blanc', es: 'Blanco y negro', de: 'Schwarzweiß', it: 'Bianco e nero', pt: 'Preto e branco', nl: 'Zwart-wit', pl: 'Czarno-białe', tr: 'Siyah beyaz', ru: 'Чёрно-белое', ar: 'أبيض وأسود', sv: 'Svartvitt', ja: 'モノクロ', ko: '흑백', zh: '黑白' },
    'sample.badge.skinGolden': { en: 'Golden skin tones ({pct}% of pixels)', fr: 'Tons chair dorés ({pct} % des pixels)', es: 'Tonos de piel dorados ({pct} % de píxeles)', de: 'Goldene Hauttöne ({pct} % der Pixel)', it: 'Incarnati dorati ({pct}% dei pixel)', pt: 'Tons de pele dourados ({pct}% dos píxeis)', nl: 'Goudkleurige huidtinten ({pct}% van de pixels)', pl: 'Złote odcienie skóry ({pct}% pikseli)', tr: 'Altın ten tonları (piksellerin %{pct})', ru: 'Золотистые оттенки кожи ({pct} % пикселей)', ar: 'درجات بشرة ذهبية ({pct}٪ من البكسلات)', sv: 'Gyllene hudtoner ({pct} % av pixlarna)', ja: '黄みのある肌色（ピクセルの {pct}%）', ko: '황금빛 피부톤 (픽셀의 {pct}%)', zh: '金色肤色（{pct}% 像素）' },
    'sample.badge.skinRosy': { en: 'Rosy skin tones ({pct}% of pixels)', fr: 'Tons chair rosés ({pct} % des pixels)', es: 'Tonos de piel rosados ({pct} % de píxeles)', de: 'Rosige Hauttöne ({pct} % der Pixel)', it: 'Incarnati rosati ({pct}% dei pixel)', pt: 'Tons de pele rosados ({pct}% dos píxeis)', nl: 'Rozige huidtinten ({pct}% van de pixels)', pl: 'Różowe odcienie skóry ({pct}% pikseli)', tr: 'Pembe ten tonları (piksellerin %{pct})', ru: 'Розоватые оттенки кожи ({pct} % пикселей)', ar: 'درجات بشرة وردية ({pct}٪ من البكسلات)', sv: 'Rosa hudtoner ({pct} % av pixlarna)', ja: '赤みのある肌色（ピクセルの {pct}%）', ko: '분홍빛 피부톤 (픽셀의 {pct}%)', zh: '粉调肤色（{pct}% 像素）' },
    'sample.badge.skinAligned': { en: 'Natural skin tones ({pct}% of pixels)', fr: 'Tons chair naturels ({pct} % des pixels)', es: 'Tonos de piel naturales ({pct} % de píxeles)', de: 'Natürliche Hauttöne ({pct} % der Pixel)', it: 'Incarnati naturali ({pct}% dei pixel)', pt: 'Tons de pele naturais ({pct}% dos píxeis)', nl: 'Natuurlijke huidtinten ({pct}% van de pixels)', pl: 'Naturalne odcienie skóry ({pct}% pikseli)', tr: 'Doğal ten tonları (piksellerin %{pct})', ru: 'Естественные оттенки кожи ({pct} % пикселей)', ar: 'درجات بشرة طبيعية ({pct}٪ من البكسلات)', sv: 'Naturliga hudtoner ({pct} % av pixlarna)', ja: '自然な肌色（ピクセルの {pct}%）', ko: '자연스러운 피부톤 (픽셀의 {pct}%)', zh: '自然肤色（{pct}% 像素）' },
    'sample.tone.teal': { en: 'teal', fr: 'sarcelle', es: 'verde azulado', de: 'Petrol', it: 'ottanio', pt: 'verde-azulado', nl: 'petrol', pl: 'morski', tr: 'petrol mavisi', ru: 'бирюзовый', ar: 'أزرق مخضر', sv: 'petrol', ja: 'ティール', ko: '청록', zh: '青绿' },
    'sample.tone.blue': { en: 'blue', fr: 'bleu', es: 'azul', de: 'Blau', it: 'blu', pt: 'azul', nl: 'blauw', pl: 'niebieski', tr: 'mavi', ru: 'синий', ar: 'أزرق', sv: 'blått', ja: 'ブルー', ko: '블루', zh: '蓝色' },
    'sample.tone.green': { en: 'green', fr: 'vert', es: 'verde', de: 'Grün', it: 'verde', pt: 'verde', nl: 'groen', pl: 'zielony', tr: 'yeşil', ru: 'зелёный', ar: 'أخضر', sv: 'grönt', ja: 'グリーン', ko: '그린', zh: '绿色' },
    'sample.tone.magenta': { en: 'magenta', fr: 'magenta', es: 'magenta', de: 'Magenta', it: 'magenta', pt: 'magenta', nl: 'magenta', pl: 'magenta', tr: 'eflatun', ru: 'пурпурный', ar: 'أرجواني', sv: 'magenta', ja: 'マゼンタ', ko: '마젠타', zh: '品红' },
    'sample.tone.warm': { en: 'orange', fr: 'orange', es: 'naranja', de: 'Orange', it: 'arancio', pt: 'laranja', nl: 'oranje', pl: 'pomarańczowy', tr: 'turuncu', ru: 'оранжевый', ar: 'برتقالي', sv: 'orange', ja: 'オレンジ', ko: '오렌지', zh: '橙色' },
    'settings.sounds.title': { en: "Interface sounds", fr: "Sons d’interface", es: "Sonidos de la interfaz", de: "Oberflächenklänge", it: "Suoni dell’interfaccia", pt: "Sons da interface", nl: "Interfacegeluiden", pl: "Dźwięki interfejsu", tr: "Arayüz sesleri", ru: "Звуки интерфейса", ar: "أصوات الواجهة", sv: "Gränssnittsljud", ja: "インターフェースの効果音", ko: "인터페이스 효과음", zh: "界面音效" },
    'settings.sounds.desc': { en: "Short sounds for clicks, switches, notifications and windows.", fr: "De courts sons pour les clics, les interrupteurs, les notifications et les fenêtres.", es: "Sonidos breves para clics, interruptores, notificaciones y ventanas.", de: "Kurze Klänge für Klicks, Schalter, Mitteilungen und Fenster.", it: "Brevi suoni per clic, interruttori, notifiche e finestre.", pt: "Sons curtos para cliques, interruptores, notificações e janelas.", nl: "Korte geluiden voor klikken, schakelaars, meldingen en vensters.", pl: "Krótkie dźwięki kliknięć, przełączników, powiadomień i okien.", tr: "Tıklamalar, anahtarlar, bildirimler ve pencereler için kısa sesler.", ru: "Короткие звуки для кликов, переключателей, уведомлений и окон.", ar: "أصوات قصيرة للنقرات والمفاتيح والإشعارات والنوافذ.", sv: "Korta ljud för klick, reglage, aviseringar och fönster.", ja: "クリック、スイッチ、通知、ウインドウの短い効果音。", ko: "클릭, 스위치, 알림, 창에 짧은 효과음을 냅니다.", zh: "点击、开关、通知和窗口的简短音效。" },
    'settings.sounds.types': { en: "Sound types", fr: "Types de sons", es: "Tipos de sonido", de: "Klangarten", it: "Tipi di suono", pt: "Tipos de som", nl: "Soorten geluiden", pl: "Rodzaje dźwięków", tr: "Ses türleri", ru: "Типы звуков", ar: "أنواع الأصوات", sv: "Ljudtyper", ja: "効果音の種類", ko: "효과음 종류", zh: "音效类型" },
    'settings.sounds.group.hover': { en: "Hover (mouse over)", fr: "Survol (souris au-dessus)", es: "Al pasar el ratón", de: "Überfahren (Maus darüber)", it: "Passaggio del mouse", pt: "Passar o rato por cima", nl: "Aanwijzen (muis erboven)", pl: "Najechanie myszą", tr: "Üzerine gelme (fare)", ru: "Наведение мыши", ar: "التمرير (الفأرة فوق العنصر)", sv: "Hovring (musen över)", ja: "ホバー（マウスを重ねる）", ko: "호버(마우스 올리기)", zh: "悬停（鼠标移过）" },
    'settings.sounds.group.click': { en: "Clicks", fr: "Clics", es: "Clics", de: "Klicks", it: "Clic", pt: "Cliques", nl: "Klikken", pl: "Kliknięcia", tr: "Tıklamalar", ru: "Клики", ar: "النقرات", sv: "Klick", ja: "クリック", ko: "클릭", zh: "点击" },
    'settings.sounds.group.toggles': { en: "Switches on / off", fr: "Interrupteurs activés / désactivés", es: "Interruptores activados / desactivados", de: "Schalter ein / aus", it: "Interruttori attivati / disattivati", pt: "Interruptores ligados / desligados", nl: "Schakelaars aan / uit", pl: "Przełączniki wł. / wył.", tr: "Anahtarlar açık / kapalı", ru: "Переключатели вкл. / выкл.", ar: "المفاتيح تشغيل / إيقاف", sv: "Reglage på / av", ja: "スイッチのオン / オフ", ko: "스위치 켜기 / 끄기", zh: "开关 开 / 关" },
    'settings.sounds.group.notify': { en: "Notifications and messages", fr: "Notifications et messages", es: "Notificaciones y mensajes", de: "Mitteilungen und Nachrichten", it: "Notifiche e messaggi", pt: "Notificações e mensagens", nl: "Meldingen en berichten", pl: "Powiadomienia i wiadomości", tr: "Bildirimler ve mesajlar", ru: "Уведомления и сообщения", ar: "الإشعارات والرسائل", sv: "Aviseringar och meddelanden", ja: "通知とメッセージ", ko: "알림 및 메시지", zh: "通知和消息" },
    'settings.sounds.group.feedback': { en: "Done, copy, cancel, error", fr: "Terminé, copie, annulation, erreur", es: "Hecho, copia, cancelar, error", de: "Fertig, Kopieren, Abbrechen, Fehler", it: "Fatto, copia, annulla, errore", pt: "Concluído, cópia, cancelar, erro", nl: "Klaar, kopiëren, annuleren, fout", pl: "Gotowe, kopia, anulowanie, błąd", tr: "Bitti, kopyala, iptal, hata", ru: "Готово, копирование, отмена, ошибка", ar: "تم، نسخ، إلغاء، خطأ", sv: "Klart, kopiera, avbryt, fel", ja: "完了、コピー、キャンセル、エラー", ko: "완료, 복사, 취소, 오류", zh: "完成、复制、取消、错误" },
    'settings.sounds.group.windows': { en: "Windows, drops, capture", fr: "Fenêtres, dépôts, capture", es: "Ventanas, soltar archivos, captura", de: "Fenster, Ablegen, Aufnahme", it: "Finestre, rilascio file, cattura", pt: "Janelas, largar ficheiros, captura", nl: "Vensters, neerzetten, opname", pl: "Okna, upuszczanie, przechwytywanie", tr: "Pencereler, bırakma, yakalama", ru: "Окна, перетаскивание, захват", ar: "النوافذ، الإفلات، الالتقاط", sv: "Fönster, släpp, fångst", ja: "ウインドウ、ドロップ、キャプチャ", ko: "창, 끌어다 놓기, 캡처", zh: "窗口、拖放、捕获" },
    'notifications.label': {
        en: 'Notifications', fr: 'Notifications', es: 'Notificaciones', de: 'Mitteilungen',
        it: 'Notifiche', pt: 'Notificações', nl: 'Meldingen', pl: 'Powiadomienia',
        tr: 'Bildirimler', ru: 'Уведомления', ar: 'الإشعارات', sv: 'Aviseringar',
        ja: '通知', ko: '알림', zh: '通知',
    },
    'notifications.close': {
        en: 'Close', fr: 'Fermer', es: 'Cerrar', de: 'Schließen',
        it: 'Chiudi', pt: 'Fechar', nl: 'Sluiten', pl: 'Zamknij',
        tr: 'Kapat', ru: 'Закрыть', ar: 'إغلاق', sv: 'Stäng',
        ja: '閉じる', ko: '닫기', zh: '关闭',
    },
    'undo.action': {
        en: 'Undo', fr: 'Annuler', es: 'Deshacer', de: 'Rückgängig',
        it: 'Annulla', pt: 'Desfazer', nl: 'Ongedaan maken', pl: 'Cofnij',
        tr: 'Geri al', ru: 'Отменить', ar: 'تراجع', sv: 'Ångra',
        ja: '元に戻す', ko: '실행 취소', zh: '撤销',
    },
    'drop.zone.title': {
        en: 'Drop files to import', fr: 'Déposez vos fichiers pour importer', es: 'Suelta archivos para importar',
        de: 'Dateien zum Importieren ablegen', it: 'Trascina i file per importare', pt: 'Largue ficheiros para importar',
        nl: 'Zet bestanden neer om te importeren', pl: 'Upuść pliki, aby zaimportować', tr: 'İçe aktarmak için dosyaları bırakın',
        ru: 'Перетащите файлы для импорта', ar: 'أفلت الملفات للاستيراد', sv: 'Släpp filer för att importera',
        ja: 'ファイルをドロップして読み込む', ko: '가져올 파일을 놓으세요', zh: '拖入文件以导入',
    },
    'drop.zone.hint': {
        en: 'RAW, DNG, PSD, PNG, JPEG, XMP, LUT .cube', fr: 'RAW, DNG, PSD, PNG, JPEG, XMP, LUT .cube',
        es: 'RAW, DNG, PSD, PNG, JPEG, XMP, LUT .cube', de: 'RAW, DNG, PSD, PNG, JPEG, XMP, LUT .cube',
        it: 'RAW, DNG, PSD, PNG, JPEG, XMP, LUT .cube', pt: 'RAW, DNG, PSD, PNG, JPEG, XMP, LUT .cube',
        nl: 'RAW, DNG, PSD, PNG, JPEG, XMP, LUT .cube', pl: 'RAW, DNG, PSD, PNG, JPEG, XMP, LUT .cube',
        tr: 'RAW, DNG, PSD, PNG, JPEG, XMP, LUT .cube', ru: 'RAW, DNG, PSD, PNG, JPEG, XMP, LUT .cube',
        ar: 'RAW، DNG، PSD، PNG، JPEG، XMP، LUT .cube', sv: 'RAW, DNG, PSD, PNG, JPEG, XMP, LUT .cube',
        ja: 'RAW・DNG・PSD・PNG・JPEG・XMP・LUT .cube', ko: 'RAW, DNG, PSD, PNG, JPEG, XMP, LUT .cube',
        zh: 'RAW、DNG、PSD、PNG、JPEG、XMP、LUT .cube',
    },
    'export.running': {
        en: 'Exporting…', fr: 'Export…', es: 'Exportando…', de: 'Exportiere…',
        it: 'Esportazione…', pt: 'A exportar…', nl: 'Exporteren…', pl: 'Eksportowanie…',
        tr: 'Dışa aktarılıyor…', ru: 'Экспорт…', ar: 'جارٍ التصدير…', sv: 'Exporterar…',
        ja: '書き出し中…', ko: '내보내는 중…', zh: '正在导出…',
    },
    'export.done': {
        en: 'Exported', fr: 'Exporté', es: 'Exportado', de: 'Exportiert',
        it: 'Esportato', pt: 'Exportado', nl: 'Geëxporteerd', pl: 'Wyeksportowano',
        tr: 'Dışa aktarıldı', ru: 'Экспортировано', ar: 'تم التصدير', sv: 'Exporterad',
        ja: '書き出し完了', ko: '내보내기 완료', zh: '已导出',
    },
    'hud.brushSize': {
        en: 'Brush size', fr: 'Taille du pinceau', es: 'Tamaño del pincel', de: 'Pinselgröße',
        it: 'Dimensione pennello', pt: 'Tamanho do pincel', nl: 'Penseelgrootte', pl: 'Rozmiar pędzla',
        tr: 'Fırça boyutu', ru: 'Размер кисти', ar: 'حجم الفرشاة', sv: 'Penselstorlek',
        ja: 'ブラシサイズ', ko: '브러시 크기', zh: '画笔大小',
    },
    'hud.opacity': {
        en: 'Opacity', fr: 'Opacité', es: 'Opacidad', de: 'Deckkraft',
        it: 'Opacità', pt: 'Opacidade', nl: 'Dekking', pl: 'Krycie',
        tr: 'Opaklık', ru: 'Непрозрачность', ar: 'العتامة', sv: 'Opacitet',
        ja: '不透明度', ko: '불투명도', zh: '不透明度',
    },
    'hud.zoom': {
        en: 'Zoom', fr: 'Zoom', es: 'Zoom', de: 'Zoom',
        it: 'Zoom', pt: 'Zoom', nl: 'Zoom', pl: 'Powiększenie',
        tr: 'Yakınlaştırma', ru: 'Масштаб', ar: 'التكبير', sv: 'Zoom',
        ja: 'ズーム', ko: '확대/축소', zh: '缩放',
    },
    'photos.removed': {
        en: '{n} removed from the catalog', fr: '{n} retirée(s) du catalogue', es: '{n} quitada(s) del catálogo', de: '{n} aus dem Katalog entfernt',
        it: '{n} rimossa/e dal catalogo', pt: '{n} removida(s) do catálogo', nl: '{n} uit de catalogus verwijderd', pl: 'Usunięto z katalogu: {n}',
        tr: 'Katalogdan kaldırıldı: {n}', ru: 'Удалено из каталога: {n}', ar: 'أُزيلت من الفهرس: {n}', sv: '{n} borttagna från katalogen',
        ja: 'カタログから{n}件を削除', ko: '카탈로그에서 {n}개 제거됨', zh: '已从目录移除 {n} 项',
    },
    'layer.deleted': {
        en: 'Layer deleted', fr: 'Calque supprimé', es: 'Capa eliminada', de: 'Ebene gelöscht',
        it: 'Livello eliminato', pt: 'Camada eliminada', nl: 'Laag verwijderd', pl: 'Usunięto warstwę',
        tr: 'Katman silindi', ru: 'Слой удалён', ar: 'تم حذف الطبقة', sv: 'Lager borttaget',
        ja: 'レイヤーを削除しました', ko: '레이어가 삭제되었습니다', zh: '已删除图层',
    },
    // Connexion par le navigateur, fenêtre et zone de notification, mise à jour, admin.
    'kaonaId.browser.title': {
        en: 'Sign in with your browser', fr: 'Se connecter avec le navigateur', es: 'Iniciar sesión con el navegador', de: 'Mit dem Browser anmelden',
        it: 'Accedi con il browser', pt: 'Iniciar sessão com o navegador', nl: 'Inloggen met je browser', pl: 'Zaloguj się przez przeglądarkę',
        tr: 'Tarayıcıyla oturum aç', ru: 'Войти через браузер', ar: 'تسجيل الدخول عبر المتصفح', sv: 'Logga in med webbläsaren',
        ja: 'ブラウザでサインイン', ko: '브라우저로 로그인', zh: '通过浏览器登录',
    },
    'kaonaId.browser.desc': {
        en: 'Approve Kaona Frame on the Kaona ID page. No email to type if you are already signed in there.',
        fr: 'Approuve Kaona Frame sur la page Kaona ID. Rien à retaper si tu y es déjà connecté.',
        es: 'Aprueba Kaona Frame en la página de Kaona ID. No tienes que escribir tu correo si ya has iniciado sesión allí.',
        de: 'Bestätige Kaona Frame auf der Kaona-ID-Seite. Keine E-Mail nötig, wenn du dort schon angemeldet bist.',
        it: 'Approva Kaona Frame nella pagina Kaona ID. Nessuna email da digitare se hai già effettuato l’accesso lì.',
        pt: 'Aprova o Kaona Frame na página do Kaona ID. Não precisas de escrever o e-mail se já tiveres sessão iniciada lá.',
        nl: 'Keur Kaona Frame goed op de Kaona ID-pagina. Geen e-mail nodig als je daar al bent ingelogd.',
        pl: 'Zatwierdź Kaona Frame na stronie Kaona ID. Nie musisz wpisywać e-maila, jeśli jesteś tam już zalogowany.',
        tr: 'Kaona Frame’i Kaona ID sayfasında onayla. Orada zaten oturum açtıysan e-posta yazmana gerek yok.',
        ru: 'Подтвердите Kaona Frame на странице Kaona ID. Если вы уже вошли там, вводить e-mail не нужно.',
        ar: 'وافق على Kaona Frame في صفحة Kaona ID. لا حاجة لكتابة بريدك إن كنت مسجّل الدخول هناك.',
        sv: 'Godkänn Kaona Frame på Kaona ID-sidan. Ingen e-post att skriva om du redan är inloggad där.',
        ja: 'Kaona ID のページで Kaona Frame を承認します。すでにサインイン済みならメールの入力は不要です。',
        ko: 'Kaona ID 페이지에서 Kaona Frame을 승인하세요. 이미 로그인되어 있다면 이메일을 입력할 필요가 없습니다.',
        zh: '在 Kaona ID 页面上批准 Kaona Frame。如果你已在那里登录，无需输入邮箱。',
    },
    'kaonaId.browser.waiting': {
        en: 'Waiting for approval in your browser…', fr: 'En attente de l’approbation dans le navigateur…', es: 'Esperando la aprobación en el navegador…', de: 'Warte auf die Bestätigung im Browser …',
        it: 'In attesa dell’approvazione nel browser…', pt: 'A aguardar a aprovação no navegador…', nl: 'Wachten op goedkeuring in je browser…', pl: 'Oczekiwanie na zatwierdzenie w przeglądarce…',
        tr: 'Tarayıcıda onay bekleniyor…', ru: 'Ожидание подтверждения в браузере…', ar: 'بانتظار الموافقة في المتصفح…', sv: 'Väntar på godkännande i webbläsaren …',
        ja: 'ブラウザでの承認を待っています…', ko: '브라우저에서 승인을 기다리는 중…', zh: '正在等待浏览器中的批准…',
    },
    'kaonaId.browser.codeHint': {
        en: 'Check that the page shows this code: {page}', fr: 'Vérifie que la page affiche ce code : {page}', es: 'Comprueba que la página muestra este código: {page}', de: 'Prüfe, ob die Seite diesen Code anzeigt: {page}',
        it: 'Verifica che la pagina mostri questo codice: {page}', pt: 'Confirma que a página mostra este código: {page}', nl: 'Controleer of de pagina deze code toont: {page}', pl: 'Sprawdź, czy strona pokazuje ten kod: {page}',
        tr: 'Sayfanın bu kodu gösterdiğini kontrol et: {page}', ru: 'Проверьте, что страница показывает этот код: {page}', ar: 'تحقّق من أن الصفحة تعرض هذا الرمز: {page}', sv: 'Kontrollera att sidan visar den här koden: {page}',
        ja: 'ページにこのコードが表示されていることを確認してください：{page}', ko: '페이지에 이 코드가 표시되는지 확인하세요: {page}', zh: '请确认页面显示的是此代码：{page}',
    },
    'kaonaId.browser.noBrowser': {
        en: 'The browser could not be opened. Go to {page} and enter this code.', fr: 'Le navigateur n’a pas pu s’ouvrir. Va sur {page} et saisis ce code.', es: 'No se pudo abrir el navegador. Ve a {page} e introduce este código.', de: 'Der Browser konnte nicht geöffnet werden. Öffne {page} und gib diesen Code ein.',
        it: 'Impossibile aprire il browser. Vai su {page} e inserisci questo codice.', pt: 'Não foi possível abrir o navegador. Vai a {page} e introduz este código.', nl: 'De browser kon niet worden geopend. Ga naar {page} en voer deze code in.', pl: 'Nie udało się otworzyć przeglądarki. Wejdź na {page} i wpisz ten kod.',
        tr: 'Tarayıcı açılamadı. {page} adresine git ve bu kodu gir.', ru: 'Не удалось открыть браузер. Перейдите на {page} и введите этот код.', ar: 'تعذّر فتح المتصفح. انتقل إلى {page} وأدخل هذا الرمز.', sv: 'Webbläsaren kunde inte öppnas. Gå till {page} och ange koden.',
        ja: 'ブラウザを開けませんでした。{page} にアクセスしてこのコードを入力してください。', ko: '브라우저를 열 수 없습니다. {page}에서 이 코드를 입력하세요.', zh: '无法打开浏览器。请前往 {page} 并输入此代码。',
    },
    'kaonaId.browser.reopen': {
        en: 'Open the page again', fr: 'Rouvrir la page', es: 'Abrir de nuevo la página', de: 'Seite erneut öffnen',
        it: 'Riapri la pagina', pt: 'Abrir a página de novo', nl: 'Pagina opnieuw openen', pl: 'Otwórz stronę ponownie',
        tr: 'Sayfayı yeniden aç', ru: 'Открыть страницу снова', ar: 'افتح الصفحة مجددًا', sv: 'Öppna sidan igen',
        ja: 'ページをもう一度開く', ko: '페이지 다시 열기', zh: '重新打开页面',
    },
    'kaonaId.browser.cancel': {
        en: 'Cancel', fr: 'Annuler', es: 'Cancelar', de: 'Abbrechen', it: 'Annulla', pt: 'Cancelar', nl: 'Annuleren', pl: 'Anuluj',
        tr: 'İptal', ru: 'Отмена', ar: 'إلغاء', sv: 'Avbryt', ja: 'キャンセル', ko: '취소', zh: '取消',
    },
    'kaonaId.browser.error.expired': {
        en: 'The code has expired. Start again.', fr: 'Le code a expiré. Recommence.', es: 'El código ha caducado. Vuelve a empezar.', de: 'Der Code ist abgelaufen. Bitte neu starten.',
        it: 'Il codice è scaduto. Ricomincia.', pt: 'O código expirou. Recomeça.', nl: 'De code is verlopen. Begin opnieuw.', pl: 'Kod wygasł. Zacznij od nowa.',
        tr: 'Kodun süresi doldu. Yeniden başla.', ru: 'Срок действия кода истёк. Начните заново.', ar: 'انتهت صلاحية الرمز. ابدأ من جديد.', sv: 'Koden har gått ut. Börja om.',
        ja: 'コードの有効期限が切れました。もう一度やり直してください。', ko: '코드가 만료되었습니다. 다시 시작하세요.', zh: '代码已过期，请重新开始。',
    },
    'kaonaId.browser.error.unavailable': {
        en: 'Kaona ID cannot be reached right now. Try again later.', fr: 'Kaona ID est injoignable pour le moment. Réessaie plus tard.', es: 'Kaona ID no está disponible ahora. Inténtalo más tarde.', de: 'Kaona ID ist gerade nicht erreichbar. Versuche es später erneut.',
        it: 'Kaona ID non è raggiungibile al momento. Riprova più tardi.', pt: 'O Kaona ID está inacessível de momento. Tenta mais tarde.', nl: 'Kaona ID is nu niet bereikbaar. Probeer het later opnieuw.', pl: 'Kaona ID jest teraz niedostępne. Spróbuj później.',
        tr: 'Kaona ID’ye şu anda ulaşılamıyor. Daha sonra tekrar dene.', ru: 'Kaona ID сейчас недоступен. Повторите попытку позже.', ar: 'تعذّر الوصول إلى Kaona ID حاليًا. حاول لاحقًا.', sv: 'Kaona ID kan inte nås just nu. Försök igen senare.',
        ja: '現在 Kaona ID に接続できません。後でもう一度お試しください。', ko: '지금은 Kaona ID에 연결할 수 없습니다. 나중에 다시 시도하세요.', zh: '暂时无法连接 Kaona ID，请稍后再试。',
    },
    'kaonaId.browser.error.rate_limited': {
        en: 'Too many attempts. Wait a moment, then try again.', fr: 'Trop de tentatives. Patiente un moment, puis réessaie.', es: 'Demasiados intentos. Espera un momento y vuelve a intentarlo.', de: 'Zu viele Versuche. Warte kurz und versuche es dann erneut.',
        it: 'Troppi tentativi. Attendi un momento e riprova.', pt: 'Demasiadas tentativas. Aguarda um momento e tenta de novo.', nl: 'Te veel pogingen. Wacht even en probeer het opnieuw.', pl: 'Zbyt wiele prób. Odczekaj chwilę i spróbuj ponownie.',
        tr: 'Çok fazla deneme. Biraz bekle, sonra tekrar dene.', ru: 'Слишком много попыток. Подождите немного и повторите.', ar: 'محاولات كثيرة جدًا. انتظر قليلًا ثم حاول مجددًا.', sv: 'För många försök. Vänta en stund och försök igen.',
        ja: '試行回数が多すぎます。しばらく待ってからもう一度お試しください。', ko: '시도가 너무 많습니다. 잠시 후 다시 시도하세요.', zh: '尝试次数过多，请稍候再试。',
    },
    'kaonaId.browser.error.failed': {
        en: 'Sign-in did not complete. Start again.', fr: 'La connexion n’a pas abouti. Recommence.', es: 'No se completó el inicio de sesión. Vuelve a empezar.', de: 'Die Anmeldung wurde nicht abgeschlossen. Bitte neu starten.',
        it: 'L’accesso non è stato completato. Ricomincia.', pt: 'O início de sessão não foi concluído. Recomeça.', nl: 'Inloggen is niet gelukt. Begin opnieuw.', pl: 'Logowanie nie zostało ukończone. Zacznij od nowa.',
        tr: 'Oturum açma tamamlanmadı. Yeniden başla.', ru: 'Вход не завершён. Начните заново.', ar: 'لم يكتمل تسجيل الدخول. ابدأ من جديد.', sv: 'Inloggningen slutfördes inte. Börja om.',
        ja: 'サインインが完了しませんでした。もう一度やり直してください。', ko: '로그인이 완료되지 않았습니다. 다시 시작하세요.', zh: '登录未完成，请重新开始。',
    },
    'kaonaId.browser.signedIn': {
        en: 'Signed in to Kaona ID ({name})', fr: 'Connecté à Kaona ID ({name})', es: 'Sesión iniciada en Kaona ID ({name})', de: 'Bei Kaona ID angemeldet ({name})',
        it: 'Accesso a Kaona ID effettuato ({name})', pt: 'Sessão iniciada no Kaona ID ({name})', nl: 'Ingelogd bij Kaona ID ({name})', pl: 'Zalogowano do Kaona ID ({name})',
        tr: 'Kaona ID’de oturum açıldı ({name})', ru: 'Выполнен вход в Kaona ID ({name})', ar: 'تم تسجيل الدخول إلى Kaona ID ({name})', sv: 'Inloggad på Kaona ID ({name})',
        ja: 'Kaona ID にサインインしました（{name}）', ko: 'Kaona ID에 로그인됨 ({name})', zh: '已登录 Kaona ID（{name}）',
    },
    'kaonaId.orEmail': {
        en: 'Or sign in with an email code', fr: 'Ou se connecter avec un code e-mail', es: 'O inicia sesión con un código por correo', de: 'Oder mit einem E-Mail-Code anmelden',
        it: 'Oppure accedi con un codice via email', pt: 'Ou inicia sessão com um código por e-mail', nl: 'Of log in met een e-mailcode', pl: 'Lub zaloguj się kodem z e-maila',
        tr: 'Ya da e-posta koduyla oturum aç', ru: 'Или войдите с кодом из письма', ar: 'أو سجّل الدخول برمز عبر البريد', sv: 'Eller logga in med en e-postkod',
        ja: 'またはメールのコードでサインイン', ko: '또는 이메일 코드로 로그인', zh: '或使用邮箱验证码登录',
    },
    'kaonaId.sessionLost': {
        en: 'Your Kaona ID session was closed. Sign in again to sync.', fr: 'Ta session Kaona ID a été fermée. Reconnecte-toi pour synchroniser.', es: 'Tu sesión de Kaona ID se cerró. Vuelve a iniciar sesión para sincronizar.', de: 'Deine Kaona-ID-Sitzung wurde beendet. Melde dich erneut an, um zu synchronisieren.',
        it: 'La sessione Kaona ID è stata chiusa. Accedi di nuovo per sincronizzare.', pt: 'A tua sessão Kaona ID foi terminada. Inicia sessão de novo para sincronizar.', nl: 'Je Kaona ID-sessie is beëindigd. Log opnieuw in om te synchroniseren.', pl: 'Sesja Kaona ID została zamknięta. Zaloguj się ponownie, aby synchronizować.',
        tr: 'Kaona ID oturumun kapatıldı. Eşitlemek için yeniden oturum aç.', ru: 'Сеанс Kaona ID завершён. Войдите снова для синхронизации.', ar: 'أُغلقت جلسة Kaona ID. سجّل الدخول مجددًا للمزامنة.', sv: 'Din Kaona ID-session avslutades. Logga in igen för att synka.',
        ja: 'Kaona ID のセッションが終了しました。同期するには再度サインインしてください。', ko: 'Kaona ID 세션이 종료되었습니다. 동기화하려면 다시 로그인하세요.', zh: '你的 Kaona ID 会话已关闭，请重新登录以同步。',
    },
    'kaonaId.signOutNotRevoked': {
        en: 'Signed out on this computer, but the server could not close the session. Close it from Connected devices.', fr: 'Déconnecté sur cet ordinateur, mais le serveur n’a pas pu fermer la session. Ferme-la depuis « Appareils connectés ».', es: 'Sesión cerrada en este equipo, pero el servidor no pudo cerrarla. Ciérrala desde Dispositivos conectados.', de: 'Auf diesem Computer abgemeldet, aber der Server konnte die Sitzung nicht beenden. Beende sie unter „Verbundene Geräte“.', it: 'Disconnesso su questo computer, ma il server non ha potuto chiudere la sessione. Chiudila da Dispositivi connessi.', pt: 'Sessão terminada neste computador, mas o servidor não a conseguiu fechar. Fecha-a em Dispositivos ligados.', nl: 'Uitgelogd op deze computer, maar de server kon de sessie niet sluiten. Sluit haar via Verbonden apparaten.', pl: 'Wylogowano na tym komputerze, ale serwer nie mógł zamknąć sesji. Zamknij ją w sekcji Połączone urządzenia.', tr: 'Bu bilgisayarda oturum kapatıldı, ancak sunucu oturumu sonlandıramadı. Bağlı cihazlar bölümünden kapat.', ru: 'Выход на этом компьютере выполнен, но сервер не смог закрыть сеанс. Закройте его в разделе «Подключённые устройства».', ar: 'تم تسجيل الخروج على هذا الحاسوب، لكن الخادم لم يتمكن من إغلاق الجلسة. أغلقها من «الأجهزة المتصلة».', sv: 'Utloggad på den här datorn, men servern kunde inte stänga sessionen. Stäng den under Anslutna enheter.', ja: 'このコンピューターではサインアウトしましたが、サーバー側のセッションを終了できませんでした。「接続中のデバイス」から終了してください。', ko: '이 컴퓨터에서는 로그아웃했지만 서버에서 세션을 닫지 못했습니다. ‘연결된 기기’에서 닫아 주세요.', zh: '已在此电脑上退出登录，但服务器未能关闭会话。请在“已连接设备”中关闭。',
    },
    'kaonaId.sessionMemoryOnly': {
        en: 'System keychain unavailable: your Kaona ID session is not saved. You will sign in again next time.', fr: 'Trousseau du système indisponible : ta session Kaona ID n’est pas enregistrée. Il faudra te reconnecter au prochain lancement.', es: 'Llavero del sistema no disponible: tu sesión de Kaona ID no se guarda. Tendrás que iniciar sesión la próxima vez.', de: 'Systemschlüsselbund nicht verfügbar: Deine Kaona-ID-Sitzung wird nicht gespeichert. Beim nächsten Start meldest du dich erneut an.', it: 'Portachiavi di sistema non disponibile: la sessione Kaona ID non viene salvata. Dovrai accedere di nuovo al prossimo avvio.', pt: 'Porta-chaves do sistema indisponível: a tua sessão Kaona ID não é guardada. Terás de iniciar sessão da próxima vez.', nl: 'Systeemsleutelbos niet beschikbaar: je Kaona ID-sessie wordt niet bewaard. De volgende keer log je opnieuw in.', pl: 'Pęk kluczy systemu niedostępny: sesja Kaona ID nie zostanie zapisana. Przy następnym uruchomieniu zaloguj się ponownie.', tr: 'Sistem anahtarlığı kullanılamıyor: Kaona ID oturumun kaydedilmiyor. Bir dahaki sefere yeniden oturum açman gerekecek.', ru: 'Системная связка ключей недоступна: сеанс Kaona ID не сохраняется. При следующем запуске войдите снова.', ar: 'سلسلة مفاتيح النظام غير متاحة: لن تُحفظ جلسة Kaona ID. ستحتاج إلى تسجيل الدخول مجددًا في المرة القادمة.', sv: 'Systemets nyckelring är inte tillgänglig: din Kaona ID-session sparas inte. Du loggar in igen nästa gång.', ja: 'システムのキーチェーンが使えないため、Kaona ID のセッションは保存されません。次回は再度サインインしてください。', ko: '시스템 키체인을 사용할 수 없어 Kaona ID 세션이 저장되지 않습니다. 다음에 다시 로그인해야 합니다.', zh: '系统钥匙串不可用：Kaona ID 会话不会保存，下次启动需重新登录。',
    },
    'kaonaId.approve.appScope': {
        en: 'This session was opened for Kaona Frame only and cannot approve another device. Do it from {site} or an app signed in with your email address.', fr: 'Cette session a été ouverte pour Kaona Frame seulement : elle ne peut pas approuver un autre appareil. Fais-le depuis {site} ou une appli connectée avec ton adresse e-mail.', es: 'Esta sesión se abrió solo para Kaona Frame y no puede aprobar otro dispositivo. Hazlo desde {site} o una app conectada con tu correo.', de: 'Diese Sitzung wurde nur für Kaona Frame geöffnet und kann kein weiteres Gerät bestätigen. Nutze {site} oder eine mit deiner E-Mail-Adresse angemeldete App.', it: 'Questa sessione è stata aperta solo per Kaona Frame e non può approvare un altro dispositivo. Fallo da {site} o da un’app collegata con la tua email.', pt: 'Esta sessão foi aberta só para o Kaona Frame e não pode aprovar outro dispositivo. Fá-lo em {site} ou numa app com sessão iniciada pelo teu e-mail.', nl: 'Deze sessie is alleen voor Kaona Frame geopend en kan geen ander apparaat goedkeuren. Doe dit via {site} of een app die met je e-mailadres is ingelogd.', pl: 'Ta sesja została otwarta tylko dla Kaona Frame i nie może zatwierdzić innego urządzenia. Zrób to na {site} lub w aplikacji zalogowanej adresem e-mail.', tr: 'Bu oturum yalnızca Kaona Frame için açıldı ve başka bir cihazı onaylayamaz. {site} üzerinden veya e-postanla oturum açılmış bir uygulamadan yap.', ru: 'Этот сеанс открыт только для Kaona Frame и не может подтвердить другое устройство. Сделайте это на {site} или в приложении, где вы вошли по e-mail.', ar: 'فُتحت هذه الجلسة لـ Kaona Frame فقط ولا يمكنها اعتماد جهاز آخر. قم بذلك من {site} أو من تطبيق سجّلت فيه الدخول ببريدك.', sv: 'Den här sessionen öppnades bara för Kaona Frame och kan inte godkänna en annan enhet. Gör det via {site} eller en app inloggad med din e-postadress.', ja: 'このセッションは Kaona Frame 専用のため、別のデバイスは承認できません。{site} か、メールアドレスでサインインしたアプリから行ってください。', ko: '이 세션은 Kaona Frame 전용으로 열려 다른 기기를 승인할 수 없습니다. {site} 또는 이메일로 로그인한 앱에서 승인하세요.', zh: '此会话仅为 Kaona Frame 打开，无法批准其他设备。请在 {site} 或使用邮箱登录的应用中操作。',
    },
    'kaonaId.approve.country': {
        en: 'Requested from: {country}', fr: 'Demande faite depuis : {country}', es: 'Solicitado desde: {country}', de: 'Angefragt aus: {country}', it: 'Richiesta da: {country}', pt: 'Pedido feito a partir de: {country}', nl: 'Aangevraagd vanuit: {country}', pl: 'Żądanie z: {country}', tr: 'İstek yeri: {country}', ru: 'Запрос из: {country}', ar: 'ورد الطلب من: {country}', sv: 'Begärt från: {country}', ja: 'リクエスト元: {country}', ko: '요청 위치: {country}', zh: '请求来自：{country}',
    },
    'kaonaId.approve.otherCountry': {
        en: 'That is not the country you are in.', fr: 'Ce n’est pas le pays où tu te trouves.', es: 'No es el país en el que estás.', de: 'Das ist nicht das Land, in dem du bist.', it: 'Non è il Paese in cui ti trovi.', pt: 'Não é o país onde estás.', nl: 'Dat is niet het land waar je bent.', pl: 'To nie jest kraj, w którym się znajdujesz.', tr: 'Bu, bulunduğun ülke değil.', ru: 'Это не та страна, где вы находитесь.', ar: 'هذا ليس البلد الذي أنت فيه.', sv: 'Det är inte landet du befinner dig i.', ja: 'あなたがいる国とは異なります。', ko: '현재 계신 국가가 아닙니다.', zh: '这不是你当前所在的国家或地区。',
    },
    'kaonaId.approve.otherNetwork': {
        en: 'Requested from another network. Only approve your own device.', fr: 'Demande venue d’un autre réseau. N’autorise que ton propre appareil.', es: 'Solicitado desde otra red. Aprueba solo tu propio dispositivo.', de: 'Aus einem anderen Netzwerk angefragt. Bestätige nur dein eigenes Gerät.', it: 'Richiesta da un’altra rete. Approva solo il tuo dispositivo.', pt: 'Pedido feito a partir de outra rede. Aprova apenas o teu próprio dispositivo.', nl: 'Aangevraagd vanaf een ander netwerk. Keur alleen je eigen apparaat goed.', pl: 'Żądanie z innej sieci. Zatwierdzaj tylko własne urządzenie.', tr: 'İstek başka bir ağdan geldi. Yalnızca kendi cihazını onayla.', ru: 'Запрос из другой сети. Подтверждайте только своё устройство.', ar: 'ورد الطلب من شبكة أخرى. اعتمد جهازك أنت فقط.', sv: 'Begärt från ett annat nätverk. Godkänn bara din egen enhet.', ja: '別のネットワークからのリクエストです。ご自身のデバイスのみ承認してください。', ko: '다른 네트워크에서 요청되었습니다. 본인 기기만 승인하세요.', zh: '请求来自其他网络。请只批准你自己的设备。',
    },
    'settings.window.section': {
        en: 'Window', fr: 'Fenêtre', es: 'Ventana', de: 'Fenster', it: 'Finestra', pt: 'Janela', nl: 'Venster', pl: 'Okno',
        tr: 'Pencere', ru: 'Окно', ar: 'النافذة', sv: 'Fönster', ja: 'ウィンドウ', ko: '창', zh: '窗口',
    },
    'settings.startMinimized': {
        en: 'Start minimized', fr: 'Démarrer réduit', es: 'Iniciar minimizado', de: 'Minimiert starten',
        it: 'Avvia ridotto a icona', pt: 'Iniciar minimizado', nl: 'Geminimaliseerd starten', pl: 'Uruchamiaj zminimalizowany',
        tr: 'Simge durumunda başlat', ru: 'Запускать свёрнутым', ar: 'البدء مصغّرًا', sv: 'Starta minimerad',
        ja: '最小化して起動', ko: '최소화 상태로 시작', zh: '启动时最小化',
    },
    'settings.closeToTray': {
        en: 'Closing keeps it running in the background', fr: 'Fermer garde en arrière-plan', es: 'Al cerrar, sigue en segundo plano', de: 'Schließen lässt die App im Hintergrund laufen',
        it: 'La chiusura la mantiene in background', pt: 'Fechar mantém em segundo plano', nl: 'Sluiten houdt de app op de achtergrond actief', pl: 'Zamknięcie pozostawia aplikację w tle',
        tr: 'Kapatınca arka planda çalışmaya devam eder', ru: 'Закрытие оставляет приложение в фоне', ar: 'الإغلاق يُبقيه يعمل في الخلفية', sv: 'Stäng håller appen igång i bakgrunden',
        ja: '閉じてもバックグラウンドで実行を続ける', ko: '닫아도 백그라운드에서 계속 실행', zh: '关闭时保持在后台运行',
    },
    'settings.hideDock': {
        en: 'Hide from the Dock when minimized', fr: 'Masquer du Dock quand réduit', es: 'Ocultar del Dock al minimizar', de: 'Im Dock ausblenden, wenn minimiert',
        it: 'Nascondi dal Dock quando ridotta', pt: 'Ocultar da Dock quando minimizado', nl: 'Verbergen in het Dock bij minimaliseren', pl: 'Ukryj w Docku po zminimalizowaniu',
        tr: 'Simge durumundayken Dock’tan gizle', ru: 'Скрывать из Dock при сворачивании', ar: 'الإخفاء من Dock عند التصغير', sv: 'Dölj från Dock när minimerad',
        ja: '最小化時に Dock から隠す', ko: '최소화하면 Dock에서 숨기기', zh: '最小化时从程序坞隐藏',
    },
    'settings.window.trayHint': {
        en: 'The Kaona Frame icon in the notification area (menu bar on macOS) reopens the window.', fr: 'L’icône Kaona Frame de la zone de notification (barre des menus sur macOS) rouvre la fenêtre.', es: 'El icono de Kaona Frame en el área de notificación (barra de menús en macOS) vuelve a abrir la ventana.', de: 'Das Kaona-Frame-Symbol im Infobereich (Menüleiste unter macOS) öffnet das Fenster wieder.',
        it: 'L’icona di Kaona Frame nell’area di notifica (barra dei menu su macOS) riapre la finestra.', pt: 'O ícone do Kaona Frame na área de notificação (barra de menus no macOS) reabre a janela.', nl: 'Het Kaona Frame-pictogram in het systeemvak (menubalk op macOS) opent het venster weer.', pl: 'Ikona Kaona Frame w obszarze powiadomień (pasek menu w macOS) ponownie otwiera okno.',
        tr: 'Bildirim alanındaki (macOS’ta menü çubuğu) Kaona Frame simgesi pencereyi yeniden açar.', ru: 'Значок Kaona Frame в области уведомлений (в строке меню на macOS) снова открывает окно.', ar: 'أيقونة Kaona Frame في منطقة الإشعارات (شريط القوائم في macOS) تعيد فتح النافذة.', sv: 'Kaona Frame-ikonen i meddelandefältet (menyraden i macOS) öppnar fönstret igen.',
        ja: '通知領域（macOS ではメニューバー）の Kaona Frame アイコンでウィンドウを再表示します。', ko: '알림 영역(macOS에서는 메뉴 막대)의 Kaona Frame 아이콘으로 창을 다시 엽니다.', zh: '通知区域（macOS 上为菜单栏）中的 Kaona Frame 图标可重新打开窗口。',
    },
    'tray.show': {
        en: 'Show Kaona Frame', fr: 'Afficher Kaona Frame', es: 'Mostrar Kaona Frame', de: 'Kaona Frame anzeigen',
        it: 'Mostra Kaona Frame', pt: 'Mostrar Kaona Frame', nl: 'Kaona Frame tonen', pl: 'Pokaż Kaona Frame',
        tr: 'Kaona Frame’i göster', ru: 'Показать Kaona Frame', ar: 'إظهار Kaona Frame', sv: 'Visa Kaona Frame',
        ja: 'Kaona Frame を表示', ko: 'Kaona Frame 보기', zh: '显示 Kaona Frame',
    },
    'tray.quit': {
        en: 'Quit Kaona Frame', fr: 'Quitter Kaona Frame', es: 'Salir de Kaona Frame', de: 'Kaona Frame beenden',
        it: 'Esci da Kaona Frame', pt: 'Sair do Kaona Frame', nl: 'Kaona Frame afsluiten', pl: 'Zakończ Kaona Frame',
        tr: 'Kaona Frame’den çık', ru: 'Выйти из Kaona Frame', ar: 'إنهاء Kaona Frame', sv: 'Avsluta Kaona Frame',
        ja: 'Kaona Frame を終了', ko: 'Kaona Frame 종료', zh: '退出 Kaona Frame',
    },
    'update.available': {
        en: 'Update available: v{version}', fr: 'Mise à jour disponible : v{version}', es: 'Actualización disponible: v{version}', de: 'Update verfügbar: v{version}',
        it: 'Aggiornamento disponibile: v{version}', pt: 'Atualização disponível: v{version}', nl: 'Update beschikbaar: v{version}', pl: 'Dostępna aktualizacja: v{version}',
        tr: 'Güncelleme mevcut: v{version}', ru: 'Доступно обновление: v{version}', ar: 'تحديث متاح: v{version}', sv: 'Uppdatering tillgänglig: v{version}',
        ja: 'アップデートがあります：v{version}', ko: '업데이트 사용 가능: v{version}', zh: '有可用更新：v{version}',
    },
    'settings.admin.section': {
        en: 'Administrator', fr: 'Administrateur', es: 'Administrador', de: 'Administrator', it: 'Amministratore', pt: 'Administrador', nl: 'Beheerder', pl: 'Administrator',
        tr: 'Yönetici', ru: 'Администратор', ar: 'المسؤول', sv: 'Administratör', ja: '管理者', ko: '관리자', zh: '管理员',
    },
    'settings.previewNonAdmin': {
        en: 'Standard user preview', fr: 'Aperçu utilisateur standard', es: 'Vista de usuario estándar', de: 'Vorschau als Standardbenutzer',
        it: 'Anteprima utente standard', pt: 'Pré-visualização de utilizador padrão', nl: 'Voorbeeld als standaardgebruiker', pl: 'Podgląd zwykłego użytkownika',
        tr: 'Standart kullanıcı önizlemesi', ru: 'Просмотр как обычный пользователь', ar: 'معاينة المستخدم العادي', sv: 'Förhandsvisning som standardanvändare',
        ja: '一般ユーザー表示のプレビュー', ko: '일반 사용자 미리보기', zh: '标准用户预览',
    },
    'settings.previewNonAdmin.desc': {
        en: 'Hides the administrator’s shortcuts to see Kaona Frame as a standard user does.', fr: 'Masque les raccourcis réservés à l’administrateur pour voir Kaona Frame comme un utilisateur standard.', es: 'Oculta los atajos del administrador para ver Kaona Frame como un usuario estándar.', de: 'Blendet die Administrator-Verknüpfungen aus, um Kaona Frame wie ein Standardbenutzer zu sehen.',
        it: 'Nasconde le scorciatoie dell’amministratore per vedere Kaona Frame come un utente standard.', pt: 'Oculta os atalhos do administrador para ver o Kaona Frame como um utilizador padrão.', nl: 'Verbergt de snelkoppelingen van de beheerder om Kaona Frame te zien zoals een standaardgebruiker.', pl: 'Ukrywa skróty administratora, aby zobaczyć Kaona Frame jak zwykły użytkownik.',
        tr: 'Kaona Frame’i standart kullanıcı gibi görmek için yönetici kısayollarını gizler.', ru: 'Скрывает ярлыки администратора, чтобы видеть Kaona Frame как обычный пользователь.', ar: 'يُخفي اختصارات المسؤول لترى Kaona Frame كما يراه المستخدم العادي.', sv: 'Döljer administratörens genvägar för att se Kaona Frame som en standardanvändare.',
        ja: '管理者向けのショートカットを隠し、一般ユーザーと同じ表示で Kaona Frame を確認します。', ko: '관리자 바로가기를 숨겨 일반 사용자처럼 Kaona Frame을 봅니다.', zh: '隐藏管理员专用快捷方式，以标准用户的视角查看 Kaona Frame。',
    },
    'account.admin': {
        en: 'Admin', fr: 'Admin', es: 'Admin', de: 'Admin', it: 'Admin', pt: 'Admin', nl: 'Beheerder', pl: 'Admin',
        tr: 'Yönetici', ru: 'Админ', ar: 'مسؤول', sv: 'Admin', ja: '管理者', ko: '관리자', zh: '管理员',
    },
};

export function t(key, vars = {}, lang = activeLanguage) {
    const entry = KEY_TRANSLATIONS[key];
    if (!entry) return key;
    let template = entry[lang] || entry[DEFAULT_FALLBACK_LANGUAGE] || entry.fr || key;
    for (const [k, v] of Object.entries(vars)) {
        template = template.replaceAll(`{${k}}`, String(v));
    }
    return template;
}

// ---------------------------------------------------------------------------
// Glossaire universel multi-langues (Develop et Edit)
// Chaque entrée associe la chaîne française source aux 10 autres langues :
// Translation order follows LANG_INDEX. Missing translations fall back to English.
// ---------------------------------------------------------------------------

const LANG_INDEX = { en: 0, es: 1, de: 2, it: 3, pt: 4, ja: 5, ko: 6, zh: 7, nl: 8, pl: 9, tr: 10, ru: 11, ar: 12, sv: 13 };

function withArabic(translations, arabic) {
    translations[LANG_INDEX.ar] = arabic;
    return translations;
}

const PHRASE_TABLE = [
    // Edit : réglages du pinceau, propriétés du calque, historique (nov. 2026).
    ['Calque vide : peignez dessus, ou sélectionnez le calque qui contient l’image.', withArabic(['Empty layer: paint on it, or select the layer that holds the image.', 'Capa vacía: pinta en ella o selecciona la capa que contiene la imagen.', 'Leere Ebene: darauf malen oder die Ebene mit dem Bild wählen.', 'Livello vuoto: dipingi o seleziona il livello con l’immagine.', 'Camada vazia: pinte nela ou selecione a camada com a imagem.', '空のレイヤー：描画するか、画像のあるレイヤーを選択してください。', '빈 레이어: 칠하거나 이미지가 있는 레이어를 선택하세요.', '空图层：在其上绘制，或选择包含图像的图层。', 'Lege laag: schilder erop of kies de laag met de afbeelding.', 'Pusta warstwa: maluj na niej lub wybierz warstwę z obrazem.'], 'الطبقة فارغة. ارسم عليها أو اختر طبقة الصورة.')],
    ['Calque du bas : rien en dessous avec quoi fusionner.', withArabic(['Bottom layer: nothing below to blend with.', 'Capa inferior: nada debajo con qué fusionar.', 'Unterste Ebene: nichts darunter zum Verrechnen.', 'Livello inferiore: niente sotto con cui fondere.', 'Camada inferior: nada abaixo para mesclar.', '最下層のレイヤー：下に合成する対象がありません。', '맨 아래 레이어: 아래에 혼합할 대상이 없습니다.', '底部图层：下方没有可混合的内容。', 'Onderste laag: niets eronder om mee te mengen.', 'Dolna warstwa: brak warstwy do mieszania poniżej.'], 'هذه الطبقة السفلى، لا توجد طبقة تحتها للمزج.')],
    ['COMPOSITIONS ET ACTIONS', withArabic(['COMPS & ACTIONS', 'COMPOSICIONES Y ACCIONES', 'KOMPOSITIONEN & AKTIONEN', 'COMPOSIZIONI E AZIONI', 'COMPOSIÇÕES E AÇÕES', 'カンプとアクション', '컴프 및 액션', '图层复合与动作', 'COMPOSITIES EN ACTIES', 'KOMPOZYCJE I OPERACJE'], 'تركيبات الطبقات والإجراءات')],
    ['COUCHES ET TONS DIRECTS', withArabic(['CHANNELS & SPOT COLOURS', 'CANALES Y TINTAS PLANAS', 'KANÄLE & VOLLTONFARBEN', 'CANALI E TINTE PIATTE', 'CANAIS E CORES SPOT', 'チャンネルと特色', '채널 및 별색', '通道与专色', 'KANALEN EN STEUNKLEUREN', 'KANAŁY I KOLORY DODATKOWE'], 'القنوات والألوان الموضعية')],
    ['Animation GIF', withArabic(['GIF Animation', 'Animación GIF', 'GIF-Animation', 'Animazione GIF', 'Animação GIF', 'GIF アニメーション', 'GIF 애니메이션', 'GIF 动画', 'GIF-animatie', 'Animacja GIF'], 'رسوم GIF متحركة')],
    ['Réglages du pinceau', withArabic(['Brush Settings', 'Ajustes del pincel', 'Pinseleinstellungen', 'Impostazioni pennello', 'Ajustes do pincel', 'ブラシ設定', '브러시 설정', '画笔设置', 'Penseelinstellingen', 'Ustawienia pędzla'], 'إعدادات الفرشاة')],
    ['Pression du stylet', withArabic(['Pen Pressure', 'Presión del lápiz', 'Stiftdruck', 'Pressione penna', 'Pressão da caneta', '筆圧', '펜 압력', '笔压', 'Pendruk', 'Nacisk pióra'], 'ضغط القلم')],
    ['Lissage', withArabic(['Smoothing', 'Suavizado', 'Glättung', 'Smussatura', 'Suavização', '滑らかさ', '보정', '平滑', 'Vloeiendheid', 'Wygładzanie'], 'تنعيم')],
    ['Double pinceau texturé', withArabic(['Textured Dual Brush', 'Pincel doble texturizado', 'Strukturierte Doppelpinsel', 'Pennello doppio texture', 'Pincel duplo texturizado', 'テクスチャデュアルブラシ', '텍스처 이중 브러시', '纹理双重画笔', 'Getextureerd dubbel penseel', 'Teksturowany podwójny pędzel'], 'فرشاة مزدوجة ذات نسيج')],
    ['Symétrie', withArabic(['Symmetry', 'Simetría', 'Symmetrie', 'Simmetria', 'Simetria', '対称', '대칭', '对称', 'Symmetrie', 'Symetria'], 'التناظر')],
    ['Aucune', withArabic(['None', 'Ninguna', 'Keine', 'Nessuna', 'Nenhuma', 'なし', '없음', '无', 'Geen', 'Brak'], 'بلا')],
    ['Miroir vertical', withArabic(['Vertical Mirror', 'Espejo vertical', 'Vertikal spiegeln', 'Specchio verticale', 'Espelho vertical', '垂直ミラー', '세로 대칭', '垂直镜像', 'Verticaal spiegelen', 'Lustro pionowe'], 'انعكاس رأسي')],
    ['Miroir horizontal', withArabic(['Horizontal Mirror', 'Espejo horizontal', 'Horizontal spiegeln', 'Specchio orizzontale', 'Espelho horizontal', '水平ミラー', '가로 대칭', '水平镜像', 'Horizontaal spiegelen', 'Lustro poziome'], 'انعكاس أفقي')],
    ['4 axes', withArabic(['4 Axes', '4 ejes', '4 Achsen', '4 assi', '4 eixos', '4軸', '4축', '4 轴', '4 assen', '4 osie'], '٤ محاور')],
    ['Mandala 8 axes', withArabic(['Mandala, 8 Axes', 'Mandala de 8 ejes', 'Mandala, 8 Achsen', 'Mandala 8 assi', 'Mandala de 8 eixos', 'マンダラ 8軸', '만다라 8축', '曼陀罗 8 轴', 'Mandala, 8 assen', 'Mandala, 8 osi'], 'ماندالا بثمانية محاور')],
    ['Définir une pointe depuis la sélection', withArabic(['Define Brush Tip from Selection', 'Definir punta desde la selección', 'Pinselspitze aus Auswahl festlegen', 'Definisci punta dalla selezione', 'Definir ponta da seleção', '選択範囲からブラシ先端を定義', '선택 영역에서 브러시 팁 정의', '从选区定义笔尖', 'Penseelpunt uit selectie', 'Zdefiniuj końcówkę z zaznaczenia'], 'إنشاء رأس فرشاة من التحديد')],
    ['Pointe ronde', withArabic(['Round Tip', 'Punta redonda', 'Runde Spitze', 'Punta tonda', 'Ponta redonda', '円形ブラシ', '원형 팁', '圆形笔尖', 'Ronde punt', 'Okrągła końcówka'], 'رأس دائري')],
    ['Objet dynamique et déformation', withArabic(['Smart Object & Displacement', 'Objeto inteligente y desplazamiento', 'Smartobjekt & Verschiebung', 'Oggetto avanzato e spostamento', 'Objeto inteligente e deslocamento', 'スマートオブジェクトと置き換え', '고급 개체 및 변위', '智能对象与置换', 'Slim object en verplaatsing', 'Obiekt inteligentny i przemieszczenie'], 'كائن ذكي وتشويه')],
    ['Fusion conditionnelle', withArabic(['Blend If', 'Fusionar si', 'Farbbereich', 'Fondi se', 'Mesclar se', 'ブレンド条件', '혼합 조건', '混合颜色带', 'Overvloeien als', 'Mieszaj, jeśli'], 'مزج شرطي')],
    ['Épouser le relief du calque inférieur', withArabic(['Follow the Layer Below (Displace)', 'Seguir el relieve de la capa inferior', 'Relief der unteren Ebene folgen', 'Segui il rilievo del livello sotto', 'Seguir o relevo da camada abaixo', '下のレイヤーの凹凸に沿わせる', '아래 레이어 굴곡 따르기', '贴合下方图层', 'Reliëf van onderliggende laag volgen', 'Dopasuj do rzeźby warstwy poniżej'], 'مطابقة تضاريس الطبقة السفلى')],
    ['Masque d’écrêtage (Alt+clic entre deux calques)', withArabic(['Clipping Mask (Alt+click between two layers)', 'Máscara de recorte (Alt+clic entre dos capas)', 'Schnittmaske (Alt+Klick zwischen zwei Ebenen)', 'Maschera di ritaglio (Alt+clic tra due livelli)', 'Máscara de corte (Alt+clique entre duas camadas)', 'クリッピングマスク（2つのレイヤー間で Alt+クリック）', '클리핑 마스크 (두 레이어 사이 Alt+클릭)', '剪贴蒙版（在两个图层间 Alt+单击）', 'Uitknipmasker (Alt+klik tussen twee lagen)', 'Maska przycinająca (Alt+klik między warstwami)'], 'قناع قص (Alt مع النقر بين طبقتين)')],
    ['Peindre dans le masque (blanc = visible, noir = masqué)', withArabic(['Paint in the Mask (white = visible, black = hidden)', 'Pintar en la máscara (blanco = visible, negro = oculto)', 'In der Maske malen (Weiß = sichtbar, Schwarz = verborgen)', 'Dipingi nella maschera (bianco = visibile, nero = nascosto)', 'Pintar na máscara (branco = visível, preto = oculto)', 'マスクに描画（白 = 表示、黒 = 非表示）', '마스크에 칠하기 (흰색 = 표시, 검정 = 숨김)', '在蒙版中绘制（白 = 可见，黑 = 隐藏）', 'In het masker schilderen (wit = zichtbaar, zwart = verborgen)', 'Maluj w masce (biały = widoczny, czarny = ukryty)'], 'الرسم على القناع (الأبيض ظاهر والأسود مخفي)')],
    ['Transformation', withArabic(['Transform', 'Transformar', 'Transformieren', 'Trasforma', 'Transformar', '変形', '변형', '变换', 'Transformeren', 'Przekształć'], 'تحويل')],
    ['Instantané', withArabic(['Snapshot', 'Instantánea', 'Schnappschuss', 'Istantanea', 'Instantâneo', 'スナップショット', '스냅숏', '快照', 'Momentopname', 'Migawka'], 'لقطة')],
    ['Objet dynamique', withArabic(['Smart Object', 'Objeto inteligente', 'Smartobjekt', 'Oggetto avanzato', 'Objeto inteligente', 'スマートオブジェクト', '고급 개체', '智能对象', 'Slim object', 'Obiekt inteligentny'], 'كائن ذكي')],
    ['Déplacement au clavier', withArabic(['Nudge', 'Desplazamiento con teclado', 'Mit Tastatur verschieben', 'Spostamento con tastiera', 'Mover com teclado', 'キーボードで移動', '키보드로 이동', '键盘微移', 'Verplaatsen met toetsenbord', 'Przesunięcie klawiaturą'], 'تحريك بلوحة المفاتيح')],
    ['Ordre des calques', withArabic(['Layer Order', 'Orden de capas', 'Ebenenreihenfolge', 'Ordine livelli', 'Ordem das camadas', 'レイヤーの順序', '레이어 순서', '图层顺序', 'Laagvolgorde', 'Kolejność warstw'], 'ترتيب الطبقات')],
    // Layers : menus « IA, Filtres & Sélection », « Document », filtres en direct.
    // Layers : clic droit sur un calque (styles, filtres, masques).
    ['Styles de calque', withArabic(['Layer Styles', 'Estilos de capa', 'Ebenenstile', 'Stili livello', 'Estilos de camada', 'レイヤースタイル', '레이어 스타일', '图层样式', 'Laagstijlen', 'Style warstwy'], 'أنماط الطبقة')],
    ['Mode de fusion', withArabic(['Blend Mode', 'Modo de fusión', 'Füllmethode', 'Metodo di fusione', 'Modo de mesclagem', '描画モード', '혼합 모드', '混合模式', 'Overvloeimodus', 'Tryb mieszania'], 'وضع المزج')],
    ['Convertir en objet dynamique', withArabic(['Convert to Smart Object', 'Convertir en objeto inteligente', 'In Smartobjekt konvertieren', 'Converti in oggetto avanzato', 'Converter em objeto inteligente', 'スマートオブジェクトに変換', '고급 개체로 변환', '转换为智能对象', 'Omzetten naar slim object', 'Konwertuj na obiekt inteligentny'], 'تحويل إلى كائن ذكي')],
    ['Modifier le contenu de l’objet dynamique', withArabic(['Edit Smart Object Contents', 'Editar contenido del objeto inteligente', 'Inhalt des Smartobjekts bearbeiten', 'Modifica contenuto oggetto avanzato', 'Editar conteúdo do objeto inteligente', 'スマートオブジェクトの内容を編集', '고급 개체 내용 편집', '编辑智能对象内容', 'Inhoud slim object bewerken', 'Edytuj zawartość obiektu inteligentnego'], 'تحرير محتوى الكائن الذكي')],
    ['Renommer…', withArabic(['Rename…', 'Cambiar nombre…', 'Umbenennen…', 'Rinomina…', 'Renomear…', '名前を変更…', '이름 바꾸기…', '重命名…', 'Naam wijzigen…', 'Zmień nazwę…'], 'إعادة تسمية…')],
    ['Fusionner les calques visibles', withArabic(['Merge Visible', 'Combinar visibles', 'Sichtbare auf eine Ebene reduzieren', 'Unisci visibili', 'Mesclar visíveis', '表示レイヤーを結合', '보이는 레이어 병합', '合并可见图层', 'Zichtbare lagen samenvoegen', 'Scal widoczne'], 'دمج الطبقات المرئية')],
    ['Séparation de fréquences', withArabic(['Frequency Separation', 'Separación de frecuencias', 'Frequenztrennung', 'Separazione di frequenza', 'Separação de frequências', '周波数分離', '주파수 분리', '高低频分离', 'Frequentiescheiding', 'Separacja częstotliwości'], 'فصل الترددات')],
    ['Ombre portée', withArabic(['Drop Shadow', 'Sombra paralela', 'Schlagschatten', 'Ombra esterna', 'Sombra projetada', 'ドロップシャドウ', '드롭 섀도', '投影', 'Slagschaduw', 'Cień'], 'ظل خارجي')],
    ['Ombre interne', withArabic(['Inner Shadow', 'Sombra interior', 'Schatten nach innen', 'Ombra interna', 'Sombra interna', 'シャドウ（内側）', '내부 그림자', '内阴影', 'Schaduw binnen', 'Cień wewnętrzny'], 'ظل داخلي')],
    ['Lueur externe', withArabic(['Outer Glow', 'Resplandor exterior', 'Schein nach außen', 'Bagliore esterno', 'Brilho externo', '光彩（外側）', '외부 광선', '外发光', 'Gloed buiten', 'Blask zewnętrzny'], 'توهج خارجي')],
    ['Lueur interne', withArabic(['Inner Glow', 'Resplandor interior', 'Schein nach innen', 'Bagliore interno', 'Brilho interno', '光彩（内側）', '내부 광선', '内发光', 'Gloed binnen', 'Blask wewnętrzny'], 'توهج داخلي')],
    ['Biseautage et estampage', withArabic(['Bevel & Emboss', 'Bisel y relieve', 'Abgeflachte Kante und Relief', 'Smusso ed effetto rilievo', 'Chanfro e entalhe', 'ベベルとエンボス', '경사와 엠보스', '斜面和浮雕', 'Schuine kant en reliëf', 'Faza i płaskorzeźba'], 'شطف ونقش')],
    ['Contour', withArabic(['Stroke', 'Trazo', 'Kontur', 'Traccia', 'Traçado', '境界線', '획', '描边', 'Lijn', 'Obrys'], 'حدود')],
    ['Satin', withArabic(['Satin', 'Satinado', 'Glanz', 'Satinato', 'Cetim', 'サテン', '새틴', '光泽', 'Satijn', 'Satyna'], 'ساتان')],
    ['Incrustation couleur', withArabic(['Color Overlay', 'Superposición de colores', 'Farbüberlagerung', 'Sovrapposizione colore', 'Sobreposição de cores', 'カラーオーバーレイ', '색상 오버레이', '颜色叠加', 'Kleurbedekking', 'Nakładka koloru'], 'تراكب لوني')],
    ['Incrustation de dégradé', withArabic(['Gradient Overlay', 'Superposición de degradado', 'Verlaufsüberlagerung', 'Sovrapposizione sfumatura', 'Sobreposição de gradiente', 'グラデーションオーバーレイ', '그레이디언트 오버레이', '渐变叠加', 'Verloopbedekking', 'Nakładka gradientu'], 'تراكب متدرج')],
    ['Réglages des styles…', withArabic(['Style settings…', 'Ajustes de estilo…', 'Stileinstellungen…', 'Impostazioni stile…', 'Configurações de estilo…', 'スタイル設定…', '스타일 설정…', '样式设置…', 'Stijlinstellingen…', 'Ustawienia stylu…'], 'إعدادات الأنماط…')],
    ['Effacer les styles', withArabic(['Clear Layer Style', 'Borrar estilo de capa', 'Ebenenstil löschen', 'Cancella stile livello', 'Limpar estilo de camada', 'レイヤースタイルを消去', '레이어 스타일 지우기', '清除图层样式', 'Laagstijl wissen', 'Wyczyść styl warstwy'], 'مسح الأنماط')],
    ['Galerie de flous…', withArabic(['Blur Gallery…', 'Galería de desenfoque…', 'Weichzeichnergalerie…', 'Galleria sfocatura…', 'Galeria de desfoque…', 'ぼかしギャラリー…', '흐림 효과 갤러리…', '模糊画廊…', 'Vervagingsgalerie…', 'Galeria rozmyć…'], 'معرض التمويه…')],
    ['Galerie de filtres…', withArabic(['Filter Gallery…', 'Galería de filtros…', 'Filtergalerie…', 'Galleria filtri…', 'Galeria de filtros…', 'フィルターギャラリー…', '필터 갤러리…', '滤镜库…', 'Filtergalerie…', 'Galeria filtrów…'], 'معرض المرشحات…')],
    ['Fluidité…', withArabic(['Fluid Warp…', 'Licuar…', 'Verflüssigen…', 'Fluidifica…', 'Dissolver…', 'ゆがみ…', '픽셀 유동화…', '液化…', 'Uitvloeien…', 'Skraplanie…'], 'تسييل…')],
    ['Filtre RAW…', withArabic(['RAW Filter…', 'Filtro RAW…', 'RAW-Filter…', 'Filtro RAW…', 'Filtro RAW…', 'RAW フィルター…', 'RAW 필터…', 'RAW 滤镜…', 'RAW-filter…', 'Filtr RAW…'], 'مرشح RAW…')],
    ['Supprimer le masque de fusion', withArabic(['Delete Layer Mask', 'Eliminar máscara de capa', 'Ebenenmaske löschen', 'Elimina maschera di livello', 'Excluir máscara de camada', 'レイヤーマスクを削除', '레이어 마스크 삭제', '删除图层蒙版', 'Laagmasker verwijderen', 'Usuń maskę warstwy'], 'حذف قناع الطبقة')],
    ['Libérer le masque d’écrêtage', withArabic(['Release Clipping Mask', 'Soltar máscara de recorte', 'Schnittmaske zurückwandeln', 'Rilascia maschera di ritaglio', 'Liberar máscara de corte', 'クリッピングマスクを解除', '클리핑 마스크 해제', '释放剪贴蒙版', 'Uitknipmasker opheffen', 'Zwolnij maskę przycinającą'], 'تحرير قناع القص')],
    ['Aperçu du calque', withArabic(['Layer thumbnail', 'Miniatura de capa', 'Ebenenminiatur', 'Miniatura livello', 'Miniatura da camada', 'レイヤーサムネール', '레이어 축소판', '图层缩览图', 'Laagminiatuur', 'Miniatura warstwy'], 'معاينة الطبقة')],
    ['Monter le calque', withArabic(['Move layer up', 'Subir capa', 'Ebene nach oben', 'Sposta livello su', 'Mover camada para cima', 'レイヤーを上へ', '레이어 위로', '图层上移', 'Laag omhoog', 'Warstwa w górę'], 'رفع الطبقة')],
    ['Descendre le calque', withArabic(['Move layer down', 'Bajar capa', 'Ebene nach unten', 'Sposta livello giù', 'Mover camada para baixo', 'レイヤーを下へ', '레이어 아래로', '图层下移', 'Laag omlaag', 'Warstwa w dół'], 'خفض الطبقة')],
    ['Supprimer le calque (Suppr)', withArabic(['Delete layer (Del)', 'Eliminar capa (Supr)', 'Ebene löschen (Entf)', 'Elimina livello (Canc)', 'Excluir camada (Del)', 'レイヤーを削除 (Del)', '레이어 삭제 (Del)', '删除图层 (Del)', 'Laag verwijderen (Del)', 'Usuń warstwę (Del)'], 'حذف الطبقة (Delete)')],
    ['Fermer ce document', withArabic(['Close this document', 'Cerrar este documento', 'Dieses Dokument schließen', 'Chiudi questo documento', 'Fechar este documento', 'このドキュメントを閉じる', '이 문서 닫기', '关闭此文档', 'Dit document sluiten', 'Zamknij ten dokument'], 'إغلاق المستند')],
    ['Aperçu', withArabic(['Preview', 'Vista previa', 'Vorschau', 'Anteprima', 'Pré-visualizar', 'プレビュー', '미리 보기', '预览', 'Voorvertoning', 'Podgląd'], 'معاينة')],
    ['Appliquer', withArabic(['Apply', 'Aplicar', 'Anwenden', 'Applica', 'Aplicar', '適用', '적용', '应用', 'Toepassen', 'Zastosuj'], 'تطبيق')],
    ['◐ Flou gaussien…', withArabic(['◐ Gaussian Blur…', '◐ Desenfoque gaussiano…', '◐ Gaußscher Weichzeichner…', '◐ Sfocatura gaussiana…', '◐ Desfoque gaussiano…', '◐ ぼかし（ガウス）…', '◐ 가우시안 흐림 효과…', '◐ 高斯模糊…', '◐ Gaussiaans vervagen…', '◐ Rozmycie gaussowskie…'], '◐ تمويه غاوسي…')],
    ['✦ Accentuation…', withArabic(['✦ Unsharp Mask…', '✦ Máscara de enfoque…', '✦ Unscharf maskieren…', '✦ Maschera di contrasto…', '✦ Máscara de nitidez…', '✦ アンシャープマスク…', '✦ 언샵 마스크…', '✦ USM 锐化…', '✦ Onscherp masker…', '✦ Maska wyostrzająca…'], '✦ زيادة الحدة…')],
    ['Flou gaussien…', withArabic(['Gaussian Blur…', 'Desenfoque gaussiano…', 'Gaußscher Weichzeichner…', 'Sfocatura gaussiana…', 'Desfoque gaussiano…', 'ぼかし（ガウス）…', '가우시안 흐림 효과…', '高斯模糊…', 'Gaussiaans vervagen…', 'Rozmycie gaussowskie…'], 'تمويه غاوسي…')],
    ['Accentuation…', withArabic(['Unsharp Mask…', 'Máscara de enfoque…', 'Unscharf maskieren…', 'Maschera di contrasto…', 'Máscara de nitidez…', 'アンシャープマスク…', '언샵 마스크…', 'USM 锐化…', 'Onscherp masker…', 'Maska wyostrzająca…'], 'زيادة الحدة…')],
    ['Ajout de bruit…', withArabic(['Add Noise…', 'Añadir ruido…', 'Rauschen hinzufügen…', 'Aggiungi disturbo…', 'Adicionar ruído…', 'ノイズを加える…', '노이즈 추가…', '添加杂色…', 'Ruis toevoegen…', 'Dodaj szum…'], 'إضافة تشويش…')],
    ['Sélection et IA', withArabic(['Selection and AI', 'Selección e IA', 'Auswahl und KI', 'Selezione e IA', 'Seleção e IA', '選択とAI', '선택 및 AI', '选择与 AI', 'Selectie en AI', 'Zaznaczenie i AI'], 'التحديد والذكاء الاصطناعي')],
    ['Filtres', withArabic(['Filters', 'Filtros', 'Filter', 'Filtri', 'Filtros', 'フィルター', '필터', '滤镜', 'Filters', 'Filtry'], 'المرشحات')],
    ['Ouvrir et exporter', withArabic(['Open and export', 'Abrir y exportar', 'Öffnen und exportieren', 'Apri ed esporta', 'Abrir e exportar', '開く・書き出し', '열기 및 내보내기', '打开与导出', 'Openen en exporteren', 'Otwórz i eksportuj'], 'فتح وتصدير')],
    ['Plans de travail et modèles', withArabic(['Artboards and templates', 'Mesas de trabajo y plantillas', 'Zeichenflächen und Vorlagen', 'Tavole da disegno e modelli', 'Pranchetas e modelos', 'アートボードとテンプレート', '대지 및 템플릿', '画板与模板', 'Tekengebieden en sjablonen', 'Obszary robocze i szablony'], 'لوحات العمل والقوالب')],
    ['Actions', withArabic(['Actions', 'Acciones', 'Aktionen', 'Azioni', 'Ações', 'アクション', '액션', '动作', 'Acties', 'Operacje'], 'الإجراءات')],
    ['Affichage et édition', withArabic(['View and editing', 'Vista y edición', 'Ansicht und Bearbeitung', 'Vista e modifica', 'Visualização e edição', '表示と編集', '보기 및 편집', '视图与编辑', 'Weergave en bewerken', 'Widok i edycja'], 'العرض والتحرير')],
    ['Profondeur et couleurs', withArabic(['Bit depth and color', 'Profundidad y color', 'Bittiefe und Farbe', 'Profondità e colore', 'Profundidade e cor', 'ビット深度とカラー', '비트 심도 및 색상', '位深度与颜色', 'Bitdiepte en kleur', 'Głębia i kolor'], 'العمق والألوان')],
    ['▢ Document', withArabic(['▢ Document', '▢ Documento', '▢ Dokument', '▢ Documento', '▢ Documento', '▢ ドキュメント', '▢ 문서', '▢ 文档', '▢ Document', '▢ Dokument'], '▢ مستند')],
    ['📐 Masquer les règles', withArabic(['📐 Hide Rulers', '📐 Ocultar reglas', '📐 Lineale ausblenden', '📐 Nascondi righelli', '📐 Ocultar réguas', '📐 定規を隠す', '📐 눈금자 숨기기', '📐 隐藏标尺', '📐 Linialen verbergen', '📐 Ukryj linijki'], '📐 إخفاء المساطر')],
    ['📐 Afficher les règles', withArabic(['📐 Show Rulers', '📐 Mostrar reglas', '📐 Lineale einblenden', '📐 Mostra righelli', '📐 Mostrar réguas', '📐 定規を表示', '📐 눈금자 표시', '📐 显示标尺', '📐 Linialen tonen', '📐 Pokaż linijki'], '📐 إظهار المساطر')],
    ['⊞ Transformation libre', withArabic(['⊞ Free Transform', '⊞ Transformación libre', '⊞ Frei transformieren', '⊞ Trasformazione libera', '⊞ Transformação livre', '⊞ 自由変形', '⊞ 자유 변형', '⊞ 自由变换', '⊞ Vrije transformatie', '⊞ Przekształcanie swobodne'], '⊞ تحويل حر')],
    ['🎞️ Filtre RAW…', withArabic(['🎞️ RAW Filter…', '🎞️ Filtro RAW…', '🎞️ RAW-Filter…', '🎞️ Filtro RAW…', '🎞️ Filtro RAW…', '🎞️ RAW フィルター…', '🎞️ RAW 필터…', '🎞️ RAW 滤镜…', '🎞️ RAW-filter…', '🎞️ Filtr RAW…'], '🎞️ مرشح RAW…')],
    ['✓ Valider', withArabic(['✓ Commit', '✓ Confirmar', '✓ Bestätigen', '✓ Conferma', '✓ Confirmar', '✓ 確定', '✓ 확인', '✓ 提交', '✓ Bevestigen', '✓ Zatwierdź'], '✓ تأكيد')],
    ['Annuler', withArabic(['Cancel', 'Cancelar', 'Abbrechen', 'Annulla', 'Cancelar', 'キャンセル', '취소', '取消', 'Annuleren', 'Anuluj'], 'إلغاء')],
    ['Transformation libre · Entrée pour valider, Échap pour annuler', withArabic(['Free Transform · Enter to commit, Esc to cancel', 'Transformación libre · Intro para confirmar, Esc para cancelar', 'Frei transformieren · Eingabe bestätigt, Esc bricht ab', 'Trasformazione libera · Invio per confermare, Esc per annullare', 'Transformação livre · Enter para confirmar, Esc para cancelar', '自由変形 · Enter で確定、Esc でキャンセル', '자유 변형 · Enter 확인, Esc 취소', '自由变换 · Enter 提交，Esc 取消', 'Vrije transformatie · Enter om te bevestigen, Esc om te annuleren', 'Przekształcanie swobodne · Enter zatwierdza, Esc anuluje'], 'تحويل حر · Enter للتأكيد وEsc للإلغاء')],
    // Titres de rubrique courts (relooking Graphite v2.4)
    ['PONT IMMICH', ['IMMICH BRIDGE', 'PUENTE IMMICH', 'IMMICH-BRÜCKE', 'PONTE IMMICH', 'PONTE IMMICH', 'Immich ブリッジ', 'Immich 브리지', 'Immich 桥接', 'IMMICH-BRUG', 'MOSTEK IMMICH', 'IMMICH KÖPRÜSÜ', 'МОСТ IMMICH', 'جسر Immich', 'IMMICH-BRYGGA']],
    ['DOSSIERS', ['FOLDERS', 'CARPETAS', 'ORDNER', 'CARTELLE', 'PASTAS', 'フォルダー', '폴더', '文件夹', 'MAPPEN', 'FOLDERY', 'KLASÖRLER', 'ПАПКИ', 'المجلدات', 'MAPPAR']],
    ['MÉTADONNÉES', ['METADATA', 'METADATOS', 'METADATEN', 'METADATI', 'METADADOS', 'メタデータ', '메타데이터', '元数据', 'METADATA', 'METADANE', 'META VERİLER', 'МЕТАДАННЫЕ', 'البيانات الوصفية', 'METADATA']],
    ['LOOKS', ['LOOKS', 'LOOKS', 'LOOKS', 'LOOK', 'LOOKS', 'ルック', '룩', '风格', 'LOOKS', 'LOOKI', 'GÖRÜNÜMLER', 'ЛУКИ', 'المظاهر', 'LOOKS']],
    ['PRESETS KAONA ID', ['KAONA ID PRESETS', 'AJUSTES KAONA ID', 'KAONA-ID-VORGABEN', 'PRESET KAONA ID', 'PREDEFINIÇÕES KAONA ID', 'Kaona ID プリセット', 'Kaona ID 프리셋', 'Kaona ID 预设', 'KAONA ID-PRESETS', 'USTAWIENIA KAONA ID', 'KAONA ID HAZIR AYARLARI', 'ПРЕСЕТЫ KAONA ID', 'إعدادات Kaona ID', 'KAONA ID-FÖRINSTÄLLNINGAR']],
    ['MES PRESETS', ['MY PRESETS', 'MIS AJUSTES', 'MEINE VORGABEN', 'I MIEI PRESET', 'AS MINHAS PREDEFINIÇÕES', 'マイプリセット', '내 프리셋', '我的预设', 'MIJN PRESETS', 'MOJE USTAWIENIA', 'HAZIR AYARLARIM', 'МОИ ПРЕСЕТЫ', 'إعداداتي', 'MINA FÖRINSTÄLLNINGAR']],
    ['PROFIL & LOOK', ['PROFILE & LOOK', 'PERFIL Y LOOK', 'PROFIL & LOOK', 'PROFILO E LOOK', 'PERFIL E LOOK', 'プロファイルとルック', '프로필 및 룩', '配置文件与风格', 'PROFIEL & LOOK', 'PROFIL I LOOK', 'PROFİL VE GÖRÜNÜM', 'ПРОФИЛЬ И ЛУК', 'الملف الشخصي والمظهر', 'PROFIL & LOOK']],
    ['COLOR GRADING', ['COLOR GRADING', 'GRADACIÓN DE COLOR', 'COLOR GRADING', 'COLOR GRADING', 'GRADAÇÃO DE COR', 'カラーグレーディング', '컬러 그레이딩', '颜色分级', 'COLOR GRADING', 'GRADACJA KOLORÓW', 'RENK DERECELENDİRME', 'ЦВЕТОКОРРЕКЦИЯ', 'تدرج الألوان', 'FÄRGGRADERING']],
    ['TRANSFORMATION', ['TRANSFORM', 'TRANSFORMAR', 'TRANSFORMIEREN', 'TRASFORMA', 'TRANSFORMAR', '変形', '변형', '变换', 'TRANSFORMEREN', 'PRZEKSZTAŁCENIE', 'DÖNÜŞTÜR', 'ТРАНСФОРМАЦИЯ', 'التحويل', 'TRANSFORMERA']],
    ['DÉTAIL', ['DETAIL', 'DETALLE', 'DETAILS', 'DETTAGLIO', 'DETALHE', 'ディテール', '세부', '细节', 'DETAIL', 'SZCZEGÓŁY', 'AYRINTI', 'ДЕТАЛИ', 'التفاصيل', 'DETALJ']],
    ['EFFETS', ['EFFECTS', 'EFECTOS', 'EFFEKTE', 'EFFETTI', 'EFEITOS', '効果', '효과', '效果', 'EFFECTEN', 'EFEKTY', 'EFEKTLER', 'ЭФФЕКТЫ', 'التأثيرات', 'EFFEKTER']],
    ['ÉTALONNAGE', ['CALIBRATION', 'CALIBRACIÓN', 'KALIBRIERUNG', 'CALIBRAZIONE', 'CALIBRAÇÃO', 'キャリブレーション', '보정', '校准', 'KALIBRATIE', 'KALIBRACJA', 'KALİBRASYON', 'КАЛИБРОВКА', 'المعايرة', 'KALIBRERING']],
    // Navigation principale & Fenêtre Kaona Suite (14 cibles + fr = 15 langues)
    ['Signaler un bug', ['Report a Bug', 'Informar de un error', 'Fehler melden', 'Segnala un bug', 'Comunicar um erro', 'バグを報告', '버그 신고', '报告错误', 'Een bug melden', 'Zgłoś błąd', 'Hata Bildir', 'Сообщить об ошибке', 'الإبلاغ عن خطأ', 'Rapportera en bugg']],
    ['Supprimer la photo…', ['Delete Photo…', 'Eliminar foto…', 'Foto löschen…', 'Elimina foto…', 'Eliminar foto…', '写真を削除…', '사진 삭제…', '删除照片…', 'Foto verwijderen…', 'Usuń zdjęcie…', 'Fotoğrafı Sil…', 'Удалить фото…', 'حذف الصورة…', 'Ta bort foto…']],
    ['Retirer de Kaona Frame uniquement', ['Remove from Kaona Frame Only', 'Quitar solo de Kaona Frame', 'Nur aus Kaona Frame entfernen', 'Rimuovi solo da Kaona Frame', 'Remover apenas do Kaona Frame', 'Kaona Frame からのみ除外', 'Kaona Frame에서만 제거', '仅从 Kaona Frame 移除', 'Alleen uit Kaona Frame verwijderen', 'Usuń tylko z Kaona Frame', 'Yalnızca Kaona Frame’dan Kaldır', 'Убрать только из Kaona Frame', 'الإزالة من Kaona Frame فقط', 'Ta endast bort från Kaona Frame']],
    ['Supprimer aussi le fichier source du disque', ['Also Delete Source File from Disk', 'Eliminar también el archivo original del disco', 'Quelldatei auch von der Festplatte löschen', 'Elimina anche il file originale dal disco', 'Eliminar também o ficheiro original do disco', 'ディスク上の元ファイルも完全に削除', '디스크의 원본 파일도 함께 삭제', '同时从磁盘删除源文件', 'Ook bronbestand van schijf verwijderen', 'Usuń także plik źródłowy z dysku', 'Kaynak Dosyayı Diskten de Sil', 'Также удалить исходный файл с диска', 'حذف الملف الأصلي من القرص أيضاً', 'Ta även bort källfilen från disken']],
    ['Nouveau projet', ['New Project', 'Nuevo proyecto', 'Neues Projekt', 'Nuovo progetto', 'Novo projeto', '新規プロジェクト', '새 프로젝트', '新建项目', 'Nieuw project', 'Nowy projekt', 'Yeni Proje', 'Новый проект', 'مشروع جديد', 'Nytt projekt']],
    ['Bibliothèque', ['Library', 'Biblioteca', 'Bibliothek', ' Libreria', 'Biblioteca', 'ライブラリ', '라이브러리', '图库', 'Bibliotheek', 'Biblioteka', 'Kütüphane', 'Библиотека', 'المكتبة', 'Bibliotek']],
    ['Développement', ['Develop', 'Revelado', 'Entwickeln', 'Sviluppo', 'Revelação', '現像', '현상', '修改照片', 'Ontwikkelen', 'Wywoływanie', 'Geliştirme', 'Проявка', 'التحميض', 'Framkalla']],
    ['Catalogue', ['Library', 'Catálogo', 'Bibliothek', 'Catalogo', 'Catálogo', 'ライブラリ', '라이브러리', '图库', 'Bibliotheek', 'Katalog', 'Katalog', 'Каталог', 'الكتالوج', 'Katalog']],
    ['Développer', ['Develop', 'Revelar', 'Entwickeln', 'Sviluppo', 'Revelação', '現像', '현상', '修改照片', 'Ontwikkelen', 'Wywołaj', 'Geliştir', 'Проявка', 'تحميض', 'Framkalla']],
    ['Atelier Calques', ['Layer Studio', 'Estudio de Capas', 'Ebenen-Studio', 'Studio Livelli', 'Estúdio de Camadas', 'レイヤースタジオ', '레이어 스튜디오', '图层工作室', 'Lagenstudio', 'Studio Warstw', 'Katman Stüdyosu', 'Студия слоёв', 'استوديو الطبقات', 'Lagerstudio']],
    ['Carte', ['Map', 'Mapa', 'Karte', 'Mappa', 'Mapa', 'マップ', '지도', '地图', 'Kaart', 'Mapa', 'Harita', 'Карта', 'خريطة', 'Karta']],
    ['Tirage', ['Print', 'Imprimir', 'Drucken', 'Stampa', 'Impressão', 'プリント', '인쇄', '打印', 'Afdrukken', 'Drukuj', 'Baskı', 'Печать', 'طباعة', 'Skriv ut']],
    ['Importer', ['Import', 'Importar', 'Importieren', 'Importa', 'Importar', '読み込み', '가져오기', '导入', 'Importeren', 'Importuj', 'İçe Aktar', 'Импорт', 'استيراد', 'Importera']],
    ['Exporter', ['Export', 'Exportar', 'Exportieren', 'Esporta', 'Exportar', '書き出し', '내보내기', '导出', 'Exporteren', 'Eksportuj', 'Dışa Aktar', 'Экспорт', 'تصدير', 'Exportera']],
    ['Exporter…', ['Export…', 'Exportar…', 'Exportieren…', 'Esporta…', 'Exportar…', '書き出し…', '내보내기…', '导出…', 'Exporteren…', 'Eksportuj…', 'Dışa Aktar…', 'Экспорт…', 'تصدير…', 'Exportera…']],
    ['Importer…', ['Import…', 'Importar…', 'Importieren…', 'Importa…', 'Importar…', '読み込み…', '가져오기…', '导入…', 'Importeren…', 'Importuj…', 'İçe Aktar…', 'Импорт…', 'استيراد…', 'Importera…']],
    ['Paramètres', ['Settings', 'Ajustes', 'Einstellungen', 'Impostazioni', 'Definições', '設定', '설정', '设置', 'Instellingen', 'Ustawienia', 'Ayarlar', 'Настройки', 'الإعدادات', 'Inställningar']],
    ['Fermer', ['Close', 'Cerrar', 'Schließen', 'Chiudi', 'Fechar', '閉じる', '닫기', '关闭', 'Sluiten', 'Zamknij', 'Kapat', 'Закрыть', 'إغلاق', 'Stäng']],
    ['Enregistrer', ['Save', 'Guardar', 'Speichern', 'Salva', 'Guardar', '保存', '저장', '保存', 'Opslaan', 'Zapisz', 'Kaydet', 'Сохранить', 'حفظ', 'Spara']],
    ['Réinitialiser', ['Reset', 'Restablecer', 'Zurücksetzen', 'Ripristina', 'Repor', 'リセット', '초기화', '重置', 'Herstellen', 'Resetuj', 'Sıfırla', 'Сбросить', 'إعادة تعيين', 'Återställ']],
    ['Tout réinitialiser', ['Reset All', 'Restablecer todo', 'Alles zurücksetzen', 'Ripristina tutto', 'Repor tudo', 'すべてリセット', '모두 초기화', '全部重置', 'Alles herstellen', 'Zresetuj wszystko', 'Tümünü Sıfırla', 'Сбросить всё', 'إعادة تعيين الكل', 'Återställ allt']],

    // Catalogue, filtres et dossiers de la bibliothèque
    ['DOSSIERS & COLLECTIONS', withArabic(['FOLDERS & COLLECTIONS', 'CARPETAS Y COLECCIONES', 'ORDNER & SAMMLUNGEN', 'CARTELLE E RACCOLTE', 'PASTAS E COLEÇÕES', 'フォルダーとコレクション', '폴더 및 컬렉션', '文件夹与收藏夹', 'MAPPEN & COLLECTIES', 'FOLDERY I KOLEKCJE'], 'المجلدات والمجموعات')],
    ['Toutes les photos', withArabic(['All Photographs', 'Todas las fotos', 'Alle Fotos', 'Tutte le foto', 'Todas as fotos', 'すべての写真', '모든 사진', '所有照片', 'Alle foto’s', 'Wszystkie zdjęcia'], 'كل الصور')],
    ['Sélectionnées (Pick)', withArabic(['Flagged (Picks)', 'Seleccionadas (Pick)', 'Ausgewählt (Pick)', 'Selezionate (Pick)', 'Selecionadas (Pick)', '採用フラグ (Pick)', '선택됨 (Pick)', '已留用 (Pick)', 'Geselecteerd (Pick)', 'Wybrane (Pick)'], 'الصور المختارة')],
    ['4★ et plus', withArabic(['4★ and Higher', '4★ o más', '4★ und höher', '4★ e oltre', '4★ ou mais', '4★ 以上', '4★ 이상', '4★ 及以上', '4★ en hoger', '4★ i więcej'], '٤ نجوم فأكثر')],
    ['Fichiers RAW / DNG', withArabic(['RAW / DNG Files', 'Archivos RAW / DNG', 'RAW / DNG-Dateien', 'File RAW / DNG', 'Ficheiros RAW / DNG', 'RAW / DNG ファイル', 'RAW / DNG 파일', 'RAW / DNG 文件', 'RAW / DNG-bestanden', 'Pliki RAW / DNG'], 'ملفات RAW وDNG')],
    ['Collections Intelligentes', withArabic(['Smart Collections', 'Colecciones inteligentes', 'Smart-Sammlungen', 'Raccolte avanzate', 'Coleções inteligentes', 'スマートコレクション', '스마트 컬렉션', '智能收藏夹', 'Slimme collecties', 'Kolekcje inteligentne'], 'مجموعات ذكية')],
    ['PRESETS & PROFILS', withArabic(['PRESETS & PROFILES', 'AJUSTES PREESTABLECIDOS', 'VORGABEN & PROFILE', 'PREDEFINITI E PROFILI', 'PREDEFINIÇÕES E PERFIS', 'プリセットとプロファイル', '프리셋 및 프로필', '预设与配置文件', 'VOORINSTELLINGEN', 'PRESETY I PROFILE'], 'الإعدادات المسبقة وملفات التعريف')],
    ['MÉTADONNÉES EXIF', withArabic(['EXIF METADATA', 'METADATOS EXIF', 'EXIF-METADATEN', 'METADATI EXIF', 'METADADOS EXIF', 'EXIF メタデータ', 'EXIF 메타데이터', 'EXIF 元数据', 'EXIF-METADATA', 'METADANE EXIF'], 'بيانات EXIF')],
    ['HISTOGRAMME', withArabic(['HISTOGRAM', 'HISTOGRAMA', 'HISTOGRAMM', 'ISTOGRAMMA', 'HISTOGRAMA', 'ヒストグラム', '히스토그램', '直方图', 'HISTOGRAM', 'HISTOGRAM'], 'المدرج التكراري')],
    ['HISTORIQUE', withArabic(['HISTORY', 'HISTORIAL', 'PROTOKOLL', 'CRONOLOGIA', 'HISTÓRICO', 'ヒストリー', '작업 내역', '历史记录', 'GESCHIEDENIS', 'HISTORIA'], 'السجل')],
    ['INSTANTANÉS', withArabic(['SNAPSHOTS', 'INSTANTÁNEAS', 'SCHNAPPSCHÜSSE', 'ISTANTANEE', 'INSTANTÂNEOS', 'スナップショット', '스냅샷', '快照', 'MOMENTOPNAMEN', 'MIGAWKI'], 'اللقطات')],
    ['Rechercher caméra, objectif, lieu, fichier…', withArabic(['Search camera, lens, location, filename…', 'Buscar cámara, lente, lugar, archivo…', 'Kamera, Objektiv, Ort, Datei suchen…', 'Cerca fotocamera, obiettivo, luogo, file…', 'Pesquisar câmara, lente, local, ficheiro…', 'カメラ・レンズ・場所・ファイル名を検索…', '카메라, 렌즈, 위치, 파일명 검색…', '搜索相机、镜头、地点、文件名…', 'Zoek camera, lens, locatie, bestand…', 'Szukaj aparatu, obiektywu, miejsca, pliku…'], 'البحث بالكاميرا أو العدسة أو المكان أو الملف…')],

    // Réglages Chambre Noire (Develop GPU)
    ['RÉGLAGES DE BASE', ['BASIC ADJUSTMENTS', 'AJUSTES BÁSICOS', 'GRUNDEINSTELLUNGEN', 'REGOLAZIONI DI BASE', 'AJUSTES BÁSICOS', '基本補正', '기본 보정', '基本调整', 'STANDAARDAANPASSINGEN', 'PODSTAWOWE', 'TEMEL AYARLAR', 'ОСНОВНЫЕ НАСТРОЙКИ', 'التعديلات الأساسية', 'GRUNDINSTÄLLNINGAR']],
    ['Chambre Noire', ['Develop', 'Cuarto Oscuro', 'Dunkelkammer', 'Camera Oscura', 'Câmara Escura', '現像ルーム', '다크룸', '暗房工作室', 'Donkere Kamer', 'Ciemnia', 'Karanlık Oda', 'Фотолаборатория', 'الغرفة المظلمة', 'Mörkrum']],
    ['Réglages de base', withArabic(['Basic Tone & WB', 'Ajustes básicos', 'Grundeinstellungen', 'Regolazioni di base', 'Ajustes básicos', '基本補正', '기본 보정', '基本调整', 'Standaardaanpassingen', 'Podstawowe'], 'الإعدادات الأساسية')],
    ['Balance des blancs', withArabic(['White Balance', 'Equilibrio de blancos', 'Weißabgleich', 'Bilanciamento del bianco', 'Equilíbrio de brancos', 'ホワイトバランス', '화이트 밸런스', '白平衡', 'Witbalans', 'Balans bieli'], 'توازن الأبيض')],
    ['Température', withArabic(['Temperature', 'Temperatura', 'Temperatur', 'Temperatura', 'Temperatura', '色温度', '색온도', '色温', 'Temperatuur', 'Temperatura'], 'حرارة اللون')],
    ['Teinte', withArabic(['Tint', 'Matiz', 'Tonung', 'Tinta', 'Matiz', '色かぶり補正', '색조', '色调', 'Tint', 'Tinta'], 'الصبغة')],
    ['Contraste', withArabic(['Contrast', 'Contraste', 'Kontrast', 'Contrasto', 'Contraste', 'コントラスト', '대비', '对比度', 'Contrast', 'Kontrast'], 'التباين')],
    ['Hautes lumières', withArabic(['Highlights', 'Altas luces', 'Lichter', 'Luci', 'Realces', 'ハイライト', '밝은 영역', '高光', 'Hooglichten', 'Światła'], 'الإضاءات العالية')],
    ['Ombres', withArabic(['Shadows', 'Sombras', 'Tiefen', 'Ombre', 'Sombras', 'シャドウ', '어두운 영역', '阴影', 'Schaduwen', 'Cienie'], 'الظلال')],
    ['Blancs', withArabic(['Whites', 'Blancos', 'Weiß', 'Bianchi', 'Brancos', '白レベル', '흰색 계열', '白色色阶', 'Witten', 'Biele'], 'الأبيض')],
    ['Noirs', withArabic(['Blacks', 'Negros', 'Schwarz', 'Neri', 'Pretos', '黒レベル', '검정 계열', '黑色色阶', 'Zwarten', 'Czernie'], 'الأسود')],
    ['Texture', withArabic(['Texture', 'Textura', 'Struktur', 'Texture', 'Textura', 'テクスチャ', '텍스처', '纹理', 'Textuur', 'Tekstura'], 'الملمس')],
    ['Correction du voile', withArabic(['Dehaze', 'Borrar neblina', 'Dunst entfernen', 'Rimuovi foschia', 'Remover neblina', 'かすみの除去', '디헤이즈', '去朦胧', 'Nevel verwijderen', 'Usuwanie zamglenia'], 'إزالة الضباب')],
    ['Saturation', withArabic(['Saturation', 'Saturación', 'Sättigung', 'Saturazione', 'Saturação', '彩度', '채도', '饱和度', 'Verzadiging', 'Nasycenie'], 'التشبع')],
    ['Courbe des tonalités', withArabic(['Tone Curve', 'Curva de tonos', 'Gradationskurve', 'Curva di viraggio', 'Curva de tons', 'トーンカーブ', '톤 곡선', '色调曲线', 'Tooncurve', 'Krzywa tonalna'], 'منحنى الدرجات اللونية')],
    ['Mélangeur TSL / Couleur', withArabic(['HSL / Color Mixer', 'Mezclador HSL / Color', 'HSL / Farbmischer', 'Mixer HSL / Colore', 'Misturador HSL / Cor', 'HSL / カラーミキサー', 'HSL / 색상 혼합기', 'HSL / 混色器', 'HSL / Kleurenmixer', 'Mieszalnik HSL / Kolor'], 'مازج الألوان HSL')],
    ['Étalonnage Color Grading', withArabic(['Color Grading', 'Gradación de color', 'Farbtonung', 'Color Grading', 'Gradação de cor', 'カラーグレーディング', '컬러 그레이딩', '色彩分级', 'Kleurgradatie', 'Gradacja kolorów'], 'التدرج اللوني')],
    ['Détail & Réduction du bruit', withArabic(['Detail & Noise Reduction', 'Detalle y reducción de ruido', 'Details & Rauschreduzierung', 'Dettagli e riduzione disturbo', 'Detalhe e redução de ruído', 'ディテールとノイズ軽減', '디테일 및 노이즈 감소', '细节与降噪', 'Detail & ruisreductie', 'Szczegóły i redukcja szumu'], 'التفاصيل وتقليل التشويش')],
    ['Netteté', withArabic(['Sharpening', 'Enfoque', 'Schärfen', 'Nitidezza', 'Nitidez', 'シャープ', '선명하게 하기', '锐化', 'Verscherpen', 'Wyostrzanie'], 'الحدة')],
    ['Effets, Grain & Halation', withArabic(['Effects, Grain & Halation', 'Efectos, grano y halación', 'Effekte, Körnung & Halation', 'Effetti, grana e aloni', 'Efeitos, grão e halação', '効果・粒子・ハレーション', '효과, 그레인 및 할레이션', '效果、颗粒与光晕', 'Effecten, korrel & halatie', 'Efekty, ziarno i halacja'], 'التأثيرات والحبيبات والهالات')],
    ['Optique & Géométrie Upright', withArabic(['Optics & Upright Geometry', 'Óptica y geometría Upright', 'Optik & Upright-Geometrie', 'Ottica e geometria Upright', 'Ótica e geometria Upright', 'レンズ補正とジオメトリ', '렌즈 교정 및 기하학', '镜头校正与几何', 'Optiek & Upright-geometrie', 'Optyka i geometria Upright'], 'البصريات وتصحيح المنظور')],
    ['Inversion Négatif Argentique', withArabic(['Film Negative Lab Inversion', 'Inversión de negativo fílmico', 'Filmnegativ-Umkehrung', 'Inversione negativo pellicola', 'Inversão de negativo analógico', 'フィルムネガ反転ラボ', '필름 네거티브 반전 랩', '胶片底片反转实验室', 'Filmnegatief-inversie', 'Inwersja negatywu filmowego'], 'عكس الفيلم السالب')],
    ['Échantillonner Masque Orange', withArabic(['Sample Orange Film Mask', 'Muestrear máscara naranja', 'Orangemaske aufnehmen', 'Campiona maschera arancione', 'Amostrar máscara laranja', 'オレンジマスクをサンプル', '오렌지 마스크 샘플링', '采样橙色片基色罩', 'Oranje filmmasker meten', 'Próbkuj pomarańczową maskę'], 'أخذ عينة من القناع البرتقالي')],
    ['Relighting 2.5D Profondeur', withArabic(['2.5D Depth Relighting', 'Reiluminación 2.5D de profundidad', '2.5D-Tiefenbeleuchtung', 'Rilluminazione profondità 2.5D', 'Reiluminação 2.5D de profundidade', '2.5D 深度リライティング', '2.5D 심도 리라이팅', '2.5D 景深重打光', '2.5D Dieptebelichting', 'Oświetlenie głębi 2.5D'], 'إعادة الإضاءة بالعمق 2.5D')],
    ['Séparation Fréq. Peau', withArabic(['Skin Frequency Heal', 'Separación de frec. de piel', 'Haut-Frequenztrennung', 'Separazione freq. pelle', 'Separação freq. de pele', '肌の周波数分離補正', '피부 주파수 분리 보정', '人像皮肤高低频磨皮', 'Huid-frequentieherstel', 'Separacja częstotl. skóry'], 'فصل ترددات البشرة')],
    ['Micro-Pores Haute Fréq.', withArabic(['High-Freq Pore Detail', 'Micro-poros alta frec.', 'Poren-Mikrodetails (HF)', 'Micro-pori alta freq.', 'Micro-poros alta freq.', '毛穴マイクロディテール', '고주파 모공 디테일', '高频毛孔微细节', 'Poriën microdetail', 'Mikrodetale porów (HF)'], 'مسام دقيقة عالية التردد')],
    ['Champ Plat Optique', withArabic(['Flat-Field Cast Removal', 'Corrección de campo plano', 'Flat-Field-Farbstichkorrektur', 'Correzione campo piatto', 'Correção de campo plano', 'フラットフィールド色かぶり除去', '플랫 필드 색조 보정', '平场暗角偏色校正', 'Flat-field kleurzwemen', 'Korekcja płaskiego pola'], 'تصحيح المجال المسطح')],

    // Barre d'outils inférieure Chambre Noire
    ['Grille (G)', withArabic(['Grid (G)', 'Cuadrícula (G)', 'Raster (G)', 'Griglia (G)', 'Grelha (G)', 'グリッド (G)', '격자 (G)', '网格 (G)', 'Raster (G)', 'Siatka (G)'], 'شبكة (G)')],
    ['Loupe (E)', withArabic(['Loupe (E)', 'Lupa (E)', 'Lupe (E)', 'Lentina (E)', 'Lupa (E)', 'ルーペ (E)', '돋보기 (E)', '放大视图 (E)', 'Loep (E)', 'Lupa (E)'], 'عدسة (E)')],
    ['Comparaison X/Y (C)', withArabic(['Compare X/Y (C)', 'Comparar X/Y (C)', 'Vergleich X/Y (C)', 'Confronta X/Y (C)', 'Comparar X/Y (C)', '比較 X/Y (C)', '비교 X/Y (C)', '比较视图 X/Y (C)', 'Vergelijken X/Y (C)', 'Porównanie X/Y (C)'], 'مقارنة X/Y (C)')],
    ['Ensemble (N)', withArabic(['Survey (N)', 'Conjunto (N)', 'Übersicht (N)', 'Insieme (N)', 'Conjunto (N)', 'サーベイ (N)', '전체 보기 (N)', '筛选视图 (N)', 'Overzicht (N)', 'Przegląd (N)'], 'مجموعة (N)')],
    ['Avant/Après (\\)', withArabic(['Before/After (\\)', 'Antes/Después (\\)', 'Vorher/Nachher (\\)', 'Prima/Dopo (\\)', 'Antes/Depois (\\)', '補正前/後 (\\)', '전/후 비교 (\\)', '修改前/后 (\\)', 'Voor/Na (\\)', 'Przed/Po (\\)'], 'قبل وبعد (\\)')],
    ['Split', withArabic(['Split View', 'Dividir', 'Geteilt', 'Dividi', 'Dividir', '分割表示', '분할 보기', '分割对比', 'Gesplitst', 'Podziel'], 'تقسيم')],
    ['Réf. (⇧R)', withArabic(['Ref. (⇧R)', 'Ref. (⇧R)', 'Ref. (⇧R)', 'Rif. (⇧R)', 'Ref. (⇧R)', '参照 (⇧R)', '참조 (⇧R)', '参考视图 (⇧R)', 'Ref. (⇧R)', 'Ref. (⇧R)'], 'مرجع (⇧R)')],
    ['Épreuvage (S)', withArabic(['Soft Proof (S)', 'Prueba en pantalla (S)', 'Softproof (S)', 'Prova colori (S)', 'Prova de cor (S)', 'ソフト校正 (S)', '소프트 프루핑 (S)', '软打样 (S)', 'Proefdruk (S)', 'Próba koloru (S)'], 'معاينة الطباعة (S)')],
    ['Écrêtage (J)', withArabic(['Clipping (J)', 'Recorte (J)', 'Beschneidung (J)', 'Ritaglio luci (J)', 'Recorte (J)', '白黒つぶれ警告 (J)', '클리핑 경고 (J)', '高光/阴影溢出 (J)', 'Knippen (J)', 'Obcięcie (J)'], 'القص اللوني (J)')],
    ['Focus (F)', withArabic(['Focus Peaking (F)', 'Enfoque (F)', 'Fokus-Peaking (F)', 'Focus Peaking (F)', 'Focus Peaking (F)', 'フォーカスピーキング (F)', '포커스 피킹 (F)', '峰值对焦 (F)', 'Focus Peaking (F)', 'Focus Peaking (F)'], 'تركيز (F)')],
    ['Taches (A)', withArabic(['Visualize Spots (A)', 'Manchas (A)', 'Flecken anzeigen (A)', 'Macchie (A)', 'Manchas (A)', 'スポット可視化 (A)', '얼룩 시각화 (A)', '污点可视化 (A)', 'Vlekken tonen (A)', 'Pokaż plamki (A)'], 'بقع (A)')],
    ['Auto ⇥', withArabic(['Auto-Advance ⇥', 'Auto-Avance ⇥', 'Auto-Weiter ⇥', 'Avanz. Auto ⇥', 'Avanço Auto ⇥', '自動送り ⇥', '자동 이동 ⇥', '自动前进 ⇥', 'Auto-verder ⇥', 'Auto-przejście ⇥'], 'تلقائي ⇥')],
    ['👁 Visage 1:1', withArabic(['👁 Face 1:1', '👁 Rostro 1:1', '👁 Gesicht 1:1', '👁 Volto 1:1', '👁 Rosto 1:1', '👁 顔フォーカス 1:1', '👁 얼굴 1:1', '👁 人脸对焦 1:1', '👁 Gezicht 1:1', '👁 Twarz 1:1'], '👁 الوجه 1:1')],
    ['🌐 Galerie Web', withArabic(['🌐 Web Gallery', '🌐 Galería Web', '🌐 Web-Galerie', '🌐 Galleria Web', '🌐 Galeria Web', '🌐 Webギャラリー', '🌐 웹 갤러리', '🌐 网页画廊', '🌐 Webgalerij', '🌐 Galeria Web'], '🌐 معرض ويب')],
    ['Copier', withArabic(['Copy', 'Copiar', 'Kopieren', 'Copia', 'Copiar', '設定をコピー', '설정 복사', '复制设置', 'Kopiëren', 'Kopiuj'], 'نسخ')],
    ['Coller', withArabic(['Paste', 'Pegar', 'Einfügen', 'Incolla', 'Colar', '設定をペースト', '설정 붙여넣기', '粘贴设置', 'Plakken', 'Wklej'], 'لصق')],

    // Atelier Calques
    ['PROPRIÉTÉS DU CALQUE', withArabic(['LAYER PROPERTIES', 'PROPIEDADES DE CAPA', 'EBENENEIGENSCHAFTEN', 'PROPRIETÀ LIVELLO', 'PROPRIEDADES DA CAMADA', 'レイヤープロパティ', '레이어 속성', '图层属性', 'LAAGEIGENSCHAPPEN', 'WŁAŚCIWOŚCI WARSTWY'], 'خصائص الطبقة')],
    ['COMPOSITIONS (.PSD) & ACTIONS (.ATN)', withArabic(['LAYER COMPS (.PSD) & ACTIONS (.ATN)', 'COMPOSICIONES (.PSD) Y ACCIONES (.ATN)', 'EBENENKOMPOSITIONEN & AKTIONEN', 'COMPOSIZIONI (.PSD) E AZIONI (.ATN)', 'COMPOSIÇÕES (.PSD) E AÇÕES (.ATN)', 'レイヤーカンプ (.PSD) とアクション', '레이어 구성 (.PSD) 및 액션 (.ATN)', '图层复合 (.PSD) 与动作 (.ATN)', 'LAAGCOMPOSITIES & ACTIES', 'KOMPOZYCJE WARSTW I AKCJE'], 'التركيبات (.PSD) والإجراءات (.ATN)')],
    ['Taille', withArabic(['Size', 'Tamaño', 'Größe', 'Dimensione', 'Tamanho', 'サイズ', '크기', '大小', 'Grootte', 'Rozmiar'], 'الحجم')],
    ['Dureté', withArabic(['Hardness', 'Dureza', 'Härte', 'Durezza', 'Dureza', '硬さ', '경도', '硬度', 'Hardheid', 'Twardość'], 'الصلابة')],
    ['Opacité', withArabic(['Opacity', 'Opacidad', 'Deckkraft', 'Opacità', 'Opacidade', '不透明度', '불투명도', '不透明度', 'Dekking', 'Krycie'], 'العتامة')],
    ['Humidité', withArabic(['Wetness', 'Humedad', 'Nässe', 'Umidità', 'Humidade', 'ウェット', '습도', '潮湿度', 'Vochtigheid', 'Wilgotność'], 'الرطوبة')],
    ['Échelle', withArabic(['Scale', 'Escala', 'Skalierung', 'Scala', 'Escala', 'スケール', '배율', '缩放', 'Schaal', 'Skala'], 'المقياس')],
    ['Rotation', withArabic(['Rotation', 'Rotación', 'Drehung', 'Rotazione', 'Rotação', '回転', '회전', '旋转', 'Rotatie', 'Obrót'], 'الدوران')],
    ['Nom', withArabic(['Name', 'Nombre', 'Name', 'Nome', 'Nome', '名前', '이름', '名称', 'Naam', 'Nazwa'], 'الاسم')],
    ['✂ Détourer Sujet', withArabic(['✂ Remove BG / Subject', '✂ Recortar sujeto', '✂ Motiv freistellen', '✂ Scontorna soggetto', '✂ Recortar sujeito', '✂ 被写体を切り抜き', '✂ 피사체 배경제거', '✂ 抠出主体', '✂ Onderwerp vrijmaken', '✂ Wytnij obiekt'], '✂ تحديد العنصر')],
    ['☁ Isoler Ciel', withArabic(['☁ Select Sky', '☁ Aislar cielo', '☁ Himmel auswählen', '☁ Isola cielo', '☁ Isolar céu', '☁ 空を選択', '☁ 하늘 분리', '☁ 选择天空', '☁ Lucht selecteren', '☁ Wydziel niebo'], '☁ عزل السماء')],
    ['🧬 Séparation Fréq.', withArabic(['🧬 Freq. Separation', '🧬 Separación frec.', '🧬 Frequenztrennung', '🧬 Separazione freq.', '🧬 Separação freq.', '🧬 周波数分離', '🧬 주파수 분리', '🧬 高低频分离', '🧬 Frequentiescheiding', '🧬 Separacja częst.'], '🧬 فصل الترددات')],
    ['✨ Inpaint Objet', withArabic(['✨ Content-Aware Fill', '✨ Relleno inteligente', '✨ Inhaltsbasiert füllen', '✨ Riempimento in base al contenuto', '✨ Preenchimento inteligente', '✨ コンテンツに応じた塗り', '✨ 내용 인식 채우기', '✨ 内容识别填充', '✨ Inhoud behouden vullen', '✨ Wypełnienie z uwzgl. zawartości'], '✨ ترميم العنصر')],
    ['⛶ Outpaint +20%', withArabic(['⛶ Outpaint +20%', '⛶ Expandir lienzo +20%', '⛶ Outpaint +20%', '⛶ Espandi tela +20%', '⛶ Expandir tela +20%', '⛶ キャンバス拡張 +20%', '⛶ 캔버스 확장 +20%', '⛶ 画布外扩 +20%', '⛶ Canvas uitbreiden +20%', '⛶ Rozszerz płótno +20%'], '⛶ توسيع الصورة ‎+20%')],
    ['↔ Seam Scale', withArabic(['↔ Content-Aware Scale', '↔ Escala según contenido', '↔ Inhaltsbasiert skalieren', '↔ Scala in base al contenuto', '↔ Escala sensível ao conteúdo', '↔ コンテンツに応じた拡大縮小', '↔ 내용 인식 비율 조정', '↔ 内容识别缩放', '↔ Inhoud behouden schalen', '↔ Skalowanie z uwzgl. zawartości'], '↔ تحجيم ذكي')],
    ['🔮 Normal Map 3D', withArabic(['🔮 3D Normal Map', '🔮 Mapa de normales 3D', '🔮 3D-Normalmap', '🔮 Mappa normali 3D', '🔮 Mapa de normais 3D', '🔮 3D法線マップ', '🔮 3D 노멀 맵', '🔮 3D 法线贴图', '🔮 3D-normaalmap', '🔮 Mapa normalnych 3D'], '🔮 خريطة تعامد ثلاثية الأبعاد')],
    ['⚡ Auto-Niveaux', withArabic(['⚡ Auto Levels', '⚡ Niveles auto', '⚡ Auto-Tonwert', '⚡ Livelli auto', '⚡ Níveis auto', '⚡ 自動レベル補正', '⚡ 자동 레벨', '⚡ 自动色阶', '⚡ Auto-niveaus', '⚡ Auto-poziomy'], '⚡ مستويات تلقائية')],
    ['✦ Netteté', withArabic(['✦ Sharpen', '✦ Enfocar', '✦ Scharfzeichnen', '✦ Nitidezza', '✦ Nitidez', '✦ シャープ', '✦ 선명 효과', '✦ 锐化', '✦ Verscherpen', '✦ Wyostrz'], '✦ حدة')],
    ['◐ Flou', withArabic(['◐ Gaussian Blur', '◐ Desenfoque', '◐ Weichzeichnen', '◐ Sfocatura', '◐ Desfoque', '◐ ガウスぼかし', '◐ 가우시안 블러', '◐ 高斯模糊', '◐ Vervagen', '◐ Rozmycie'], '◐ تمويه')],
    ['◈ Passe-Haut', withArabic(['◈ High Pass', '◈ Paso alto', '◈ Hochpass', '◈ Accentua passaggio', '◈ Passa-alta', '◈ ハイパス', '◈ 하이패스', '◈ 高反差保留', '◈ Hoogdoorlaat', '◈ Górnoprzepustowy'], '◈ تمرير عالٍ')],
    ['🧹 Anti-Bruit', withArabic(['🧹 Denoise', '🧹 Reducir ruido', '🧹 Entrauschen', '🧹 Riduci disturbo', '🧹 Reduzir ruído', '🧹 ノイズ軽減', '🧹 노이즈 제거', '🧹 降噪', '🧹 Ruisreductie', '🧹 Odszumianie'], '🧹 تقليل التشويش')],
    ['🎞 Grain', withArabic(['🎞 Film Grain', '🎞 Grano fílmico', '🎞 Filmkorn', '🎞 Grana pellicola', '🎞 Grão de filme', '🎞 フィルム粒子', '🎞 필름 그레인', '🎞 胶片颗粒', '🎞 Filmkorrel', '🎞 Ziarno filmu'], '🎞 حبيبات')],
    ['📂 Ouvrir .PSD', withArabic(['📂 Open .PSD', '📂 Abrir .PSD', '📂 .PSD öffnen', '📂 Apri .PSD', '📂 Abrir .PSD', '📂 .PSD を開く', '📂 .PSD 열기', '📂 打开 .PSD', '📂 .PSD openen', '📂 Otwórz .PSD'], '📂 فتح ‎.PSD')],
    ['💾 Sauver .PSD', withArabic(['💾 Save .PSD', '💾 Guardar .PSD', '💾 .PSD speichern', '💾 Salva .PSD', '💾 Guardar .PSD', '💾 .PSD を保存', '💾 .PSD 저장', '💾 保存 .PSD', '💾 .PSD opslaan', '💾 Zapisz .PSD'], '💾 حفظ ‎.PSD')],
    ['✦ Au Catalogue', withArabic(['✦ Send to Catalog', '✦ Al Catálogo', '✦ Zum Katalog', '✦ Al Catalogo', '✦ Para o Catálogo', '✦ カタログへ保存', '✦ 카탈로그로 보내기', '✦ 保存至图库', '✦ Naar catalogus', '✦ Do katalogu'], '✦ إلى الفهرس')],
    ['🖼️ Planche .PSD', withArabic(['🖼️ .PSD Sheet', '🖼️ Lámina .PSD', '🖼️ .PSD-Bogen', '🖼️ Tavola .PSD', '🖼️ Prancha .PSD', '🖼️ .PSD 分解シート', '🖼️ .PSD 분해 시트', '🖼️ .PSD 分解展板', '🖼️ .PSD-overzicht', '🖼️ Plansza .PSD'], '🖼️ لوحة ‎.PSD')],
    ['▶ Exécuter', withArabic(['▶ Run Action', '▶ Ejecutar', '▶ Ausführen', '▶ Esegui', '▶ Executar', '▶ アクション実行', '▶ 실행', '▶ 运行动作', '▶ Uitvoeren', '▶ Wykonaj'], '▶ تنفيذ')],
    ['▶ Aperçu', withArabic(['▶ Play Preview', '▶ Vista previa', '▶ Vorschau', '▶ Anteprima', '▶ Pré-visualizar', '▶ プレビュー再生', '▶ 미리보기 재생', '▶ 播放预览', '▶ Voorbeeld', '▶ Podgląd'], '▶ معاينة')],
    ['🎞 Export .GIF', withArabic(['🎞 Export .GIF', '🎞 Exportar .GIF', '🎞 .GIF exportieren', '🎞 Esporta .GIF', '🎞 Exportar .GIF', '🎞 .GIF 書き出し', '🎞 .GIF 내보내기', '🎞 导出 .GIF', '🎞 .GIF exporteren', '🎞 Eksport .GIF'], '🎞 تصدير ‎.GIF')],

    // Menus Contextuels Clic Droit
    ['Développer dans la Chambre Noire', withArabic(['Open in Develop', 'Revelar en Cámara Oscura', 'In Dunkelkammer entwickeln', 'Sviluppa in Camera Oscura', 'Revelar na Câmara Escura', '現像モジュールで開く', '현상 모듈에서 열기', '在暗房模块中修改', 'Ontwikkelen in doka', 'Wywołaj w ciemni'], 'معالجة في غرفة التحميض')],
    ['Ouvrir dans l’Atelier Calques (Kalk)', withArabic(['Open in Layer Studio (Kalk)', 'Abrir en Estudio de Capas (Kalk)', 'Im Ebenen-Studio öffnen (Kalk)', 'Apri in Studio Livelli (Kalk)', 'Abrir no Estúdio de Camadas (Kalk)', 'レイヤースタジオで開く (Kalk)', '레이어 스튜디오에서 열기 (Kalk)', '在图层工作室中打开 (Kalk)', 'Openen in Lagenstudio (Kalk)', 'Otwórz w Studio Warstw (Kalk)'], 'فتح في استوديو الطبقات (Kalk)')],
    ['Créer une Copie Virtuelle', withArabic(['Create Virtual Copy', 'Crear copia virtual', 'Virtuelle Kopie erstellen', 'Crea copia virtuale', 'Criar cópia virtual', '仮想コピーを作成', '가상 사본 만들기', '创建虚拟副本', 'Virtuele kopie maken', 'Utwórz kopię wirtualną'], 'إنشاء نسخة افتراضية')],
    ['Copier les réglages de développement', withArabic(['Copy Develop Settings', 'Copiar ajustes de revelado', 'Entwicklungseinstellungen kopieren', 'Copia impostazioni di sviluppo', 'Copiar ajustes de revelação', '現像設定をコピー', '현상 설정 복사', '复制修改照片设置', 'Ontwikkelinstellingen kopiëren', 'Kopiuj ustawienia wywoływania'], 'نسخ إعدادات التحميض')],
    ['Coller les réglages de développement', withArabic(['Paste Develop Settings', 'Pegar ajustes de revelado', 'Entwicklungseinstellungen einfügen', 'Incolla impostazioni di sviluppo', 'Colar ajustes de revelação', '現像設定をペースト', '현상 설정 붙여넣기', '粘贴修改照片设置', 'Ontwikkelinstellingen plakken', 'Wklej ustawienia wywoływania'], 'لصق إعدادات التحميض')],
    ['Exporter cette photo…', withArabic(['Export Photo…', 'Exportar foto…', 'Foto exportieren…', 'Esporta foto…', 'Exportar foto…', '写真を書き出し…', '사진 내보내기…', '导出此照片…', 'Foto exporteren…', 'Eksportuj zdjęcie…'], 'تصدير الصورة…')],
    ['Exporter une Galerie Web HTML…', withArabic(['Export HTML Web Gallery…', 'Exportar galería web HTML…', 'HTML-Webgalerie exportieren…', 'Esporta galleria web HTML…', 'Exportar galeria web HTML…', 'HTML Webギャラリーを書き出し…', 'HTML 웹 갤러리 내보내기…', '导出 HTML 网页画廊…', 'HTML-webgalerij exporteren…', 'Eksportuj galerię HTML…'], 'تصدير معرض ويب HTML…')],
    ['Afficher dans l’Explorateur', withArabic(['Show in File Explorer', 'Mostrar en el Explorador', 'Im Explorer anzeigen', 'Mostra in Esplora file', 'Mostrar no Explorador', 'エクスプローラーで表示', '탐색기에서 보기', '在文件资源管理器中显示', 'Tonen in Verkenner', 'Pokaż w Eksploratorze'], 'عرض في مستكشف الملفات')],
    ['Dupliquer le calque', withArabic(['Duplicate Layer', 'Duplicar capa', 'Ebene duplizieren', 'Duplica livello', 'Duplicar camada', 'レイヤーを複製', '레이어 복제', '复制图层', 'Laag dupliceren', 'Powiel warstwę'], 'تكرار الطبقة')],
    ['Supprimer le calque', withArabic(['Delete Layer', 'Eliminar capa', 'Ebene löschen', 'Elimina livello', 'Eliminar camada', 'レイヤーを削除', '레이어 삭제', '删除图层', 'Laag verwijderen', 'Usuń warstwę'], 'حذف الطبقة')],
    ['Convertir en Objet Dynamique RAW', withArabic(['Convert to Smart Object RAW', 'Convertir en objeto inteligente RAW', 'In RAW-Smartobjekt konvertieren', 'Converti in oggetto avanzato RAW', 'Converter em objeto inteligente RAW', 'RAWスマートオブジェクトに変換', 'RAW 고급 개체로 변환', '转换为 RAW 智能对象', 'Omzetten in RAW-slim object', 'Konwertuj na obiekt inteligentny RAW'], 'تحويل إلى كائن RAW ذكي')],
    ['Pixelliser l’Objet Dynamique', withArabic(['Rasterize Smart Object', 'Rasterizar objeto inteligente', 'Smartobjekt rastern', 'Rasterizza oggetto avanzato', 'Rasterizar objeto inteligente', 'スマートオブジェクトをラスタライズ', '고급 개체 래스터화', '栅格化智能对象', 'Slim object omzetten in pixels', 'Rastruj obiekt inteligentny'], 'تحويل الكائن الذكي إلى بكسلات')],
    ['Créer un masque d’écrêtage', withArabic(['Create Clipping Mask', 'Crear máscara de recorte', 'Schnittmaske erstellen', 'Crea maschera di ritaglio', 'Criar máscara de corte', 'クリッピングマスクを作成', '클리핑 마스크 만들기', '创建剪贴蒙版', 'Uitknipmasker maken', 'Utwórz maskę przycinającą'], 'إنشاء قناع قص')],
    ['Ajouter un masque de fusion', withArabic(['Add Layer Mask', 'Añadir máscara de capa', 'Ebenenmaske hinzufügen', 'Aggiungi maschera di livello', 'Adicionar máscara de camada', 'レイヤーマスクを追加', '레이어 마스크 추가', '添加图层蒙版', 'Laagmasker toevoegen', 'Dodaj maskę warstwy'], 'إضافة قناع طبقة')],
    ['Fusionner avec le calque inférieur', withArabic(['Merge Down', 'Combinar hacia abajo', 'Auf eine Ebene reduzieren', 'Unisci sotto', 'Mesclar para baixo', '下のレイヤーと結合', '아래 레이어와 병합', '向下合并', 'Omlaag samenvoegen', 'Scal w dół'], 'دمج مع الطبقة السفلى')],
    ['Tampon des calques visibles', withArabic(['Stamp Visible Layers', 'Estampar visibles', 'Sichtbare stempeln', ' Unisci visibili in nuovo livello', 'Carimbar visíveis', '表示レイヤーを結合スタンプ', '보이는 레이어 스탬프', '盖印可见图层', 'Zichtbare lagen stempelen', 'Stempel widocznych warstw'], 'نسخ المرئي إلى طبقة مدمجة')],
    ['Inverser la sélection', withArabic(['Invert Selection', 'Invertir selección', 'Auswahl umkehren', 'Inverti selezione', 'Inverter seleção', '選択範囲を反転', '선택 영역 반전', '反向选择', 'Selectie omkeren', 'Odwróć zaznaczenie'], 'عكس التحديد')],
    ['Contour progressif (Feather 8 px)', withArabic(['Feather Selection (8 px)', 'Desvanecer selección (8 px)', 'Weiche Kante (8 px)', 'Sfuma selezione (8 px)', 'Difusão da seleção (8 px)', '境界をぼかす (8 px)', '페더 (8 px)', '羽化选区 (8 px)', 'entoezelen (8 px)', 'Wtapianie (8 px)'], 'تنعيم الحواف (8 بكسل)')],
    ['Désélectionner', withArabic(['Deselect', 'Deseleccionar', 'Auswahl aufheben', 'Deseleziona', 'Desselecionar', '選択を解除', '선택 해제', '取消选择', 'Deselecteren', 'Odznacz'], 'إلغاء التحديد')],
    ['Calque par Copier', withArabic(['Layer via Copy', 'Capa vía copiar', 'Ebene durch Kopie', 'Livello tramite copia', 'Camada por cópia', '選択範囲をコピーしたレイヤー', '복사한 레이어', '通过拷贝的图层', 'Laag via kopiëren', 'Warstwa przez kopiowanie'], 'طبقة بالنسخ')],
    ['Couper', withArabic(['Cut', 'Cortar', 'Ausschneiden', 'Taglia', 'Cortar', '切り取り', '잘라내기', '剪切', 'Knippen', 'Wytnij'], 'قص')],
    // Develop et Edit : textes visibles restés en français (anglais pour les autres langues).
    ['Ajuster', withArabic(['Fit'], 'ملاءمة')],
    ['Remplir', withArabic(['Fill'], 'ملء')],
    ['Dosage Preset', withArabic(['Preset Amount'], 'قوة الإعداد المسبق')],
    ['Base neutre étalonnée', withArabic(['Calibrated neutral base'], 'قاعدة محايدة معايرة')],
    ['Émulsion classique', withArabic(['Classic emulsion'], 'مستحلب كلاسيكي')],
    ['Tons dorés & chauds', withArabic(['Warm golden tones'], 'درجات ذهبية ودافئة')],
    ['Ombres froides & cinéma', withArabic(['Cool cinematic shadows'], 'ظلال سينمائية باردة')],
    ['Chaud, contraste doux', withArabic(['Warm, soft contrast'], 'دفء وتباين ناعم')],
    ['Lumineux & contemporain', withArabic(['Bright & contemporary'], 'مشرق وعصري')],
    ['Cliquez sur (+) pour créer un preset ou importez un fichier .xmp.', withArabic(['Click (+) to create a preset or import an .xmp file.'], 'انقر على (+) لإنشاء إعداد مسبق أو استورد ملف ‎.xmp.')],
    ['Aucun instantané enregistré.', withArabic(['No snapshots yet.'], 'لا توجد لقطات محفوظة.')],
    ['Détection auto poussières (0) & pixels chauds', withArabic(['Auto dust (0) & hot pixel detection'], 'كشف الغبار تلقائيًا (0) والبكسلات الساخنة')],
    ['Modification de la courbe tonale (Master)', withArabic(['Tone curve edit (Master)'], 'تعديل منحنى الدرجات الرئيسي')],
    ['Sélectif…', withArabic(['Selective…'], 'انتقائي…')],
    ['Synchroniser…', withArabic(['Sync…'], 'مزامنة…')],
    ['Édition', withArabic(['Edit'], 'تحرير')],
    ['Recadrer', withArabic(['Crop'], 'اقتصاص')],
    ['Cible', withArabic(['Target'], 'هدف')],
    ['Épreuvage', withArabic(['Proof'], 'معاينة الطباعة')],
    ['Défauts', withArabic(['Spots'], 'عيوب')],
    ['Yeux', withArabic(['Eyes'], 'عيون')],
    ['Traitement :', withArabic(['Treatment:'], 'المعالجة:')],
    ['Noir et blanc', withArabic(['Black & White'], 'أبيض وأسود')],
    ['BB (Balance des blancs)', withArabic(['WB'], 'توازن الأبيض')],
    ['Pipette (W)', withArabic(['Picker (W)'], 'قطارة (W)')],
    ['Tel quel', withArabic(['As Shot'], 'كما صُوّرت')],
    ['Tonalité', withArabic(['Tone'], 'الدرجات اللونية')],
    ['Guidé Local', withArabic(['Local guided'], 'توجيه محلي')],
    ['Présence', withArabic(['Presence'], 'الحضور')],
    ['Correction voile', withArabic(['Dehaze'], 'إزالة الضباب')],
    ['COURBE DES TONALITÉS', withArabic(['TONE CURVE'], 'منحنى الدرجات اللونية')],
    ['Courbe Luma Pure (sans dérive Sat)', withArabic(['Luma-only curve (no saturation shift)'], 'منحنى إضاءة نقي (ثبات التشبع)')],
    ['Régions (Courbe paramétrique)', withArabic(['Regions (parametric curve)'], 'المناطق (منحنى بارامتري)')],
    ['Sat. Ombres', withArabic(['Shadow Sat.'], 'تشبع الظلال')],
    ['Sat. Moyens', withArabic(['Midtone Sat.'], 'تشبع الدرجات الوسطى')],
    ['Sat. Hautes', withArabic(['Highlight Sat.'], 'تشبع الإضاءات')],
    ['Quantité', withArabic(['Amount'], 'المقدار')],
    ['Rendu Tonal Cinéma (DRT Anti-Clipping Néons/LED)', withArabic(['Cinema tone rendering (anti-clipping DRT)'], 'عرض سينمائي (DRT لحماية ألوان النيون وLED)')],
    ['Épaule Hautes', withArabic(['Highlight Shoulder'], 'تدرج الإضاءات')],
    ['Densité Filmique Soustractive CMJ (ColorSlice H-K)', withArabic(['Subtractive CMY film density (ColorSlice H-K)'], 'كثافة فيلم طرحية CMY ‏(ColorSlice H-K)')],
    ['Densité CMJ', withArabic(['CMY Density'], 'كثافة CMY')],
    ['Densité Chair', withArabic(['Skin Density'], 'كثافة البشرة')],
    ['Réserve XDR', withArabic(['XDR Headroom'], 'هامش XDR')],
    ['Éclat Spécul.', withArabic(['Specular Glint'], 'بريق الانعكاس')],
    ['Contraste Film', withArabic(['Film Contrast'], 'تباين الفيلم')],
    ['Sat. Soustract.', withArabic(['Subtractive Sat.'], 'تشبع طرحي')],
    ['Compens. H-K', withArabic(['H-K Compensation'], 'تعويض H-K')],
    ['Activer le profil optique (Brown-Conrady)', withArabic(['Enable lens profile (Brown-Conrady)'], 'تفعيل ملف العدسة (Brown-Conrady)')],
    ['Vignettage', withArabic(['Vignetting'], 'تعتيم الحواف')],
    ['AC Latérale', withArabic(['Lateral CA'], 'انحراف لوني جانبي')],
    ['Franges Pourp.', withArabic(['Purple Fringe'], 'حواف أرجوانية')],
    ['Géométrie Upright (Perspective)', withArabic(['Upright geometry (perspective)'], 'تصحيح المنظور')],
    ['Guidé (0/4)', withArabic(['Guided (0/4)'], 'موجّه (0/4)')],
    ['Contraindre le recadrage (Constrain Crop + Pan X/Y)', withArabic(['Constrain crop (+ pan X/Y)'], 'تقييد الاقتصاص وتحريك X/Y')],
    ['Piqué bords', withArabic(['Edge Sharpness'], 'حدة الحواف')],
    ['Champ Plat', withArabic(['Flat Field'], 'المجال المسطح')],
    ['Netteté (Unsharp Mask à masquage de contours)', withArabic(['Sharpening (edge-masked unsharp mask)'], 'زيادة الحدة بقناع الحواف')],
    ['Réduction du bruit (Bilatéral Luminance & Chroma)', withArabic(['Noise reduction (bilateral luminance & chroma)'], 'تقليل تشويش الإضاءة واللون ثنائي الجانب')],
    ['Débruitage Spectral Haute ISO (À-Trous YCbCr)', withArabic(['High-ISO spectral denoise (à-trous YCbCr)'], 'إزالة التشويش الطيفي عند ISO مرتفع (À-Trous YCbCr)')],
    ['Capteur : Pixels Chauds & Poussières Auto', withArabic(['Sensor: auto hot pixels & dust'], 'المستشعر: البكسلات الساخنة وكشف الغبار')],
    ['Purger Poussières Auto (0)', withArabic(['Clear auto dust (0)'], 'إزالة الغبار تلقائيًا (0)')],
    ['Super-Résolution 2× (Interpolation Directionnelle)', withArabic(['Super Resolution 2× (directional interpolation)'], 'دقة فائقة 2× (استيفاء اتجاهي)')],
    ['Grain de film (Kaona Lens Metal)', withArabic(['Film grain (Kaona Lens Metal)'], 'حبيبات الفيلم (Kaona Lens Metal)')],
    ['Rugosité', withArabic(['Roughness'], 'الخشونة')],
    ['Vignettage après recadrage', withArabic(['Post-crop vignetting'], 'تعتيم الحواف بعد الاقتصاص')],
    ['Caractère optique', withArabic(['Lens character'], 'الطابع البصري')],
    ['NÉGATIF C-41 & RELIGHTING 2.5D', withArabic(['C-41 NEGATIVE & 2.5D RELIGHTING'], 'فيلم سالب C-41 وإعادة إضاءة 2.5D')],
    ['Ondelette Luma', withArabic(['Luma Wavelet'], 'مويجات الإضاءة')],
    ['Ondelette Chroma', withArabic(['Chroma Wavelet'], 'مويجات اللون')],
    ['Pixels Chauds', withArabic(['Hot Pixels'], 'بكسلات ساخنة')],
    ['Masquage', withArabic(['Masking'], 'الإخفاء')],
    ['Rayon', withArabic(['Radius'], 'نصف القطر')],
    ['Seuil', withArabic(['Threshold'], 'العتبة')],
    ['Tons clairs', withArabic(['Lights'], 'الدرجات الفاتحة')],
    ['Tons sombres', withArabic(['Darks'], 'الدرجات الداكنة')],
    ['Point noir', withArabic(['Black Point'], 'النقطة السوداء')],
    ['Illum. cos⁴θ', withArabic(['cos⁴θ Falloff'], 'إضاءة cos⁴θ')],
    ['Franges AC', withArabic(['CA Fringe'], 'حواف لونية')],
    ['Filtre Doux 00', withArabic(['Soft Filter 00'], 'مرشح ناعم 00')],
    ['Filtre Dur 5', withArabic(['Hard Filter 5'], 'مرشح قوي 5')],
    ['Copie virtuelle', withArabic(['Virtual Copy'], 'نسخة افتراضية')],
    ['RVB', withArabic(['RGB'], 'RGB')],
    ['Qualité JPEG :', withArabic(['JPEG quality:'], 'جودة JPEG:')],
    ['Format de fichier', withArabic(['File format'], 'تنسيق الملف')],
    ['Redimensionnement (Bord long)', withArabic(['Resize (long edge)'], 'تغيير الحجم (الضلع الأطول)')],
    ['Taille originale (pleine définition)', withArabic(['Original size (full resolution)'], 'الحجم الأصلي (الدقة الكاملة)')],
    ['4096 px (4K Ultra HD)', withArabic(['4096 px (4K Ultra HD)'], '4096 بكسل (4K Ultra HD)')],
    ['2560 px (Web Haute Définition)', withArabic(['2560 px (high-definition web)'], '2560 بكسل (ويب عالي الدقة)')],
    ['Dossier de destination', withArabic(['Destination folder'], 'مجلد الوجهة')],
    ['Images › Kaona Frame Exports', withArabic(['Pictures › Kaona Frame Exports'], 'الصور › صادرات Kaona Frame')],
    ['Bureau › Kaona Frame Exports', withArabic(['Desktop › Kaona Frame Exports'], 'سطح المكتب › صادرات Kaona Frame')],
    ['Documents › Kaona Frame Exports', withArabic(['Documents › Kaona Frame Exports'], 'المستندات › صادرات Kaona Frame')],
    ['Choisir…', withArabic(['Choose…'], 'اختيار…')],
    ['Publier aussi dans un album Immich', withArabic(['Also publish to an Immich album'], 'النشر أيضًا في ألبوم Immich')],
    ['à côté', withArabic(['next to it'], 'بجانب الصورة')],
    ['Écrire un fichier', withArabic(['Write an'], 'كتابة ملف')],
    ['Clic droit sur une action : changer son raccourci clavier', withArabic(['Right-click an action to change its keyboard shortcut'], 'انقر بزر الفأرة الأيمن على إجراء لتغيير اختصاره')],
    ['PNG sans perte', withArabic(['Lossless PNG'], 'PNG بلا فقدان')],
    ['TIFF 16-bit non compressé (48-bit RGB Studio)', withArabic(['Uncompressed 16-bit TIFF (48-bit RGB)'], 'TIFF غير مضغوط 16 بت (RGB Studio ‏48 بت)')],
    ['TIFF 8-bit non compressé (24-bit RGB)', withArabic(['Uncompressed 8-bit TIFF (24-bit RGB)'], 'TIFF غير مضغوط 8 بت (RGB ‏24 بت)')],
    ['AVIF Moderne Haut Rendement (.avif)', withArabic(['AVIF (.avif)'], 'AVIF عالي الكفاءة (.avif)')],
    ['WebP Qualité Studio (.webp)', withArabic(['WebP (.webp)'], 'WebP بجودة الاستوديو (.webp)')],
    ['RENDU CINÉMA (AGX), COLORSLICE & ULTRA HDR', withArabic(['CINEMA RENDERING (AGX), COLORSLICE & ULTRA HDR'], 'عرض سينمائي (AGX) وColorSlice وUltra HDR')],
    ['Gain Map Ultra HDR / XDR (ISO 21496-1)', withArabic(['Ultra HDR / XDR gain map (ISO 21496-1)'], 'خريطة كسب Ultra HDR / XDR (ISO 21496-1)')],
    ['COULEUR CIBLÉE (PIPETTE 3D OKLCH)', withArabic(['TARGET COLOR (3D OKLCH PICKER)'], 'لون مستهدف (قطارة OKLCH ثلاثية الأبعاد)')],
    ['CORRECTIONS D\'OBJECTIF (PROFILS AUTO)', withArabic(['LENS CORRECTIONS (AUTO PROFILES)'], 'تصحيحات العدسة (ملفات تلقائية)')],
    ['Tirage Argentique Labo (Split-Grade 00+5)', withArabic(['Darkroom print (split-grade 00+5)'], 'طباعة فيلم مخبرية (تباين مزدوج 00+5)')],
    ['Fusionner ↓', withArabic(['Merge ↓'], 'دمج ↓')],
    ['Tampon visible', withArabic(['Stamp Visible'], 'دمج المرئي في نسخة')],
    ['Créer un calque composite fusionné de tous les calques visibles (Ctrl+Alt+Shift+E)', withArabic(['Merge all visible layers into a new layer (Ctrl+Alt+Shift+E)'], 'إنشاء طبقة تجمع كل الطبقات المرئية (Ctrl+Alt+Shift+E)')],
    ['Fond', withArabic(['Fill'], 'تعبئة')],
    ['IA, Filtres & Sélection', withArabic(['AI, Filters & Selection'], 'الذكاء الاصطناعي والمرشحات والتحديد')],
    ['Pile Médiane', withArabic(['Median Stack'], 'تكديس بالوسيط')],
    ['Miroir H', withArabic(['Flip H'], 'قلب أفقي')],
    ['Miroir V', withArabic(['Flip V'], 'قلب رأسي')],
    ['Centrer', withArabic(['Center'], 'توسيط')],
    ['Capture plusieurs variantes de mise en page dans le même fichier .PSD avec « + Comp ».', withArabic(['Capture several layout variants in the same .PSD with “+ Comp”.'], 'احفظ تخطيطات متعددة في ملف ‎.PSD واحد باستخدام «+ Comp».')],
    ['Grille ·', withArabic(['Grid ·'], 'شبكة ·')],
    ['Loupe ·', withArabic(['Loupe ·'], 'عدسة ·')],
    ['Comparer ·', withArabic(['Compare ·'], 'مقارنة ·')],
    ['Ensemble ·', withArabic(['Survey ·'], 'مجموعة ·')],
    ['Développer ·', withArabic(['Develop ·'], 'تحميض ·')],
    ['Pipette ·', withArabic(['Picker ·'], 'قطارة ·')],
    ['Recadrer ·', withArabic(['Crop ·'], 'اقتصاص ·')],
    ['Tout sélectionner', withArabic(['Select All', 'Seleccionar todo', 'Alles auswählen', 'Seleziona tutto', 'Selecionar tudo', 'すべて選択', '모두 선택', '全选', 'Alles selecteren', 'Zaznacz wszystko'], 'تحديد الكل')],
    // Paramètres (déc. 2026) : la fenêtre restait en partie en français dans l'interface anglaise,
    // dont la ligne de la version Microsoft Store. Les autres langues retombent sur l'anglais.
    ['Mises à jour installées par le Microsoft Store', withArabic(['Updates are installed by the Microsoft Store', 'Las actualizaciones las instala Microsoft Store', 'Updates werden über den Microsoft Store installiert', 'Gli aggiornamenti sono installati da Microsoft Store', 'As atualizações são instaladas pela Microsoft Store', '更新は Microsoft Store からインストールされます', 'Microsoft Store에서 업데이트를 설치합니다', '更新由 Microsoft Store 安装', 'Updates worden via de Microsoft Store geïnstalleerd', 'Aktualizacje instaluje Microsoft Store'], 'التحديثات عبر Microsoft Store')],
    ['Version Microsoft Store : Paramètres Windows > Applications > Démarrage', withArabic(['Microsoft Store version: Windows Settings > Apps > Startup'], 'إصدار Microsoft Store: إعدادات Windows > التطبيقات > بدء التشغيل')],
    ['Settings — Préférences & Mises à jour Kaona Frame', withArabic(['Settings — Preferences & Updates'], 'الإعدادات — تفضيلات وتحديثات Kaona Frame')],
    ['Vérification en cours…', withArabic(['Checking…'], 'جارٍ التحقق…')],
    ['Émulation film Kaona : pellicules, tirage, halation, grain, et le Labo (bain, virage, bords de pellicule)', withArabic(['Kaona film emulation: film stocks, printing, halation, grain, and the Lab (bath, toning, film borders)'], 'محاكاة أفلام Kaona: الأفلام والطباعة والهالات والحبيبات والمختبر (التحميض والتلوين والحواف)')],
    ['Studio Animate : modèles d’effets rangés par rubriques', withArabic(['Animate studio: effect templates sorted by category'], 'استوديو Animate: قوالب تأثيرات مرتبة حسب الفئة')],
    ['Mises à jour signées et liées à leur version', withArabic(['Updates are signed and tied to their version'], 'تحديثات موقعة مرتبطة بإصدارها')],
    ['Menus en verre dépoli et sons de la suite Kaona', withArabic(['Frosted-glass menus and Kaona suite sounds'], 'قوائم زجاجية ضبابية وأصوات مجموعة Kaona')],
    ['Thème Visuel Kaona Suite', withArabic(['Kaona Suite Theme'], 'سمة مجموعة Kaona')],
    ['Graphite Marianne (Défaut)', withArabic(['Graphite Marianne (Default)'], 'غرافيت ماريان (افتراضي)')],
    ['Nébuleuse violette', withArabic(['Violet Nebula'], 'سديم بنفسجي')],
    ['Gris neutre calibré photo', withArabic(['Photo-calibrated neutral grey'], 'رمادي محايد معاير للتصوير')],
    ['Fond du Canevas Photo', withArabic(['Photo Canvas Background'], 'خلفية مساحة الصورة')],
    ['Gris étalonné 18% (#2c2e35)', withArabic(['Calibrated 18% grey (#2c2e35)'], 'رمادي معاير 18% (#2c2e35)')],
    ['Échelle de l’interface HiDPI (75–200 %)', withArabic(['HiDPI interface scale (75–200%)'], 'مقياس واجهة HiDPI ‏(75–200%)')],
    ['100 % (Défaut)', withArabic(['100% (Default)'], '100% (افتراضي)')],
    ['Linéaire proportionnelle (1:1 — Défaut)', withArabic(['Linear (1:1 — Default)'], 'خطي متناسب (1:1 — افتراضي)')],
    ['Souple / Légère (trait réactif dès l’effleurement)', withArabic(['Soft / Light (stroke responds to the lightest touch)'], 'خفيف (استجابة من أول لمسة)')],
    ['Ferme / Appuyée (contrôle fin des basses pressions)', withArabic(['Firm / Heavy (fine control at low pressure)'], 'قوي (تحكم دقيق بالضغط الخفيف)')],
    ['Courbe en S (transition douce + pleins marqués)', withArabic(['S-curve (gentle ramp, strong full pressure)'], 'منحنى S (انتقال سلس وخطوط سميكة)')],
    ['Système, Apparence & Fichiers Sidecar (.XMP / Nextcloud / Kaona Lens)', withArabic(['System, Appearance & Sidecar Files (.XMP / Nextcloud / Kaona Lens)'], 'النظام والمظهر والملفات الجانبية (.XMP / Nextcloud / Kaona Lens)')],
    ['Écrire automatiquement chaque retouche dans le fichier sidecar', withArabic(['Write every edit to the sidecar file'], 'حفظ كل تعديل تلقائيًا في ملف جانبي')],
    ['à côté du', withArabic(['next to the'], 'بجوار')],
    ['(synchronisation Nextcloud temps réel)', withArabic(['(real-time Nextcloud sync)'], '‏(مزامنة Nextcloud فورية)')],
    ['Écrire automatiquement chaque retouche dans le fichier sidecar .xmp à côté du .DNG (synchronisation Nextcloud temps réel)', withArabic(['Write every edit to the .xmp sidecar file next to the .DNG (real-time Nextcloud sync)'], 'حفظ كل تعديل تلقائيًا في ملف ‎.xmp بجوار ‎.DNG (مزامنة Nextcloud فورية)')],
    ['Appliquer automatiquement la recette Kaona Lens (Look', withArabic(['Apply the Kaona Lens recipe automatically (Look'], 'تطبيق وصفة Kaona Lens تلقائيًا (مظهر')],
    [', Halation, Grain) à l’import des photos mobiles', withArabic([', Halation, Grain) when importing phone photos'], '، هالات، حبيبات) عند استيراد صور الهاتف')],
    ['Appliquer automatiquement la recette Kaona Lens (Look .cube, Halation, Grain) à l’import des photos mobiles', withArabic(['Apply the Kaona Lens recipe automatically (Look .cube, Halation, Grain) when importing phone photos'], 'تطبيق وصفة Kaona Lens تلقائيًا (مظهر ‎.cube، هالات، حبيبات) عند استيراد صور الهاتف')],
    ['Afficher le cartouche d’informations EXIF & Look Kaona sur la photo (', withArabic(['Show the EXIF & Kaona Look info box on the photo ('], 'عرض معلومات EXIF ومظهر Kaona على الصورة (')],
    ['Afficher le cartouche d’informations EXIF & Look Kaona sur la photo (I)', withArabic(['Show the EXIF & Kaona Look info box on the photo (I)'], 'عرض معلومات EXIF ومظهر Kaona على الصورة (I)')],
    ['☁ Configurer le Pont Immich × Nextcloud…', withArabic(['☁ Set up the Immich × Nextcloud Bridge…'], '☁ إعداد جسر Immich × Nextcloud…')],
    ['Configurer le Pont Immich × Nextcloud…', withArabic(['Set up the Immich × Nextcloud Bridge…'], 'إعداد جسر Immich × Nextcloud…')],
    ['Restaurer les images démo', withArabic(['Restore demo images'], 'استعادة الصور التجريبية')],
    ['Réimporter les 6 images de démonstration et mires de calibration internes si vous les avez supprimées', withArabic(['Re-import the 6 built-in demo images and calibration charts if you deleted them'], 'إعادة استيراد الصور التجريبية الست ولوحات المعايرة المحذوفة')],
    ['Enregistrer les préférences', withArabic(['Save Preferences'], 'حفظ التفضيلات')],
    ['Serveur Kaona ID', withArabic(['Kaona ID Server'], 'خادم Kaona ID')],
    ['Courbe de pression Stylet / Tablette (Atelier Calques)', withArabic(['Pen / Tablet Pressure Curve (Layer Studio)'], 'منحنى ضغط القلم واللوح (استوديو الطبقات)')],
    ['Obsidienne profonde', withArabic(['Deep Obsidian'], 'سبج داكن')],
    ['Obsidienne bleu nuit', withArabic(['Midnight Blue Obsidian'], 'سبج أزرق ليلي')],
    ['Noir OLED Pur (#050608)', withArabic(['Pure OLED Black (#050608)'], 'أسود OLED نقي (#050608)')],
    ['Noir OLED pur', withArabic(['Pure OLED Black'], 'أسود OLED نقي')],
    ['Or Kaona', withArabic(['Kaona Gold'], 'ذهبي Kaona')],
    ['Raccourci :', withArabic(['Shortcut:'], 'الاختصار:')],
    ['🔑 Compte Kaona ID…', withArabic(['🔑 Kaona ID Account…'], '🔑 حساب Kaona ID…')],
    ['Compte Kaona ID…', withArabic(['Kaona ID Account…'], 'حساب Kaona ID…')],
    ['Sélectionner et Masquer', withArabic(['Select and Mask', 'Seleccionar y aplicar máscara', 'Auswählen und maskieren', 'Selezione e maschera', 'Selecionar e mascarar', '選択とマスク', '선택 및 마스크', '选择并遮住', 'Selecteren en maskeren', 'Zaznacz i maskuj'], 'تحديد وإخفاء')],
    ['Masquer le calque', withArabic(['Hide Layer', 'Ocultar capa', 'Ebene ausblenden', 'Nascondi livello', 'Ocultar camada', 'レイヤーを非表示', '레이어 숨기기', '隐藏图层', 'Laag verbergen', 'Ukryj warstwę'], 'إخفاء الطبقة')],
    ['Afficher le calque', withArabic(['Show Layer', 'Mostrar capa', 'Ebene einblenden', 'Mostra livello', 'Mostrar camada', 'レイヤーを表示', '레이어 표시', '显示图层', 'Laag tonen', 'Pokaż warstwę'], 'إظهار الطبقة')],
    ['Ouvrir dans l’Atelier Calques', withArabic(['Open in Layer Studio', 'Abrir en Estudio de Capas', 'Im Ebenen-Studio öffnen', 'Apri in Studio Livelli', 'Abrir no Estúdio de Camadas', 'レイヤースタジオで開く', '레이어 스튜디오에서 열기', '在图层工作室中打开', 'Openen in Lagenstudio', 'Otwórz w Studio Warstw'], 'فتح في استوديو الطبقات')],
    ['Séparation de Fréquences', withArabic(['Frequency Separation', 'Separación de frecuencias', 'Frequenztrennung', 'Separazione di frequenza', 'Separação de frequências', '周波数分離', '주파수 분리', '高低频分离', 'Frequentiescheiding', 'Separacja częstotliwości'], 'فصل الترددات')],
    ['Masque de fusion', withArabic(['Layer Mask', 'Máscara de capa', 'Ebenenmaske', 'Maschera di livello', 'Máscara de camada', 'レイヤーマスク', '레이어 마스크', '图层蒙版', 'Laagmasker', 'Maska warstwy'], 'قناع الطبقة')],
    ['Masque d’écrêtage', withArabic(['Clipping Mask', 'Máscara de recorte', 'Schnittmaske', 'Maschera di ritaglio', 'Máscara de corte', 'クリッピングマスク', '클리핑 마스크', '剪贴蒙版', 'Uitknipmasker', 'Maska przycinająca'], 'قناع قص')],
    ['Objet Dynamique RAW', withArabic(['RAW Smart Object', 'Objeto inteligente RAW', 'RAW-Smartobjekt', 'Oggetto avanzato RAW', 'Objeto inteligente RAW', 'RAWスマートオブジェクト', 'RAW 고급 개체', 'RAW 智能对象', 'RAW-slim object', 'Obiekt inteligentny RAW'], 'كائن RAW ذكي')],
    ['Calque de réglage', withArabic(['Adjustment Layer', 'Capa de ajuste', 'Einstellungsebene', 'Livello di regolazione', 'Camada de ajuste', '調整レイヤー', '조정 레이어', '调整图层', 'Aanpassingslaag', 'Warstwa dopasowania'], 'طبقة ضبط')],
    ['Nouveau calque', withArabic(['New Layer', 'Nueva capa', 'Neue Ebene', 'Nuovo livello', 'Nova camada', '新規レイヤー', '새 레이어', '新建图层', 'Nieuwe laag', 'Nowa warstwa'], 'طبقة جديدة')],
    ['Copie Virtuelle', withArabic(['Virtual Copy', 'Copia virtual', 'Virtuelle Kopie', 'Copia virtuale', 'Cópia virtual', '仮想コピー', '가상 사본', '虚拟副本', 'Virtuele kopie', 'Kopia wirtualna'], 'نسخة افتراضية')],
    ['Avant/Après', withArabic(['Before/After', 'Antes/Después', 'Vorher/Nachher', 'Prima/Dopo', 'Antes/Depois', '補正前/後', '전/후 비교', '修改前/后', 'Voor/Na', 'Przed/Po'], 'قبل وبعد')],
    ['Luminosité', withArabic(['Brightness', 'Brillo', 'Helligkeit', 'Luminosità', 'Brilho', '明るさ', '밝기', '亮度', 'Helderheid', 'Jasność'], 'السطوع')],
    ['Sélectionner', withArabic(['Select', 'Seleccionar', 'Auswählen', 'Seleziona', 'Selecionar', '選択', '선택', '选择', 'Selecteren', 'Wybierz'], 'تحديد')],
    ['Supprimer', withArabic(['Delete', 'Eliminar', 'Löschen', 'Elimina', 'Eliminar', '削除', '삭제', '删除', 'Verwijderen', 'Usuń'], 'حذف')],
    ['Dupliquer', withArabic(['Duplicate', 'Duplicar', 'Duplizieren', 'Duplica', 'Duplicar', '複製', '복제', '复制', 'Dupliceren', 'Powiel'], 'تكرار')],
    ['Ouvrir', withArabic(['Open', 'Abrir', 'Öffnen', 'Apri', 'Abrir', '開く', '열기', '打开', 'Openen', 'Otwórz'], 'فتح')],
    ['Sauver', withArabic(['Save', 'Guardar', 'Speichern', 'Salva', 'Guardar', '保存', '저장', '保存', 'Opslaan', 'Zapisz'], 'حفظ')],
    ['Calques', withArabic(['Layers', 'Capas', 'Ebenen', 'Livelli', 'Camadas', 'レイヤー', '레이어', '图层', 'Lagen', 'Warstwy'], 'الطبقات')],
    ['calques', withArabic(['layers', 'capas', 'Ebenen', 'livelli', 'camadas', 'レイヤー', '레이어', '图层', 'lagen', 'warstwy'], 'طبقات')],
    ['Masques', withArabic(['Masks', 'Máscaras', 'Masken', 'Maschere', 'Máscaras', 'マスク', '마스크', '蒙版', 'Maskers', 'Maski'], 'الأقنعة')],
    ['Réglages', withArabic(['Adjustments', 'Ajustes', 'Einstellungen', 'Regolazioni', 'Ajustes', '調整', '조정', '调整', 'Aanpassingen', 'Dopasowania'], 'التعديلات')],
    ['Couleurs', withArabic(['Colors', 'Colores', 'Farben', 'Colori', 'Cores', 'カラー', '색상', '颜色', 'Kleuren', 'Kolory'], 'الألوان')],
    ['Calque', withArabic(['Layer', 'Capa', 'Ebene', 'Livello', 'Camada', 'レイヤー', '레이어', '图层', 'Laag', 'Warstwa'], 'طبقة')],
    ['calque', withArabic(['layer', 'capa', 'Ebene', 'livello', 'camada', 'レイヤー', '레이어', '图层', 'laag', 'warstwa'], 'طبقة')],
    ['Masque', withArabic(['Mask', 'Máscara', 'Maske', 'Maschera', 'Máscara', 'マスク', '마스크', '蒙版', 'Masker', 'Maska'], 'قناع')],
    ['Forme', withArabic(['Shape', 'Forma', 'Form', 'Forma', 'Forma', 'シェイプ', '모양', '形状', 'Vorm', 'Kształt'], 'شكل')],
    ['Réglage', withArabic(['Adjustment', 'Ajuste', 'Einstellung', 'Regolazione', 'Ajuste', '調整', '조정', '调整', 'Aanpassing', 'Dopasowanie'], 'تعديل')],
    ['Déformation par épingles', withArabic(['Pin Warp'], 'تشويه بالدبابيس')],
    ['Déformation de couleur', withArabic(['Color Warp'], 'تشويه اللون')],
    ['Couleur ciblée', withArabic(['Target Color'], 'لون مستهدف')],
    ['Lueur profonde', withArabic(['Wide Glow'], 'توهج واسع')],
    // Library
    ['PONT MOBILE (IMMICH × NEXTCLOUD)', withArabic(['MOBILE BRIDGE (IMMICH × NEXTCLOUD)'], 'جسر الهاتف (IMMICH × NEXTCLOUD)')],
    ['Configurer Immich & Nextcloud', withArabic(['Configure Immich & Nextcloud'], 'إعداد Immich وNextcloud')],
    ['Constructeur d\'Albums Intelligents sur mesure (+ Smart Album)', withArabic(['Build custom smart albums (+ Smart Album)'], 'إنشاء ألبومات ذكية مخصصة (+ ألبوم ذكي)')],
    ['Mots-clés hiérarchiques (lr:hierarchicalSubject) & Peintre de grille', withArabic(['Hierarchical keywords (lr:hierarchicalSubject) & grid painter'], 'الكلمات المفتاحية الهرمية (lr:hierarchicalSubject) وفرشاة الشبكة')],
    ['Clic : filtrer · Clic sur 🎯 : définir comme Collection Cible (touche B)', withArabic(['Click to filter · Click 🎯 to set the target collection (B)'], 'انقر للتصفية · انقر على 🎯 لتحديد المجموعة المستهدفة (B)')],
    ['Définir comme Collection Cible (touche B)', withArabic(['Set target collection (B)'], 'تحديد المجموعة المستهدفة (B)')],
    ['Fenêtre de Revue avant Importation & Cartes SD DCIM (Ctrl+Shift+I)', withArabic(['Review photos and SD cards before importing (Ctrl+Shift+I)'], 'مراجعة الصور وبطاقات SD قبل الاستيراد (Ctrl+Shift+I)')],
    ['Ajout direct rapide de fichiers', withArabic(['Quickly add files'], 'إضافة ملفات بسرعة')],
    ['Masquer ou afficher les photos marquées Rejetée (X) dans la grille', withArabic(['Hide or show rejected photos (X) in the grid'], 'إخفاء الصور المرفوضة أو إظهارها في الشبكة (X)')],
    ['Supprimer toutes les photos rejetées (Ctrl+Retour arrière)', withArabic(['Delete all rejected photos (Ctrl+Backspace)'], 'حذف كل الصور المرفوضة (Ctrl+Backspace)')],
    ['Supprimer cette photo de Kaona Frame ou du disque (Suppr)', withArabic(['Remove this photo from Kaona Frame or disk (Delete)'], 'إزالة الصورة من Kaona Frame أو القرص (Delete)')],
    ['Basculer le drapeau Retenue (P)', withArabic(['Toggle pick flag (P)'], 'تبديل علامة الاختيار (P)')],
    ['Synchronisé via Immich × Kaona Lens', withArabic(['Synced via Immich × Kaona Lens'], 'تمت المزامنة عبر Immich × Kaona Lens')],
    ['Photo recadrée', withArabic(['Cropped photo'], 'صورة مقتصة')],
    ['Photo développée', withArabic(['Developed photo'], 'صورة محمضة')],
    ['Afficher l\'écrêtage des tons sombres (J)', withArabic(['Show shadow clipping (J)'], 'إظهار قص الظلال (J)')],
    ['Afficher l\'écrêtage des tons clairs (J)', withArabic(['Show highlight clipping (J)'], 'إظهار قص الإضاءات (J)')],
    ['MÉTADONNÉES (EXIF & DNG)', withArabic(['METADATA (EXIF & DNG)'], 'البيانات الوصفية (EXIF وDNG)')],
    ['Choisir entre retirer de Kaona Frame uniquement ou supprimer aussi du disque (Suppr)', withArabic(['Choose whether to remove from Kaona Frame only or also delete from disk (Delete)'], 'اختر الإزالة من Kaona Frame فقط أو الحذف من القرص أيضًا (Delete)')],
    ['Double-cliquer pour réinitialiser', withArabic(['Double-click to reset'], 'انقر مرتين لإعادة الضبط')],
    ['REJETÉE', withArabic(['REJECTED'], 'مرفوضة')],
    ['Prêt', withArabic(['Ready'], 'جاهز')],
    ['Créer', withArabic(['Create'], 'إنشاء')],
    ['Afficher tout le catalogue', withArabic(['Show entire catalog'], 'عرض الفهرس بالكامل')],
    ['Désactiver le peintre', withArabic(['Disable painter'], 'تعطيل الفرشاة')],
    ['NAVIGATION', ['NAVIGATOR', 'NAVEGADOR', 'NAVIGATOR', 'NAVIGATORE', 'NAVEGADOR', 'ナビゲーター', '탐색기', '导航', 'NAVIGATOR', 'NAWIGATOR', 'GEZGİN', 'НАВИГАТОР', 'التنقل', 'NAVIGATOR']],
    ['Toutes les photographies', ['All photos', 'Todas las fotos', 'Alle Fotos', 'Tutte le foto', 'Todas as fotos', 'すべての写真', '모든 사진', '所有照片', 'Alle foto’s', 'Wszystkie zdjęcia', 'Tüm fotoğraflar', 'Все фото', 'كل الصور', 'Alla foton']],
    ['Photos retenues (Picks)', ['Flagged picks', 'Fotos elegidas', 'Markierte Fotos', 'Foto scelte', 'Fotos escolhidas', '採用写真', '선택한 사진', '留用照片', 'Gekozen foto’s', 'Wybrane zdjęcia', 'Seçilen fotoğraflar', 'Отобранные фото', 'الصور المختارة', 'Valda foton']],
    ['Photographies 5 étoiles', ['5-star photos', 'Fotos de 5 estrellas', '5-Sterne-Fotos', 'Foto a 5 stelle', 'Fotos de 5 estrelas', '星5つの写真', '별 5개 사진', '五星照片', 'Foto’s met 5 sterren', 'Zdjęcia na 5 gwiazdek', '5 yıldızlı fotoğraflar', 'Фото с 5 звёздами', 'صور بخمس نجوم', 'Femstjärniga foton']],
    ['Copies virtuelles', ['Virtual copies', 'Copias virtuales', 'Virtuelle Kopien', 'Copie virtuali', 'Cópias virtuais', '仮想コピー', '가상 사본', '虚拟副本', 'Virtuele kopieën', 'Kopie wirtualne', 'Sanal kopyalar', 'Виртуальные копии', 'نسخ افتراضية', 'Virtuella kopior']],
    ['Projets multi-calques (.PSD)', ['Layered projects (.PSD)', 'Proyectos con capas (.PSD)', 'Projekte mit Ebenen (.PSD)', 'Progetti multilivello (.PSD)', 'Projetos com camadas (.PSD)', '複数レイヤーのプロジェクト (.PSD)', '다중 레이어 프로젝트 (.PSD)', '多图层项目 (.PSD)', 'Projecten met lagen (.PSD)', 'Projekty wielowarstwowe (.PSD)', 'Çok katmanlı projeler (.PSD)', 'Многослойные проекты (.PSD)', 'مشاريع متعددة الطبقات (.PSD)', 'Projekt med lager (.PSD)']],
    ['Photos rejetées (X)', ['Rejected photos (X)', 'Fotos rechazadas (X)', 'Abgelehnte Fotos (X)', 'Foto rifiutate (X)', 'Fotos rejeitadas (X)', '除外写真 (X)', '제외된 사진 (X)', '排除的照片 (X)', 'Geweigerde foto’s (X)', 'Odrzucone zdjęcia (X)', 'Reddedilen fotoğraflar (X)', 'Отклонённые фото (X)', 'الصور المرفوضة (X)', 'Avvisade foton (X)']],
    ['Relier', ['Relink', 'Revincular', 'Neu verknüpfen', 'Ricollega', 'Revincular', '再リンク', '다시 연결', '重新链接', 'Opnieuw koppelen', 'Połącz ponownie', 'Yeniden bağla', 'Привязать', 'إعادة الربط', 'Länka om']],
    ['Dossier', ['Folder', 'Carpeta', 'Ordner', 'Cartella', 'Pasta', 'フォルダー', '폴더', '文件夹', 'Map', 'Folder', 'Klasör', 'Папка', 'مجلد', 'Mapp']],
    ['COLLECTIONS & SMART', ['COLLECTIONS & SMART SETS', 'COLECCIONES E INTELIGENTES', 'SAMMLUNGEN & SMART-SAMMLUNGEN', 'RACCOLTE E SMART', 'COLEÇÕES E INTELIGENTES', 'コレクションとスマート', '컬렉션 및 스마트', '收藏集与智能集', 'VERZAMELINGEN EN SLIMME SETS', 'KOLEKCJE I INTELIGENTNE', 'KOLEKSİYONLAR VE AKILLI GRUPLAR', 'КОЛЛЕКЦИИ И СМАРТ-ГРУППЫ', 'المجموعات العادية والذكية', 'SAMLINGAR OCH SMARTA SET']],
    ['FILTRE DE BIBLIOTHÈQUE :', ['LIBRARY FILTER:', 'FILTRO DE BIBLIOTECA:', 'BIBLIOTHEKSFILTER:', 'FILTRO LIBRERIA:', 'FILTRO DA BIBLIOTECA:', 'ライブラリフィルター：', '라이브러리 필터:', '图库筛选：', 'BIBLIOTHEEKFILTER:', 'FILTR BIBLIOTEKI:', 'KİTAPLIK FİLTRESİ:', 'ФИЛЬТР БИБЛИОТЕКИ:', 'مرشح المكتبة:', 'BIBLIOTEKSFILTER:']],
    ['Attribut', ['Attribute', 'Atributo', 'Attribut', 'Attributo', 'Atributo', '属性', '속성', '属性', 'Kenmerk', 'Atrybut', 'Öznitelik', 'Атрибут', 'السمة', 'Attribut']],
    ['Sans filtre', ['No filter', 'Sin filtro', 'Kein Filter', 'Nessun filtro', 'Sem filtro', 'フィルターなし', '필터 없음', '无筛选', 'Geen filter', 'Bez filtra', 'Filtresiz', 'Без фильтра', 'بلا مرشح', 'Inget filter']],
    ['Ouvrir .PSD…', ['Open .PSD…', 'Abrir .PSD…', '.PSD öffnen…', 'Apri .PSD…', 'Abrir .PSD…', '.PSD を開く…', '.PSD 열기…', '打开 .PSD…', '.PSD openen…', 'Otwórz .PSD…', '.PSD aç…', 'Открыть .PSD…', 'فتح ‎.PSD…', 'Öppna .PSD…']],
    ['Rafales & Best Shot', ['Bursts & Best Shot', 'Ráfagas y mejor toma', 'Serien & beste Aufnahme', 'Raffiche e scatto migliore', 'Sequências e melhor foto', '連写とベストショット', '연사 및 베스트 샷', '连拍与最佳照片', 'Reeksen en beste foto', 'Serie i najlepsze ujęcie', 'Seri ve en iyi çekim', 'Серии и лучший кадр', 'اللقطات المتتابعة وأفضل صورة', 'Serier och bästa bild']],
    ['Renommer (F2)', ['Rename (F2)', 'Cambiar nombre (F2)', 'Umbenennen (F2)', 'Rinomina (F2)', 'Renomear (F2)', '名前変更 (F2)', '이름 변경 (F2)', '重命名 (F2)', 'Hernoemen (F2)', 'Zmień nazwę (F2)', 'Adlandır (F2)', 'Переименовать (F2)', 'إعادة تسمية (F2)', 'Byt namn (F2)']],
    ['Égaliser Exp.', ['Match exposure', 'Igualar exp.', 'Belichtung angleichen', 'Uniforma esp.', 'Igualar exp.', '露光量を合わせる', '노출 맞춤', '匹配曝光', 'Belichting afstemmen', 'Dopasuj eksp.', 'Pozlamayı eşle', 'Выровнять эксп.', 'مطابقة التعريض', 'Matcha exponering']],
    ['Étendue', ['Expanded', 'Ampliada', 'Erweitert', 'Estesa', 'Expandida', '拡張', '확장', '扩展', 'Uitgebreid', 'Rozszerzona', 'Geniş', 'Расширенная', 'موسعة', 'Utökad']],
    ['Carrée', ['Square', 'Cuadrada', 'Quadratisch', 'Quadrata', 'Quadrada', '正方形', '정사각형', '方形', 'Vierkant', 'Kwadratowa', 'Kare', 'Квадратная', 'مربعة', 'Kvadratisk']],
    ['Justifiée', ['Justified', 'Justificada', 'Bündig', 'Giustificata', 'Justificada', '両端揃え', '양쪽 맞춤', '两端对齐', 'Uitgevuld', 'Wyjustowana', 'Yaslanmış', 'По ширине', 'موزعة', 'Justerad']],
    ['Tri :', ['Sort:', 'Orden:', 'Sortierung:', 'Ordina:', 'Ordenar:', '並べ替え：', '정렬:', '排序：', 'Sorteren:', 'Sortuj:', 'Sırala:', 'Сортировка:', 'ترتيب:', 'Sortera:']],
    ['Heure de capture', ['Capture time', 'Hora de captura', 'Aufnahmezeit', 'Ora di scatto', 'Hora da captura', '撮影日時', '촬영 시간', '拍摄时间', 'Opnametijd', 'Czas wykonania', 'Çekim zamanı', 'Время съёмки', 'وقت الالتقاط', 'Fototid']],
    ['Nom du fichier', ['File name', 'Nombre de archivo', 'Dateiname', 'Nome file', 'Nome do arquivo', 'ファイル名', '파일 이름', '文件名', 'Bestandsnaam', 'Nazwa pliku', 'Dosya adı', 'Имя файла', 'اسم الملف', 'Filnamn']],
    ['Drapeau', ['Flag', 'Indicador', 'Markierung', 'Bandiera', 'Sinalizador', 'フラグ', '플래그', '旗标', 'Vlag', 'Flaga', 'Bayrak', 'Флаг', 'علامة', 'Flagga']],
    ['Note ≥', ['Rating ≥', 'Valoración ≥', 'Bewertung ≥', 'Valutazione ≥', 'Avaliação ≥', '評価 ≥', '평점 ≥', '评分 ≥', 'Score ≥', 'Ocena ≥', 'Puan ≥', 'Оценка ≥', 'التقييم الأدنى', 'Betyg ≥']],
    ['Texte ou requête (rating:>=4 iso:>800 camera:sony)…', ['Text or query (rating:>=4 iso:>800 camera:sony)…', 'Texto o consulta (rating:>=4 iso:>800 camera:sony)…', 'Text oder Abfrage (rating:>=4 iso:>800 camera:sony)…', 'Testo o query (rating:>=4 iso:>800 camera:sony)…', 'Texto ou consulta (rating:>=4 iso:>800 camera:sony)…', 'テキストまたはクエリ (rating:>=4 iso:>800 camera:sony)…', '텍스트 또는 쿼리 (rating:>=4 iso:>800 camera:sony)…', '文本或查询 (rating:>=4 iso:>800 camera:sony)…', 'Tekst of zoekopdracht (rating:>=4 iso:>800 camera:sony)…', 'Tekst lub zapytanie (rating:>=4 iso:>800 camera:sony)…', 'Metin veya sorgu (rating:>=4 iso:>800 camera:sony)…', 'Текст или запрос (rating:>=4 iso:>800 camera:sony)…', 'نص أو استعلام (rating:>=4 iso:>800 camera:sony)…', 'Text eller sökfråga (rating:>=4 iso:>800 camera:sony)…']],
    ['DÉVELOPPEMENT RAPIDE', ['QUICK DEVELOP', 'REVELADO RÁPIDO', 'AD-HOC-ENTWICKLUNG', 'SVILUPPO RAPIDO', 'REVELAÇÃO RÁPIDA', 'クイック現像', '빠른 현상', '快速显影', 'SNEL ONTWIKKELEN', 'SZYBKIE WYWOŁYWANIE', 'HIZLI GELİŞTİRME', 'БЫСТРАЯ ОБРАБОТКА', 'تحميض سريع', 'SNABBFRAMKALLNING']],
    ['Paramètre prédéfini / Recette', ['Preset / Recipe', 'Ajuste / Receta', 'Vorgabe / Rezept', 'Predefinito / Ricetta', 'Predefinição / Receita', 'プリセット / レシピ', '사전 설정 / 레시피', '预设 / 配方', 'Voorinstelling / Recept', 'Ustawienie / Receptura', 'Ön ayar / Tarif', 'Пресет / Рецепт', 'إعداد مسبق / وصفة', 'Förinställning / Recept']],
    ['Par défaut (Réglages actuels)', ['Default (current settings)', 'Predeterminado (ajustes actuales)', 'Standard (aktuelle Einstellungen)', 'Predefinito (impostazioni attuali)', 'Padrão (ajustes atuais)', 'デフォルト（現在の設定）', '기본값(현재 설정)', '默认（当前设置）', 'Standaard (huidige instellingen)', 'Domyślne (bieżące ustawienia)', 'Varsayılan (geçerli ayarlar)', 'По умолчанию (текущие настройки)', 'افتراضي (الإعدادات الحالية)', 'Standard (aktuella inställningar)']],
    ['Couleur standard / Kaona Neutre', ['Standard color / Kaona Neutral', 'Color estándar / Kaona neutro', 'Standardfarbe / Kaona Neutral', 'Colore standard / Kaona neutro', 'Cor padrão / Kaona neutro', '標準カラー / Kaona ニュートラル', '표준 색상 / Kaona 중립', '标准颜色 / Kaona 中性', 'Standaardkleur / Kaona neutraal', 'Kolor standardowy / Kaona neutralny', 'Standart renk / Kaona nötr', 'Стандартный цвет / Kaona нейтральный', 'لون قياسي / Kaona محايد', 'Standardfärg / Kaona neutral']],
    ['Naturel — Base neutre étalonnée', ['Natural — Calibrated neutral base', 'Natural — Base neutra calibrada', 'Natürlich — Kalibrierte neutrale Basis', 'Naturale — Base neutra calibrata', 'Natural — Base neutra calibrada', 'ナチュラル — 調整済みのニュートラルベース', '자연 — 보정된 중립 기본값', '自然 — 已校准的中性基调', 'Natuurlijk — Gekalibreerde neutrale basis', 'Naturalny — Skalibrowana neutralna baza', 'Doğal — Kalibre nötr taban', 'Естественный — калиброванная нейтральная основа', 'طبيعي — قاعدة محايدة معايرة', 'Naturlig — Kalibrerad neutral bas']],
    ['Temp. BB', ['WB temp.', 'Temp. BB', 'WA-Temp.', 'Temp. WB', 'Temp. WB', '色温度', '색온도', '白平衡色温', 'WB-temp.', 'Temp. bieli', 'Beyaz dengesi sıcaklığı', 'Темп. ББ', 'حرارة الأبيض', 'VB-temp.']],
    ['Distance focale', ['Focal length', 'Distancia focal', 'Brennweite', 'Lunghezza focale', 'Distância focal', '焦点距離', '초점 거리', '焦距', 'Brandpuntsafstand', 'Ogniskowa', 'Odak uzaklığı', 'Фокусное расстояние', 'البعد البؤري', 'Brännvidd']],
    ['Dimensions', ['Dimensions', 'Dimensiones', 'Abmessungen', 'Dimensioni', 'Dimensões', '寸法', '크기', '尺寸', 'Afmetingen', 'Wymiary', 'Boyutlar', 'Размеры', 'الأبعاد', 'Mått']],
    ['Sensibilité ISO', ['ISO speed', 'Sensibilidad ISO', 'ISO-Empfindlichkeit', 'Sensibilità ISO', 'Sensibilidade ISO', 'ISO感度', 'ISO 감도', 'ISO 感光度', 'ISO-waarde', 'Czułość ISO', 'ISO duyarlılığı', 'Чувствительность ISO', 'حساسية ISO', 'ISO-känslighet']],
    ['Marque / Modèle', ['Make / Model', 'Marca / Modelo', 'Marke / Modell', 'Marca / Modello', 'Marca / Modelo', 'メーカー / モデル', '제조사 / 모델', '品牌 / 型号', 'Merk / Model', 'Marka / Model', 'Marka / Model', 'Марка / Модель', 'الشركة / الطراز', 'Märke / Modell']],
    ['Objectif', ['Lens', 'Objetivo', 'Objektiv', 'Obiettivo', 'Lente', 'レンズ', '렌즈', '镜头', 'Lens', 'Obiektyw', 'Objektif', 'Объектив', 'العدسة', 'Objektiv']],
    ['Métadonnées', ['Metadata', 'Metadatos', 'Metadaten', 'Metadati', 'Metadados', 'メタデータ', '메타데이터', '元数据', 'Metadata', 'Metadane', 'Meta veri̇ler', 'Метаданные', 'البيانات الوصفية', 'Metadata']],
    ['CATALOGUE', ['CATALOG', 'Catálogo', 'KATALOG', 'Catalogo', 'Catálogo', 'カタログ', '라이브러리', '目录', 'Bibliotheek', 'Katalog', 'Katalog', 'Каталог', 'الكتالوج', 'Katalog']],
    ['Couleur', ['Color', 'Color', 'Farbe', 'Colore', 'Cor', 'カラー', '색상', '颜色', 'Kleur', 'Kolor', 'Renk', 'Цвет', 'اللون', 'Färg']],
    ['Texte', ['Text', 'Texto', 'Text', 'Testo', 'Texto', 'テキスト', '텍스트', '文字', 'Tekst', 'Tekst', 'Metin', 'Текст', 'نص', 'Text']],
    ['Exposition', ['Exposure', 'Exposición', 'Belichtung', 'Esposizione', 'Exposição', '露光量', '노출', '曝光度', 'Belichting', 'Ekspozycja', 'Pozlama', 'Экспозиция', 'التعريض', 'Exponering']],
    ['Clarté', ['Clarity', 'Claridad', 'Klarheit', 'Chiarezza', 'Claridade', '明瞭度', '부분 대비', '清晰度', 'Helderheid', 'Przejrzystość', 'Netlik', 'Чёткость', 'الوضوح', 'Klarhet']],
    ['Vibrance', ['Vibrance', 'Intensidad', 'Dynamik', 'Vividezza', 'Vibração', '自然な彩度', '생동감', '自然饱和度', 'Levendigheid', 'Jaskrawość', 'Canlılık', 'Красочность', 'الحيوية', 'Lyster']],
    ['Afficher/Masquer le panneau gauche (Tab)', withArabic(['Show/hide left panel (Tab)'], 'إظهار أو إخفاء اللوحة اليسرى (Tab)')],
    ['Afficher/Masquer le panneau droit (Tab)', withArabic(['Show/hide right panel (Tab)'], 'إظهار أو إخفاء اللوحة اليمنى (Tab)')],
    ['Projets multi-calques (.PSD) liés à l\'Atelier Calques', withArabic(['Layered projects (.PSD) linked to Layer Studio'], 'مشاريع متعددة الطبقات (.PSD) مرتبطة باستوديو الطبقات')],
    ['Photos marquées Rejetée (X) en attente de suppression', withArabic(['Rejected photos (X) awaiting deletion'], 'صور مرفوضة (X) بانتظار الحذف')],
    ['Vérifier les fichiers déplacés et relocaliser automatiquement un dossier manquant', withArabic(['Check for moved files and automatically locate a missing folder'], 'تحقق من الملفات المنقولة واعثر تلقائيًا على مجلد مفقود')],
    ['DOSSIERS (ARBORESCENCE DISQUE)', withArabic(['FOLDERS (DISK TREE)'], 'المجلدات (شجرة القرص)')],
    ['Ajouter un dossier', withArabic(['Add folder'], 'إضافة مجلد')],
    ['Accès Disque Natif', withArabic(['Native disk access'], 'وصول مباشر للقرص')],
    ['Mots-clés', withArabic(['Keywords'], 'الكلمات المفتاحية')],
    ['Collections Dynamiques', withArabic(['Smart collections'], 'مجموعات ذكية')],
    ['Nouvelle collection', withArabic(['New collection'], 'مجموعة جديدة')],
    ['Créez une collection (+) pour regrouper vos séries (touche B = ajouter à la collection cible).', withArabic(['Create a collection (+) to group photos. Press B to add to the target collection.'], 'أنشئ مجموعة (+) لتنظيم الصور. اضغط B للإضافة إلى المجموعة المستهدفة.')],
    ['Importer (SD)…', withArabic(['Import (SD)…'], 'استيراد (SD)…')],
    ['Ouvrir un ou plusieurs fichiers .PSD en onglets multi-calques', withArabic(['Open one or more .PSD files in layered tabs'], 'فتح ملف ‎.PSD أو أكثر في علامات تبويب متعددة الطبقات')],
    ['Regrouper par Rafales temporelles & élire le meilleur cliché (Netteté Focus + Yeux ouverts)', withArabic(['Group bursts by time and choose the sharpest shot with open eyes'], 'تجميع اللقطات حسب الوقت واختيار أوضح صورة بعيون مفتوحة')],
    ['Renommer par lots sur le disque + sidecars .xmp (F2)', withArabic(['Batch rename files and .xmp sidecars on disk (F2)'], 'إعادة تسمية الملفات وملفات ‎.xmp معًا (F2)')],
    ['Égaliser les expositions totales sur la sélection (ISO / Vitesse / Ouverture)', withArabic(['Match exposure across selected photos (ISO / shutter speed / aperture)'], 'مطابقة التعريض للصور المحددة (ISO / سرعة الغالق / فتحة العدسة)')],
    ['Disposition de la grille', withArabic(['Grid layout'], 'تخطيط الشبكة')],
    ['Note (★)', withArabic(['Rating (★)'], 'التقييم (★)')],
    ['Aléatoire (Shuffle)', withArabic(['Shuffle'], 'عشوائي')],
    ['Filtrer : Retenues uniquement (P)', withArabic(['Filter: picks only (P)'], 'المختارة فقط (P)')],
    ['Filtrer : Non rejetées', withArabic(['Filter: not rejected'], 'غير المرفوضة')],
    ['Filtrer : Rejetées uniquement (X)', withArabic(['Filter: rejected only (X)'], 'المرفوضة فقط (X)')],
    ['Neutre (Aucun Look)', withArabic(['Neutral (no look)'], 'محايد (بلا مظهر)')],
    ['Mémoire — Chaud, contraste doux', withArabic(['Memory — Warm, soft contrast'], 'ذاكرة — دفء وتباين ناعم')],
    ['Argentique — Émulsion classique', withArabic(['Film — Classic emulsion'], 'فيلم — مستحلب كلاسيكي')],
    ['Clair — Lumineux & contemporain', withArabic(['Light — Bright and contemporary'], 'فاتح — مشرق وعصري')],
    ['Ambre — Tons dorés & chauds', withArabic(['Amber — Warm golden tones'], 'كهرماني — درجات ذهبية دافئة')],
    ['Azur — Ombres froides & cinéma', withArabic(['Azure — Cool cinematic shadows'], 'أزرق — ظلال سينمائية باردة')],
    ['Noir — Monochrome argentique', withArabic(['Black — Monochrome film'], 'أسود — فيلم أحادي اللون')],
    ['Graphite — Monochrome dense', withArabic(['Graphite — Dense monochrome'], 'غرافيت — أحادي اللون كثيف')],
    ['Plus froid (-)', withArabic(['Cooler (-)'], 'أبرد (-)')],
    ['Légèrement plus froid', withArabic(['Slightly cooler'], 'أبرد قليلًا')],
    ['Légèrement plus chaud', withArabic(['Slightly warmer'], 'أدفأ قليلًا')],
    ['Plus chaud (+)', withArabic(['Warmer (+)'], 'أدفأ (+)')],
    ['Stockage réel', withArabic(['Storage'], 'التخزين الفعلي')],
    ['GPS hors-ligne', withArabic(['Offline GPS'], 'GPS دون اتصال')],
    ['Aucune photo sélectionnée', withArabic(['No photo selected'], 'لم تُحدد صورة')],
    ['Gris foncé', withArabic(['Dark gray'], 'رمادي داكن')],
    ['Épingles', withArabic(['Pins'], 'دبابيس')],
    ['Kelvin (K)', withArabic(['Kelvin (K)'], 'كلفن (K)')],
    ['Auto', withArabic(['Auto'], 'تلقائي')],
    ['Naturel', withArabic(['Natural'], 'طبيعي')],
    ['Mémoire', withArabic(['Memory'], 'ذاكرة')],
    ['Argentique', withArabic(['Film'], 'فيلم')],
    ['Clair', withArabic(['Light'], 'فاتح')],
    // Coque : barre latérale et panneau de détails.
    ['Modules', ['Modules', 'Módulos', 'Module', 'Moduli', 'Módulos', 'モジュール', '모듈', '模块', 'Modules', 'Moduły', 'Modüller', 'Модули', 'الوحدات', 'Moduler']],
    ['Collections', ['Collections', 'Colecciones', 'Sammlungen', 'Raccolte', 'Coleções', 'コレクション', '컬렉션', '收藏集', 'Collecties', 'Kolekcje', 'Koleksiyonlar', 'Коллекции', 'المجموعات', 'Samlingar']],
    ['Dossiers', ['Folders', 'Carpetas', 'Ordner', 'Cartelle', 'Pastas', 'フォルダー', '폴더', '文件夹', 'Mappen', 'Foldery', 'Klasörler', 'Папки', 'المجلدات', 'Mappar']],
    ['Histogramme', ['Histogram', 'Histograma', 'Histogramm', 'Istogramma', 'Histograma', 'ヒストグラム', '히스토그램', '直方图', 'Histogram', 'Histogram', 'Histogram', 'Гистограмма', 'المدرج التكراري', 'Histogram']],
    ['Grille', ['Grid', 'Cuadrícula', 'Raster', 'Griglia', 'Grelha', 'グリッド', '격자', '网格', 'Raster', 'Siatka', 'Izgara', 'Сетка', 'شبكة', 'Rutnät']],
    ['Loupe', ['Loupe', 'Lupa', 'Lupe', 'Lente', 'Lupa', 'ルーペ', '확대경', '放大镜', 'Loep', 'Lupa', 'Büyüteç', 'Лупа', 'عدسة', 'Lupp']],
    ['Appareil', ['Camera', 'Cámara', 'Kamera', 'Fotocamera', 'Câmara', 'カメラ', '카메라', '相机', 'Camera', 'Aparat', 'Fotoğraf makinesi', 'Камера', 'الكاميرا', 'Kamera']],
    ['Focale', ['Focal length', 'Distancia focal', 'Brennweite', 'Focale', 'Distância focal', '焦点距離', '초점 거리', '焦距', 'Brandpuntsafstand', 'Ogniskowa', 'Odak uzaklığı', 'Фокусное расстояние', 'البعد البؤري', 'Brännvidd']],
    ['Ouverture', ['Aperture', 'Apertura', 'Blende', 'Apertura', 'Abertura', '絞り', '조리개', '光圈', 'Diafragma', 'Przysłona', 'Diyafram', 'Диафрагма', 'فتحة العدسة', 'Bländare']],
    ['Assistants', ['Assistants', 'Asistentes', 'Assistenten', 'Assistenti', 'Assistentes', 'アシスタント', '도우미', '助手', 'Assistenten', 'Asystenci', 'Yardımcılar', 'Помощники', 'المساعدون', 'Assistenter']],
    ['Commandes', ['Commands', 'Comandos', 'Befehle', 'Comandi', 'Comandos', 'コマンド', '명령', '命令', 'Opdrachten', 'Polecenia', 'Komutlar', 'Команды', 'الأوامر', 'Kommandon']],
    ['Note', ['Rating', 'Valoración', 'Bewertung', 'Valutazione', 'Classificação', 'レーティング', '별점', '评级', 'Beoordeling', 'Ocena', 'Puan', 'Рейтинг', 'التقييم', 'Betyg']],
    ['Ambre', withArabic(['Amber'], 'كهرماني')],
    ['Azur', withArabic(['Azure'], 'أزرق سماوي')],
    ['Noir', withArabic(['Black'], 'أسود')],
    ['Exports & Actions', withArabic(['Exports & Actions'], 'التصدير والإجراءات')],
    ['Opac.', withArabic(['Opacity'], 'العتامة')],
    ['Retouche & Pinceau', withArabic(['Retouch & Brush'], 'التنقيح والفرشاة')],
    ['Look Kaona (.cube 33³)', withArabic(['Kaona Look (.cube 33³)'], 'مظهر Kaona ‏(.cube 33³)')],
    ['Config', withArabic(['Setup'], 'تهيئة')],
    ['Smart', withArabic(['Smart'], 'ذكية')],
    ['Étendue de l\'export par lot (Batch)', withArabic(['Batch export scope'], 'نطاق التصدير الجماعي')],
    ['Réserve lumineuse Ultra HDR / XDR :', withArabic(['Ultra HDR / XDR headroom:'], 'هامش إضاءة Ultra HDR / XDR:')],
    ['JPEG XL Conteneur ISO-BMFF (.jxl)', withArabic(['JPEG XL ISO-BMFF container (.jxl)'], 'حاوية JPEG XL ISO-BMFF ‏(.jxl)')],
];

const EXACT_MAP = new Map(PHRASE_TABLE);

// Motifs dynamiques paramétrés (compteurs de calques, historique, photos)
const DYNAMIC_PATTERNS = [
    { re: /^👁 Afficher les rejetées \((\d+)\)$/, fmt: withArabic(['👁 Show rejected ($1)'], '👁 إظهار المرفوضة ($1)') },
    { re: /^🙈 Masquer les rejetées \((\d+)\)$/, fmt: withArabic(['🙈 Hide rejected ($1)'], '🙈 إخفاء المرفوضة ($1)') },
    { re: /^🗑 Supprimer les rejetées \((\d+)\)…$/, fmt: withArabic(['🗑 Delete rejected ($1)…'], '🗑 حذف المرفوضة ($1)…') },
    {
        re: /^Ouverture de « (.+) » depuis la Chambre Noire$/,
        fmt: ['Opened “$1” from Develop', 'Se abrió «$1» desde Revelar', '„$1“ aus der Dunkelkammer geöffnet', 'Apertura di «$1» da Sviluppo', 'Abertura de “$1” em Revelação', '現像モジュールから「$1」を開きました', '현상에서 “$1” 열기', '从显影打开“$1”', '‘$1’ geopend vanuit Ontwikkelen', 'Otwarto „$1” z modułu wywoływania', '“$1” Geliştirme bölümünden açıldı', '«$1» открыт из модуля обработки', 'فُتح «$1» من وحدة التحميض', 'Öppnade ”$1” från Framkalla'],
    },
    {
        re: /^(\S+ s) à (f \/ [\d.,—]+)$/,
        fmt: ['$1 at $2', '$1 a $2', '$1 bei $2', '$1 a $2', '$1 a $2', '$1、$2', '$1, $2', '$1，$2', '$1 bij $2', '$1 przy $2', '$1, $2', '$1 при $2', '$1 عند $2', '$1 vid $2'],
    },
    { re: /^Exporter « (.+) »$/, fmt: withArabic(['Export “$1”', 'Exportar «$1»', '„$1“ exportieren', 'Esporta «$1»', 'Exportar “$1”', '「$1」を書き出し'], 'تصدير «$1»') },
    { re: /^Exporter (\d+) photos sélectionnées$/, fmt: withArabic(['Export $1 selected photos'], 'تصدير الصور المحددة ($1)') },
    { re: /^Exporter les (\d+) photos sélectionnées \(Lot\)$/, fmt: withArabic(['Export $1 selected photos (batch)'], 'تصدير الصور المحددة دفعة واحدة ($1)') },
    { re: /^Exporter uniquement la photo active \(« (.+) »\)$/, fmt: withArabic(['Export active photo only (“$1”)'], 'تصدير الصورة النشطة فقط («$1»)') },
    { re: /^Arrière-plan \((.+)\)$/, fmt: withArabic(['Background ($1)'], 'الخلفية ($1)') },
    { re: /^Note minimale : (\d) ★$/, fmt: withArabic(['Minimum rating: $1 ★'], 'أدنى تقييم: $1 ★') },
    { re: /^([+-]1(?:\/3)?) diaph$/, fmt: withArabic(['$1 stop'], '$1 وقفة') },
    { re: /^Élév\. ([+-]?[\d.]+°) · Az ([\d.]+°)$/, fmt: withArabic(['Elevation $1 · Az $2'], 'الارتفاع $1 · السمت $2') },
    // Paramètres : bouton de mise à jour et titre des nouveautés, avec le numéro de version.
    {
        re: /^v(\d+\.\d+\.\d+) — Rechercher une mise à jour$/,
        fmt: withArabic(['v$1 — Check for updates'], 'v$1 — التحقق من التحديثات'),
    },
    {
        re: /^Nouveautés incluses dans cette version \(v(\d+\.\d+\.\d+)\) :$/,
        fmt: withArabic(['New in this version (v$1):'], 'الجديد في هذا الإصدار (v$1):'),
    },
    {
        re: /^Catalogue SQLite : (\d+) photos?$/,
        fmt: withArabic(['SQLite catalog: $1 photos'], 'فهرس SQLite: ‏$1 صورة'),
    },
    {
        re: /^Qualité JPEG : (\d+) %$/,
        fmt: withArabic(['JPEG quality: $1%'], 'جودة JPEG: ‏$1%'),
    },
    // Infobulles des curseurs, compteurs et barre du film (interface anglaise : plus de français).
    {
        re: /^Double-cliquer pour réinitialiser \((.+)\)$/,
        fmt: withArabic(['Double-click to reset ($1)'], 'انقر مرتين لإعادة الضبط ($1)'),
    },
    {
        re: /^HISTORIQUE NON-LINÉAIRE \((\d+)\)$/,
        fmt: withArabic(['NON-LINEAR HISTORY ($1)'], 'السجل غير الخطي ($1)'),
    },
    {
        re: /^INSTANTANÉS \((\d+)\)$/,
        fmt: withArabic(['SNAPSHOTS ($1)'], 'اللقطات ($1)'),
    },
    {
        re: /^(\d+) sur (\d+) — (.+)$/,
        fmt: withArabic(['$1 of $2 — $3'], '$1 من $2 — $3'),
    },
    {
        re: /^\((\d+) sélectionnée?s?\)$/,
        fmt: withArabic(['($1 selected)'], '(المحدد: $1)'),
    },
    {
        re: /^(\S+ s) à (f \/ [\d.]+), ISO (\d+), (.+)$/,
        fmt: withArabic(['$1 at $2, ISO $3, $4'], '$1 عند $2، ISO $3، $4'),
    },
    {
        re: /^CALQUES \((\d+)\)$/,
        fmt: withArabic(['LAYERS ($1)', 'CAPAS ($1)', 'EBENEN ($1)', 'LIVELLI ($1)', 'CAMADAS ($1)', 'レイヤー ($1)', '레이어 ($1)', '图层 ($1)', 'LAGEN ($1)', 'WARSTWY ($1)'], 'الطبقات ($1)'),
    },
    {
        re: /^HISTORIQUE ATELIER \((\d+)\)$/,
        fmt: withArabic(['STUDIO HISTORY ($1)', 'HISTORIAL ESTUDIO ($1)', 'STUDIO-PROTOKOLL ($1)', 'CRONOLOGIA STUDIO ($1)', 'HISTÓRICO ESTÚDIO ($1)', 'スタジオ履歴 ($1)', '스튜디오 내역 ($1)', '工作室历史 ($1)', 'STUDIOGESCHIEDENIS ($1)', 'HISTORIA STUDIA ($1)'], 'سجل الاستوديو ($1)'),
    },
    {
        re: /^(\d+)\s+photos?$/i,
        fmt: withArabic(['$1 photos', '$1 fotos', '$1 Fotos', '$1 foto', '$1 fotos', '$1 枚の写真', '사진 $1장', '$1 张照片', '$1 foto’s', '$1 zdjęć'], '$1 صورة'),
    },
];

/**
 * Traduit une chaîne d'interface française source vers `lang`.
 * Conserve intactes les espaces de début et de fin.
 */
const GLYPH_PREFIX_RE = /^([^\p{L}\p{N}\s]{1,4}\s+)(\S[\s\S]*)$/u;

export function translateUiText(rawStr, lang = activeLanguage) {
    if (!rawStr || typeof rawStr !== 'string') return rawStr;
    if (lang === 'fr') return rawStr;
    const idx = LANG_INDEX[lang] ?? LANG_INDEX[DEFAULT_FALLBACK_LANGUAGE];

    const leadMatch = rawStr.match(/^\s*/);
    const trailMatch = rawStr.match(/\s*$/);
    const lead = leadMatch ? leadMatch[0] : '';
    const trail = trailMatch ? trailMatch[0] : '';
    const core = rawStr.trim();
    if (!core || /^[\d\s.,:%°×+\-−/·•|★☆⚑⚐✕❖◐▦▢👁↑↓↶↷]+$/.test(core)) {
        return rawStr;
    }

    const flat = core.replace(/\s+/g, ' ');
    const exact = EXACT_MAP.get(flat);
    if (exact) {
        return `${lead}${exact[idx] ?? exact[0]}${trail}`;
    }
    // Libellé précédé d'un pictogramme (« ◐ Recadrer », « 💧 Pipette (W) ») : on traduit le libellé
    // et on garde le pictogramme, que l'interface remplace ensuite par une icône SVG.
    const glyphMatch = GLYPH_PREFIX_RE.exec(flat);
    if (glyphMatch) {
        const exactRest = EXACT_MAP.get(glyphMatch[2]);
        if (exactRest) return `${lead}${glyphMatch[1]}${exactRest[idx] ?? exactRest[0]}${trail}`;
    }

    if (flat.endsWith('…') && EXACT_MAP.has(flat.slice(0, -1))) {
        return lead + translateUiText(flat.slice(0, -1), lang) + '…' + trail;
    }
    const adjustment = /^(Exposition|Temp\. BB|Clarté|Vibrance) (\([+-]?[\d.]+(?: EV| K)?\))$/.exec(flat);
    if (adjustment) {
        return lead + translateUiText(adjustment[1], lang) + ' ' + adjustment[2] + trail;
    }
    for (const pat of DYNAMIC_PATTERNS) {
        if (pat.re.test(flat)) {
            return `${lead}${flat.replace(pat.re, pat.fmt[idx] ?? pat.fmt[0])}${trail}`;
        }
    }

    return rawStr;
}

const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'CODE', 'PRE', 'SVG', 'PATH', 'TEXTAREA']);

let menuLanguage;
function syncMacMenu(lang) {
    if (typeof window === 'undefined' || !window.__TAURI_INTERNALS__
        || !window.navigator.platform.startsWith('Mac') || menuLanguage === lang) return;
    menuLanguage = lang;
    import('@tauri-apps/api/event')
        .then(({ emit }) => {
            if (menuLanguage === lang) return emit('frame-menu-language', lang);
        })
        .catch(() => {
            if (menuLanguage === lang) menuLanguage = undefined;
        });
}

/**
 * Parcourt récursivement un sous-arbre DOM (`root`) et traduit de façon réversible :
 * - tous les nœuds `Text` (en mémorisant la source originale dans `node.__kaonaOrigText`),
 * - les attributs `title`, `placeholder` et `aria-label` (en mémorisant `data-i18n-orig-*`).
 * Permet de changer de langue à chaud (y compris revenir au Français `fr`) instantanément sans rechargement.
 */
export function localizeDomTree(root, lang = activeLanguage) {
    if (!root) return;
    if (lang === activeLanguage) syncMacMenu(lang);

    const translateElementAttrs = (el) => {
        if (!el || el.nodeType !== 1 || el.hasAttribute?.('data-no-i18n')) return;
        for (const attr of ['title', 'placeholder', 'aria-label']) {
            const curVal = el.getAttribute(attr);
            if (!curVal) continue;
            const origAttrName = `data-i18n-orig-${attr}`;
            const lastAttrName = `data-i18n-last-${attr}`;
            let origVal = el.getAttribute(origAttrName);
            const lastTranslated = el.getAttribute(lastAttrName);
            if (!origVal || (lastTranslated && curVal !== lastTranslated)) {
                origVal = curVal;
                el.setAttribute(origAttrName, origVal);
            }
            const nextVal = lang === 'fr' ? origVal : translateUiText(origVal, lang);
            if (nextVal !== curVal) {
                el.setAttribute(attr, nextVal);
            }
            el.setAttribute(lastAttrName, nextVal);
        }
    };

    const walk = (node) => {
        if (!node) return;
        if (node.nodeType === 1) {
            if (SKIP_TAGS.has(node.tagName) || node.hasAttribute?.('data-no-i18n')) return;
            translateElementAttrs(node);
            const children = node.childNodes;
            for (let i = 0; i < children.length; i++) {
                walk(children[i]);
            }
        } else if (node.nodeType === 3) {
            const curText = node.nodeValue;
            if (!curText || !curText.trim()) return;
            if (node.__kaonaOrigText == null || (node.__kaonaLastText != null && curText !== node.__kaonaLastText)) {
                node.__kaonaOrigText = curText;
            }
            const nextText = lang === 'fr' ? node.__kaonaOrigText : translateUiText(node.__kaonaOrigText, lang);
            if (nextText !== curText) {
                node.nodeValue = nextText;
            }
            node.__kaonaLastText = nextText;
        }
    };

    walk(root);
}

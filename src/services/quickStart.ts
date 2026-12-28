import {tr} from './vocabulary';
import type { ReviewLogEntry } from './reviewLog';
import { Modes } from '../constants';
import { StoredCard } from '../store/reducers/cards';
import { findLanguage } from '../data/languages';

// Imported only by extension pages, never by a content script.
const STATE_KEY = 'vaulto_quick_start_v2';
const INSTALL_KEY = 'vaulto_trial_installation_v1';
const REQUEST_KEY = 'vaulto_trial_request_v1';

export type QuickStep = 'compose' | 'result' | 'review' | 'done';

export interface QuickState {
    step: QuickStep;
    pendingReview?: ReviewLogEntry;
    text: string;
    /** The sentence the text was selected from, and the page's declared language. */
    sentence: string;
    pageLanguage: string;
    /** The page the selection was made on; kept on the card as its source. */
    sourceUrl: string;
    sourceTitle: string;
    /** Explicit language of the text, or null while auto-detect is on. */
    source: string | null;
    /** What the server resolved the text's language to, when it built the draft. */
    detected: string | null;
    draft: StoredCard | null;
    saved: boolean;
    includeImage: boolean;
    imageNotice: string;
}

const STEPS: QuickStep[] = ['compose', 'result', 'review', 'done'];

export const emptyQuickState = (): QuickState => ({
    step: 'compose', text: '', sentence: '', pageLanguage: '', sourceUrl: '', sourceTitle: '',
    source: null, detected: null, draft: null, saved: false,
    includeImage: true, imageNotice: '',
});

const isDraft = (value: unknown): value is StoredCard =>
    Boolean(value) && typeof (value as StoredCard).id === 'string'
    && typeof (value as StoredCard).text === 'string';

export function loadQuickState(): QuickState {
    const base = emptyQuickState();
    try {
        const value = JSON.parse(localStorage.getItem(STATE_KEY) || 'null');
        if (!value || !STEPS.includes(value.step)) return base;
        const draft = isDraft(value.draft)
            ? { ...value.draft, createdAt: new Date(value.draft.createdAt) }
            : null;
        return {
            step: value.step !== 'compose' && !draft ? 'compose' : value.step,
            text: typeof value.text === 'string' ? value.text : '',
            sentence: typeof value.sentence === 'string' ? value.sentence : '',
            pageLanguage: typeof value.pageLanguage === 'string' ? value.pageLanguage : '',
            sourceUrl: typeof value.sourceUrl === 'string' ? value.sourceUrl : '',
            sourceTitle: typeof value.sourceTitle === 'string' ? value.sourceTitle : '',
            source: typeof value.source === 'string' ? value.source : null,
            detected: typeof value.detected === 'string' ? value.detected : null,
            draft,
            saved: Boolean(value.saved && draft),
            pendingReview: value.step === 'review' && draft && value.pendingReview?.cardId === draft.id
                && typeof value.pendingReview.id === 'string'
                && ['again', 'hard', 'good', 'easy'].includes(value.pendingReview.grade)
                && Number.isFinite(Date.parse(value.pendingReview.reviewedAt)) ? value.pendingReview : undefined,
            includeImage: value.includeImage !== false,
            imageNotice: typeof value.imageNotice === 'string' ? value.imageNotice : '',
        };
    } catch {
        return base;
    }
}

export function saveQuickState(state: QuickState): void {
    // Synchronous so closing the panel right after a response cannot lose the draft.
    localStorage.setItem(STATE_KEY, JSON.stringify(state));
}

export function installationId(): string {
    let id = localStorage.getItem(INSTALL_KEY);
    if (!id) {
        id = crypto.randomUUID();
        localStorage.setItem(INSTALL_KEY, id);
    }
    return id;
}

export interface TrialStatus { available: boolean; remaining: number; limit: number; imagesAvailable?: boolean; }

export class TrialError extends Error {
    /** `detail` names the server and what it answered, for the error strip and the console. */
    constructor(public code: string, public detail: string, public retryAfter = 0,
                public remaining: number | null = null, public allowanceRefunded = false,
                /** For `same_language`: the language the server found the text to be in. */
                public sourceLanguage: string | null = null) {
        super(`${code}: ${detail}`);
        // The ES5 build drops the subclass prototype when extending Error; without this
        // `instanceof TrialError` is always false.
        Object.setPrototypeOf(this, TrialError.prototype);
        this.name = 'TrialError';
    }
}

// Two model passes plus a dictionary lookup; the server gives up at 75s.
const REQUEST_TIMEOUT_MS = 90000;
const STATUS_TIMEOUT_MS = 10000;

const hostOf = (baseUrl: string): string => {
    try { return new URL(baseUrl).host; } catch { return baseUrl || '(empty URL)'; }
};

// Every failure surfaces at once, with the server and the reason, and is logged: a trial that
// silently does nothing is worse than one that fails in the open.
async function trialFetch(baseUrl: string, path: string, init: RequestInit = {}, timeoutMs = REQUEST_TIMEOUT_MS): Promise<any> {
    const host = hostOf(baseUrl);
    const url = `${baseUrl.replace(/\/$/, '')}/trial/${path}`;
    const controller = new AbortController();
    const abort = () => controller.abort();
    if (init.signal?.aborted) abort();
    else init.signal?.addEventListener('abort', abort, { once: true });
    const timeout = setTimeout(abort, timeoutMs);
    console.info(`[Vaulto trial] ${init.method || 'GET'} ${url}`);
    let response: Response;
    let raw: string;
    try {
        response = await fetch(url, { ...init, credentials: 'omit', cache: 'no-store', signal: controller.signal });
        raw = await response.text();
    } catch (error) {
        const aborted = error instanceof DOMException && error.name === 'AbortError';
        const reason = aborted
            ? `request cancelled or no answer within ${timeoutMs / 1000}s`
            : (error instanceof Error ? error.message : String(error));
        console.warn(`[Vaulto trial] ${url} failed: ${reason}`);
        throw new TrialError('network', `${host}: ${reason}`);
    } finally {
        clearTimeout(timeout);
        init.signal?.removeEventListener('abort', abort);
    }
    let data: any = null;
    try { data = raw ? JSON.parse(raw) : null; } catch { /* not JSON: reported below */ }
    if (!response.ok || !data || typeof data !== 'object') {
        const code = data?.detail?.code || (response.status === 429 ? 'trial_busy' : 'http_error');
        const detail = `${host} answered ${response.status}${data?.detail?.code ? ` ${data.detail.code}` : ''}`;
        console.warn(`[Vaulto trial] ${url}: ${detail}`);
        const retryAfter = Number(response.headers?.get('Retry-After') || 0);
        const remaining = Number.isInteger(data?.detail?.remaining) && data.detail.remaining >= 0
            ? data.detail.remaining : null;
        throw new TrialError(code, detail,
            Number.isFinite(retryAfter) ? Math.min(86400, Math.max(0, Math.ceil(retryAfter))) : 0,
            remaining, data?.detail?.allowance_refunded === true,
            typeof data?.detail?.source_language === 'string' ? data.detail.source_language : null);
    }
    return data;
}

export async function getTrialStatus(baseUrl: string): Promise<TrialStatus> {
    const data = await trialFetch(baseUrl, `status?installation_id=${encodeURIComponent(installationId())}`, {}, STATUS_TIMEOUT_MS);
    if (typeof data.available !== 'boolean' || !Number.isInteger(data.remaining) || !Number.isInteger(data.limit)) {
        throw new TrialError('bad_response', `${hostOf(baseUrl)} returned an unexpected status payload`);
    }
    return { available: data.available, remaining: data.remaining, limit: data.limit,
        imagesAvailable: data.available && data.images_available === true };
}

export interface TrialResult {
    mediaRequest?: string;
    card: StoredCard;
    sourceLanguage: string;
    remaining: number;
    imageNotice: string;
}

const isText = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '';

export interface TrialRequest {
    text: string;
    /** Explicit language of the text, or null to let the server detect it. */
    source: string | null;
    target: string;
    sentence?: string;
    pageLanguage?: string;
    /** Set only after status advertises image support; older servers forbid extra fields. */
    includeImage?: boolean;
    deferMedia?: boolean;
}

const LANGUAGE_CODE = /^[a-z]{2,3}(-[A-Za-z]{2,8})?$/;

export async function createTrialCard(baseUrl: string, request: TrialRequest, signal?: AbortSignal): Promise<TrialResult> {
    const input = buildTrialInput(request, installationId());
    const fingerprint = JSON.stringify({ baseUrl, ...input });
    let pending: { fingerprint: string; id: string } | null = null;
    try { pending = JSON.parse(localStorage.getItem(REQUEST_KEY) || 'null'); } catch { /* new request */ }
    if (pending?.fingerprint !== fingerprint) {
        pending = { fingerprint, id: crypto.randomUUID() };
        localStorage.setItem(REQUEST_KEY, JSON.stringify(pending));
    }
    try {
        return await requestTrialCard(baseUrl, request, input, pending!.id, signal);
    } catch (error) {
        // A timeout may have completed on the server. Keep the id until a definite
        // failure comes back, so Retry never spends a second credit on a lost response.
        if (error instanceof TrialError && ['generation_failed', 'request_conflict', 'same_language', 'not_vocabulary'].includes(error.code)) {
            // A late failure in one panel must not erase a newer panel's retry token.
            if (localStorage.getItem(REQUEST_KEY) === JSON.stringify(pending)) localStorage.removeItem(REQUEST_KEY);
        }
        throw error;
    }
}

const baseLanguage = (code: string | null | undefined): string => (code || '').toLowerCase().split('-')[0];
const languageName = (code: string | null | undefined): string =>
    findLanguage(baseLanguage(code))?.englishName ?? findLanguage(code)?.englishName ?? (code || 'this language');

// A link or a file name is not vocabulary; a card for it only spends a free attempt.
const URL_TEXT = /^(?:[a-z][a-z0-9+.-]*:\/\/|www\.)\S+$/i;
const FILE_NAME_TEXT = /\S\.(?:pdf|docx?|xlsx?|pptx?|odt|rtf|txt|csv|json|zip|rar|7z|png|jpe?g|gif|webp|svg|mp[34]|wav|mov|html?)$/i;

export type InputProblem =
    | { kind: 'not_vocabulary' }
    /** `certain`: the learner or server identified the language; otherwise it is a guess. */
    | { kind: 'same_language'; language: string; certain: boolean };

/**
 * What is wrong with a request before it is sent. Translating English into English gave
 * cards like "down → down" that teach nothing, and still used a free card.
 */
export const findInputProblem = (text: string, source: string | null, guessed: string | null,
                                 target: string, confirmed?: string | null): InputProblem | null => {
    const clean = text.trim().replace(/\s+/g, ' ');
    if (!clean) return null;
    if (URL_TEXT.test(clean) || FILE_NAME_TEXT.test(clean)) return { kind: 'not_vocabulary' };
    const language = source || confirmed || guessed;
    if (language && baseLanguage(language) === baseLanguage(target)) {
        return { kind: 'same_language', language, certain: Boolean(source || confirmed) };
    }
    return null;
};

export const inputProblemMessage = (problem: InputProblem, target: string): string => {
    if (tr('en','ru')==='ru') return problem.kind==='not_vocabulary' ?
        'Похоже на ссылку или имя файла. Выделите слово или фразу.' :
        problem.certain ? 'Языки совпадают. Выберите другой язык перевода.' : 'Возможно, язык страницы совпадает с языком перевода.';
    if (problem.kind === 'not_vocabulary') {
        return 'This looks like a link or a file name, not a word to learn. Select a word or phrase instead.';
    }
    const name = languageName(problem.language);
    return problem.certain
        ? `Your text is in ${name}, and you translate into ${languageName(target)} too. Choose your own language on the right of the bar above.`
        : `This page looks ${name}, and you translate into ${languageName(target)}. If ${name} is not your own language, choose yours on the right of the bar above.`;
};

export const trialErrorMessage = (error: unknown, target?: string): string => {
    if (tr('en','ru')==='ru') {
        const messages: Record<string,string>={
            trial_exhausted:'Лимит исчерпан. В настройках можно добавить свой ключ OpenAI.',
            trial_busy:'Сервис занят. Попробуйте через минуту.',
            trial_rate_limited:'Слишком много запросов. Повторите чуть позже.',
            trial_daily_limit:'Дневной лимит исчерпан. Попробуйте завтра.',
            request_pending:'Карточка ещё готовится. Нажмите «Создать» чуть позже.',
            same_language:'Выберите другой язык перевода. Лимит не потрачен.',
            not_vocabulary:'Выберите слово или фразу. Лимит не потрачен.',
            network:'Проверьте соединение и повторите попытку. Текст сохранён.',
            trial_unavailable:'Бесплатная генерация временно недоступна.'
        };
        const fallback='Не удалось создать карточку. Текст сохранён. Попробуйте ещё раз.';
        return error instanceof TrialError ? messages[error.code] || fallback : fallback;
    }
    if (!(error instanceof TrialError)) {
        return `Card creation failed before any request was sent: ${error instanceof Error ? error.message : String(error)}`;
    }
    switch (error.code) {
        case 'trial_exhausted':
            return 'Your free cards are used up. Add your own OpenAI key in Settings to keep creating.';
        case 'trial_busy':
            return 'A few free cards are being created right now. Please try again shortly; your allowance has not been used.';
        case 'trial_rate_limited':
            return 'Please wait a moment before creating another free card. Your allowance has not been used.';
        case 'trial_daily_limit':
            return 'The daily free allowance is used up. Come back tomorrow, or add your own OpenAI key in Settings.';
        case 'request_pending':
            return 'Your card is still being built. Press Create again in a moment to pick it up.';
        case 'generation_failed':
            return error.allowanceRefunded
                ? 'Could not create this card. Your free allowance was not used. Your text is kept; please try again.'
                : 'Could not create this card. Your text is kept; please try again.';
        case 'trial_unavailable':
            return `Free card creation is switched off on the server (${error.detail}).`;
        case 'same_language': {
            const name = languageName(error.sourceLanguage || target);
            return `“${name} → ${languageName(target || error.sourceLanguage)}” would only repeat your text. `
                + 'Choose the language you want the translation in, on the right of the bar above. '
                + 'This try did not use a free card.';
        }
        case 'not_vocabulary':
            return 'This looks like a link or a file name, not a word to learn. Select a word or phrase instead. '
                + 'This try did not use a free card.';
        default:
            return `Could not get a card from Vaulto (${error.detail}). Your text is kept.`;
    }
};

/** Voice for one example sentence; counted under the trial's own speech quota, not cards. */
export async function createTrialAudio(baseUrl: string, text: string, sourceLanguage?: string | null): Promise<string> {
    const completeText = text.trim();
    if (!completeText || completeText.length > 600) throw new Error('Example audio needs 1–600 characters.');
    const data = await trialFetch(baseUrl, 'audio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ installation_id: installationId(), text: completeText, ...(sourceLanguage ? { source_language: sourceLanguage } : {}) }),
    });
    if (!isText(data.audio) || !data.audio.startsWith('data:audio')) {
        throw new TrialError('bad_response', `${hostOf(baseUrl)} returned no audio`);
    }
    return data.audio;
}


function buildTrialInput(request: TrialRequest, installation: string) {
    const sentence = (request.sentence || '').trim().slice(0, 600);
    const pageLanguage = (request.pageLanguage || '').trim();
    const input = {
        text: request.text.trim(),
        target_language: request.target,
        installation_id: installation,
        ...(request.source ? { source_language: request.source } : {}),
        ...(sentence && sentence !== request.text.trim() ? { context: sentence } : {}),
        ...(LANGUAGE_CODE.test(pageLanguage) ? { page_language: pageLanguage } : {}),
        ...(request.includeImage === true ? { include_image: true } : {}),
    };
    return input;
}

async function requestTrialCard(baseUrl: string, request: TrialRequest,
    input: ReturnType<typeof buildTrialInput>, requestId: string, signal?: AbortSignal): Promise<TrialResult> {
    const data = await trialFetch(baseUrl, request.deferMedia ? 'cards?media=defer' : 'cards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...input, request_id: requestId }),
        signal,
    }, request.includeImage ? 165000 : REQUEST_TIMEOUT_MS);
    const card = data.card || {};
    const examples: Array<[string, string]> = Array.isArray(card.examples)
        ? card.examples
            .filter((e: any) => e && isText(e.text) && isText(e.translation))
            .map((e: any) => [e.text, e.translation] as [string, string])
        : [];
    if (![card.translation, card.source_language].every(isText) || examples.length === 0
        || !Number.isInteger(data.remaining)) {
        console.warn('[Vaulto trial] incomplete card payload');
        throw new TrialError('bad_response', `${hostOf(baseUrl)} returned an incomplete card`);
    }
    const image = typeof card.image === 'string' && card.image.length <= 1200030
        && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(card.image) ? card.image : null;
    return {
        card: {
            id: crypto.randomUUID(),
            mode: Modes.LanguageLearning,
            text: input.text,
            front: input.text,
            translation: card.translation,
            transcription: isText(card.transcription) ? card.transcription : '',
            linguisticInfo: isText(card.grammar_note) ? card.grammar_note : '',
            wordAudio: isText(card.word_audio) && card.word_audio.startsWith('data:audio') ? card.word_audio : null,
            examples,
            examplesAudio: examples.map(() => null),
            image,
            createdAt: new Date(),
            exportStatus: 'not_exported',
        },
        mediaRequest: card.media_pending === true ? requestId : undefined,
        sourceLanguage: card.source_language,
        remaining: data.remaining,
        imageNotice: card.media_pending ? 'Save now. Media will be added when ready.' : [!isText(card.word_audio) ? 'Pronunciation audio is unavailable for this card.' : '', request.includeImage && !image
            ? (card.image_status === 'unavailable'
                ? 'Images are currently unavailable in free cards. Your text card is ready to save.'
                : 'The image could not be created. Your text card is ready to save; you can try images with your own key in Settings.')
            : ''].filter(Boolean).join(' '),
    };
}

export async function quickCapture(word: string, target: string, installation: string, id: string) {
    const request = {text:word, target, source:null, includeImage:false, deferMedia:true};
    return requestTrialCard('https://api-cards.vaultonote.com', request, buildTrialInput(request, installation), id);
}

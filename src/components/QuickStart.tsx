import {dictionaryHint,dictionaryCard} from '../services/localDictionary';
import {tr,existingWord} from '../services/vocabulary';
import {mediaEvent, waitForMedia} from '../services/deferredMedia';
import {changeQueue, readQueue, Word} from '../services/wordQueue';
import {completed, track} from '../services/productEvents';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { FaCheck, FaKey, FaMagic, FaImage, FaVolumeUp } from 'react-icons/fa';
import { confirmCardSaved } from '../store/middleware/cardsLocalStorage';
import { RootState } from '../store';
import { setTranslateToLanguage } from '../store/actions/settings';
import { useTabAware } from './TabAwareProvider';
import { findLanguage } from '../data/languages';
import { detectLanguageOffline } from '../services/languageDetection';
import {
    QuickState, TrialError, TrialStatus, createTrialAudio, createTrialCard, findInputProblem, getTrialStatus,
    inputProblemMessage, loadQuickState, saveQuickState, trialErrorMessage,
} from '../services/quickStart';
import { consumePendingSelection, subscribeToPendingSelection } from '../services/pendingSelection';
import {
    PageSelectionDetails, SELECTION_CHANGED, getActiveTabId, requestPageSelection,
} from '../services/pageContextBridge';
import { SrsGrade, applyReview, createInitialSrsState, getIntervalPreview } from '../services/srs';
import { appendReviewLog } from '../services/reviewLog';
import LanguagePairBar from './CreateCard/LanguagePairBar';
import CardFrontInput from './CreateCard/CardFrontInput';
import CardGenerationLoader from './CreateCard/CardGenerationLoader';
import StudyCard from './StoredCards/StudyCard';
import RatingButtons from './StoredCards/RatingButtons';
import Modal from './ui/Modal';
import Button from './ui/Button';

const MAX_TEXT = 240;

const readPageSelection = async (): Promise<PageSelectionDetails | null> =>
    requestPageSelection(await getActiveTabId());

/** The page-side facts that travel with a selection; empty when it was typed in. */
type SelectionOrigin = Pick<PageSelectionDetails, 'sentence' | 'pageLanguage' | 'sourceUrl' | 'sourceTitle'>;
const NO_ORIGIN: SelectionOrigin = { sentence: '', pageLanguage: '', sourceUrl: '', sourceTitle: '' };
const originOf = (details: Partial<PageSelectionDetails> | null | undefined): SelectionOrigin => ({
    sentence: details?.sentence || '',
    pageLanguage: details?.pageLanguage || '',
    sourceUrl: details?.sourceUrl || '',
    sourceTitle: details?.sourceTitle || '',
});

/**
 * The first-run composer: the same language bar, card front and study card as the full
 * screen, minus everything that needs an API key. A few cards are built by Vaulto's own
 * server, so the first useful card arrives before any settings are opened.
 *
 * The draft lives in localStorage from the moment the server answers, so closing the
 * panel or the result sheet never loses a card that a free attempt already paid for.
 */
const QuickStart: React.FC = () => {
    const tab = useTabAware();
    const dispatch = useDispatch();
    const syncApiUrl = useSelector((s: RootState) => s.settings.syncApiUrl);
    const target = useSelector((s: RootState) => s.settings.translateToLanguage);
    const deckId = useSelector((s: RootState) => s.settings.selectedBackendDeckId);
    const signedIn = useSelector((s: RootState) => Boolean(s.auth.accessToken));

    const [state, setState] = useState<QuickState>(loadQuickState);
    const stateRef = useRef(state);
    const [status, setStatus] = useState<TrialStatus | null>(null);
    const [statusAttempt, setStatusAttempt] = useState(0);
    const [busy, setBusy] = useState(false);
    const busyRef = useRef(false);
    const [elapsed, setElapsed] = useState(0);
    const cancelledRef = useRef(false);
    const requestRef = useRef<AbortController | null>(null);
    const [error, setError] = useState('');
    const [retrySeconds, setRetrySeconds] = useState(0);
    const nextButton = useRef<HTMLButtonElement>(null);
    const [saving, setSaving] = useState(false);
    const [saveError, setSaveError] = useState('');
    const [queueMessage, setQueueMessage] = useState('');
    const [editing, setEditing] = useState(false);
    // A generated draft is a preview: show what was created, including its image.
    // The first review still starts on the question side after Save.
    const [flipped, setFlipped] = useState(state.step === 'result');
    const shownAt = useRef(Date.now());

    const update = (patch: Partial<QuickState>) => {
        const next = { ...stateRef.current, ...patch };
        if (next.step !== 'review') next.pendingReview = undefined;
        stateRef.current = next;
        setState(next);
        try { saveQuickState(next); } catch { /* the in-memory copy still carries the draft */ }
    };

    // The status check doubles as a connectivity check: if the server cannot be reached or
    // has the trial switched off, that is said up front, not after the first Create.
    useEffect(() => {
        let active = true;
        setStatus(null);
        setError('');
        getTrialStatus(syncApiUrl)
            .then((value) => {
                if (!active) return;
                setStatus(value);
                if (!value.available) {
                    setError(`Free card creation is switched off on ${new URL(syncApiUrl).host}. You can add your own OpenAI key in Settings.`);
                }
            })
            .catch((e) => {
                if (!active) return;
                setStatus({ available: false, remaining: 0, limit: 0 });
                setError(trialErrorMessage(e));
            });
        return () => { active = false; };
    }, [syncApiUrl, statusAttempt]);

    useEffect(() => () => {
        cancelledRef.current = true;
        requestRef.current?.abort();
    }, []);

    // Every new selection on the page replaces the word in the composer, as on the full
    // screen. Only a generation in progress ignores it. An unsaved draft is kept behind
    // the "Unsaved card" strip; a saved one has nothing left to lose.
    useEffect(() => {
        const accept = (raw: string, origin: SelectionOrigin) => {
            const text = raw.trim().slice(0, MAX_TEXT);
            const current = stateRef.current;
            if (busyRef.current || !text) return;
            // The same word in a different sentence is a different card, so re-selecting
            // "bank" from a riverbank paragraph has to get through. A repeat that carries
            // no sentence of its own — the context menu handing over bare text — must not,
            // or it would wipe the sentence the page already gave us.
            const hasOrigin = Boolean(origin.sentence || origin.pageLanguage || origin.sourceUrl);
            const sameOrigin = origin.sentence === current.sentence && origin.pageLanguage === current.pageLanguage
                && origin.sourceUrl === current.sourceUrl && origin.sourceTitle === current.sourceTitle;
            if (text === current.text && (!hasOrigin || sameOrigin)) return;
            const patch = { text, ...origin, detected: null, step: 'compose' as const };
            if (current.step === 'compose' || current.step === 'result') {
                update(patch);
            } else {
                update({ ...patch, draft: null, saved: false });
            }
            setEditing(false);
            setError('');
        };
        // The context menu and the shortcut hand over the text only; the page still has
        // the selection, so ask it for the sentence and language while they match.
        const takePending = async () => {
            const selection = await consumePendingSelection();
            if (!selection) return;
            const details = await readPageSelection();
            const matches = details?.text?.trim() === selection.trim();
            const origin = matches ? originOf(details) : NO_ORIGIN;
            if (busyRef.current || stateRef.current.step === 'result' || stateRef.current.step === 'review') {
                if (selection.trim() !== stateRef.current.text) void changeQueue({text:selection, ...origin});
            } else accept(selection, origin);
        };
        const choose = (e: Event) => {
            const word = (e as CustomEvent<Word>).detail;
            if (!busyRef.current) { update({...word, detected:null, step:'compose'}); setError(''); }
        };
        const media = (e:Event) => {
            const next = (e as CustomEvent<QuickState>).detail;
            if (stateRef.current.draft?.id === next.draft?.id) update({draft:next.draft, imageNotice:next.imageNotice});
        };
        window.addEventListener('vaulto-choose-word', choose);
        window.addEventListener(mediaEvent, media);
        void takePending();
        const unsubscribe = subscribeToPendingSelection(() => { void takePending(); });
        const listener = (message: any) => {
            if (message?.action === SELECTION_CHANGED && !['review','result'].includes(stateRef.current.step)) accept(message.text || '', originOf(message));
        };
        chrome.runtime.onMessage.addListener(listener);
        return () => { window.removeEventListener(mediaEvent, media); window.removeEventListener('vaulto-choose-word', choose); unsubscribe(); chrome.runtime.onMessage.removeListener(listener); };
    }, []);

    useEffect(() => {
        if (!busy) return;
        const started = Date.now();
        setElapsed(0);
        const timer = setInterval(() => setElapsed(Date.now() - started), 1000);
        return () => clearInterval(timer);
    }, [busy]);

    const waitingToRetry = retrySeconds > 0;
    useEffect(() => {
        if (!waitingToRetry) return;
        const timer = setInterval(() => setRetrySeconds((seconds) => Math.max(0, seconds - 1)), 1000);
        return () => clearInterval(timer);
    }, [waitingToRetry]);

    const detected = state.source ? null : (state.detected || detectLanguageOffline(state.text, state.pageLanguage));
    const exhausted = Boolean(status?.available && status.remaining === 0);
    // A certain problem blocks Create; a guess from the page language only warns, because
    // a Spanish word can be selected on an English page.
    const inputProblem = findInputProblem(state.text, state.source, detected || state.pageLanguage || null, target, state.detected);
    const blockingProblem = inputProblem && (inputProblem.kind === 'not_vocabulary' || inputProblem.certain);
    const duplicate = existingWord(tab.storedCards,state.text,target);
    const [ownTranslation,setOwnTranslation]=useState('');
    useEffect(()=>setOwnTranslation(''),[state.text,target]);
    const [hint,setHint]=useState('');
    useEffect(()=>{
        let active=true;
        setHint('');
        const timer=setTimeout(()=>{
            if (!duplicate && state.text.trim()) void dictionaryHint(state.text,target,state.source || state.pageLanguage || state.detected || detected).then(v=>{if(active)setHint(v)});
        },100);
        return ()=>{active=false;clearTimeout(timer)};
    },[state.text,target,duplicate,state.source,state.pageLanguage,detected]);
    const [allowAnother,setAllowAnother] = useState(false);
    useEffect(()=>setAllowAnother(false),[state.text,target]);
    useEffect(()=>{
        const quota = (changes:Record<string, chrome.storage.StorageChange>,area:string) => {
            if (area==='local' && changes.inlineQuota?.newValue)
                setStatus(prev=>prev ? {...prev,remaining:changes.inlineQuota.newValue.remaining} : prev);
        };
        chrome.storage.onChanged.addListener(quota);
        return ()=>chrome.storage.onChanged.removeListener(quota);
    },[]);
    const canCreate = (!duplicate || allowAnother) && !busy && !waitingToRetry && state.text.trim() !== '' && status?.available === true && !exhausted
        && !blockingProblem;

    const generate = async () => {
        if (busyRef.current || waitingToRetry || !stateRef.current.text.trim() || status?.available !== true || exhausted
            || blockingProblem || (duplicate && !allowAnother)) return;
        busyRef.current = true;
        cancelledRef.current = false;
        const controller = new AbortController();
        requestRef.current = controller;
        setQueueMessage('');
        setBusy(true);
        setError('');
        tab.setIsGeneratingCard(true);
        const started = Date.now();
        track('generation_started');
        try {
            const current = stateRef.current;
            const result = await createTrialCard(syncApiUrl, {
                text: current.text, source: current.source, target, deferMedia:true,
                sentence: current.sentence, pageLanguage: current.pageLanguage,
                includeImage: status.imagesAvailable === true && current.includeImage,
            }, controller.signal);
            if (cancelledRef.current) return;
            // The card remembers where the word was met: the sentence that fixed its
            // meaning and the page to go back to. Both are '' for a word typed by hand.
            const draft = {
                ...result.card,
                sentence: current.sentence || null,
                sourceUrl: current.sourceUrl || null,
                sourceTitle: current.sourceTitle || null,
            };
            update({ draft, detected: result.sourceLanguage, saved: false, imageNotice: result.imageNotice,
                step: 'result' });
            completed(started);
            if (result.remaining === 0) track('trial_exhausted');
            if (result.mediaRequest) {
                try {
                    waitForMedia({id:draft.id, request:result.mediaRequest, word:draft.text, base:syncApiUrl,
                        created:Date.now(), image:!!status.imagesAvailable && current.includeImage});
                } catch { update({imageNotice:'Media unavailable. Your text is ready.'}); }
            }
            setEditing(false);
            setFlipped(true);
            setStatus((prev) => ({ ...prev, available: true, remaining: result.remaining, limit: prev?.limit || result.remaining }));
        } catch (e) {
            if (cancelledRef.current) { track('generation_cancelled'); return; }
            track(e instanceof TrialError && ['same_language','not_vocabulary'].includes(e.code) ? 'generation_rejected' : 'generation_failed');
            setError(trialErrorMessage(e, target));
            if (e instanceof TrialError && e.code === 'same_language' && e.sourceLanguage) {
                // Show the language the server found, so the bar explains the message.
                update({ source: null, detected: e.sourceLanguage });
            }
            if (e instanceof TrialError && e.retryAfter > 0) setRetrySeconds(e.retryAfter);
            if (e instanceof TrialError && e.remaining !== null) {
                const remaining = e.remaining;
                setStatus((prev) => prev ? { ...prev, remaining } : prev);
            } else if (e instanceof TrialError && e.code === 'generation_failed') {
                // Older servers do not include the updated allowance in the error.
                // Refresh without clearing the user's text or the failure message.
                try {
                    const currentStatus = await getTrialStatus(syncApiUrl);
                    if (!cancelledRef.current) setStatus(currentStatus);
                } catch { /* Keep the creation error if the status check also fails. */ }
            }
            if (e instanceof Error && (e as { code?: string }).code === 'trial_exhausted') {
                setStatus((prev) => ({ ...prev, available: true, limit: prev?.limit || 0, remaining: 0 }));
            }
        } finally {
            requestRef.current = null;
            busyRef.current = false;
            setBusy(false);
            tab.setIsGeneratingCard(false);
        }
    };

    // Stops waiting, not the request: the server finishes and stores the result under the
    // same request id, so the next Create for this text picks it up without a new attempt.
    const cancel = () => {
        cancelledRef.current = true;
        // Abort the client wait before another request can begin. A late response must
        // never replace the next word's draft; the service keeps the retry request id.
        requestRef.current?.abort();
    };

    const useSelection = async () => {
        try {
            const response = await readPageSelection();
            if (!response?.text?.trim()) throw new Error();
            update({ text: response.text.trim().slice(0, MAX_TEXT), ...originOf(response), detected: null });
            setError('');
        } catch {
            setError(tr('Select a word on the page first, then press Alt+C or right-click → Create card.','Сначала выделите слово на странице и нажмите Alt+C.'));
        }
    };

    const save = async (nextWord = false) => {
        const draft = stateRef.current.draft;
        if (!draft || busyRef.current || !draft.text.trim() || !draft.translation?.trim()) return;
        busyRef.current = true;
        if (!allowAnother && existingWord(tab.storedCards.filter(c=>c.id!==draft.id),draft.text,target)) {
            busyRef.current=false;
            setSaveError(tr('Already saved. Check Cards.','Уже сохранено. Проверьте «Карточки».'));
            return;
        }
        setSaving(true);
        setSaveError('');
        try {
            const card = { ...draft, vocabularyTarget:target, deckId: deckId || undefined };
            tab.saveCardToStorage(card);
            await confirmCardSaved(card);
            const current = stateRef.current;
            const sameWord = (item: Word) => item.text === current.text.trim() && item.sentence === current.sentence;
            const words = await readQueue().catch(() => [] as Word[]);
            const match = words.find(sameWord);
            if (match) await changeQueue(undefined, match).catch(() => {});
            if (nextWord) {
                const next = words.find(item => !sameWord(item));
                update({...(next || {...NO_ORIGIN,text:''}), detected:null, draft:null, saved:false, step:'compose', imageNotice:''});
                setQueueMessage(next ? tr('Saved · Next word ready','Сохранено · Следующее слово') : tr('Saved · Select another word','Сохранено · Выберите другое слово'));
            } else update({ draft: stateRef.current.draft ?? card, saved: true, step: 'review' });
            setEditing(false);
            setFlipped(false);
            shownAt.current = Date.now();
        } catch {
            setSaveError('Could not confirm the save. Your draft is here. Please try again.');
        } finally {
            busyRef.current = false;
            setSaving(false);
        }
    };

    useEffect(() => {
        if (state.step !== 'result' || editing) return;
        nextButton.current?.focus();
        const enter = (e: KeyboardEvent) => {
            if (e.key !== 'Enter' || e.repeat || e.isComposing || e.altKey || e.metaKey || e.ctrlKey) return;
            if ((e.target as HTMLElement)?.closest('textarea,input,[contenteditable=true],button:focus-visible')) return;
            e.preventDefault();
            void save(true);
        };
        window.addEventListener('keydown', enter);
        return () => window.removeEventListener('keydown', enter);
    }, [state.step, editing, deckId]);

    const intervalPreviews = useMemo(() => {
        const srs = state.draft?.srsState ?? createInitialSrsState();
        return {
            again: getIntervalPreview(srs, 'again'),
            hard: getIntervalPreview(srs, 'hard'),
            good: getIntervalPreview(srs, 'good'),
            easy: getIntervalPreview(srs, 'easy'),
        } as Record<SrsGrade, string>;
    }, [state.draft]);

    const rate = async (grade: SrsGrade) => {
        const draft = stateRef.current.draft;
        if (!draft || busyRef.current) return;
        busyRef.current = true;
        setSaving(true);
        setSaveError('');
        try {
            // A reload can interrupt either async write. Replay the same grade,
            // timestamp and log ID from the original draft, never a second interval.
            const review = stateRef.current.pendingReview ?? {
                id: crypto.randomUUID(), cardId: draft.id, grade,
                reviewedAt: new Date().toISOString(), responseTimeMs: Date.now() - shownAt.current,
            };
            update({ pendingReview: review });
            const srsState = applyReview(draft.srsState ?? createInitialSrsState(), review.grade, new Date(review.reviewedAt));
            const current = tab.storedCards.find(item => item.id === draft.id) ?? draft;
            const card = { ...current, srsState };
            if (current.srsState?.srs_last_review_at !== review.reviewedAt) tab.updateStoredCard(card);
            await confirmCardSaved(card);
            await appendReviewLog(review, review.id);
            track('review_completed');
            update({ draft: card, step: 'done', pendingReview: undefined });
        } catch {
            setSaveError('Could not save the review. Please try again.');
        } finally {
            busyRef.current = false;
            setSaving(false);
        }
    };

    const resumed = useRef(false);
    useEffect(() => {
        if (resumed.current || !state.pendingReview || state.step !== 'review' || busyRef.current) return;
        if (!tab.storedCards.some(card => card.id === state.pendingReview?.cardId)) return;
        resumed.current = true;
        void rate(state.pendingReview.grade);
    }, [state.pendingReview, state.step, tab.storedCards]);

    // Example speech is made when the speaker is pressed and kept with the draft; a card
    // already saved is updated in place so the voice survives into the library.
    const voiceExample = async (index: number) => {
        const draft = stateRef.current.draft;
        const text = draft?.examples?.[index]?.[0];
        if (!draft || !text) return;
        try {
            const audio = await createTrialAudio(syncApiUrl, text, state.detected || state.source || state.pageLanguage);
            const current = stateRef.current.draft;
            if (!current || current.id !== draft.id) return;
            const examplesAudio = (current.examples || []).map((_, i) => current.examplesAudio?.[i] ?? null);
            examplesAudio[index] = audio;
            const card = { ...current, examplesAudio };
            update({ draft: card });
            if (stateRef.current.saved) tab.updateStoredCard(card);
        } catch (e) {
            setError(trialErrorMessage(e));
        }
    };

    const startOver = () => {
        setError('');
        update({ step: 'compose', text: '', ...NO_ORIGIN, detected: null, draft: null, saved: false, imageNotice: '' });
    };

    const draft = state.draft;
    const remainingLine = status?.available
        ? tr(`${status.remaining} of ${status.limit} free cards left`,`Бесплатно: осталось ${status.remaining} из ${status.limit}`)
        : null;

    const saveFree = (value:string)=>{
        if(!state.text.trim() || !value.trim() || saving || duplicate || busy) return;
        const card=dictionaryCard(state.text.trim(),value.trim(),target);
        update({draft:{...card,...originOf(state)},step:'result',saved:false,imageNotice:''});
        void save();
    };

    if (state.step === 'done' && draft) {
        return (
            <div className="flex h-full flex-col bg-white">
                <div className="mx-auto flex w-full max-w-[340px] flex-1 flex-col items-center justify-center px-4 text-center">
                    <span className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-ok-subtle text-ok-strong">
                        <FaCheck size={22} />
                    </span>
                    <h2 className="m-0 text-lg font-bold text-gray-900">
                        {tr(`“${draft.text}” is in your cards`,`«${draft.text}» сохранено`)}
                    </h2>
                    <p className="m-0 mt-2 text-[13px] leading-snug text-gray-500">
                        {tr('Select the next word and press Alt+C.', 'Выделите следующее слово и нажмите Alt+C.')}
                    </p>
                </div>
                <div className="shrink-0 border-t border-line bg-white px-3 py-2.5">
                    <div className="mx-auto flex w-full max-w-[340px] flex-col gap-1.5">
                        {!signedIn && (
                            <Button fullWidth onClick={() => tab.setCurrentPage('auth')}>
                                {tr('Back up and study on your phone','Синхронизировать с телефоном')}
                            </Button>
                        )}
                        <Button variant="primary" fullWidth onClick={startOver}>
                            {tr('Create another card','Создать ещё')}
                        </Button>
                        <button
                            type="button"
                            onClick={() => tab.setCurrentPage('storedCards')}
                            className="rounded-control py-1 text-[12px] font-medium text-gray-500 hover:text-gray-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                        >
                            {tr('View all cards','Все карточки')}
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="flex h-full flex-col bg-white">
            {exhausted && (
                <div className="mx-3 mt-2 flex items-center gap-2 rounded-card border border-warn-border bg-warn-subtle px-3 py-2">
                    <FaKey size={12} className="shrink-0 text-warn-strong" />
                    <span className="min-w-0 flex-1 text-xs leading-snug text-warn-strong">
                        {tr('Your free cards are used up. Add your own OpenAI key to keep creating.','Лимит исчерпан. Добавьте свой ключ OpenAI в настройках.')}
                    </span>
                    <button
                        type="button"
                        onClick={() => tab.setCurrentPage('settings')}
                        className="shrink-0 rounded-control px-2 py-1 text-xs font-semibold text-warn-strong underline-offset-2 transition-colors hover:bg-warn-border/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    >
                        {tr('Settings','Настройки')}
                    </button>
                </div>
            )}
            {error && (
                <p role="alert" className="mx-3 mt-2 mb-0 rounded-card border border-danger-border bg-danger-subtle px-3 py-2 text-xs leading-snug text-danger-strong">
                    {error}
                </p>
            )}

            {status && !status.available && !busy && (
                <div className="mx-3 mt-2 flex gap-2">
                    <Button size="sm" onClick={() => setStatusAttempt((attempt) => attempt + 1)}>
                        {tr('Try connection again','Повторить подключение')}
                    </Button>
                    <Button size="sm" onClick={() => tab.setCurrentPage('settings')}>
                        {tr('Use your own key','Использовать свой ключ')}
                    </Button>
                </div>
            )}

            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden px-3 pb-2 pt-2">
                <div className="mx-auto flex min-h-0 w-full max-w-[340px] flex-1 flex-col gap-2">
                    {!busy && !state.text.trim() && !draft && tab.storedCards.length === 0 && (
                        <div className="shrink-0 py-1">
                            <h1 className="m-0 text-lg font-bold text-gray-900">{tr('Make your first vocabulary card','Первая карточка')}</h1>
                            <p className="m-0 mt-1 text-xs leading-relaxed text-gray-500">
                                {tr('Select a word on a page or enter one below. No account needed.', 'Выделите слово на странице или введите его ниже. Регистрация не нужна.')}
                            </p>
                            <button
                                type="button"
                                onClick={() => {
                                    const text = target === 'en' ? 'casa' : 'beautiful';
                                    update({ text, ...NO_ORIGIN, source: null, detected: target === 'en' ? 'es' : 'en' });
                                }}
                                className="mt-2 rounded-full border border-accent-border bg-accent-subtle px-3 py-1 text-xs font-medium text-accent hover:bg-accent-border/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                            >
                                {tr('Try','Например')} “{target === 'en' ? 'casa' : 'beautiful'}”
                            </button>
                        </div>
                    )}
                    <div className="shrink-0">
                    <LanguagePairBar
                        sourceCode={state.source}
                        detectedCode={detected}
                        isDetecting={false}
                        onSourceChange={(code) => { if (!busy) { update({ source: code, detected: null }); setError(''); } }}
                        targetCode={target}
                        onTargetChange={(code) => { if (busy) return; dispatch(setTranslateToLanguage(code)); setError(''); }}
                    />
                    {!busy && inputProblem?.kind === 'same_language' && (
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                            {tr('Translate into','Перевести на')}
                            {Array.from(new Set([...navigator.languages.map(lang => lang.split('-')[0]), 'en', 'es', 'fr']))
                                .filter(code => code !== target.split('-')[0] && findLanguage(code))
                                .slice(0, 3).map(code => (
                                    <button key={code} type="button"
                                        className="rounded-full border border-accent-border px-3 py-2 text-accent"
                                        onClick={() => { dispatch(setTranslateToLanguage(code)); setError(''); }}>
                                        {findLanguage(code)?.name}
                                    </button>
                                ))}
                        </div>
                    )}
                    {inputProblem && !busy && !error && (
                        <p role="status" className="m-0 mt-1.5 rounded-card border border-warn-border bg-warn-subtle px-3 py-2 text-xs leading-snug text-warn-strong">
                            {inputProblemMessage(inputProblem, target)}
                        </p>
                    )}
                    </div>

                    {busy ? (
                        <CardGenerationLoader
                            target={state.text}
                            title={status?.imagesAvailable && state.includeImage ? tr('Creating your card and image','Создаём карточку') : tr('Translating and writing examples','Переводим и подбираем примеры')}
                            subtitle={status?.imagesAvailable && state.includeImage ? tr('Images can take a little longer. You can cancel waiting.','Картинка появится позже.') : tr('Usually takes a few seconds','Обычно несколько секунд')}
                            completed={0}
                            total={0}
                            elapsed={`${Math.floor(elapsed / 1000)}s`}
                            onCancel={cancel}
                        />
                    ) : (
                        <CardFrontInput
                            compact
                            autoFocus
                            value={state.text}
                            onChange={(value) => {
                                if (status?.available) setError('');
                                update({
                                    text: value.slice(0, MAX_TEXT), detected: null,
                                    // Typing over a selection breaks its link to the page sentence.
                                    ...(value.trim() !== stateRef.current.text.trim() ? NO_ORIGIN : {}),
                                });
                            }}
                            onKeyDown={(e) => {
                                if(e.key==='Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                                    e.preventDefault();
                                    if(hint) saveFree(hint);
                                    else if(ownTranslation.trim()) saveFree(ownTranslation);
                                }
                            }}
                            hint={hint?tr('Enter to save free','Enter — сохранить бесплатно'):tr('Select a word or type it here','Выделите слово или введите его здесь')}
                            placeholder={tr('Word or phrase','Слово или фраза')}
                        />
                    )}

                    {!busy && (
                        <details className="shrink-0 rounded-card border border-line bg-surface-muted px-3 py-2 text-xs">
                            <summary className="cursor-pointer font-medium">{tr('AI options · image and audio','Настройки ИИ · картинка и озвучка')}</summary>
                            <div className="mt-2 flex flex-wrap items-center gap-3">
                                <label className="inline-flex items-center gap-1.5 text-gray-700">
                                    <input type="checkbox" checked={Boolean(status?.imagesAvailable && state.includeImage)}
                                        disabled={!status?.imagesAvailable}
                                        onChange={(event) => update({ includeImage: event.target.checked })} />
                                    <FaImage aria-hidden="true" size={11} />{tr('Image','Картинка')}
                                </label>
                                <span className="inline-flex items-center gap-1.5 text-gray-600"><FaVolumeUp aria-hidden="true" size={11} /> {tr('Word + example audio','Озвучка')}</span>
                            </div>
                            <p className="m-0 mt-1.5 text-[11px] leading-snug text-gray-500">
                                {!status ? tr('Checking image availability…','Проверяем доступность картинок…') : status.imagesAvailable
                                    ? (state.includeImage ? tr('An image will be requested for this card. Turn it off for a faster card.','Картинка загрузится в фоне.') : tr('Images are off for this card. Audio is available through the speaker buttons.','Без картинки. Озвучка доступна.'))
                                    : tr('Free cards currently have no images. Add your own key to use Image → Every card.','Картинки сейчас доступны только со своим ключом.')}
                            </p>
                            {status && !status.imagesAvailable && (
                                <button type="button" onClick={() => tab.setCurrentPage('settings')}
                                    className="mt-1 rounded-control py-1 text-[11px] font-semibold text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
                                    {tr('Set up images','Настроить картинки')}
                                </button>
                            )}
                        </details>
                    )}

                    {!busy && !state.text.trim() && (
                        <button
                            type="button"
                            onClick={() => void useSelection()}
                            className="inline-flex w-fit shrink-0 items-center gap-1.5 rounded-full bg-accent-subtle px-2.5 py-1 text-[11px] font-medium text-accent hover:bg-accent-border/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                        >
                            <FaMagic size={9} />
                            {tr('Use the selection on the page','Вставить выделенный текст')}
                        </button>
                    )}

                    {!busy && draft && !state.saved && state.step === 'compose' && (
                        <button
                            type="button"
                            onClick={() => { setFlipped(true); update({ step: 'result' }); }}
                            className="flex shrink-0 items-center justify-between rounded-card border border-accent-border bg-accent-subtle px-3 py-2 text-left text-xs text-accent hover:bg-accent-border/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                        >
                            <span className="min-w-0 truncate font-medium">{tr('Unsaved card','Черновик')}: «{draft.text}»</span>
                            <span className="shrink-0 font-semibold">{tr('Open','Открыть')}</span>
                        </button>
                    )}
                </div>
            </div>

            <div className="shrink-0 border-t border-line bg-white px-3 py-2.5">
                <div className="mx-auto flex w-full max-w-[340px] flex-col gap-1.5">
                    {hint && !busy && !duplicate && <p role="status" className="m-0 text-sm font-medium text-accent">
                        {tr('Offline dictionary','Словарь офлайн')} · {hint}
                        <button type="button" className="mt-1 block w-full rounded-control bg-accent px-2 py-2 text-sm font-semibold text-white" disabled={saving}
                            onClick={()=>saveFree(hint)}>{tr('Save free','Сохранить бесплатно')}</button>
                    </p>}
                    {!busy && !hint && !duplicate && state.text.trim() && <details key={target+state.text} className="text-xs text-accent">
                      <summary className="cursor-pointer py-1">{tr('Free translation','Бесплатный перевод')}</summary>
                      <a target="_blank" rel="noreferrer" href={'https://translate.google.com/?'+new URLSearchParams({sl:state.source||'auto',tl:target,text:state.text,op:'translate'})}>Google Translate ↗</a>
                      <div className="flex gap-2 py-1"><input className="min-w-0 flex-1 rounded border p-2 text-gray-900" dir="auto" maxLength={400}
                        placeholder={tr('Your translation','Свой перевод')} value={ownTranslation} onChange={e=>setOwnTranslation(e.target.value)} />
                      <button type="button" disabled={saving||!ownTranslation.trim()} onClick={()=>saveFree(ownTranslation)}>{tr('Save free','Сохранить бесплатно')}</button></div>
                    </details>}
                    {!busy && state.text.trim() && <button type="button"
                        className="text-xs font-medium text-accent py-1"
                        onClick={async () => {
                            const result = await changeQueue({text:state.text,...originOf(state)});
                            setQueueMessage(result==='Queued' ? tr('Queued','Добавлено в очередь') : result==='Already queued' ? tr('Already queued','Уже в очереди') : result);
                            if (result === 'Queued') update({...NO_ORIGIN,text:'',detected:null});
                        }}>{tr('+ Add to queue','+ В очередь')}</button>}
                    {queueMessage && <span role="status" className="text-center text-xs text-gray-500">{queueMessage}</span>}
                    {duplicate && !busy && <div role="status" className="rounded-card bg-accent-subtle p-3 text-sm">
                        <strong>{tr('Already saved','Уже сохранено')}</strong> · {duplicate.translation}
                        <label className="mt-2 block"><input type="checkbox" checked={allowAnother} onChange={e=>setAllowAnother(e.target.checked)} /> {tr('Create another meaning','Создать для другого значения')}</label>
                    </div>}
                    <Button variant={hint ? "secondary" : "primary"} size="lg" fullWidth disabled={!canCreate} onClick={() => void generate()}>
                        {busy ? tr('Creating…','Создаём…') : waitingToRetry
                            ? `Try again in ${retrySeconds >= 3600 ? `${Math.ceil(retrySeconds / 3600)}h` : retrySeconds >= 60 ? `${Math.ceil(retrySeconds / 60)}m` : `${retrySeconds}s`}`
                            : hint ? tr('Create with AI','Создать с ИИ') : tr('Create AI card','Создать ИИ-карточку')}
                    </Button>
                    <div className="flex items-center justify-between text-[11px] text-gray-500">
                        <span>{remainingLine ?? (status ? tr('Free cards unavailable','Карточки недоступны') : tr('Checking free cards…','Проверяем лимит…'))}</span>

                    </div>
                </div>
            </div>

            {draft && (state.step === 'result' || state.step === 'review') && (
                <Modal
                    open
                    onClose={() => {
                        if (busyRef.current) return;
                        setSaveError('');
                        // Closing keeps the draft; the composer shows a way back to it.
                        if (state.step === 'review') update({ step: 'done' });
                        else { setEditing(false); update({ step: 'compose' }); }
                    }}
                    title={state.step === 'review' ? tr('Try to recall it','Вспомните перевод') : tr('Your card','Ваша карточка')}
                    subtitle={state.step === 'review'
                        ? tr('Tap the card, then say how well you remembered','Откройте ответ и оцените себя')
                        : `${findLanguage(state.detected)?.name ?? 'Detected'} → ${findLanguage(target)?.name ?? target}`}
                    maxWidth={360}
                    footer={saving ? <p role="status">{tr('Saving…','Сохраняем…')}</p> : state.pendingReview ? (
                        <Button fullWidth onClick={() => void rate(state.pendingReview!.grade)}>Retry saving review</Button>
                    ) : state.step === 'review' ? (
                        <div className="flex min-h-[74px] flex-col justify-end">
                            {flipped ? (
                                <RatingButtons onRate={(grade) => void rate(grade)} intervalPreviews={intervalPreviews} />
                            ) : (
                                <Button variant="primary" fullWidth onClick={() => setFlipped(true)}>
                                    {tr('Show answer','Показать ответ')}
                                </Button>
                            )}
                        </div>
                    ) : (
                        <div className="flex flex-col gap-1.5">
                            <div className="flex gap-1.5">
                                <Button fullWidth onClick={() => setEditing((value) => !value)}>
                                    {editing ? tr('Done editing','Готово') : tr('Edit','Изменить')}
                                </Button>
                                <Button variant="primary" fullWidth onClick={() => void save()} disabled={!draft.text.trim() || !draft.translation?.trim()}>
                                    {tr('Save card','Сохранить')}
                                </Button>
                            </div>
                            <button
                                type="button"
                                ref={nextButton}
                                onClick={() => void save(true)}
                                disabled={!draft.translation?.trim() || !draft.text.trim()}
                                className="rounded-control bg-accent-subtle py-2 text-xs font-semibold text-accent"
                            >{tr('Save & next · Enter','Сохранить и дальше · Enter')}</button>
                            <button
                                type="button"
                                onClick={startOver}
                                className="rounded-control py-1 text-[12px] font-medium text-gray-500 hover:text-gray-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                            >
                                {tr('Discard and start over','Удалить черновик')}
                            </button>
                        </div>
                    )}
                >
                    {saveError && <p role="alert" className="mx-3 text-sm text-warn-strong">{saveError}</p>}
                    {state.step === 'result' && state.imageNotice && (
                        <p role="status" className="mx-3 mt-3 mb-0 rounded-card border border-warn-border bg-warn-subtle px-3 py-2 text-xs text-warn-strong">
                            {state.imageNotice==='Save now. Media will be added when ready.' ? tr(state.imageNotice,'Можно сохранять. Медиа добавятся автоматически.') : state.imageNotice}
                        </p>
                    )}
                    <StudyCard
                        card={draft}
                        resetKey={`${draft.id}-${state.step}`}
                        editable={!saving && state.step === 'result' && editing}
                        flipped={flipped}
                        onFlippedChange={setFlipped}
                        onWordChange={(value) => update({ draft: { ...draft, text: value, front: value } })}
                        onTranslationChange={(value) => update({ draft: { ...draft, translation: value } })}
                        onExamplesChange={(examples) => update({ draft: { ...draft, examples } })}
                        onRequestExampleAudio={voiceExample}
                    />
                </Modal>
            )}
        </div>
    );
};

export default QuickStart;

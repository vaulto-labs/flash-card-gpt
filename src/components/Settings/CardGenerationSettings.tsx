import {tr} from '../../services/vocabulary';
import React, { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { RootState } from '../../store';
import {
    setAIInstructions,
    setExampleTranscriptionsEnabled,
    setImageInstructions,
    setTranscriptionExtraLanguages,
    setTranscriptionLanguage,
    setTranscriptionMode,
} from '../../store/actions/settings';
import { findLanguage } from '../../data/languages';
import { TranscriptionMode } from '../../services/transcription';
import Button from '../ui/Button';
import Textarea from '../ui/Textarea';
import { SettingsRow } from '../ui/SettingsList';
import LanguagePicker from '../CreateCard/LanguagePicker';
import Switch from '../ui/Switch';

const STYLE_PRESETS: { label: string; instruction: string }[] = [
    {
        label: tr('Photorealistic','Фотография'),
        instruction: 'Use photorealistic style with natural lighting and realistic materials.',
    },
    {
        label: tr('Painting','Живопись'),
        instruction: 'Use painting style (oil painting), visible brush strokes and canvas texture.',
    },
];

const TRANSCRIPTION_MODES: Array<{
    value: TranscriptionMode;
    label: string;
    description: string;
}> = [
    {
        value: 'auto',
        label: tr('Automatic','Автоматически'),
        description: tr('For scripts other than Latin and Cyrillic','Кроме латиницы и кириллицы'),
    },
    {
        value: 'always',
        label: tr('Every language','Все языки'),
        description: tr('Also add it to Latin and Cyrillic cards','Включая латиницу и кириллицу'),
    },
    {
        value: 'off',
        label: tr('Off','Выключено'),
        description: tr('Do not generate a pronunciation guide or IPA','Без транскрипции и МФА'),
    },
];

// Presets replace each other rather than stacking, so clicking both does not leave the
// prompt asking for a photorealistic oil painting.
const STYLE_WORDS =
    /photoreal(?:istic)?|photo[-\s]?real|realistic|painting|painted|oil\s?painting|watercolor|brush|canvas|illustration|живопис|картина|маслом|акварел/gi;

const applyPreset = (existing: string, preset: string): string => {
    const stripped = (existing || '').replace(STYLE_WORDS, '').replace(/\s{2,}/g, ' ').trim();
    return stripped ? `${preset} ${stripped}` : preset;
};

const InstructionEditor: React.FC<{
    value: string;
    saved: string;
    onChange: (value: string) => void;
    onSave: () => void;
    placeholder: string;
    note: string;
    children?: React.ReactNode;
}> = ({ value, saved, onChange, onSave, placeholder, note, children }) => {
    const [justSaved, setJustSaved] = useState(false);
    const dirty = value !== saved;

    useEffect(() => {
        if (!justSaved) return undefined;
        const timer = setTimeout(() => setJustSaved(false), 2000);
        return () => clearTimeout(timer);
    }, [justSaved]);

    return (
        <div className="flex flex-col gap-2">
            <p className="m-0 text-xs leading-snug text-gray-500">{note}</p>
            {children}
            <Textarea
                value={value}
                onChange={(e) => onChange(e.target.value)}
                minRows={3}
                placeholder={placeholder}
            />
            <div className="flex items-center gap-2">
                <Button
                    variant="primary"
                    size="sm"
                    disabled={!dirty}
                    onClick={() => {
                        onSave();
                        setJustSaved(true);
                    }}
                >
                    {tr('Save','Сохранить')}
                </Button>
                {justSaved && <span className="text-xs font-medium text-ok-strong">{tr('Saved','Сохранено')}</span>}
            </div>
        </div>
    );
};

// Whether images and audio are generated at all lives on the chips, where the current
// mode is visible. Only the wording and styling — which never change per card — are here.
const CardGenerationRows: React.FC = () => {
    const dispatch = useDispatch();
    const aiInstructions = useSelector((state: RootState) => state.settings.aiInstructions) || '';
    const imageInstructions =
        useSelector((state: RootState) => state.settings.imageInstructions) || '';
    const transcriptionMode =
        useSelector((state: RootState) => state.settings.transcriptionMode) || 'auto';
    const transcriptionLanguage =
        useSelector((state: RootState) => state.settings.transcriptionLanguage) || 'en';
    const transcriptionExtraLanguages =
        useSelector((state: RootState) => state.settings.transcriptionExtraLanguages) || [];
    const exampleTranscriptionsEnabled = useSelector(
        (state: RootState) => state.settings.exampleTranscriptionsEnabled
    ) !== false;
    const [transcriptionPicker, setTranscriptionPicker] =
        useState<'guide' | 'extra' | null>(null);

    const [localAi, setLocalAi] = useState(aiInstructions);
    const [localImage, setLocalImage] = useState(imageInstructions);
    const selectedTranscriptionLanguage =
        findLanguage(transcriptionLanguage) || findLanguage('en');
    const transcriptionModeLabel =
        TRANSCRIPTION_MODES.find((option) => option.value === transcriptionMode)?.label
        || tr('Automatic','Автоматически');
    const extraTranscriptionLanguages = transcriptionExtraLanguages
        .map((code) => findLanguage(code))
        .filter((language): language is NonNullable<ReturnType<typeof findLanguage>> =>
            Boolean(language)
        );

    useEffect(() => setLocalAi(aiInstructions), [aiInstructions]);
    useEffect(() => setLocalImage(imageInstructions), [imageInstructions]);

    return (
        <>
            <SettingsRow
                label={tr('AI instructions','Инструкции для ИИ')}
                value={aiInstructions ? tr('Custom','Свой вариант') : tr('Default','По умолчанию')}
            >
                <InstructionEditor
                    value={localAi}
                    saved={aiInstructions}
                    onChange={setLocalAi}
                    onSave={() => dispatch(setAIInstructions(localAi))}
                    note={tr('Specify tone, level or other preferences.', 'Задайте стиль, уровень сложности и другие пожелания.')}
                    placeholder={tr('E.g. keep specialised terms untranslated, make examples more advanced, use formal language.','Например, оставлять термины без перевода или давать более сложные примеры.')}
                />
            </SettingsRow>

            <SettingsRow
                label={tr('Image style','Стиль картинки')}
                value={imageInstructions ? tr('Custom','Свой вариант') : tr('Default','По умолчанию')}
            >
                <InstructionEditor
                    value={localImage}
                    saved={imageInstructions}
                    onChange={setLocalImage}
                    onSave={() => dispatch(setImageInstructions(localImage))}
                    note={tr('Affects how pictures look, not what they show — the subject always follows the word you are learning.','Стиль влияет на оформление. Сюжет зависит от слова.')}
                    placeholder={tr('E.g. minimalist, pastel colours, dark background, black and white.','Например, минимализм, пастельные цвета или тёмный фон.')}
                >
                    <div className="flex flex-wrap gap-1.5">
                        {STYLE_PRESETS.map((preset) => (
                            <Button
                                key={preset.label}
                                size="sm"
                                onClick={() =>
                                    setLocalImage(applyPreset(localImage, preset.instruction))
                                }
                            >
                                {preset.label}
                            </Button>
                        ))}
                    </div>
                </InstructionEditor>
            </SettingsRow>

            <SettingsRow
                label={tr('Pronunciation guide','Произношение')}
                value={
                    transcriptionMode === 'off'
                        ? tr('Off','Выключено')
                        : `${transcriptionModeLabel} · ${selectedTranscriptionLanguage?.englishName || 'English'}`
                }
            >
                <div className="flex flex-col gap-3">
                    <p className="m-0 text-xs leading-snug text-gray-500">
                        {tr('Adds a learner-friendly phonetic spelling and IPA. Automatic mode turns it on when the studied text uses neither Latin nor Cyrillic.','Добавляет запись произношения и МФА. Автоматический режим пропускает латиницу и кириллицу.')}
                    </p>

                    <div className="flex flex-col gap-1.5">
                        {TRANSCRIPTION_MODES.map((option) => {
                            const selected = option.value === transcriptionMode;
                            return (
                                <button
                                    key={option.value}
                                    type="button"
                                    onClick={() => dispatch(setTranscriptionMode(option.value))}
                                    className={`flex items-start gap-2 rounded-control border px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                                        selected
                                            ? 'border-accent bg-accent-subtle'
                                            : 'border-line bg-white hover:bg-surface-sunken'
                                    }`}
                                >
                                    <span
                                        className={`mt-0.5 h-3.5 w-3.5 shrink-0 rounded-full border-2 ${
                                            selected
                                                ? 'border-accent bg-accent shadow-[inset_0_0_0_3px_white]'
                                                : 'border-gray-300 bg-white'
                                        }`}
                                        aria-hidden
                                    />
                                    <span className="flex min-w-0 flex-col">
                                        <span className="text-xs font-semibold text-gray-800">
                                            {option.label}
                                        </span>
                                        <span className="text-[11px] leading-snug text-gray-500">
                                            {option.description}
                                        </span>
                                    </span>
                                </button>
                            );
                        })}
                    </div>

                    {transcriptionMode === 'auto' && (
                        <div className="flex flex-col gap-2 border-t border-line pt-3">
                            <span className="flex flex-col">
                                <span className="text-xs font-semibold text-gray-800">
                                    {tr('Additional source languages','Дополнительные языки')}
                                </span>
                                <span className="text-[11px] leading-snug text-gray-500">
                                    {tr('Add Latin or Cyrillic languages that should also receive a pronunciation guide.','Добавьте языки с латиницей или кириллицей, для которых нужно произношение.')}
                                </span>
                            </span>

                            {extraTranscriptionLanguages.length > 0 && (
                                <div className="flex flex-wrap gap-1.5">
                                    {extraTranscriptionLanguages.map((language) => (
                                        <span
                                            key={language.code}
                                            className="inline-flex items-center gap-1 rounded-full border border-line bg-white py-1 pl-2 pr-1 text-[11px] font-medium text-gray-700"
                                        >
                                            <span aria-hidden>{language.flag}</span>
                                            {language.englishName}
                                            <button
                                                type="button"
                                                aria-label={`Remove ${language.englishName}`}
                                                onClick={() =>
                                                    dispatch(setTranscriptionExtraLanguages(
                                                        transcriptionExtraLanguages.filter(
                                                            (code) => code !== language.code
                                                        )
                                                    ))
                                                }
                                                className="inline-flex h-4 w-4 items-center justify-center rounded-full text-gray-400 transition-colors hover:bg-line hover:text-gray-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                                            >
                                                ×
                                            </button>
                                        </span>
                                    ))}
                                </div>
                            )}

                            <div>
                                <Button size="sm" onClick={() => setTranscriptionPicker('extra')}>
                                    {tr('Add language','Добавить язык')}
                                </Button>
                            </div>
                        </div>
                    )}

                    {transcriptionMode !== 'off' && (
                        <div className="flex flex-col gap-3 border-t border-line pt-3">
                            <div className="flex items-center justify-between gap-3">
                                <span className="flex min-w-0 flex-col">
                                    <span className="text-xs font-semibold text-gray-800">
                                        {tr('Phonetic spelling language','Язык записи произношения')}
                                    </span>
                                    <span className="text-[11px] leading-snug text-gray-500">
                                        {tr('English by default; choose any language you read comfortably.','По умолчанию английский. Выберите удобный для чтения язык.')}
                                    </span>
                                </span>
                                <Button
                                    size="sm"
                                    onClick={() => setTranscriptionPicker('guide')}
                                >
                                    {selectedTranscriptionLanguage?.flag}{' '}
                                    {selectedTranscriptionLanguage?.englishName || 'English'}
                                </Button>
                            </div>

                            <div className="flex items-center justify-between gap-3 border-t border-line pt-3">
                                <span className="flex min-w-0 flex-col">
                                    <span className="text-xs font-semibold text-gray-800">
                                        {tr('Pronunciation under examples','Произношение под примерами')}
                                    </span>
                                    <span className="text-[11px] leading-snug text-gray-500">
                                        {tr('Adds one readable pronunciation line under each source example. IPA stays on the headword only.','Произношение под каждым примером. МФА остаётся только у слова.')}
                                    </span>
                                </span>
                                <Switch
                                    checked={exampleTranscriptionsEnabled}
                                    onChange={(enabled) =>
                                        dispatch(setExampleTranscriptionsEnabled(enabled))
                                    }
                                    label={tr('Pronunciation under examples','Произношение под примерами')}
                                />
                            </div>
                        </div>
                    )}
                </div>

                <LanguagePicker
                    open={transcriptionPicker !== null}
                    onClose={() => setTranscriptionPicker(null)}
                    title={
                        transcriptionPicker === 'extra'
                            ? tr('Add source language','Добавить исходный язык')
                            : tr('Phonetic spelling language','Язык записи произношения')
                    }
                    selectedCode={
                        transcriptionPicker === 'guide'
                            ? transcriptionLanguage
                            : null
                    }
                    onSelect={(code) => {
                        if (!code) return;
                        if (transcriptionPicker === 'extra') {
                            dispatch(setTranscriptionExtraLanguages(
                                Array.from(new Set([...transcriptionExtraLanguages, code]))
                            ));
                        } else {
                            dispatch(setTranscriptionLanguage(code));
                        }
                    }}
                />
            </SettingsRow>
        </>
    );
};

export default CardGenerationRows;

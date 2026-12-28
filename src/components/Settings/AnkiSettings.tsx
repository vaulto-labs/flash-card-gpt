import {tr} from '../../services/vocabulary';
import React, { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { RootState } from '../../store';
import {
    setAnkiClozeFromSentence,
    setAnkiConnectApiKey,
    setAnkiConnectUrl,
    setUseAnkiConnect,
} from '../../store/actions/settings';
import { backgroundFetch } from '../../services/backgroundFetch';
import Button from '../ui/Button';
import Disclosure from '../ui/Disclosure';
import Field from '../ui/Field';
import Input from '../ui/Input';
import Switch from '../ui/Switch';
import { SettingsRow } from '../ui/SettingsList';
import TestResult, { TestOutcome } from './TestResult';

const ADDON_CODE = '2055492159';

const AnkiRow: React.FC = () => {
    const dispatch = useDispatch();
    const ankiConnectUrl = useSelector((state: RootState) => state.settings.ankiConnectUrl);
    const ankiConnectApiKey = useSelector((state: RootState) => state.settings.ankiConnectApiKey);
    const useAnkiConnect = useSelector((state: RootState) => state.settings.useAnkiConnect);
    const clozeFromSentence = useSelector((state: RootState) => state.settings.ankiClozeFromSentence);

    const [showKey, setShowKey] = useState(false);
    const [testing, setTesting] = useState(false);
    const [result, setResult] = useState<TestOutcome>(null);

    const config = JSON.stringify(
        {
            apiKey: ankiConnectApiKey || 'your_api_key',
            webCorsOriginList: ['http://localhost', '*'],
            webBindPort: 8765,
        },
        null,
        2
    );

    const testConnection = async () => {
        setTesting(true);
        setResult(null);
        try {
            const response = await backgroundFetch(ankiConnectUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'version', version: 6, key: ankiConnectApiKey }),
            });
            const data = await response.json<any>();
            if (response.ok && !data.error) {
                setResult({ success: true, message: 'Connected to Anki.' });
            } else {
                setResult({
                    success: false,
                    message: data?.error || 'AnkiConnect returned an error.',
                });
            }
        } catch {
            setResult({ success: false, message: 'Could not reach Anki. Is it running?' });
        } finally {
            setTesting(false);
        }
    };

    return (
        <SettingsRow
            label="Anki"
            forceOpen={useAnkiConnect}
            control={
                <Switch
                    checked={useAnkiConnect}
                    onChange={(checked) => dispatch(setUseAnkiConnect(checked))}
                    label={tr('Save cards to Anki','Сохранять в Anki')}
                />
            }
        >
            <div className="flex flex-col gap-3">
                <Field label="AnkiConnect URL" htmlFor="ankiConnectUrl">
                    <Input
                        id="ankiConnectUrl"
                        value={ankiConnectUrl}
                        onChange={(e) => dispatch(setAnkiConnectUrl(e.target.value))}
                        placeholder="http://127.0.0.1:8765"
                    />
                </Field>

                <Field
                    label={tr('API key','Ключ API')}
                    htmlFor="ankiConnectApiKey"
                    hint={tr('Only if you set one in the add-on config.','Если задан в настройках дополнения.')}
                >
                    <Input
                        id="ankiConnectApiKey"
                        type={showKey ? 'text' : 'password'}
                        value={ankiConnectApiKey || ''}
                        onChange={(e) => dispatch(setAnkiConnectApiKey(e.target.value))}
                        placeholder={tr('Leave empty if unset','Можно оставить пустым')}
                        trailing={
                            <Button variant="ghost" size="sm" onClick={() => setShowKey(!showKey)}>
                                {showKey ? tr('Hide','Скрыть') : tr('Show','Показать')}
                            </Button>
                        }
                    />
                </Field>

                <div>
                    <Button size="sm" onClick={testConnection} disabled={testing}>
                        {testing ? tr('Checking…','Проверяем…') : tr('Check connection','Проверить соединение')}
                    </Button>
                </div>
                <TestResult outcome={result} />

                <div className="flex items-center justify-between gap-3 border-t border-line pt-3">
                    <span className="flex min-w-0 flex-col">
                        <span className="text-xs font-semibold text-gray-800">
                            {tr('Cloze from the sentence','Пропуск в предложении')}
                        </span>
                        <span className="text-[11px] leading-snug text-gray-500">
                            {tr('Also adds a fill-in-the-gap note built from the sentence the word was found in.','Добавляет задание с пропуском слова из исходного предложения.')}
                        </span>
                    </span>
                    <Switch
                        checked={clozeFromSentence}
                        onChange={(enabled) => dispatch(setAnkiClozeFromSentence(enabled))}
                        label={tr('Cloze from the sentence','Пропуск в предложении')}
                    />
                </div>
                <p className="m-0 text-[11px] leading-snug text-gray-500">
                    {tr('Cards are saved as the “Vaulto Basic” note type, with the sentence and the page they came from in fields of their own.','Тип записи — Vaulto Basic. Предложение и страница сохраняются в отдельных полях.')}
                </p>

                <Disclosure summary={tr('Setup instructions','Как подключить')}>
                    <ol className="m-0 flex list-decimal flex-col gap-2 pl-4 text-xs leading-relaxed text-gray-600">
                        <li>
                            {tr('In Anki open','В Anki откройте')} <strong>Tools → Add-ons → Get Add-ons…</strong>
                        </li>
                        <li className="flex flex-wrap items-center gap-1.5">
                            <span>{tr('Enter code','Введите код')}</span>
                            <code className="rounded bg-surface-sunken px-1.5 py-0.5 font-mono text-[11px] font-semibold">
                                {ADDON_CODE}
                            </code>
                            <button
                                type="button"
                                onClick={() => navigator.clipboard.writeText(ADDON_CODE)}
                                className="rounded px-1.5 py-0.5 text-[11px] font-medium text-accent transition-colors hover:bg-accent-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                            >
                                Copy
                            </button>
                        </li>
                        <li>{tr('Restart Anki.','Перезапустите Anki.')}</li>
                        <li>
                            {tr('Open','Откройте')} <strong>Tools → Add-ons → AnkiConnect → Config</strong> {tr('and paste the following','и вставьте этот текст')}
                        </li>
                    </ol>
                    <button
                        type="button"
                        onClick={() => navigator.clipboard.writeText(config)}
                        title="Click to copy"
                        className="mt-2 block w-full overflow-x-auto rounded-control bg-gray-900 p-2.5 text-left font-mono text-[11px] leading-relaxed text-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    >
                        <pre className="m-0">{config}</pre>
                    </button>
                    <p className="m-0 mt-1 text-center text-[10px] text-gray-400">
                        {tr('Click the block to copy','Нажмите, чтобы скопировать')}
                    </p>
                </Disclosure>
            </div>
        </SettingsRow>
    );
};

export default AnkiRow;

import {tr} from '../../services/vocabulary';
import React, { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { RootState } from '../../store';
import { setOpenAiKey } from '../../store/actions/settings';
import { OPENAI_TEXT_MODEL } from '../../constants';
import Button from '../ui/Button';
import Input from '../ui/Input';
import { SettingsRow } from '../ui/SettingsList';
import TestResult, { TestOutcome } from './TestResult';

const OpenAIKeyRow: React.FC = () => {
    const dispatch = useDispatch();
    const openAiKey = useSelector((state: RootState) => state.settings.openAiKey);

    const [showKey, setShowKey] = useState(false);
    const [testing, setTesting] = useState(false);
    const [result, setResult] = useState<TestOutcome>(null);

    const testConnection = async () => {
        if (!openAiKey.trim()) {
            setResult({ success: false, message: tr('Enter your API key first.','Введите ключ API.') });
            return;
        }

        setTesting(true);
        setResult(null);
        try {
            const response = await fetch('https://api.openai.com/v1/chat/completions', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${openAiKey}`,
                },
                body: JSON.stringify({
                    model: OPENAI_TEXT_MODEL,
                    messages: [{ role: 'user', content: 'Say hello' }],
                }),
            });
            const data = await response.json();

            if (response.ok) {
                setResult({ success: true, message: tr('Connected. Your key works.','Подключено. Ключ работает.') });
            } else {
                setResult({ success: false, message: data.error?.message || tr('Unknown error.','Неизвестная ошибка.') });
            }
        } catch (error) {
            setResult({
                success: false,
                message: error instanceof Error ? error.message : tr('Unknown error.','Неизвестная ошибка.'),
            });
        } finally {
            setTesting(false);
        }
    };

    return (
        <SettingsRow
            label={tr('OpenAI key','Ключ OpenAI')}
            value={openAiKey ? `••••${openAiKey.slice(-4)}` : tr('Not set','Не задан')}
            defaultOpen={false}
        >
            <div className="flex flex-col gap-2">
                <Input
                    id="openAiKey"
                    type={showKey ? 'text' : 'password'}
                    value={openAiKey}
                    onChange={(e) => dispatch(setOpenAiKey(e.target.value))}
                    placeholder="sk-…"
                    trailing={
                        <Button variant="ghost" size="sm" onClick={() => setShowKey(!showKey)}>
                            {showKey ? tr('Hide','Скрыть') : tr('Show','Показать')}
                        </Button>
                    }
                />
                <p className="m-0 text-xs leading-snug text-gray-500">
                    {tr('Cards, images and pronunciation all use this key. Create one in the','Ключ используется для карточек, картинок и озвучки. Создайте его в')}{' '}
                    <a
                        href="https://platform.openai.com/account/api-keys"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-medium text-accent underline-offset-2 hover:underline"
                    >
                        {tr('OpenAI dashboard','кабинете OpenAI')}
                    </a>
                    .
                </p>
                <div>
                    <Button size="sm" onClick={testConnection} disabled={testing}>
                        {testing ? tr('Testing…','Проверяем…') : tr('Test connection','Проверить подключение')}
                    </Button>
                </div>
                <TestResult outcome={result} />
            </div>
        </SettingsRow>
    );
};

export default OpenAIKeyRow;

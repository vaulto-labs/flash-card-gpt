#!/usr/bin/env node
// Chrome Web Store API v2 from the terminal: sign in once, then upload and submit releases.
//
//   node scripts/cws/cws.mjs auth ~/Downloads/client_secret_XXXX.json   one-time sign-in
//   node scripts/cws/cws.mjs status                                     review / upload state
//   node scripts/cws/cws.mjs upload zip/vaulto-cards-5.3.13.zip         upload only (draft)
//   node scripts/cws/cws.mjs publish                                    submit the draft for review
//   node scripts/cws/cws.mjs release zip/vaulto-cards-5.3.13.zip        upload, wait, submit
//
// Credentials live in the macOS Keychain (service "vaulto-cws"), never in this public repo.
// The OAuth client is a Google Cloud "Desktop app" client with the Chrome Web Store API on.

import { execFileSync, spawn } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { createHash, randomBytes } from 'node:crypto';

const PUBLISHER_ID = 'd8a33be4-b449-4363-a000-a5a9477a1f2f';
const ITEM_ID = 'ikpgfhigpnnbhkkcljdamfbjnhepgdma';
const SCOPE = 'https://www.googleapis.com/auth/chromewebstore';
const API = 'https://chromewebstore.googleapis.com';
const ITEM = `publishers/${PUBLISHER_ID}/items/${ITEM_ID}`;
const KEYCHAIN_SERVICE = 'vaulto-cws';

const keychainGet = (account) => {
    try {
        return execFileSync('security', ['find-generic-password', '-s', KEYCHAIN_SERVICE, '-a', account, '-w'],
            { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    } catch {
        return null;
    }
};
const keychainSet = (account, value) => execFileSync('security',
    ['add-generic-password', '-U', '-s', KEYCHAIN_SERVICE, '-a', account, '-w', value], { stdio: 'ignore' });

const credentials = () => {
    const values = Object.fromEntries(['client_id', 'client_secret', 'refresh_token'].map((k) => [k, keychainGet(k)]));
    const missing = Object.entries(values).filter(([, v]) => !v).map(([k]) => k);
    if (missing.length) {
        throw new Error(`Missing in Keychain (${KEYCHAIN_SERVICE}): ${missing.join(', ')}. Run: node scripts/cws/cws.mjs auth <client_secret.json>`);
    }
    return values;
};

async function accessToken() {
    const { client_id, client_secret, refresh_token } = credentials();
    const response = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ client_id, client_secret, refresh_token, grant_type: 'refresh_token' }),
    });
    const data = await response.json();
    if (!response.ok || !data.access_token) {
        throw new Error(`Token refresh failed (${response.status}): ${data.error || ''} ${data.error_description || ''}`.trim());
    }
    return data.access_token;
}

async function call(method, path, { body, headers = {} } = {}) {
    const token = await accessToken();
    const response = await fetch(`${API}/${path}`, {
        method, body, duplex: body ? 'half' : undefined,
        headers: { Authorization: `Bearer ${token}`, ...headers },
    });
    const text = await response.text();
    let data;
    try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text }; }
    if (!response.ok) throw new Error(`${method} ${path} → ${response.status}: ${JSON.stringify(data)}`);
    return data;
}

const status = () => call('GET', `v2/${ITEM}:fetchStatus`);

async function upload(file) {
    const bytes = readFileSync(file);
    const manifestVersion = (() => {
        try {
            return JSON.parse(execFileSync('unzip', ['-p', file, 'manifest.json'], { encoding: 'utf8' })).version;
        } catch { return 'unknown'; }
    })();
    console.log(`Uploading ${file} (${(statSync(file).size / 1e6).toFixed(2)} MB, manifest ${manifestVersion}, sha256 ${createHash('sha256').update(bytes).digest('hex').slice(0, 16)}…)`);
    let result = await call('POST', `upload/v2/${ITEM}:upload`, { body: bytes, headers: { 'Content-Type': 'application/zip' } });
    console.log('Upload:', JSON.stringify(result));
    for (let attempt = 0; result.uploadState === 'IN_PROGRESS' && attempt < 60; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 5000));
        result = await status();
        console.log('Status:', JSON.stringify(result));
        if (result.lastAsyncUploadState && result.lastAsyncUploadState !== 'IN_PROGRESS') break;
    }
    const state = result.uploadState || result.lastAsyncUploadState;
    if (state && !['SUCCEEDED', 'SUCCESS'].includes(state)) throw new Error(`Upload did not succeed: ${state}`);
    return result;
}

const publish = () => call('POST', `v2/${ITEM}:publish`);

async function auth(clientFile) {
    if (!clientFile) throw new Error('Pass the client_secret_*.json downloaded from Google Cloud (Desktop app client).');
    const json = JSON.parse(readFileSync(clientFile, 'utf8'));
    const client = json.installed || json.web;
    if (!client?.client_id || !client?.client_secret) throw new Error(`${clientFile} has no client_id/client_secret`);
    const verifier = randomBytes(32).toString('base64url');
    const challenge = createHash('sha256').update(verifier).digest('base64url');
    const state = randomBytes(16).toString('hex');
    let redirect = '';

    const code = await new Promise((resolve, reject) => {
        const server = createServer((req, res) => {
            const url = new URL(req.url, 'http://127.0.0.1');
            if (url.pathname !== '/') { res.writeHead(404).end(); return; }
            const ok = url.searchParams.get('state') === state && url.searchParams.get('code');
            res.writeHead(ok ? 200 : 400, { 'Content-Type': 'text/plain; charset=utf-8' })
                .end(ok ? 'Vaulto: Chrome Web Store access saved. You can close this tab.' : 'Sign-in failed or was cancelled.');
            server.close();
            ok ? resolve(url.searchParams.get('code')) : reject(new Error(url.searchParams.get('error') || 'bad state'));
        });
        server.listen(0, '127.0.0.1', () => {
            redirect = `http://127.0.0.1:${server.address().port}`;
            const authUrl = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
                client_id: client.client_id, redirect_uri: redirect, response_type: 'code', scope: SCOPE,
                access_type: 'offline', prompt: 'consent', state, code_challenge: challenge, code_challenge_method: 'S256',
            });
            console.log(`Opening Google sign-in. If nothing opens, visit:\n${authUrl}`);
            spawn('open', [authUrl], { stdio: 'ignore', detached: true }).unref();
        });
        setTimeout(() => { server.close(); reject(new Error('No answer from the browser within 5 minutes')); }, 300000).unref();
    });

    const response = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
            code, client_id: client.client_id, client_secret: client.client_secret, code_verifier: verifier,
            grant_type: 'authorization_code', redirect_uri: redirect,
        }),
    });
    const data = await response.json();
    if (!response.ok || !data.refresh_token) {
        throw new Error(`Token exchange failed (${response.status}): ${data.error || ''} ${data.error_description || ''}`.trim());
    }
    keychainSet('client_id', client.client_id);
    keychainSet('client_secret', client.client_secret);
    keychainSet('refresh_token', data.refresh_token);
    console.log(`Saved to Keychain (service ${KEYCHAIN_SERVICE}). Checking access…`);
    console.log(JSON.stringify(await status(), null, 2));
}

const [command, argument] = process.argv.slice(2);
const commands = {
    auth: () => auth(argument),
    status: async () => console.log(JSON.stringify(await status(), null, 2)),
    upload: async () => { await upload(argument); },
    publish: async () => console.log(JSON.stringify(await publish(), null, 2)),
    release: async () => {
        await upload(argument);
        console.log('Submitting for review…');
        console.log(JSON.stringify(await publish(), null, 2));
    },
};
if (!commands[command] || (['upload', 'release'].includes(command) && !argument)) {
    console.error('Usage: node scripts/cws/cws.mjs auth <client_secret.json> | status | upload <zip> | publish | release <zip>');
    process.exit(2);
}
commands[command]().catch((error) => { console.error(error.message); process.exit(1); });

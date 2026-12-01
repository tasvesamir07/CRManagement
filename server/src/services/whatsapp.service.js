const fs = require('fs');
const path = require('path');
const pino = require('pino');
const appLogger = require('../config/logger');
const { getMimeType } = require('../config/mimeTypes');

const isVercel = !!process.env.VERCEL;
const RELAY_URL = process.env.WHATSAPP_RELAY_URL;
const RELAY_SECRET = process.env.WHATSAPP_RELAY_SECRET;
const isRelayMode = !!RELAY_URL;

let connectionStatus = 'DISCONNECTED';
let latestQr = '';
let wsBroadcaster = null;
let isMockMode = isVercel;
let hasEverBeenConnected = false;
let relayPollTimer = null;
let _consecutive401Count = 0;
let _initInProgress = false;

function setWsBroadcaster(broadcaster) {
    wsBroadcaster = broadcaster;
}

function broadcastStatus() {
    if (wsBroadcaster) {
        wsBroadcaster({
            type: 'whatsapp_status',
            data: { status: connectionStatus, qr: latestQr, isMock: isMockMode }
        });
    }
}

function getStatus() {
    return { status: connectionStatus, qr: latestQr, isMock: isMockMode };
}

function isMock() {
    return isMockMode;
}

// ---- RELAY MODE (proxy through external VPS) ----
if (isRelayMode) {
    const relayFetch = async (path, options = {}) => {
        const url = `${RELAY_URL}${path}`;
        const headers = { 'x-relay-secret': RELAY_SECRET, ...options.headers };
        const res = await fetch(url, { ...options, headers });
        if (!res.ok) {
            const body = await res.text();
            throw new Error(`Relay ${res.status}: ${body}`);
        }
        return res.json();
    };

    const pollRelayStatus = async () => {
        if (isMockMode) return;
        try {
            const data = await relayFetch('/status');
            connectionStatus = data.status;
            if (data.qr) latestQr = data.qr;
            else if (connectionStatus !== 'QR_READY') latestQr = '';
            broadcastStatus();
        } catch (err) {
            appLogger.error({ err: err.message }, 'Relay status poll failed');
            connectionStatus = 'DISCONNECTED';
            broadcastStatus();
        }
    };

    const initWhatsApp = async () => {
        if (isMockMode) return;
        if (_initInProgress) return;
        _initInProgress = true;
        try {
            appLogger.info({ relayUrl: RELAY_URL }, 'Using remote WhatsApp relay');
            isMockMode = false;
            connectionStatus = 'CONNECTING';
            broadcastStatus();
            relayPollTimer = setInterval(pollRelayStatus, 3000);
            setTimeout(pollRelayStatus, 1000);
        } finally {
            _initInProgress = false;
        }
    };

    const requestPairingCode = async (phoneNumber) => {
        const cleanPhone = phoneNumber.replace(/[^0-9]/g, '');
        if (!cleanPhone) throw new Error('Invalid phone number');
        const data = await relayFetch('/pair', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ phone: cleanPhone })
        });
        return { code: data.code };
    };

    const sendMessageToGroup = async (chatId, message, filePath = null, options = {}) => {
        if (isMockMode) {
            appLogger.debug({ chatId }, 'Mock WhatsApp send (relay)');
            return { success: true, messageId: 'mock_msg_id' };
        }
        const rawFiles = filePath ? (Array.isArray(filePath) ? filePath : [filePath]) : [];
        const fileReads = rawFiles.map(async (f) => {
            const fp = typeof f === 'string' ? f : f.path;
            if (fs.existsSync(fp)) {
                const data = await fs.promises.readFile(fp, { encoding: 'base64' });
                const mimetype = getMimeType(fp);
                return { data, mimetype, name: path.basename(fp) };
            }
            return null;
        });
        const files = (await Promise.all(fileReads)).filter(Boolean);
        const shouldMentionAll = Boolean(options.mentionAll || (message && /@(all|everyone)\b/i.test(message)));
        const shouldPin = Boolean(options.pin);
        const pinDuration = Number(options.pinDuration) || 604800;
        const data = await relayFetch('/send-message', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                chatId,
                message,
                files,
                mentionAll: shouldMentionAll,
                pin: shouldPin,
                pinDuration
            })
        });
        return data;
    };

    const getChats = async () => {
        try {
            const data = await relayFetch('/groups');
            return data.groups;
        } catch {
            return [
                { id: '12036329481920@g.us', name: 'General Community', isGroup: true },
                { id: '12036329483344@g.us', name: 'Announcement Community', isGroup: true }
            ];
        }
    };

    const restartWhatsApp = async () => {
        await relayFetch('/restart', { method: 'POST' });
    };

    const clearSession = async () => {
        await relayFetch('/clear-session', { method: 'POST' });
        connectionStatus = 'DISCONNECTED';
        latestQr = '';
        isMockMode = false;
        broadcastStatus();
    };

    const forceReconnect = async () => {
        await clearSession();
        await initWhatsApp();
    };

    const destroyWhatsApp = async () => {
        if (relayPollTimer) clearInterval(relayPollTimer);
    };

    module.exports = {
        initWhatsApp,
        sendMessageToGroup,
        getChats,
        getStatus,
        isMock,
        setWsBroadcaster,
        restartWhatsApp,
        clearSession,
        forceReconnect,
        destroyWhatsApp,
        requestPairingCode
    };

// ---- DIRECT BAILEYS MODE (existing implementation) ----
} else {
    let makeWASocket, DisconnectReason, Browsers;
    let baileysLoadError = null;
    if (!isVercel) {
        try {
            const baileys = require('@whiskeysockets/baileys');
            makeWASocket = baileys.makeWASocket;
            DisconnectReason = baileys.DisconnectReason;
            Browsers = baileys.Browsers;
        } catch (err) {
            baileysLoadError = err;
            appLogger.error({ err: err.message }, 'Failed to load @whiskeysockets/baileys. WhatsApp will not work.');
        }
    }

    let sock = null;
    let globalKeysFlush = null;
    let reconnectTimer = null;
    let _consecutive401Count = 0;
    let _initInProgress = false;
    const pairingResolve = null;

    const AUTH_FOLDER = path.join(__dirname, '../../../.baileys_auth');

    const logger = pino({ level: 'silent' });

    async function useDbAuthState() {
        const { useMultiFileAuthState, initAuthCreds } = require('@whiskeysockets/baileys');
        const db = require('../config/database');
        const isPostgres = !!process.env.DATABASE_URL && !db.useJsonDb();
        let credsData = null;
        let keysStore = {};

        function reviveBuffers(obj) {
            if (obj === null || obj === undefined) return obj;
            if (Array.isArray(obj)) return obj.map(reviveBuffers);
            if (typeof obj === 'object' && obj.type === 'Buffer' && Array.isArray(obj.data)) {
                return Buffer.from(obj.data);
            }
            if (typeof obj === 'object') {
                const result = {};
                for (const key in obj) {
                    result[key] = reviveBuffers(obj[key]);
                }
                return result;
            }
            return obj;
        }

        if (isPostgres) {
            try {
                await db.query(`CREATE TABLE IF NOT EXISTS whatsapp_creds (type TEXT PRIMARY KEY, data JSONB NOT NULL, updated_at TIMESTAMPTZ DEFAULT NOW())`);
                const cr = await db.query("SELECT data FROM whatsapp_creds WHERE type = 'creds'");
                if (cr.rows[0]) credsData = reviveBuffers(cr.rows[0].data);
                const kr = await db.query("SELECT data FROM whatsapp_creds WHERE type = 'keys'");
                if (kr.rows[0]) keysStore = reviveBuffers(kr.rows[0].data) || {};
            } catch (err) {
                appLogger.error({ err: err.message }, 'DB auth init failed, using file fallback');
                return useMultiFileAuthState(AUTH_FOLDER);
            }
        } else {
            return useMultiFileAuthState(AUTH_FOLDER);
        }

        if (!credsData) credsData = initAuthCreds();

        let lastSaveTime = 0;
        let saveKeysTimeout = null;

        const scheduleKeysSave = () => {
            const now = Date.now();
            const timeSinceLastSave = now - lastSaveTime;
            const throttleLimit = 30000; // 30 seconds throttle

            if (saveKeysTimeout) clearTimeout(saveKeysTimeout);

            const performSave = async () => {
                saveKeysTimeout = null;
                lastSaveTime = Date.now();
                try {
                    await db.query(
                        `INSERT INTO whatsapp_creds (type, data, updated_at) 
                         VALUES ('keys', $1::jsonb, NOW()) 
                         ON CONFLICT (type) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()`,
                        [JSON.stringify(keysStore)]
                    );
                } catch (err) {
                    appLogger.error({ err: err.message }, 'Failed to save keys to DB');
                }
            };

            if (timeSinceLastSave >= throttleLimit) {
                performSave();
            } else {
                saveKeysTimeout = setTimeout(performSave, throttleLimit - timeSinceLastSave);
            }
        };

        globalKeysFlush = async () => {
            if (saveKeysTimeout) {
                clearTimeout(saveKeysTimeout);
                saveKeysTimeout = null;
            }
            try {
                await db.query(
                    `INSERT INTO whatsapp_creds (type, data, updated_at) 
                     VALUES ('keys', $1::jsonb, NOW()) 
                     ON CONFLICT (type) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()`,
                    [JSON.stringify(keysStore)]
                );
                appLogger.info('Flushed final keys to DB successfully.');
            } catch (err) {
                appLogger.error({ err: err.message }, 'Failed to flush final keys');
            }
        };

        const keys = {
            get: async (type, ids) => {
                const data = keysStore[type] || {};
                if (!ids) return data;
                const r = {};
                for (const id of ids) if (data[id] !== undefined) r[id] = data[id];
                return r;
            },
            set: async (data) => {
                let changed = false;
                for (const type in data) {
                    if (!keysStore[type]) keysStore[type] = {};
                    for (const id in data[type]) {
                        if (JSON.stringify(keysStore[type][id]) !== JSON.stringify(data[type][id])) {
                            keysStore[type][id] = data[type][id];
                            changed = true;
                        }
                    }
                }
                if (changed) {
                    scheduleKeysSave();
                }
            },
            delete: async () => {}
        };

        const saveCreds = async () => {
            await db.query(`INSERT INTO whatsapp_creds (type, data, updated_at) VALUES ('creds', $1::jsonb, NOW()) ON CONFLICT (type) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()`, [JSON.stringify(credsData)]);
        };

        return { state: { creds: credsData, keys }, saveCreds };
    }

    async function initWhatsApp() {
        if (isVercel) {
            appLogger.warn('WhatsApp service: Vercel serverless detected. WhatsApp requires a persistent server. Running in Mock Mode.');
            connectionStatus = 'DISCONNECTED';
            isMockMode = true;
            broadcastStatus();
            return;
        }

        if (isMockMode && !hasEverBeenConnected) {
            appLogger.warn('WhatsApp service running in Mock Mode. Skipping initialization.');
            connectionStatus = 'DISCONNECTED';
            broadcastStatus();
            return;
        }

        if (sock) {
            appLogger.info('WhatsApp client already initialized.');
            return;
        }

        if (_initInProgress) {
            appLogger.info('WhatsApp initialization already in progress.');
            return;
        }

        if (!makeWASocket) {
            const errMsg = baileysLoadError
                ? `WhatsApp engine failed to load: ${baileysLoadError.message}. Ensure @whiskeysockets/baileys is installed and the server is running on a persistent host (not serverless/Vercel).`
                : 'WhatsApp engine (Baileys) is not available.';
            appLogger.error({ err: baileysLoadError }, errMsg);
            connectionStatus = 'DISCONNECTED';
            isMockMode = true;
            broadcastStatus();
            return;
        }

        _initInProgress = true;
        try {
            appLogger.info('Initializing WhatsApp Client (Baileys)...');
            connectionStatus = 'CONNECTING';
            broadcastStatus();

            const { state, saveCreds } = await useDbAuthState();
            const { fetchLatestBaileysVersion } = require('@whiskeysockets/baileys');

            let version;
            try {
                const verResult = await fetchLatestBaileysVersion();
                version = verResult.version;
                appLogger.info({ version, isLatest: verResult.isLatest }, 'Fetched WhatsApp Web version');
            } catch (vErr) {
                appLogger.warn({ err: vErr.message }, 'Failed to fetch latest Baileys version, using default');
            }

            const socketConfig = {
                auth: state,
                logger,
                printQRInTerminal: false,
                markOnlineOnConnect: true,
                syncFullHistory: false,
                browser: Browsers ? Browsers.ubuntu('Chrome') : ['Ubuntu', 'Chrome', '22.04.4'],
                generateHighQualityLinkPreview: false,
                keepAliveIntervalMs: 15000,
                connectTimeoutMs: 60000,
                ...(version ? { version } : {})
            };

            const proxyUrl = process.env.PROXY_URL || process.env.HTTP_PROXY || process.env.HTTPS_PROXY;
            if (proxyUrl) {
                appLogger.info('Using proxy for WhatsApp connection');
                try {
                    const { HttpsProxyAgent } = require('https-proxy-agent');
                    socketConfig.agent = new HttpsProxyAgent(proxyUrl);
                } catch (err) {
                    appLogger.error({ err: err.message }, 'Failed to initialize HttpsProxyAgent');
                }
            }

            sock = makeWASocket(socketConfig);

            const connectingWatchdogTimer = setTimeout(() => {
                if (connectionStatus === 'CONNECTING' && !latestQr && sock) {
                    appLogger.warn('WhatsApp connection stuck in CONNECTING state. Auto-clearing session to refresh credentials.');
                    clearSession().catch(() => {});
                }
            }, 30000);

            sock.ev.on('creds.update', (update) => {
                const wasQrReady = connectionStatus === 'QR_READY';
                saveCreds(update);
                if (wasQrReady) {
                    appLogger.info('WhatsApp QR scanned, authenticating...');
                    connectionStatus = 'CONNECTING';
                    broadcastStatus();
                }
            });

            sock.ev.on('connection.update', (update) => {
                const { connection, lastDisconnect, qr } = update;

                if (qr || connection === 'open' || connection === 'close') {
                    clearTimeout(connectingWatchdogTimer);
                }

                if (qr) {
                    appLogger.info('WhatsApp QR emitted (new code ready for scanning)');
                    latestQr = qr;
                    connectionStatus = 'QR_READY';
                    broadcastStatus();
                } else if (connection === 'connecting') {
                    appLogger.info('WhatsApp client is connecting...');
                    if (!latestQr && connectionStatus !== 'QR_READY') {
                        connectionStatus = 'CONNECTING';
                        broadcastStatus();
                    }
                }

                if (connection === 'open') {
                    appLogger.info('WhatsApp client is ready and connected!');
                    connectionStatus = 'CONNECTED';
                    latestQr = '';
                    hasEverBeenConnected = true;
                    _consecutive401Count = 0;
                    broadcastStatus();
                    if (pairingResolve) {
                        pairingResolve({ code: '' });
                    }
                }

                if (connection === 'close') {
                    const statusCode = lastDisconnect?.error?.output?.statusCode;
                    const errMsg = lastDisconnect?.error?.message || lastDisconnect?.error?.toString() || 'unknown';
                    connectionStatus = 'DISCONNECTED';
                    latestQr = '';
                    broadcastStatus();

                    sock = null;

                    if (statusCode === DisconnectReason.loggedOut) {
                        _consecutive401Count++;
                        appLogger.error({ err: errMsg }, 'WhatsApp connection error - logged out');
                        appLogger.warn({ reason: statusCode, wasConnected: hasEverBeenConnected, consecutive401: _consecutive401Count }, 'WhatsApp disconnected (logged out)');

                        try {
                            const db = require('../config/database');
                            if (process.env.DATABASE_URL && !db.useJsonDb()) {
                                db.query("DELETE FROM whatsapp_creds").catch(e => appLogger.error({ err: e }, 'Failed to delete creds on logout'));
                            }
                            if (fs.existsSync(AUTH_FOLDER)) {
                                fs.rmSync(AUTH_FOLDER, { recursive: true, force: true });
                            }
                        } catch (e) {
                            appLogger.error({ err: e.message }, 'Failed to clean up credentials on logout');
                        }

                        if (_consecutive401Count >= 5) {
                            appLogger.warn('Too many consecutive 401 failures. Falling back to mock mode.');
                            isMockMode = true;
                            return;
                        }
                    } else {
                        _consecutive401Count = 0;
                    }

                    if (!isMockMode) {
                        let delay = 10000;
                        if (statusCode === 408) delay = 10000;
                        appLogger.info({ delaySeconds: delay / 1000 }, 'Reconnecting...');
                        clearTimeout(reconnectTimer);
                        reconnectTimer = setTimeout(initWhatsApp, delay);
                    }
                }
            });

            sock.ev.on('messages.upsert', () => {});
        } catch (err) {
            appLogger.error({ err: err.message }, 'Failed to initialize WhatsApp client. Running in Mock Mode.');
            isMockMode = true;
            connectionStatus = 'DISCONNECTED';
            broadcastStatus();
            sock = null;
        } finally {
            _initInProgress = false;
        }
    }

    async function requestPairingCode(phoneNumber) {
        if (isMockMode) {
            throw new Error('WhatsApp engine is in mock mode. The WhatsApp service failed to initialize and cannot pair. Check server logs for details.');
        }

        const cleanPhone = phoneNumber.replace(/[^0-9]/g, '');
        if (!cleanPhone) {
            throw new Error('Invalid phone number format. Please provide a valid phone number.');
        }

        if (connectionStatus === 'CONNECTED') {
            throw new Error('WhatsApp is already connected. No pairing needed.');
        }

        if (!sock || connectionStatus === 'DISCONNECTED') {
            clearTimeout(reconnectTimer);
            await initWhatsApp();
            if (isMockMode) {
                throw new Error('WhatsApp engine failed to initialize. Check server logs for details.');
            }
        }

        // Wait up to 10 seconds for socket state to stabilize
        for (let i = 0; i < 20; i++) {
            if (connectionStatus === 'QR_READY' || connectionStatus === 'CONNECTED' || (sock && connectionStatus === 'CONNECTING')) break;
            await new Promise(r => setTimeout(r, 500));
        }

        if (!sock) {
            throw new Error('WhatsApp client failed to initialize. Please try again.');
        }

        appLogger.info({ phone: cleanPhone.replace(/\d(?=\d{4})/g, '*') }, 'Requesting pairing code from WhatsApp socket');
        await new Promise(r => setTimeout(r, 1000));

        try {
            const code = await sock.requestPairingCode(cleanPhone);
            const formattedCode = code?.match(/.{1,4}/g)?.join("-") || code;
            return { code: formattedCode };
        } catch (err) {
            appLogger.error({ err: err.message }, 'Pairing code request failed');
            throw new Error('Failed to request pairing code: ' + err.message);
        }
    }

    async function sendMessageToGroup(chatId, message, filePath = null, options = {}) {
        appLogger.info({ chatId }, 'Sending WhatsApp message to group');

        let files = [];
        if (filePath) {
            const rawFiles = Array.isArray(filePath) ? filePath : [filePath];
            files = rawFiles.map(item => {
                if (typeof item === 'string') {
                    return { path: item, originalName: path.basename(item) };
                }
                return item;
            });
        }

        if (isMockMode) {
            appLogger.debug({ chatId }, 'Mock WhatsApp send');
            return { success: true, messageId: 'mock_msg_id' };
        }

        if (connectionStatus !== 'CONNECTED' || !sock) {
            throw new Error('WhatsApp client is not connected. Please scan the QR code or use phone pairing to link your device first.');
        }

        try {
            let targetId = chatId;
            if (!chatId.includes('@')) {
                targetId = `${chatId}@g.us`;
            }

            // Fetch group participants for @all / @everyone mentions
            let mentions = [];
            const shouldMentionAll = Boolean(options.mentionAll || (message && /@(all|everyone)\b/i.test(message)));
            if (shouldMentionAll && targetId.endsWith('@g.us')) {
                try {
                    const groupMeta = await sock.groupMetadata(targetId);
                    if (groupMeta && Array.isArray(groupMeta.participants)) {
                        mentions = groupMeta.participants.map(p => p.id).filter(Boolean);
                        appLogger.info({ targetId, count: mentions.length }, 'Attaching WhatsApp group participant mentions');
                    }
                } catch (metaErr) {
                    appLogger.warn({ targetId, err: metaErr.message }, 'Failed to fetch WhatsApp group participants for mention');
                }
            }

            const mentionOptions = {
                ...(mentions.length > 0 ? { mentions } : {}),
                ...(shouldMentionAll ? { mentionAll: true } : {})
            };

            let sentMsg;
            let primaryMsg;
            if (files.length > 0 && fs.existsSync(files[0].path)) {
                const data = fs.readFileSync(files[0].path);
                const mimeType = getMimeType(files[0].path);

                if (mimeType.startsWith('image/')) {
                    sentMsg = await sock.sendMessage(targetId, {
                        image: data,
                        caption: message,
                        ...mentionOptions
                    });
                } else if (mimeType.startsWith('video/')) {
                    sentMsg = await sock.sendMessage(targetId, {
                        video: data,
                        caption: message,
                        ...mentionOptions
                    });
                } else {
                    sentMsg = await sock.sendMessage(targetId, {
                        document: data,
                        mimetype: mimeType,
                        fileName: files[0].originalName,
                        caption: message,
                        ...mentionOptions
                    });
                }
                primaryMsg = sentMsg;

                // Send remaining files in parallel
                const remainderSends = files.slice(1).map(async (fi) => {
                    if (!fs.existsSync(fi.path)) return;
                    const extraData = fs.readFileSync(fi.path);
                    const extraMime = getMimeType(fi.path);
                    try {
                        if (extraMime.startsWith('image/')) {
                            await sock.sendMessage(targetId, { image: extraData });
                        } else if (extraMime.startsWith('video/')) {
                            await sock.sendMessage(targetId, { video: extraData });
                        } else {
                            await sock.sendMessage(targetId, { document: extraData, mimetype: extraMime, fileName: fi.originalName });
                        }
                    } catch (err) {
                        appLogger.error({ filePath: fi.path, err: err.message }, 'Failed to send extra file to WhatsApp');
                    }
                });
                await Promise.all(remainderSends);
            } else {
                sentMsg = await sock.sendMessage(targetId, {
                    text: message,
                    ...mentionOptions
                });
                primaryMsg = sentMsg;
            }

            const msgToPin = primaryMsg || sentMsg;
            if (options.pin && msgToPin?.key) {
                try {
                    await new Promise(resolve => setTimeout(resolve, 500));
                    const pinKey = (typeof options.pin === 'object' && options.pin.key) ? options.pin.key : msgToPin.key;
                    const pinDuration = Number(options.pinDuration || (typeof options.pin === 'object' && options.pin.time)) || 604800;
                    await sock.sendMessage(targetId, {
                        pin: pinKey,
                        type: 1,
                        time: pinDuration
                    });
                    appLogger.info({ targetId, msgId: pinKey.id || msgToPin.key.id, pinDuration }, 'Pinned WhatsApp message successfully');
                } catch (pinErr) {
                    appLogger.warn({ targetId, err: pinErr.message }, 'Failed to pin WhatsApp message (check group permissions)');
                }
            }

            const msgId = sentMsg?.key?.id || 'unknown';
            return { success: true, messageId: msgId };
        } catch (err) {
            appLogger.error({ chatId, err: err.message }, 'Error sending WhatsApp message');
            throw err;
        }
    }

    async function getChats() {
        if (isMockMode || connectionStatus !== 'CONNECTED' || !sock) {
            return [
                { id: '12036329481920@g.us', name: 'General Community', isGroup: true },
                { id: '12036329483344@g.us', name: 'Announcement Community', isGroup: true }
            ];
        }

        try {
            const chats = await sock.groupFetchAllParticipating();
            const chatValues = Object.values(chats);

            const communityNames = {};
            for (const chat of chatValues) {
                if (chat.isCommunity) {
                    communityNames[chat.id] = chat.subject || chat.id;
                }
            }

            const groups = chatValues
                .filter(group => !group.isCommunity)
                .map(group => {
                    let name = group.subject || group.id;
                    if (group.isCommunityAnnounce) {
                        const parentName = communityNames[group.linkedParent] || 'Community';
                        name = `${parentName} Announcements`;
                    }
                    return {
                        id: group.id,
                        name: name,
                        isGroup: true
                    };
                });

            return groups;
        } catch (err) {
            appLogger.error({ err: err.message }, 'Error fetching WhatsApp chats');
            return [];
        }
    }

    async function restartWhatsApp() {
        appLogger.info('Restarting WhatsApp Client...');
        clearTimeout(reconnectTimer);
        if (sock) {
            try {
                sock.ev.removeAllListeners('connection.update');
                sock.ev.removeAllListeners('creds.update');
                sock.end(undefined);
            } catch (err) {
                appLogger.error({ err: err.message }, 'Error ending socket');
            }
            sock = null;
        }
        latestQr = '';
        connectionStatus = 'DISCONNECTED';
        isMockMode = false;
        broadcastStatus();
        await initWhatsApp();
    }

    async function clearSession() {
        appLogger.info('Clearing WhatsApp Session...');
        clearTimeout(reconnectTimer);
        if (sock) {
            try {
                sock.ev.removeAllListeners('connection.update');
                sock.ev.removeAllListeners('creds.update');
                sock.end(undefined);
            } catch (err) {
                appLogger.error({ err: err.message }, 'Error ending socket');
            }
            sock = null;
        }

        if (fs.existsSync(AUTH_FOLDER)) {
            try {
                fs.rmSync(AUTH_FOLDER, { recursive: true, force: true });
                appLogger.info('Baileys auth folder cleared successfully.');
            } catch (err) {
                appLogger.error({ err: err.message }, 'Failed to delete Baileys auth directory');
                throw err;
            }
        }

        try {
            const db = require('../config/database');
            if (process.env.DATABASE_URL && !db.useJsonDb()) {
                await db.query("DELETE FROM whatsapp_creds");
                appLogger.info('Database auth credentials cleared successfully.');
            }
        } catch (err) {
            appLogger.error({ err: err.message }, 'Failed to clear database auth credentials');
        }

        latestQr = '';
        connectionStatus = 'DISCONNECTED';
        isMockMode = false;
        broadcastStatus();

        // Re-initialize WhatsApp after clearing
        try {
            await initWhatsApp();
        } catch (err) {
            appLogger.error({ err: err.message }, 'WhatsApp re-initialization failed after clear session');
        }
    }

    async function forceReconnect() {
        appLogger.info('Force reconnecting WhatsApp...');
        await clearSession();
    }

    async function destroyWhatsApp() {
        appLogger.info('Shutting down WhatsApp client...');
        if (globalKeysFlush) {
            try {
                await globalKeysFlush();
            } catch (err) {
                appLogger.error({ err: err.message }, 'Error flushing final keys on destroy');
            }
        }
        if (sock) {
            try {
                sock.end(undefined);
            } catch (err) {
                appLogger.error({ err: err.message }, 'Error ending socket');
            }
            sock = null;
        }
    }

    module.exports = {
        initWhatsApp,
        sendMessageToGroup,
        getChats,
        getStatus: () => {
            if (!sock && !isMockMode && !isVercel && connectionStatus === 'DISCONNECTED') {
                initWhatsApp().catch(err => appLogger.error({ err: err.message }, 'Auto initWhatsApp on getStatus failed'));
            }
            return { status: connectionStatus, qr: latestQr, isMock: isMockMode };
        },
        isMock: () => isMockMode,
        setWsBroadcaster,
        restartWhatsApp,
        clearSession,
        forceReconnect,
        destroyWhatsApp,
        requestPairingCode
    };
}

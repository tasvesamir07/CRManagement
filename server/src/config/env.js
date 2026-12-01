const REQUIRED = ['JWT_SECRET'];
const OPTIONAL_WARN = [
    'DATABASE_URL',
    'TELEGRAM_BOT_TOKEN',
    'SMTP_HOST',
    'SUPABASE_URL',
    'GOOGLE_CLIENT_ID',
    'GOOGLE_CLIENT_SECRET',
    'GOOGLE_REDIRECT_URI',
    'WHATSAPP_RELAY_URL',
    'WHATSAPP_RELAY_SECRET',
    'FRONTEND_URL'
];

function validate() {
    let hasError = false;

    for (const key of REQUIRED) {
        if (!process.env[key]) {
            console.error(`FATAL: Required environment variable ${key} is not set.`);
            hasError = true;
        }
    }

    if (process.env.JWT_SECRET) {
        if (process.env.JWT_SECRET === 'change-me' || process.env.JWT_SECRET.length < 32) {
            console.error('FATAL: JWT_SECRET is too weak. Generate a strong secret with: node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))"');
            hasError = true;
        }
    }

    for (const key of OPTIONAL_WARN) {
        if (!process.env[key]) {
            console.warn(`WARN: ${key} is not set. Related features will be disabled or use fallback.`);
        }
    }

    // Validate Google Calendar OAuth config completeness
    const hasPartialGoogleConfig = Boolean(process.env.GOOGLE_CLIENT_ID || process.env.GOOGLE_CLIENT_SECRET || process.env.GOOGLE_REDIRECT_URI);
    const hasFullGoogleConfig = Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.GOOGLE_REDIRECT_URI);
    if (hasPartialGoogleConfig && !hasFullGoogleConfig) {
        console.error('FATAL: Google Calendar OAuth is partially configured. You must set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and GOOGLE_REDIRECT_URI together.');
        hasError = true;
    }

    // Validate WhatsApp relay config completeness
    const hasPartialWaConfig = Boolean(process.env.WHATSAPP_RELAY_URL || process.env.WHATSAPP_RELAY_SECRET);
    const hasFullWaConfig = Boolean(process.env.WHATSAPP_RELAY_URL && process.env.WHATSAPP_RELAY_SECRET);
    if (hasPartialWaConfig && !hasFullWaConfig) {
        console.error('FATAL: WhatsApp relay is partially configured. You must set WHATSAPP_RELAY_URL and WHATSAPP_RELAY_SECRET together.');
        hasError = true;
    }

    return !hasError;
}

module.exports = { validate, REQUIRED, OPTIONAL_WARN };

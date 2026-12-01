const { google } = require('googleapis');
const db = require('../config/database');
const logger = require('../config/logger');

const SCOPES = [
    'https://www.googleapis.com/auth/calendar',
    'https://www.googleapis.com/auth/calendar.events'
];

let oauth2Client = null;

function initOAuthClient() {
    // Read from process.env each time so tests can override
    const CLIENT_ID = process.env.GOOGLE_CLIENT_ID;
    const CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET;
    const REDIRECT_URI = process.env.GOOGLE_REDIRECT_URI;

    if (!CLIENT_ID || !CLIENT_SECRET || !REDIRECT_URI) {
        oauth2Client = null;
        logger.warn('Google Calendar OAuth not configured. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI.');
        return null;
    }
    oauth2Client = new google.auth.OAuth2(CLIENT_ID, CLIENT_SECRET, REDIRECT_URI);
    return oauth2Client;
}

function getOAuthClient() {
    if (!oauth2Client) {
        initOAuthClient();
    }
    return oauth2Client;
}

function getAuthUrl(userId) {
    const client = getOAuthClient();
    if (!client) {
        throw new Error('Google Calendar OAuth is not configured on the server.');
    }
    const state = String(userId || '');
    const url = client.generateAuthUrl({
        access_type: 'offline',
        scope: SCOPES,
        include_granted_scopes: true,
        state,
        prompt: 'consent' // forces refresh_token to be returned on first auth
    });
    return url;
}

async function saveTokens(userId, tokens) {
    const { access_token, refresh_token, expiry_date, scope } = tokens;
    if (!access_token) {
        throw new Error('No access token received from Google.');
    }

    const expiry = expiry_date ? new Date(expiry_date) : null;

    // Upsert tokens for this user
    await db.query(
        `INSERT INTO user_google_tokens (user_id, access_token, refresh_token, expiry_date, scope, updated_at)
         VALUES ($1, $2, $3, $4, $5, NOW())
         ON CONFLICT (user_id) DO UPDATE SET
           access_token = EXCLUDED.access_token,
           refresh_token = COALESCE(EXCLUDED.refresh_token, user_google_tokens.refresh_token),
           expiry_date = EXCLUDED.expiry_date,
           scope = EXCLUDED.scope,
           updated_at = NOW()`,
        [userId, access_token, refresh_token || null, expiry, scope || null]
    );

    logger.info({ userId }, 'Google Calendar tokens saved.');
}

async function getCredentials(userId) {
    const result = await db.query(
        'SELECT access_token, refresh_token, expiry_date FROM user_google_tokens WHERE user_id = $1',
        [userId]
    );
    if (result.rows.length === 0) {
        return null;
    }
    const row = result.rows[0];

    const client = getOAuthClient();
    if (!client) {
        return null;
    }

    client.setCredentials({
        access_token: row.access_token,
        refresh_token: row.refresh_token || undefined,
        expiry_date: row.expiry_date ? new Date(row.expiry_date).getTime() : null
    });

    return client;
}

async function hasCalendarAccess(userId) {
    const client = await getCredentials(userId);
    return client !== null;
}

async function disconnectCalendar(userId) {
    const client = await getCredentials(userId);
    if (client) {
        try {
            await client.revokeCredentials();
        } catch (err) {
            logger.warn({ err: err.message, userId }, 'Failed to revoke Google credentials');
        }
    }
    await db.query('DELETE FROM user_google_tokens WHERE user_id = $1', [userId]);
    logger.info({ userId }, 'Google Calendar disconnected.');
}

/**
 * Create a Google Calendar event for an announcement.
 * Returns the Google Calendar event ID.
 */
async function createCalendarEvent(userId, { announcementId, title, content, startDateTime, endDateTime, location, description }) {
    const client = await getCredentials(userId);
    if (!client) {
        throw new Error('Google Calendar is not connected. Please connect your Google account first.');
    }

    const calendar = google.calendar({ version: 'v3', auth: client });

    const event = {
        summary: title || 'Announcement',
        description: description || content || '',
        location: location || '',
        start: {
            dateTime: startDateTime,
            timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone
        },
        end: {
            dateTime: endDateTime,
            timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone
        }
    };

    const response = await calendar.events.insert({
        calendarId: 'primary',
        requestBody: event
    });

    const eventId = response.data.id;
    logger.info({ userId, announcementId, eventId }, 'Google Calendar event created.');

    // Store the event ID on the announcement
    await db.query(
        'UPDATE announcements SET google_calendar_event_id = $1 WHERE id = $2',
        [eventId, announcementId]
    );

    return eventId;
}

/**
 * Create or update a Google Calendar event for an announcement.
 * If the announcement already has a google_calendar_event_id, updates it.
 * Otherwise, creates a new event and stores the ID.
 */
async function createOrUpdateCalendarEvent(userId, { announcementId, eventId, title, content, startDateTime, endDateTime, location, description }) {
    if (eventId) {
        return updateCalendarEvent(userId, { announcementId, eventId, title, content, startDateTime, endDateTime, location, description });
    }
    return createCalendarEvent(userId, { announcementId, title, content, startDateTime, endDateTime, location, description });
}

/**
 * Update an existing Google Calendar event.
 */
async function updateCalendarEvent(userId, { announcementId, eventId, title, content, startDateTime, endDateTime, location, description }) {
    const client = await getCredentials(userId);
    if (!client) {
        throw new Error('Google Calendar is not connected. Please connect your Google account first.');
    }

    if (!eventId) {
        // No existing event, create one instead
        return createCalendarEvent(userId, { announcementId, title, content, startDateTime, endDateTime, location, description });
    }

    const calendar = google.calendar({ version: 'v3', auth: client });

    const event = {
        summary: title || 'Announcement',
        description: description || content || '',
        location: location || '',
        start: {
            dateTime: startDateTime,
            timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone
        },
        end: {
            dateTime: endDateTime,
            timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone
        }
    };

    await calendar.events.update({
        calendarId: 'primary',
        eventId,
        requestBody: event
    });

    logger.info({ userId, announcementId, eventId }, 'Google Calendar event updated.');
    return eventId;
}

/**
 * Delete a Google Calendar event.
 */
async function deleteCalendarEvent(userId, { announcementId, eventId }) {
    const client = await getCredentials(userId);
    if (!client) {
        // Not connected, nothing to delete
        return;
    }

    if (!eventId) {
        return;
    }

    const calendar = google.calendar({ version: 'v3', auth: client });

    try {
        await calendar.events.delete({
            calendarId: 'primary',
            eventId
        });
        logger.info({ userId, announcementId, eventId }, 'Google Calendar event deleted.');
    } catch (err) {
        // Event may already be deleted; treat as success
        if (err.code === 404 || err.message && err.message.includes('Not Found')) {
            logger.warn({ userId, announcementId, eventId }, 'Google Calendar event already deleted.');
        } else {
            throw err;
        }
    }

    // Clear the event ID from the announcement
    await db.query(
        'UPDATE announcements SET google_calendar_event_id = NULL WHERE id = $1',
        [announcementId]
    );
}

module.exports = {
    initOAuthClient,
    getOAuthClient,
    getAuthUrl,
    saveTokens,
    getCredentials,
    hasCalendarAccess,
    disconnectCalendar,
    createCalendarEvent,
    createOrUpdateCalendarEvent,
    updateCalendarEvent,
    deleteCalendarEvent
};

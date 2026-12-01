const express = require('express');
const router = express.Router();
const authMiddleware = require('../middleware/auth.middleware');
const { handleServerError, handleClientError } = require('../middleware/error.middleware');
const logger = require('../config/logger');
const googleCalendarService = require('../services/googleCalendar.service');
const announcementService = require('../services/announcement.service');
const db = require('../config/database');

/**
 * @openapi
 * /google-calendar/auth-url:
 *   get:
 *     tags: [GoogleCalendar]
 *     summary: Get Google Calendar OAuth authorization URL
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Returns the auth URL
 */
router.get('/auth-url', authMiddleware, async (req, res) => {
    try {
        const url = googleCalendarService.getAuthUrl(req.user.id);
        return res.json({ authUrl: url });
    } catch (err) {
        return handleServerError(res, err);
    }
});

/**
 * @openapi
 * /google-calendar/callback:
 *   get:
 *     tags: [GoogleCalendar]
 *     summary: Google Calendar OAuth callback
 *     description: Handles the OAuth redirect from Google, stores tokens, and redirects to frontend.
 *     parameters:
 *       - in: query
 *         name: code
 *         schema: { type: string }
 *       - in: query
 *         name: state
 *         schema: { type: string }
 *     responses:
 *       302:
 *         description: Redirects to frontend after successful auth
 */
router.get('/callback', async (req, res) => {
    try {
        const { code, state } = req.query;
        if (!code) {
            return res.status(400).send('Missing authorization code.');
        }

        const userId = parseInt(state, 10) || null;
        if (!userId) {
            return res.status(400).send('Missing user ID in state parameter.');
        }

        const client = googleCalendarService.getOAuthClient();
        if (!client) {
            return res.status(500).send('Google Calendar OAuth is not configured on the server.');
        }

        const { tokens } = await client.getToken(code);
        await googleCalendarService.saveTokens(userId, tokens);

        // Redirect to frontend success page
        const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
        return res.redirect(`${frontendUrl}/dashboard?googleCalendar=connected`);
    } catch (err) {
        logger.error({ err: err.message }, 'Google Calendar OAuth callback error');
        const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
        return res.redirect(`${frontendUrl}/dashboard?googleCalendar=error`);
    }
});

/**
 * @openapi
 * /google-calendar/status:
 *   get:
 *     tags: [GoogleCalendar]
 *     summary: Check Google Calendar connection status
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Connection status
 */
router.get('/status', authMiddleware, async (req, res) => {
    try {
        const connected = await googleCalendarService.hasCalendarAccess(req.user.id);
        return res.json({ connected });
    } catch (err) {
        return handleServerError(res, err);
    }
});

/**
 * @openapi
 * /google-calendar/disconnect:
 *   post:
 *     tags: [GoogleCalendar]
 *     summary: Disconnect Google Calendar
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Disconnected successfully
 */
router.post('/disconnect', authMiddleware, async (req, res) => {
    try {
        await googleCalendarService.disconnectCalendar(req.user.id);
        return res.json({ message: 'Google Calendar disconnected.' });
    } catch (err) {
        return handleServerError(res, err);
    }
});

/**
 * @openapi
 * /google-calendar/sync/{announcementId}:
 *   post:
 *     tags: [GoogleCalendar]
 *     summary: Sync an announcement to Google Calendar (create or update event)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: announcementId
 *         required: true
 *         schema: { type: integer }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               startDateTime:
 *                 type: string
 *                 format: date-time
 *               endDateTime:
 *                 type: string
 *                 format: date-time
 *               location:
 *                 type: string
 *     responses:
 *       200:
 *         description: Event synced
 */
router.post('/sync/:announcementId', authMiddleware, async (req, res) => {
    try {
        const announcementId = parseInt(req.params.announcementId, 10);
        const announcement = await announcementService.getAnnouncementById(announcementId);
        if (!announcement) {
            return res.status(404).json({ error: 'Announcement not found' });
        }

        const { startDateTime, endDateTime, location } = req.body;

        const eventId = await googleCalendarService.createOrUpdateCalendarEvent(
            req.user.id,
            {
                announcementId,
                title: announcement.title,
                content: announcement.content,
                startDateTime: startDateTime || announcement.scheduled_at || new Date().toISOString(),
                endDateTime: endDateTime || null,
                location: location || announcement.custom_room || '',
                description: announcement.content
            }
        );

        return res.json({ eventId, message: 'Announcement synced to Google Calendar.' });
    } catch (err) {
        return handleServerError(res, err);
    }
});

/**
 * @openapi
 * /google-calendar/{announcementId}:
 *   delete:
 *     tags: [GoogleCalendar]
 *     summary: Remove Google Calendar event for an announcement
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: announcementId
 *         required: true
 *         schema: { type: integer }
 *     responses:
 *       200:
 *         description: Calendar event removed
 */
router.delete('/:announcementId', authMiddleware, async (req, res) => {
    try {
        const announcementId = parseInt(req.params.announcementId, 10);
        const announcement = await announcementService.getAnnouncementById(announcementId);
        if (!announcement) {
            return res.status(404).json({ error: 'Announcement not found' });
        }

        await googleCalendarService.deleteCalendarEvent(req.user.id, {
            announcementId,
            eventId: announcement.google_calendar_event_id || null
        });

        return res.json({ message: 'Google Calendar event removed.' });
    } catch (err) {
        return handleServerError(res, err);
    }
});

module.exports = router;

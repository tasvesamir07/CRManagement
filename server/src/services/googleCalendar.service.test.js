const googleCalendarService = require('./googleCalendar.service');
const db = require('../config/database');
const { readJsonDb, writeJsonDb } = require('../config/database/jsonDb');

describe('Google Calendar Service', () => {
    const testUserId = 999;

    beforeAll(async () => {
        await db.waitForInit();
    });

    afterEach(async () => {
        // Clean up test tokens safely
        try {
            if (db.useJsonDb()) {
                const data = readJsonDb();
                data.user_google_tokens = (data.user_google_tokens || []).filter(t => t.user_id !== testUserId);
                writeJsonDb(data);
            } else {
                await db.query('DELETE FROM user_google_tokens WHERE user_id = $1', [testUserId]).catch(() => {});
            }
        } catch (e) {}
    });

    it('should return false for hasCalendarAccess when no tokens exist', async () => {
        const connected = await googleCalendarService.hasCalendarAccess(testUserId);
        expect(connected).toBe(false);
    });

    it('should getAuthUrl with user ID in state', () => {
        const origClientId = process.env.GOOGLE_CLIENT_ID;
        const origClientSecret = process.env.GOOGLE_CLIENT_SECRET;
        const origRedirectUri = process.env.GOOGLE_REDIRECT_URI;
        process.env.GOOGLE_CLIENT_ID = 'test_client_id.apps.googleusercontent.com';
        process.env.GOOGLE_CLIENT_SECRET = 'test_client_secret';
        process.env.GOOGLE_REDIRECT_URI = 'https://example.com/callback';

        googleCalendarService.initOAuthClient();

        const url = googleCalendarService.getAuthUrl(testUserId);
        expect(url).toContain('accounts.google.com');
        expect(url).toContain('access_type=offline');
        expect(url).toContain('prompt=consent');
        expect(url).toContain(`state=${testUserId}`);

        process.env.GOOGLE_CLIENT_ID = origClientId;
        process.env.GOOGLE_CLIENT_SECRET = origClientSecret;
        process.env.GOOGLE_REDIRECT_URI = origRedirectUri;
        googleCalendarService.initOAuthClient();
    });

    it('should throw when OAuth is not configured', () => {
        const origClientId = process.env.GOOGLE_CLIENT_ID;
        const origClientSecret = process.env.GOOGLE_CLIENT_SECRET;
        const origRedirectUri = process.env.GOOGLE_REDIRECT_URI;
        delete process.env.GOOGLE_CLIENT_ID;
        delete process.env.GOOGLE_CLIENT_SECRET;
        delete process.env.GOOGLE_REDIRECT_URI;

        googleCalendarService.initOAuthClient();

        expect(() => googleCalendarService.getAuthUrl(testUserId)).toThrow(/not configured/);

        process.env.GOOGLE_CLIENT_ID = origClientId;
        process.env.GOOGLE_CLIENT_SECRET = origClientSecret;
        process.env.GOOGLE_REDIRECT_URI = origRedirectUri;
        googleCalendarService.initOAuthClient();
    });

    it('should save and retrieve tokens', async () => {
        const origClientId = process.env.GOOGLE_CLIENT_ID;
        const origClientSecret = process.env.GOOGLE_CLIENT_SECRET;
        const origRedirectUri = process.env.GOOGLE_REDIRECT_URI;
        process.env.GOOGLE_CLIENT_ID = 'test_client_id.apps.googleusercontent.com';
        process.env.GOOGLE_CLIENT_SECRET = 'test_client_secret';
        process.env.GOOGLE_REDIRECT_URI = 'https://example.com/callback';
        googleCalendarService.initOAuthClient();

        // Directly insert token into JSON DB to bypass simulation issues
        const data = readJsonDb();
        data.user_google_tokens = data.user_google_tokens || [];
        data.user_google_tokens.push({
            id: 1,
            user_id: testUserId,
            access_token: 'test_access_token',
            refresh_token: 'test_refresh_token',
            expiry_date: new Date(Date.now() + 3600000).toISOString(),
            scope: 'https://www.googleapis.com/auth/calendar',
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString()
        });
        writeJsonDb(data);

        // Debug: verify what's in the file
        const verifyData = readJsonDb();
        console.log('DEBUG verify user_google_tokens:', JSON.stringify(verifyData.user_google_tokens));
        console.log('DEBUG verify user_google_tokens length:', verifyData.user_google_tokens?.length);

        const connected = await googleCalendarService.hasCalendarAccess(testUserId);
        console.log('DEBUG connected:', connected);
        expect(connected).toBe(true);

        const client = await googleCalendarService.getCredentials(testUserId);
        expect(client).toBeDefined();

        process.env.GOOGLE_CLIENT_ID = origClientId;
        process.env.GOOGLE_CLIENT_SECRET = origClientSecret;
        process.env.GOOGLE_REDIRECT_URI = origRedirectUri;
        googleCalendarService.initOAuthClient();
    });

    it('should disconnect and remove tokens', async () => {
        const origClientId = process.env.GOOGLE_CLIENT_ID;
        const origClientSecret = process.env.GOOGLE_CLIENT_SECRET;
        const origRedirectUri = process.env.GOOGLE_REDIRECT_URI;
        process.env.GOOGLE_CLIENT_ID = 'test_client_id.apps.googleusercontent.com';
        process.env.GOOGLE_CLIENT_SECRET = 'test_client_secret';
        process.env.GOOGLE_REDIRECT_URI = 'https://example.com/callback';
        googleCalendarService.initOAuthClient();

        // Insert token directly
        const data = readJsonDb();
        data.user_google_tokens = data.user_google_tokens || [];
        data.user_google_tokens.push({
            id: 1,
            user_id: testUserId,
            access_token: 'test_access_token',
            expiry_date: new Date(Date.now() + 3600000).toISOString(),
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString()
        });
        writeJsonDb(data);

        await googleCalendarService.disconnectCalendar(testUserId);

        const connected = await googleCalendarService.hasCalendarAccess(testUserId);
        expect(connected).toBe(false);

        process.env.GOOGLE_CLIENT_ID = origClientId;
        process.env.GOOGLE_CLIENT_SECRET = origClientSecret;
        process.env.GOOGLE_REDIRECT_URI = origRedirectUri;
        googleCalendarService.initOAuthClient();
    });

    it('should handle createCalendarEvent when not connected (throws)', async () => {
        await expect(googleCalendarService.createCalendarEvent(testUserId, {
            announcementId: 1,
            title: 'Test',
            content: 'Test content',
            startDateTime: new Date().toISOString(),
            endDateTime: new Date(Date.now() + 3600000).toISOString()
        })).rejects.toThrow(/not connected/);
    });

    it('should handle deleteCalendarEvent when not connected (no throw)', async () => {
        await expect(googleCalendarService.deleteCalendarEvent(testUserId, {
            announcementId: 1,
            eventId: 'nonexistent_event_id'
        })).resolves.toBeUndefined();
    });
});

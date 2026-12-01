const db = require('../config/database');
const announcementService = require('./announcement.service');
const whatsappService = require('./whatsapp.service');
const telegramService = require('./telegram.service');
const googleCalendarService = require('./googleCalendar.service');
const { readJsonDb, writeJsonDb } = require('../config/database/jsonDb');

function setCalendarEventId(announcementId, eventId) {
    const data = readJsonDb();
    const ann = data.announcements.find(a => a.id === announcementId);
    if (ann) ann.google_calendar_event_id = eventId;
    writeJsonDb(data);
}

describe('Announcement Service - Partial Broadcast and Edit Support', () => {
    let originalIsMockWhatsapp;
    let originalIsMockTelegram;
    let originalSendMessageWhatsapp;
    let originalSendMessageTelegram;
    let userId;
    let courseId;
    let platformWhatsappId;
    let platformTelegramId;

    beforeAll(async () => {
        await db.waitForInit();

        // Save original methods
        originalIsMockWhatsapp = whatsappService.isMock;
        originalIsMockTelegram = telegramService.isMock;
        originalSendMessageWhatsapp = whatsappService.sendMessageToGroup;
        originalSendMessageTelegram = telegramService.sendMessageToGroup;

        // Override isMock to bypass mock modes check
        whatsappService.isMock = () => false;
        telegramService.isMock = () => false;
    });

    afterAll(() => {
        // Restore original methods
        whatsappService.isMock = originalIsMockWhatsapp;
        telegramService.isMock = originalIsMockTelegram;
        whatsappService.sendMessageToGroup = originalSendMessageWhatsapp;
        telegramService.sendMessageToGroup = originalSendMessageTelegram;
    });

    beforeEach(async () => {
        // Reset DB (simulate clean state)
        if (db.useJsonDb()) {
            const fs = require('fs');
            const path = require('path');
            const dbPath = path.join(__dirname, '../../../db.json');
            const parsed = JSON.parse(fs.readFileSync(dbPath, 'utf8'));
            parsed.users = [];
            parsed.courses = [];
            parsed.platforms = [];
            parsed.announcements = [];
            parsed.announcement_platforms = [];
            fs.writeFileSync(dbPath, JSON.stringify(parsed, null, 2));
        }

        // Insert test user, course, and platforms
        const userRes = await db.query(
            "INSERT INTO users (username, email, password_hash, display_name, role) VALUES ($1, $2, $3, $4, $5) RETURNING id",
            ['testcr', 'testcr@example.com', 'hash', 'Test CR', 'cr']
        );
        userId = userRes.rows[0].id;

        const courseRes = await db.query(
            "INSERT INTO courses (course_id, course_name, created_by) VALUES ($1, $2, $3) RETURNING id",
            ['CSE-101', 'Intro to CS', userId]
        );
        courseId = courseRes.rows[0].id;

        const waRes = await db.query(
            "INSERT INTO platforms (platform_name, platform_type, chat_id, is_active, created_by) VALUES ($1, $2, $3, $4, $5) RETURNING id",
            ['WhatsApp Group', 'whatsapp', 'wa-chat-123', true, userId]
        );
        platformWhatsappId = waRes.rows[0].id;

        const tgRes = await db.query(
            "INSERT INTO platforms (platform_name, platform_type, chat_id, is_active, created_by) VALUES ($1, $2, $3, $4, $5) RETURNING id",
            ['Telegram Group', 'telegram', '-10012345', true, userId]
        );
        platformTelegramId = tgRes.rows[0].id;
    });

    it('should successfully handle partial broadcast success, editing, and retry without duplication', async () => {
        // 1. Create announcement targeted at both WhatsApp and Telegram
        const announcement = await announcementService.createAnnouncement({
            title: 'Test Announcement',
            content: 'Hello CSE-101!',
            category: 'notice',
            course_id: courseId,
            created_by: userId,
            platform_ids: [platformWhatsappId, platformTelegramId]
        });

        expect(announcement).toBeDefined();
        expect(announcement.status).toBe('draft');

        // Check platform links are 'pending'
        const initialDelivery = await db.query(
            'SELECT ap.*, p.platform_name FROM announcement_platforms ap JOIN platforms p ON ap.platform_id = p.id WHERE ap.announcement_id = $1',
            [announcement.id]
        );
        expect(initialDelivery.rows.length).toBe(2);
        expect(initialDelivery.rows.every(d => d.platform_status === 'pending')).toBe(true);

        // 2. Set up services: WhatsApp succeeds, Telegram fails
        whatsappService.sendMessageToGroup = vi.fn().mockResolvedValue({ success: true, messageId: 'wa-msg-1' });
        telegramService.sendMessageToGroup = vi.fn().mockRejectedValue(new Error('Telegram connection failure'));

        // Send announcement
        const sendResult = await announcementService.sendAnnouncement(announcement.id);
        expect(sendResult.successCount).toBe(1);
        expect(sendResult.failureCount).toBe(1);

        // Verify that the announcement status is now 'partial'
        const partialAnn = await announcementService.getAnnouncementById(announcement.id);
        expect(partialAnn.status).toBe('partial');

        // Verify delivery status for each platform
        const midDelivery = await db.query(
            'SELECT ap.*, p.platform_name FROM announcement_platforms ap JOIN platforms p ON ap.platform_id = p.id WHERE ap.announcement_id = $1 ORDER BY ap.platform_id',
            [announcement.id]
        );
        const waDelivery = midDelivery.rows.find(d => d.platform_id === platformWhatsappId);
        const tgDelivery = midDelivery.rows.find(d => d.platform_id === platformTelegramId);

        expect(waDelivery.platform_status).toBe('sent');
        expect(tgDelivery.platform_status).toBe('failed');
        expect(tgDelivery.error_message).toBe('Telegram connection failure');

        // 3. Edit/Update announcement: change content, keep targeted platforms
        // It should keep the 'sent' platform untouched, reset/delete failed ones
        const updated = await announcementService.updateAnnouncement(announcement.id, {
            title: 'Test Announcement (Updated)',
            content: 'Hello CSE-101! Updated Content',
            category: 'notice',
            course_id: courseId,
            platform_ids: [platformWhatsappId, platformTelegramId]
        });

        expect(updated.title).toBe('Test Announcement (Updated)');
        expect(updated.content).toBe('Hello CSE-101! Updated Content');

        // Check announcement_platforms:
        // WhatsApp ('sent') should remain intact.
        // Telegram should be deleted and re-inserted as 'pending'.
        const afterUpdateDelivery = await db.query(
            'SELECT ap.*, p.platform_name FROM announcement_platforms ap JOIN platforms p ON ap.platform_id = p.id WHERE ap.announcement_id = $1 ORDER BY ap.platform_id',
            [announcement.id]
        );
        expect(afterUpdateDelivery.rows.length).toBe(2);
        const waUpdated = afterUpdateDelivery.rows.find(d => d.platform_id === platformWhatsappId);
        const tgUpdated = afterUpdateDelivery.rows.find(d => d.platform_id === platformTelegramId);

        expect(waUpdated.platform_status).toBe('sent');
        expect(tgUpdated.platform_status).toBe('pending');
        expect(tgUpdated.error_message).toBeNull();

        // 4. Retry broadcasting: now Telegram succeeds as well
        whatsappService.sendMessageToGroup = vi.fn().mockResolvedValue({ success: true, messageId: 'wa-msg-2' }); // should be skipped!
        telegramService.sendMessageToGroup = vi.fn().mockResolvedValue({ success: true, messageId: 'tg-msg-1' });

        const retryResult = await announcementService.sendAnnouncement(announcement.id);
        expect(retryResult.successCount).toBe(2); // 1 already sent (skipped but counted as success) + 1 newly sent
        expect(retryResult.failureCount).toBe(0);

        // Verify whatsapp sendMessageToGroup was NOT called on retry (skipped)
        expect(whatsappService.sendMessageToGroup).not.toHaveBeenCalled();
        // Verify telegram sendMessageToGroup WAS called
        expect(telegramService.sendMessageToGroup).toHaveBeenCalled();

        // Verify overall status is now 'sent'
        const finalAnn = await announcementService.getAnnouncementById(announcement.id);
        expect(finalAnn.status).toBe('sent');

        const finalDelivery = await db.query(
            'SELECT ap.*, p.platform_name FROM announcement_platforms ap JOIN platforms p ON ap.platform_id = p.id WHERE ap.announcement_id = $1 ORDER BY ap.platform_id',
            [announcement.id]
        );
        expect(finalDelivery.rows.every(d => d.platform_status === 'sent')).toBe(true);
    });

    it('should prepend @all / @everyone mention token when the channel is in metadata.mention_all_platform_ids', async () => {
        const announcement = await announcementService.createAnnouncement({
            title: 'Announcement with Mentions',
            content: 'Hello Everyone',
            category: 'notice',
            course_id: courseId,
            created_by: userId,
            platform_ids: [platformWhatsappId, platformTelegramId],
            metadata: {
                mention_all_platform_ids: [platformWhatsappId]
            }
        });

        whatsappService.sendMessageToGroup = vi.fn().mockResolvedValue({ success: true, messageId: 'wa-1' });
        telegramService.sendMessageToGroup = vi.fn().mockResolvedValue({ success: true, messageId: 'tg-1' });

        await announcementService.sendAnnouncement(announcement.id);

        // WhatsApp channel flagged for @all mention should receive the @all prefix
        expect(whatsappService.sendMessageToGroup).toHaveBeenCalledWith(
            'wa-chat-123',
            expect.stringMatching(/^@all\n\nHello Everyone/),
            [],
            { mentionAll: true }
        );

        // Telegram has no @all mention - message must be unchanged
        expect(telegramService.sendMessageToGroup).toHaveBeenCalledWith('-10012345', 'Hello Everyone', []);
    });

    it('should exclude attachments for channels marked in metadata.excluded_attachment_platform_ids', async () => {
        const announcement = await announcementService.createAnnouncement({
            title: 'Announcement with Excluded Attachment Channel',
            content: 'Hello World',
            category: 'notice',
            course_id: courseId,
            created_by: userId,
            platform_ids: [platformWhatsappId, platformTelegramId],
            metadata: {
                excluded_attachment_platform_ids: [platformWhatsappId]
            }
        });

        whatsappService.sendMessageToGroup = vi.fn().mockResolvedValue({ success: true, messageId: 'wa-1' });
        telegramService.sendMessageToGroup = vi.fn().mockResolvedValue({ success: true, messageId: 'tg-1' });

        await announcementService.sendAnnouncement(announcement.id);

        // WhatsApp should be called with empty attachments array [] because platformWhatsappId is excluded
        expect(whatsappService.sendMessageToGroup).toHaveBeenCalledWith('wa-chat-123', expect.any(String), [], { mentionAll: false });
        // Telegram should be called with attachments array [] (since no file_ids attached to announcement)
        expect(telegramService.sendMessageToGroup).toHaveBeenCalledWith('-10012345', expect.any(String), []);
    });

    it('should forward pin options when channels are marked in metadata.pin_platform_ids', async () => {
        const announcement = await announcementService.createAnnouncement({
            title: 'Announcement with Pinned Channels',
            content: 'Please pin this notice',
            category: 'notice',
            course_id: courseId,
            created_by: userId,
            platform_ids: [platformWhatsappId, platformTelegramId],
            metadata: {
                pin_platform_ids: [platformWhatsappId, platformTelegramId],
                pin_duration: 604800
            }
        });

        whatsappService.sendMessageToGroup = vi.fn().mockResolvedValue({ success: true, messageId: 'wa-pin-1' });
        telegramService.sendMessageToGroup = vi.fn().mockResolvedValue({ success: true, messageId: 'tg-pin-1' });

        await announcementService.sendAnnouncement(announcement.id);

        expect(whatsappService.sendMessageToGroup).toHaveBeenCalledWith(
            'wa-chat-123',
            expect.any(String),
            [],
            { mentionAll: false, pin: true, pinDuration: 604800 }
        );
        expect(telegramService.sendMessageToGroup).toHaveBeenCalledWith(
            '-10012345',
            expect.any(String),
            [],
            { pin: true }
        );
    });

    it('should forward custom pin duration (e.g. 30 days / 2592000s) to WhatsApp service', async () => {
        const announcement = await announcementService.createAnnouncement({
            title: 'Announcement with 30-day Pin',
            content: 'Please pin this notice for 30 days',
            category: 'notice',
            course_id: courseId,
            created_by: userId,
            platform_ids: [platformWhatsappId],
            metadata: {
                pin_platform_ids: [platformWhatsappId],
                pin_duration: 2592000
            }
        });

        whatsappService.sendMessageToGroup = vi.fn().mockResolvedValue({ success: true, messageId: 'wa-pin-30d' });

        await announcementService.sendAnnouncement(announcement.id);

        expect(whatsappService.sendMessageToGroup).toHaveBeenCalledWith(
            'wa-chat-123',
            expect.any(String),
            [],
            { mentionAll: false, pin: true, pinDuration: 2592000 }
        );
    });

    describe('Google Calendar Integration', () => {
        let originalCreateCalendarEvent;
        let originalUpdateCalendarEvent;
        let originalDeleteCalendarEvent;
        let originalHasCalendarAccess;

        beforeEach(() => {
            originalHasCalendarAccess = googleCalendarService.hasCalendarAccess;
            originalCreateCalendarEvent = googleCalendarService.createOrUpdateCalendarEvent;
            originalUpdateCalendarEvent = googleCalendarService.updateCalendarEvent;
            originalDeleteCalendarEvent = googleCalendarService.deleteCalendarEvent;

            // Mock calendar as connected by default
            googleCalendarService.hasCalendarAccess = vi.fn().mockResolvedValue(true);
            googleCalendarService.createOrUpdateCalendarEvent = vi.fn().mockResolvedValue('cal_event_123');
            googleCalendarService.updateCalendarEvent = vi.fn().mockResolvedValue('cal_event_123');
            googleCalendarService.deleteCalendarEvent = vi.fn().mockResolvedValue(undefined);
        });

        afterEach(() => {
            googleCalendarService.hasCalendarAccess = originalHasCalendarAccess;
            googleCalendarService.createOrUpdateCalendarEvent = originalCreateCalendarEvent;
            googleCalendarService.updateCalendarEvent = originalUpdateCalendarEvent;
            googleCalendarService.deleteCalendarEvent = originalDeleteCalendarEvent;
        });

        it('should create calendar event when add_to_calendar is true in metadata', async () => {
            const announcement = await announcementService.createAnnouncement({
                title: 'Calendar Test',
                content: 'Test content',
                category: 'notice',
                course_id: courseId,
                created_by: userId,
                platform_ids: [platformWhatsappId],
                metadata: {
                    add_to_calendar: true,
                    calendar_start_date_time: new Date().toISOString(),
                    calendar_end_date_time: new Date(Date.now() + 3600000).toISOString(),
                    calendar_location: 'Room 101'
                }
            });

            expect(googleCalendarService.createOrUpdateCalendarEvent).toHaveBeenCalledWith(
                userId,
                expect.objectContaining({
                    announcementId: announcement.id,
                    title: 'Calendar Test',
                    content: 'Test content',
                    location: 'Room 101'
                })
            );
        });

        it('should not create calendar event when add_to_calendar is false', async () => {
            await announcementService.createAnnouncement({
                title: 'No Calendar Test',
                content: 'Test content',
                category: 'notice',
                course_id: courseId,
                created_by: userId,
                platform_ids: [platformWhatsappId],
                metadata: {
                    add_to_calendar: false
                }
            });

            expect(googleCalendarService.createOrUpdateCalendarEvent).not.toHaveBeenCalled();
        });

        it('should update calendar event on announcement update when add_to_calendar is true', async () => {
            const announcement = await announcementService.createAnnouncement({
                title: 'Original',
                content: 'Original content',
                category: 'notice',
                course_id: courseId,
                created_by: userId,
                platform_ids: [platformWhatsappId],
                metadata: {
                    add_to_calendar: true,
                    calendar_start_date_time: new Date().toISOString(),
                    calendar_end_date_time: new Date(Date.now() + 3600000).toISOString()
                }
            });

            // Manually set the event ID to simulate existing event
            setCalendarEventId(announcement.id, 'cal_event_123');

            await announcementService.updateAnnouncement(announcement.id, {
                title: 'Updated',
                content: 'Updated content',
                category: 'notice',
                course_id: courseId,
                platform_ids: [platformWhatsappId],
                metadata: {
                    add_to_calendar: true,
                    calendar_start_date_time: new Date().toISOString(),
                    calendar_end_date_time: new Date(Date.now() + 3600000).toISOString()
                }
            });

            expect(googleCalendarService.createOrUpdateCalendarEvent).toHaveBeenLastCalledWith(
                userId,
                expect.objectContaining({
                    announcementId: announcement.id,
                    eventId: 'cal_event_123',
                    title: 'Updated'
                })
            );
        });

        it('should delete calendar event when add_to_calendar is unchecked on update', async () => {
            const announcement = await announcementService.createAnnouncement({
                title: 'To Remove',
                content: 'Content',
                category: 'notice',
                course_id: courseId,
                created_by: userId,
                platform_ids: [platformWhatsappId],
                metadata: {
                    add_to_calendar: true,
                    calendar_start_date_time: new Date().toISOString(),
                    calendar_end_date_time: new Date(Date.now() + 3600000).toISOString()
                }
            });

            setCalendarEventId(announcement.id, 'cal_event_456');

            await announcementService.updateAnnouncement(announcement.id, {
                title: 'To Remove',
                content: 'Content',
                category: 'notice',
                course_id: courseId,
                platform_ids: [platformWhatsappId],
                metadata: {
                    add_to_calendar: false
                }
            });

            expect(googleCalendarService.deleteCalendarEvent).toHaveBeenCalledWith(
                userId,
                expect.objectContaining({
                    announcementId: announcement.id,
                    eventId: 'cal_event_456'
                })
            );
        });

        it('should delete calendar event when announcement is deleted', async () => {
            const announcement = await announcementService.createAnnouncement({
                title: 'To Delete',
                content: 'Content',
                category: 'notice',
                course_id: courseId,
                created_by: userId,
                platform_ids: [platformWhatsappId],
                metadata: {
                    add_to_calendar: true,
                    calendar_start_date_time: new Date().toISOString(),
                    calendar_end_date_time: new Date(Date.now() + 3600000).toISOString()
                }
            });

            setCalendarEventId(announcement.id, 'cal_event_789');

            await announcementService.deleteAnnouncement(announcement.id);

            expect(googleCalendarService.deleteCalendarEvent).toHaveBeenCalledWith(
                userId,
                expect.objectContaining({
                    announcementId: announcement.id,
                    eventId: 'cal_event_789'
                })
            );
        });

        it('should gracefully handle calendar service errors during create (announcement still saved)', async () => {
            googleCalendarService.createOrUpdateCalendarEvent = vi.fn().mockRejectedValue(new Error('Calendar API error'));

            const announcement = await announcementService.createAnnouncement({
                title: 'Calendar Error Test',
                content: 'Test content',
                category: 'notice',
                course_id: courseId,
                created_by: userId,
                platform_ids: [platformWhatsappId],
                metadata: {
                    add_to_calendar: true,
                    calendar_start_date_time: new Date().toISOString(),
                    calendar_end_date_time: new Date(Date.now() + 3600000).toISOString()
                }
            });

            // Announcement should still be created even if calendar fails
            expect(announcement).toBeDefined();
            expect(announcement.title).toBe('Calendar Error Test');
        });
    });
});

require('dotenv').config();

// === Environment Validation ===
const env = require('./src/config/env');
let envError = null;
if (!env.validate()) {
    if (process.env.VERCEL) {
        envError = new Error('FATAL: Environment validation failed');
    } else {
        process.exit(1);
    }
}

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const http = require('http');
const WebSocket = require('ws');
const url = require('url');
const crypto = require('crypto');
const nodeCron = require('node-cron');
const compression = require('compression');
const cookieParser = require('cookie-parser');
const swaggerUi = require('swagger-ui-express');
const swaggerSpec = require('./src/config/swagger');
const { csrfProtection, getCsrfTokenHandler } = require('./src/middleware/csrf.middleware');
const { errorHandler, handleServerError } = require('./src/middleware/error.middleware');

// Import services & configs
const logger = require('./src/config/logger');
const { run: runWithContext } = require('./src/config/requestContext');
logger.debug('Loading modules...');
const db = require('./src/config/database');
logger.debug('  database.js loaded');
const authService = require('./src/services/auth.service');
logger.debug('  auth.service loaded');
const whatsappService = require('./src/services/whatsapp.service');
logger.debug('  whatsapp.service loaded');
const telegramService = require('./src/services/telegram.service');
logger.debug('  telegram.service loaded');
const messengerService = require('./src/services/messenger.service');
logger.debug('  messenger.service loaded');
const fileService = require('./src/services/file.service');
logger.debug('  file.service loaded');
const announcementService = require('./src/services/announcement.service');
logger.debug('  announcement.service loaded');
const googleCalendarService = require('./src/services/googleCalendar.service');
logger.debug('  googleCalendar.service loaded');
const metrics = require('./src/services/metrics.service');
logger.debug('All modules loaded');

// Initialize Express app
const app = express();
app.set('trust proxy', 1); // trust first proxy (Render LB) for rate-limiter
const PORT = process.env.PORT || 5000;

// Request tracing — attach correlation ID to every request via AsyncLocalStorage
app.use((req, res, next) => {
  req.correlationId = req.headers['x-correlation-id'] || crypto.randomUUID();
  res.setHeader('x-correlation-id', req.correlationId);
  runWithContext({ correlationId: req.correlationId, userId: req.user?.id }, next);
});

app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    const duration = Date.now() - start;
    if (req.path.startsWith('/api')) {
      logger.debug({ method: req.method, path: req.path, status: res.statusCode, duration: `${duration}ms`, correlationId: req.correlationId }, 'API request');
    }
    const pathGroup = req.route?.path || req.path.split('?')[0];
    metrics.inc('httpRequestsTotal', req.method, pathGroup, String(res.statusCode));
    metrics.observe('httpRequestDurationMs', duration, req.method, pathGroup);
  });
  next();
});

// Security and utility middlewares
const isDev = process.env.NODE_ENV !== 'production' && !process.env.VERCEL;
app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            scriptSrc: [
                "'self'",
                "'unsafe-inline'",
                // Only allow unsafe-eval in development mode
                ...(isDev ? ["'unsafe-eval'"] : []),
            ],
            styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
            imgSrc: ["'self'", "data:", "blob:", "https:", "http:"],
            connectSrc: [
                "'self'",
                "ws:", "wss:",
                ...(isDev ? ["http://localhost:*"] : []),
                "https://fonts.googleapis.com",
                "https://fonts.gstatic.com"
            ],
            fontSrc: ["'self'", "data:", "https://fonts.gstatic.com"],
            mediaSrc: ["'self'", "blob:"],
            frameSrc: ["'none'"],
            objectSrc: ["'none'"],
            ...(!isDev ? { upgradeInsecureRequests: [] } : {}),
        }
    },
    crossOriginResourcePolicy: { policy: "cross-origin" },
    noSniff: true,
    frameguard: { action: 'deny' },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
}));
const rawCorsOrigin = (process.env.CORS_ORIGIN || 'http://localhost:5173').trim();
if (rawCorsOrigin === '*') {
    console.error('FATAL: CORS_ORIGIN cannot be wildcard (*). Specify explicit origins (comma-separated).');
    process.exit(1);
}

const allowedOriginsSet = new Set();
rawCorsOrigin.split(',').forEach(s => {
    const cleaned = s.trim().replace(/\/+$/, '');
    if (cleaned) {
        allowedOriginsSet.add(cleaned);
        try {
            const parsed = new URL(cleaned);
            if (parsed.hostname.startsWith('www.')) {
                const altHost = parsed.hostname.replace(/^www\./, '');
                allowedOriginsSet.add(`${parsed.protocol}//${altHost}${parsed.port ? ':' + parsed.port : ''}`);
            } else if (!parsed.hostname.includes('localhost') && !parsed.hostname.match(/^\d+\.\d+\.\d+\.\d+$/)) {
                allowedOriginsSet.add(`${parsed.protocol}//www.${parsed.hostname}${parsed.port ? ':' + parsed.port : ''}`);
            }
        } catch (e) {
            // Ignore invalid URL parse
        }
    }
});

app.use(cors({
    origin: (origin, cb) => {
        if (!origin) return cb(null, true);
        const cleanOrigin = origin.trim().replace(/\/+$/, '');
        if (allowedOriginsSet.has(cleanOrigin) || Array.from(allowedOriginsSet).some(o => cleanOrigin.startsWith(o))) {
            cb(null, true);
        } else {
            console.warn(`CORS blocked origin: ${origin} (allowed origins: ${Array.from(allowedOriginsSet).join(', ')})`);
            cb(null, false);
        }
    },
    credentials: true
}));
app.use(compression());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(cookieParser());
app.use(csrfProtection);
app.get(['/api/csrf-token', '/api/v1/csrf-token'], getCsrfTokenHandler);

// Static route for locally uploaded files
app.use('/uploads', express.static(fileService.uploadsDir));

// On Vercel: check startup errors first
app.use((req, res, next) => {
    if (!process.env.VERCEL) return next();
    if (envError) {
        logger.error({ err: envError }, 'Vercel environment startup error');
        return res.status(500).json({ error: 'Server initialization error' });
    }
    next();
});

// Wait for DB init (critical on Vercel cold starts)
app.use(async (req, res, next) => {
    if (!process.env.VERCEL) return next();
    try {
        await db.waitForInit();
        next();
    } catch (err) {
        return handleServerError(res, err, 'Database initialization failed');
    }
});

// Health check endpoint (supports root, legacy /api/health, and /api/v1/health)
app.get(['/health', '/api/health', '/api/v1/health'], async (req, res) => {
    const checks = {
        database: false,
        whatsapp: false,
        telegram: false,
        messenger: false,
    };
    try {
        await db.query('SELECT 1');
        checks.database = true;
    } catch (_) {}
    try {
        const ws = whatsappService.getStatus();
        checks.whatsapp = ws.status === 'CONNECTED' || ws.status === 'QR_READY';
    } catch (_) {}
    try {
        checks.telegram = !telegramService.isMock();
    } catch (_) {}
    try {
        checks.messenger = !messengerService.isMock();
    } catch (_) {}
    const allOk = Object.values(checks).every(Boolean);
    res.status(checks.database ? 200 : 503).json({
        status: allOk ? 'healthy' : 'degraded',
        time: new Date().toISOString(),
        correlationId: req.correlationId,
        uptime: process.uptime(),
        memory: process.memoryUsage(),
        services: checks,
        version: '1.0.0',
    });
});

// Metrics endpoint (Prometheus text format)
app.get('/metrics', (req, res) => {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.send(metrics.formatMetrics());
});

// Root welcome endpoint
app.get('/', (req, res) => {
    res.send('CR Announcement API Server is running successfully!');
});

// API Documentation (Swagger)
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec, {
    explorer: true,
    customSiteTitle: 'CR Announcement Dashboard API',
    customCss: '.swagger-ui .topbar { display: none }',
    swaggerOptions: {
        persistAuthorization: true,
        displayRequestDuration: true
    }
}));

// JSON version of the OpenAPI spec
app.get('/api-docs.json', (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.json(swaggerSpec);
});

// WebSocket availability check (client uses this to decide whether to connect WS)
app.get('/api/ws-available', (req, res) => {
    res.json({ available: !isVercel, reason: isVercel ? 'Vercel serverless does not support persistent WebSockets' : null });
});

// Import route modules
logger.debug('Loading route modules...');
const authRoutes = require('./src/routes/auth.routes'); logger.debug('  auth.routes loaded');
const coursesRoutes = require('./src/routes/courses.routes'); logger.debug('  courses.routes loaded');
const routinesRoutes = require('./src/routes/routines.routes'); logger.debug('  routines.routes loaded');
const platformsRoutes = require('./src/routes/platforms.routes'); logger.debug('  platforms.routes loaded');
const filesRoutes = require('./src/routes/files.routes'); logger.debug('  files.routes loaded');
const announcementsRoutes = require('./src/routes/announcements.routes'); logger.debug('  announcements.routes loaded');
const adminRoutes = require('./src/routes/admin.routes'); logger.debug('  admin.routes loaded');
const analyticsRoutes = require('./src/routes/analytics.routes'); logger.debug('  analytics.routes loaded');
const templatesRoutes = require('./src/routes/templates.routes'); logger.debug('  templates.routes loaded');
const bulkRoutes = require('./src/routes/bulk.routes'); logger.debug('  bulk.routes loaded');
const logsRoutes = require('./src/routes/logs.routes'); logger.debug('  logs.routes loaded');
const studentsRoutes = require('./src/routes/students.routes'); logger.debug('  students.routes loaded');
const examRoutinesRoutes = require('./src/routes/examRoutines.routes'); logger.debug('  examRoutines.routes loaded');
const attendanceRoutes = require('./src/routes/attendance.routes'); logger.debug('  attendance.routes loaded');
const canvaRoutes = require('./src/routes/canva.routes'); logger.debug('  canva.routes loaded');
const googleCalendarRoutes = require('./src/routes/googleCalendar.routes'); logger.debug('  googleCalendar.routes loaded');

// Mount routes (both legacy /api and versioned /api/v1)
const mountRoutes = (prefix) => {
  app.use(`${prefix}/auth`, authRoutes);
  app.use(`${prefix}/courses`, coursesRoutes);
  app.use(`${prefix}/routines`, routinesRoutes);
  app.use(`${prefix}/platforms`, platformsRoutes);
  app.use(`${prefix}/files`, filesRoutes);
  app.use(`${prefix}/announcements`, announcementsRoutes);
  app.use(`${prefix}/admin`, adminRoutes);
  app.use(`${prefix}/analytics`, analyticsRoutes);
  app.use(`${prefix}/templates`, templatesRoutes);
  app.use(`${prefix}/bulk`, bulkRoutes);
  app.use(`${prefix}/logs`, logsRoutes);
  app.use(`${prefix}/students`, studentsRoutes);
  app.use(`${prefix}/exam-routines`, examRoutinesRoutes);
  app.use(`${prefix}/attendance`, attendanceRoutes);
  app.use(`${prefix}/canva`, canvaRoutes);
  app.use(`${prefix}/google-calendar`, googleCalendarRoutes);
};
mountRoutes('/api');
mountRoutes('/api/v1');

// Error Handling Middleware
logger.debug('Mounting error middleware...');
app.use(errorHandler);

// Create HTTP server
logger.debug('Creating HTTP server...');
const server = http.createServer(app);

const isVercel = !!process.env.VERCEL;

// Create WebSocket server (skipped on Vercel as it doesn't support persistent WebSockets)
let wss = null;
const clients = new Set();

if (!isVercel) {
    wss = new WebSocket.Server({
        server,
        verifyClient: (info, cb) => {
            const query = url.parse(info.req.url, true).query;
            let token = query.token;

            if (!token && info.req.headers.cookie) {
                const cookies = info.req.headers.cookie.split(';').reduce((acc, c) => {
                    const [k, ...v] = c.trim().split('=');
                    acc[k] = v.join('=');
                    return acc;
                }, {});
                token = cookies['cr_token'];
            }

            if (!token) {
                cb(false, 401, 'Unauthorized: no token provided');
                return;
            }

            try {
                info.req.user = authService.verifyToken(token);
                cb(true);
            } catch {
                cb(false, 401, 'Unauthorized: invalid or expired token');
            }
        }
    });

    wss.on('connection', (ws, req) => {
        const wsCorrelationId = crypto.randomUUID();
        runWithContext({ correlationId: wsCorrelationId, userId: req.user?.id }, () => {
            metrics.inc('wsConnectionsTotal');
            metrics.inc('wsConnectionsCurrent');
            logger.info({ userId: req.user?.id, wsCorrelationId }, 'WebSocket client connected');
            clients.add(ws);
            ws.userId = req.user?.id;

            // Immediately send current WhatsApp status upon connection
            ws.send(JSON.stringify({
                type: 'whatsapp_status',
                data: whatsappService.getStatus()
            }));

            ws.on('close', () => {
                runWithContext({ correlationId: crypto.randomUUID(), userId: req.user?.id }, () => {
                    metrics.set('wsConnectionsCurrent', Math.max(0, clients.size - 1));
                    logger.info('WebSocket client disconnected');
                    clients.delete(ws);
                });
            });

            ws.on('error', (err) => {
                runWithContext({ correlationId: crypto.randomUUID(), userId: req.user?.id }, () => {
                    logger.error({ err }, 'WebSocket client error');
                });
            });
        });
    });
}

logger.debug('WebSocket server setup complete');

// Hook up WhatsApp service to broadcast to WS clients
whatsappService.setWsBroadcaster((payload) => {
    if (isVercel) return;
    const message = JSON.stringify(payload);
    for (const client of clients) {
        if (client.readyState === WebSocket.OPEN) {
            client.send(message);
        }
    }
});

// Hook up Announcement service to broadcast to WS clients
announcementService.setWsBroadcaster((payload) => {
    if (isVercel) return;
    const message = JSON.stringify(payload);
    for (const client of clients) {
        if (client.readyState === WebSocket.OPEN) {
            client.send(message);
        }
    }
});

// Start services (Skip WhatsApp client on Vercel as it requires persistent session/WebSocket)
// Short 2s delay after server startup to allow DB and HTTP server listeners to settle
setTimeout(() => {
    logger.info('Initializing WhatsApp, Telegram, Messenger, and Google Calendar clients...');
    if (!isVercel) {
        whatsappService.initWhatsApp();
    }
    telegramService.initTelegram();
    messengerService.initMessenger();
    googleCalendarService.initOAuthClient();
}, 2000);

// Skip active crons and recursive schedulers on Vercel as it is an ephemeral serverless environment
if (!isVercel) {
    const withBackgroundContext = (fn) => async (...args) => {
        const correlationId = `bg-${crypto.randomUUID()}`;
        await runWithContext({ correlationId }, () => fn(...args));
    };

    // Schedule daily cleanup at midnight (0 0 * * *)
    nodeCron.schedule('0 0 * * *', withBackgroundContext(async () => {
        logger.info('Running scheduled midnight file cleanup...');
        try {
            await fileService.cleanupExpiredFiles();
        } catch (err) {
            logger.error({ err }, 'Error during scheduled file cleanup');
        }
    }));

    // Process due scheduled announcements
    let scheduledProcessing = false;
    const processScheduledAnnouncements = withBackgroundContext(async () => {
        if (scheduledProcessing) return;
        scheduledProcessing = true;
        try {
            const due = await announcementService.getDueScheduledAnnouncements();
            await Promise.all(due.map(async (ann) => {
                try {
                    await announcementService.markAnnouncementSending(ann.id);
                    logger.info({ annId: ann.id, title: ann.title }, 'Sending scheduled announcement');
                    await announcementService.sendAnnouncement(ann.id);
                    logger.info({ annId: ann.id }, 'Scheduled announcement sent successfully');
                } catch (sendErr) {
                    logger.error({ annId: ann.id, err: sendErr }, 'Failed to send scheduled announcement');
                    try {
                        await announcementService.markAnnouncementFailed(ann.id);
                    } catch (markErr) {
                        logger.error({ annId: ann.id, err: markErr }, 'Failed to mark announcement as failed');
                    }
                }
            }));
        } catch (err) {
            logger.error({ err }, 'Error processing scheduled announcements');
        } finally {
            scheduledProcessing = false;
            setTimeout(processScheduledAnnouncements, 30000);
        }
    });

    processScheduledAnnouncements();
}

// Start listening (skipped on Vercel — @vercel/node runtime handles this)
logger.debug(`server.listen() reached. PORT=${PORT}, isVercel=${process.env.VERCEL ? 'yes' : 'no'}`);
if (!isVercel) {
    server.on('error', (err) => {
        console.error(`[FATAL] Server failed to bind: ${err.code || err.message}`);
        process.exit(1);
    });
    server.listen(PORT, () => {
        logger.info({ port: PORT }, 'CR Announcement Server started');
        console.log(`[BOOT] Server listening on port ${PORT}`);
    });
}

// Export Express app for Vercel
if (isVercel) {
    console.log('✅ CR Announcement server loaded on Vercel');
}
module.exports = app;

// Graceful shutdown helper
const gracefulShutdown = async (signal) => {
    logger.info({ signal }, 'Shutting down gracefully...');
    
    try {
        // Stop cron jobs
        try {
            const cronTasks = nodeCron.getTasks();
            cronTasks.forEach(task => task.stop());
            logger.info('Cron jobs stopped.');
        } catch (_) {}
        
        try {
            await whatsappService.destroyWhatsApp();
            logger.info('WhatsApp client closed.');
        } catch (err) {
            logger.error({ err }, 'Error during WhatsApp client destruction');
        }
        
        if (wss) {
            try {
                wss.close(() => logger.info('WebSocket server closed.'));
            } catch (_) {}
        }
        
        server.close(() => {
            logger.info('HTTP server closed.');
            process.exit(0);
        });
        
        setTimeout(() => {
            logger.error('Forced shutdown after timeout.');
            process.exit(1);
        }, 10000);
    } catch (err) {
        logger.error({ err }, 'Error during graceful shutdown');
        process.exit(1);
    }
};

// ---------- Crash Safety ----------
process.on('uncaughtException', (err) => {
    console.error(`[FATAL] Uncaught exception: ${err.message}\n${err.stack}`);
    gracefulShutdown('uncaughtException');
});
process.on('unhandledRejection', (reason) => {
    console.error(`[FATAL] Unhandled rejection: ${reason instanceof Error ? reason.message : reason}`);
});

// Listen for termination signals
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGUSR2', () => gracefulShutdown('SIGUSR2'));

// Trigger nodemon restart after package install

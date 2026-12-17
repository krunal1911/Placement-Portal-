require('dotenv').config();

const express   = require('express');
const session   = require('express-session');
const path      = require('path');
const helmet    = require('helmet');
const rateLimit = require('express-rate-limit');

const connectDB = require('./database/config/db');
const ExamSettings   = require('./database/models/ExamSettings');

// ─── Route Modules ────────────────────────────────────────────────────────────
const authRoutes    = require('./backend/routes/authRoutes');
const studentRoutes = require('./backend/routes/studentRoutes');
const adminRoutes   = require('./backend/routes/adminRoutes');

// ─── App Instance ─────────────────────────────────────────────────────────────
const app = express();

const Admin = require('./database/models/Admin');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');

let isSettingsInitialized = false;
let settingsInitPromise = null;

// ─── Seed Exam Settings & Migrate Schemas ─────────────────────────────────────
const initializeSettings = async () => {
    try {
        const Question = require('./database/models/Question');
        const TechnicalQuestion = require('./database/models/TechnicalQuestion');

        // Migrate existing questions to have companyName: 'General' if missing
        await Question.updateMany(
            { companyName: { $exists: false } },
            { $set: { companyName: 'General' } }
        );
        await TechnicalQuestion.updateMany(
            { companyName: { $exists: false } },
            { $set: { companyName: 'General' } }
        );

        const aptitude = await ExamSettings.findOne({ examType: 'aptitude' });
        if (!aptitude) {
            await ExamSettings.create({
                examType: 'aptitude',
                examName: 'Placement Portal - Aptitude Practice Assessment',
                duration: 20
            });
        }
        const technical = await ExamSettings.findOne({ examType: 'technical' });
        if (!technical) {
            await ExamSettings.create({
                examType: 'technical',
                examName: 'Placement Portal - Technical Programming Assessment',
                duration: 20
            });
        }

        // Seed Admins automatically
        const adminCount = await Admin.countDocuments();
        if (adminCount === 0) {
            console.log('🌱 No admins found. Seeding default admin accounts...');
            const superHashed = await bcrypt.hash("placementSuperAdmin2026!", 10);
            await Admin.create({
                username: "superadmin",
                password: superHashed,
                role: "superadmin"
            });
            const regularHashed = await bcrypt.hash("placementCompanyAdmin2026!", 10);
            await Admin.create({
                username: "admin",
                password: regularHashed,
                role: "admin"
            });
            console.log('✅ Default admins created successfully!');
        }
    } catch (err) {
        console.error('Failed to initialize settings/admins:', err);
    }
};

// ─── Database Middleware ──────────────────────────────────────────────────────
app.use(async (req, res, next) => {
    try {
        await connectDB();
        if (!isSettingsInitialized && mongoose.connection.readyState === 1) {
            if (!settingsInitPromise) {
                settingsInitPromise = initializeSettings()
                    .then(() => { isSettingsInitialized = true; })
                    .catch(err => {
                        settingsInitPromise = null;
                        console.error('Failed to initialize settings:', err);
                    });
            }
            await settingsInitPromise;
        }
    } catch (err) {
        console.error('DB middleware error:', err.message);
    }

    if (mongoose.connection.readyState !== 1) {
        if (req.method === 'POST') {
            return res.status(503).send("Database is reconnecting. Please click submit again.");
        }
    }
    next();
});

// Trust reverse proxy (Render) for rate-limiting headers
app.set('trust proxy', 1);

// ─── Security Middlewares ─────────────────────────────────────────────────────

// 1. Helmet — sets safe HTTP response headers
app.use(helmet({
    contentSecurityPolicy: false   // Disabled to allow inline scripts in HTML views
}));

// 2. Rate Limiter — blocks brute-force & spam attacks on authentication endpoints
const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,  // 15 minute window
    max: 30,                    // max 30 requests per window per IP
    message: 'Too many requests from this IP, please try again after 15 minutes.',
    standardHeaders: true,
    legacyHeaders: false,
    validate: { trustProxy: false },
    skip: () => !!process.env.VERCEL
});
app.use('/login', authLimiter);
app.use('/admin-login', authLimiter);
app.use('/register', authLimiter);



// ─── Standard Middlewares ─────────────────────────────────────────────────────
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// 3. NoSQL Sanitizer & XSS Prevention — strips MongoDB operator keys and scripts from requests
const sanitizeBody = (obj) => {
    if (!obj || typeof obj !== 'object') return;
    for (const key in obj) {
        if (key.startsWith('$') || key.includes('.')) {
            delete obj[key];
        } else if (typeof obj[key] === 'object') {
            sanitizeBody(obj[key]);
        }
    }
};

const sanitizeXSSObj = (obj) => {
    if (!obj || typeof obj !== 'object') return;
    for (const key in obj) {
        if (typeof obj[key] === 'string') {
            obj[key] = obj[key].replace(/<[^>]*>/g, '').replace(/javascript:/gi, '').trim();
        } else if (typeof obj[key] === 'object') {
            sanitizeXSSObj(obj[key]);
        }
    }
};

app.use((req, res, next) => {
    try {
        if (req.body && typeof req.body === 'object') {
            sanitizeBody(req.body);
            sanitizeXSSObj(req.body);
        }
        if (req.query && typeof req.query === 'object') {
            sanitizeXSSObj(req.query);
        }
    } catch (err) {
        console.error("Sanitize middleware warning:", err.message);
    }
    next();
});

const sessionConfig = {
    secret: process.env.SESSION_SECRET || 'placementPortalSecret',
    resave: false,
    saveUninitialized: false,
    cookie: {
        maxAge: 2 * 60 * 60 * 1000,   // 2 hours active session timeout for shared device security
        httpOnly: true,                // Prevents client-side JS from reading cookie
        secure: false,                 // Compatible across Vercel, Render and local proxies
        sameSite: 'lax'
    }
};

const memoryFallbackSession = session(sessionConfig);
let mongoSessionMiddleware = null;

// Lazily attach MongoStore once Mongoose connects so sessions use the active client
// (works reliably on both Vercel serverless and local fallback without duplicate pools).
app.use((req, res, next) => {
    if (!mongoSessionMiddleware && mongoose.connection.readyState === 1) {
        try {
            const MongoStorePkg = require('connect-mongo');
            const MongoStore = MongoStorePkg.default || MongoStorePkg.MongoStore || MongoStorePkg;
            if (MongoStore && typeof MongoStore.create === 'function') {
                const store = MongoStore.create({
                    client: mongoose.connection.getClient(),
                    ttl: 7 * 24 * 60 * 60,
                    autoRemove: 'native'
                });
                if (store.collectionP && typeof store.collectionP.catch === 'function') {
                    store.collectionP.catch(err => console.error('MongoStore index warning:', err.message));
                }
                mongoSessionMiddleware = session({ ...sessionConfig, store });
            }
        } catch (sErr) {
            console.error('MongoStore initialization warning:', sErr.message);
        }
    }
    return (mongoSessionMiddleware || memoryFallbackSession)(req, res, next);
});

// ─── Static File Serving ──────────────────────────────────────────────────────
app.use(express.static(path.join(process.cwd(), 'frontend/public')));
app.use('/uploads', express.static(path.join(process.cwd(), 'frontend/public/uploads')));

// Set custom views folder for templates
app.set('views', path.join(process.cwd(), 'frontend/views'));

const renderView = require('./backend/utils/renderView');

// Fallback default avatar when no uploaded file exists on disk
app.get('/uploads/profiles/default.png', (req, res) => {
    res.setHeader('Content-Type', 'image/svg+xml');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><rect width="128" height="128" rx="64" fill="#e2e8f0"/><circle cx="64" cy="48" r="22" fill="#94a3b8"/><path d="M24 114c4-22 20-34 40-34s36 12 40 34" fill="#94a3b8"/></svg>');
});

// Health check endpoint for uptime monitoring and quick diagnostics
app.get('/health', (req, res) => {
    res.json({
        status: 'ok',
        dbReady: mongoose.connection.readyState === 1
    });
});

// ─── Home Route ───────────────────────────────────────────────────────────────
app.get('/', (req, res) => {
    renderView(res, 'index.html');
});

// ─── Routers ──────────────────────────────────────────────────────────────────
app.use('/', authRoutes);
app.use('/', studentRoutes);
app.use('/', adminRoutes);

// ─── 404 Handler ─────────────────────────────────────────────────────────────
app.use((req, res) => {
    res.status(404);
    renderView(res, '404.html');
});

// ─── Global Error Handler ─────────────────────────────────────────────────────
app.use((err, req, res, next) => {
    console.error(err.stack);
    res.status(500);
    renderView(res, '500.html');
});

// ─── Export & Start Server ───────────────────────────────────────────────────
module.exports = app;

if (require.main === module) {
    const PORT = process.env.PORT || 3000;
    app.listen(PORT, () => {
        console.log(`✅ Server running on port ${PORT}`);
    });
}

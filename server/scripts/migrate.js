require('dotenv').config();
const { Pool } = require('pg');

function getSslConfig(url) {
    if (!url) return false;
    if (process.env.DB_SSL === 'false') return false;
    if (url.includes('localhost') || url.includes('127.0.0.1') || url.includes('sslmode=disable')) {
        return false;
    }
    return { rejectUnauthorized: false };
}

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: getSslConfig(process.env.DATABASE_URL),
    connectionTimeoutMillis: 15000,
});

pool.on('error', (err) => {
    console.error('Unexpected error on idle migration pool client:', err);
});

async function migrate() {
    if (!process.env.DATABASE_URL) {
        console.log('No DATABASE_URL set. Skipping migration.');
        return;
    }

    const client = await pool.connect();
    try {
        console.log('Running database migration...');

        await client.query(`
            CREATE TABLE IF NOT EXISTS users (
                id SERIAL PRIMARY KEY,
                username TEXT UNIQUE NOT NULL,
                email TEXT UNIQUE NOT NULL,
                password_hash TEXT NOT NULL,
                display_name TEXT,
                role TEXT DEFAULT 'cr' CHECK (role IN ('cr', 'admin')),
                is_active BOOLEAN DEFAULT true,
                two_factor_secret TEXT,
                two_factor_enabled BOOLEAN DEFAULT false,
                created_at TIMESTAMPTZ DEFAULT NOW(),
                updated_at TIMESTAMPTZ DEFAULT NOW()
            );
            CREATE TABLE IF NOT EXISTS courses (
                id SERIAL PRIMARY KEY,
                course_id TEXT NOT NULL,
                course_name TEXT NOT NULL,
                teacher_name TEXT,
                teacher_initials TEXT,
                created_by INTEGER REFERENCES users(id),
                default_platform_ids INTEGER[] DEFAULT '{}',
                is_active BOOLEAN DEFAULT true,
                created_at TIMESTAMPTZ DEFAULT NOW(),
                updated_at TIMESTAMPTZ DEFAULT NOW()
            );
            CREATE TABLE IF NOT EXISTS routines (
                id SERIAL PRIMARY KEY,
                course_id INTEGER REFERENCES courses(id),
                day_of_week TEXT NOT NULL,
                start_time TEXT NOT NULL,
                end_time TEXT NOT NULL,
                room_number TEXT,
                section TEXT DEFAULT '',
                is_active BOOLEAN DEFAULT true,
                created_at TIMESTAMPTZ DEFAULT NOW(),
                updated_at TIMESTAMPTZ DEFAULT NOW()
            );
            CREATE TABLE IF NOT EXISTS platforms (
                id SERIAL PRIMARY KEY,
                platform_name TEXT NOT NULL,
                platform_type TEXT NOT NULL,
                chat_id TEXT NOT NULL,
                description TEXT,
                created_by INTEGER,
                course_id INTEGER REFERENCES courses(id),
                is_active BOOLEAN DEFAULT true,
                created_at TIMESTAMPTZ DEFAULT NOW(),
                updated_at TIMESTAMPTZ DEFAULT NOW()
            );
            ALTER TABLE platforms DROP CONSTRAINT IF EXISTS platforms_platform_type_check;
            ALTER TABLE platforms ADD CONSTRAINT platforms_platform_type_check CHECK (platform_type IN ('whatsapp', 'telegram', 'messenger'));
            CREATE TABLE IF NOT EXISTS folders (
                id SERIAL PRIMARY KEY,
                name TEXT NOT NULL,
                course_id INTEGER REFERENCES courses(id) ON DELETE SET NULL,
                created_by INTEGER,
                created_at TIMESTAMPTZ DEFAULT NOW()
            );
            CREATE TABLE IF NOT EXISTS files (
                id SERIAL PRIMARY KEY,
                original_name TEXT NOT NULL,
                storage_path TEXT NOT NULL,
                file_type TEXT,
                file_size INTEGER,
                uploaded_by INTEGER,
                expires_at TIMESTAMPTZ,
                folder_id INTEGER REFERENCES folders(id) ON DELETE SET NULL,
                uploaded_at TIMESTAMPTZ DEFAULT NOW(),
                is_deleted BOOLEAN DEFAULT false
            );
            CREATE TABLE IF NOT EXISTS announcements (
                id SERIAL PRIMARY KEY,
                title TEXT NOT NULL,
                content TEXT NOT NULL,
                category TEXT,
                course_id INTEGER REFERENCES courses(id),
                custom_room TEXT,
                custom_time TEXT,
                file_id INTEGER,
                file_ids INTEGER[] DEFAULT '{}',
                created_by INTEGER REFERENCES users(id),
                status TEXT DEFAULT 'draft',
                scheduled_at TIMESTAMPTZ,
                sent_at TIMESTAMPTZ,
                metadata JSONB,
                created_at TIMESTAMPTZ DEFAULT NOW(),
                updated_at TIMESTAMPTZ DEFAULT NOW()
            );
            CREATE TABLE IF NOT EXISTS announcement_platforms (
                announcement_id INTEGER REFERENCES announcements(id) ON DELETE CASCADE,
                platform_id INTEGER REFERENCES platforms(id),
                platform_status TEXT DEFAULT 'pending',
                error_message TEXT,
                sent_at TIMESTAMPTZ,
                PRIMARY KEY (announcement_id, platform_id)
            );
            CREATE TABLE IF NOT EXISTS course_members (
                user_id INTEGER REFERENCES users(id),
                course_id INTEGER REFERENCES courses(id),
                role TEXT DEFAULT 'cr',
                assigned_at TIMESTAMPTZ DEFAULT NOW(),
                PRIMARY KEY (user_id, course_id)
            );
            CREATE TABLE IF NOT EXISTS otps (
                id SERIAL PRIMARY KEY,
                email TEXT NOT NULL,
                otp TEXT NOT NULL,
                type TEXT DEFAULT 'password_reset',
                expires_at TIMESTAMPTZ NOT NULL,
                used BOOLEAN DEFAULT false,
                created_at TIMESTAMPTZ DEFAULT NOW()
            );
            CREATE TABLE IF NOT EXISTS audit_logs (
                id SERIAL PRIMARY KEY,
                user_id INTEGER,
                action TEXT NOT NULL,
                entity_type TEXT,
                entity_id INTEGER,
                details TEXT,
                ip_address TEXT,
                created_at TIMESTAMPTZ DEFAULT NOW()
            );
            CREATE TABLE IF NOT EXISTS analytics_events (
                id SERIAL PRIMARY KEY,
                event_type TEXT NOT NULL,
                user_id INTEGER,
                metadata TEXT,
                created_at TIMESTAMPTZ DEFAULT NOW()
            );
            CREATE TABLE IF NOT EXISTS announcement_templates (
                id SERIAL PRIMARY KEY,
                name TEXT NOT NULL,
                description TEXT DEFAULT '',
                category TEXT DEFAULT 'notice',
                title_template TEXT NOT NULL,
                content_template TEXT NOT NULL,
                variables TEXT[] DEFAULT '{}',
                is_active BOOLEAN DEFAULT true,
                created_by INTEGER,
                created_at TIMESTAMPTZ DEFAULT NOW(),
                updated_at TIMESTAMPTZ DEFAULT NOW()
            );
            CREATE TABLE IF NOT EXISTS whatsapp_creds (
                type TEXT PRIMARY KEY,
                data JSONB NOT NULL,
                updated_at TIMESTAMPTZ DEFAULT NOW()
            );
            CREATE TABLE IF NOT EXISTS system_settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL,
                updated_at TIMESTAMPTZ DEFAULT NOW()
            );
            CREATE TABLE IF NOT EXISTS students (
                id SERIAL PRIMARY KEY,
                student_id TEXT NOT NULL UNIQUE,
                name TEXT NOT NULL,
                email TEXT,
                phone TEXT,
                batch TEXT,
                section TEXT,
                is_active BOOLEAN DEFAULT true,
                created_at TIMESTAMPTZ DEFAULT NOW(),
                updated_at TIMESTAMPTZ DEFAULT NOW()
            );
            CREATE TABLE IF NOT EXISTS student_courses (
                id SERIAL PRIMARY KEY,
                student_id INTEGER REFERENCES students(id) ON DELETE CASCADE,
                course_id INTEGER REFERENCES courses(id) ON DELETE CASCADE,
                enrolled_at TIMESTAMPTZ DEFAULT NOW(),
                UNIQUE(student_id, course_id)
            );
            CREATE TABLE IF NOT EXISTS exam_routines (
                id SERIAL PRIMARY KEY,
                course_id INTEGER REFERENCES courses(id) ON DELETE CASCADE,
                exam_type TEXT NOT NULL CHECK (exam_type IN ('mid', 'final', 'quiz', 'makeup')),
                exam_date DATE NOT NULL,
                start_time TIME NOT NULL,
                end_time TIME NOT NULL,
                room_number TEXT,
                section TEXT DEFAULT '',
                instructions TEXT,
                canva_template_id TEXT,
                is_active BOOLEAN DEFAULT true,
                created_at TIMESTAMPTZ DEFAULT NOW(),
                updated_at TIMESTAMPTZ DEFAULT NOW()
            );
            CREATE TABLE IF NOT EXISTS attendance (
                id SERIAL PRIMARY KEY,
                student_id INTEGER REFERENCES students(id) ON DELETE CASCADE,
                course_id INTEGER REFERENCES courses(id) ON DELETE CASCADE,
                exam_routine_id INTEGER REFERENCES exam_routines(id) ON DELETE SET NULL,
                date DATE NOT NULL,
                status TEXT NOT NULL CHECK (status IN ('present', 'absent')),
                marked_by INTEGER REFERENCES users(id),
                marked_at TIMESTAMPTZ DEFAULT NOW(),
                notes TEXT,
                UNIQUE(student_id, course_id, date, exam_routine_id)
            );
            CREATE TABLE IF NOT EXISTS canva_templates (
                id SERIAL PRIMARY KEY,
                name TEXT NOT NULL,
                template_type TEXT,
                canva_template_id TEXT NOT NULL,
                canva_design_id TEXT,
                dataset JSONB DEFAULT '[]',
                is_active BOOLEAN DEFAULT true,
                user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
                created_at TIMESTAMPTZ DEFAULT NOW()
            );

            CREATE TABLE IF NOT EXISTS canva_oauth_states (
                id SERIAL PRIMARY KEY,
                user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
                state TEXT NOT NULL UNIQUE,
                expires_at TIMESTAMPTZ NOT NULL
            );
            CREATE TABLE IF NOT EXISTS user_google_tokens (
                id SERIAL PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                access_token TEXT NOT NULL,
                refresh_token TEXT,
                expiry_date TIMESTAMPTZ,
                scope TEXT,
                created_at TIMESTAMPTZ DEFAULT NOW(),
                updated_at TIMESTAMPTZ DEFAULT NOW(),
                UNIQUE(user_id)
            );

            -- Alter tables for compatibility if they already exist
            ALTER TABLE announcements ADD COLUMN IF NOT EXISTS google_calendar_event_id TEXT;
            CREATE INDEX IF NOT EXISTS idx_announcements_google_calendar_event_id ON announcements(google_calendar_event_id);
            CREATE INDEX IF NOT EXISTS idx_user_google_tokens_user_id ON user_google_tokens(user_id);
            ALTER TABLE announcements DROP CONSTRAINT IF EXISTS announcements_file_id_fkey, ADD CONSTRAINT announcements_file_id_fkey FOREIGN KEY (file_id) REFERENCES files(id) ON DELETE SET NULL;
            ALTER TABLE platforms ADD COLUMN IF NOT EXISTS course_id INTEGER REFERENCES courses(id);
            ALTER TABLE courses ADD COLUMN IF NOT EXISTS default_platform_ids INTEGER[] DEFAULT '{}';
            CREATE INDEX IF NOT EXISTS idx_platforms_course_id ON platforms(course_id);
            CREATE INDEX IF NOT EXISTS idx_announcements_created_at ON announcements(created_at DESC);
            CREATE INDEX IF NOT EXISTS idx_announcements_course_id ON announcements(course_id);
            CREATE INDEX IF NOT EXISTS idx_announcements_status ON announcements(status);
            CREATE INDEX IF NOT EXISTS idx_announcement_platforms_announcement_id ON announcement_platforms(announcement_id);
            CREATE INDEX IF NOT EXISTS idx_routines_course_id ON routines(course_id);
            CREATE INDEX IF NOT EXISTS idx_exam_routines_exam_date ON exam_routines(exam_date);
            ALTER TABLE canva_templates ADD COLUMN IF NOT EXISTS user_id INTEGER REFERENCES users(id) ON DELETE CASCADE;
            ALTER TABLE canva_templates ADD COLUMN IF NOT EXISTS dataset JSONB DEFAULT '[]';
            ALTER TABLE canva_templates ALTER COLUMN template_type DROP NOT NULL;
            ALTER TABLE canva_templates DROP CONSTRAINT IF EXISTS canva_templates_template_type_check;
        `);

        // Seed default admin user if not exists.
        // Password comes from ADMIN_INITIAL_PASSWORD env (min 12 chars) or a
        // one-time random password printed to the console. Never a well-known default.
        {
            const existingAdmin = await client.query("SELECT 1 FROM users WHERE username = 'admin'");
            if (existingAdmin.rows.length === 0) {
                const bcrypt = require('bcryptjs');
                const crypto = require('crypto');
                const envPass = process.env.ADMIN_INITIAL_PASSWORD;
                const useEnvPass = !!envPass && envPass.length >= 12;
                const password = useEnvPass ? envPass : crypto.randomBytes(9).toString('base64url');
                const hash = await bcrypt.hash(password, 10);
                await client.query(
                    `INSERT INTO users (username, email, password_hash, display_name, role)
                     VALUES ('admin', 'admin@example.com', $1, 'Administrator', 'admin')
                     ON CONFLICT (username) DO NOTHING`,
                    [hash]
                );
                if (useEnvPass) {
                    console.log('Default admin created using ADMIN_INITIAL_PASSWORD.');
                } else {
                    console.log('');
                    console.log('==============================================================');
                    console.log('  ADMIN ACCOUNT CREATED WITH RANDOM PASSWORD');
                    console.log('  username: admin');
                    console.log(`  password: ${password}`);
                    console.log('  Set ADMIN_INITIAL_PASSWORD (>= 12 chars) to control this.');
                    console.log('  CHANGE THIS PASSWORD AFTER FIRST LOGIN!');
                    console.log('==============================================================');
                    console.log('');
                }
            }
        }

        console.log('Migration completed successfully.');
    } catch (err) {
        console.error('Migration failed:', err.message);
        throw err;
    } finally {
        client.release();
        await pool.end();
    }
}

migrate().catch(() => process.exit(1));

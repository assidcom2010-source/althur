const express = require('express');
const cors = require('cors');
const fetch = require('node-fetch');

const app = express();
app.use(cors());
app.use(express.json());

// ============================================
// زانیارییە نهێنییەکان (تەنها لەسەر سێرڤەر دەنوسرێن)
// ============================================
const ADMIN_USER = process.env.ADMIN_USER || 'eso';
const ADMIN_PASS = process.env.ADMIN_PASS || 'eso2020eso2020';
const BIN_ID = process.env.BIN_ID || '69ac7141ae596e708f6a2f5f';
const API_KEY = process.env.API_KEY || '$2a$10$egHvuL0PcRFYPV5N1s0JUeNl3nk7iJxTbVIRCsU6c7OYB8zwiWceK';

// توکی بەڕێوەبردنی سێشن
const ADMIN_TOKEN = 'admin-secret-token-12345';

// --------------------------------------------
// خوێندنەوە و پاشەکەوتکردن لە JSONBin
// --------------------------------------------
async function loadUsersFromJSONBin() {
    try {
        const response = await fetch(`https://api.jsonbin.io/v3/b/${BIN_ID}/latest`, {
            headers: { 'X-Master-Key': API_KEY }
        });
        if (!response.ok) {
            const errText = await response.text();
            console.error('JSONBin load failed:', response.status, errText);
            return { users: [] };
        }
        const data = await response.json();
        return data.record || { users: [] };
    } catch (error) {
        console.error('Error loading JSONBin:', error);
        return { users: [] };
    }
}

async function saveUsersToJSONBin(users) {
    try {
        const response = await fetch(`https://api.jsonbin.io/v3/b/${BIN_ID}`, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json',
                'X-Master-Key': API_KEY
            },
            body: JSON.stringify({ users: users })
        });
        if (!response.ok) {
            const errText = await response.text();
            console.error('JSONBin save failed:', response.status, errText);
            return false;
        }
        return true;
    } catch (error) {
        console.error('Error saving JSONBin:', error);
        return false;
    }
}

// ============================================
// API Endpoints
// ============================================

// 1. چوونەژوورەوەی بەکارهێنەران
app.post('/api/login', async (req, res) => {
    const { email, password } = req.body;
    const data = await loadUsersFromJSONBin();
    const users = data.users || [];

    const user = users.find(u => u.email === email && u.password === password);

    if (!user) {
        return res.status(401).json({ success: false, message: 'ئیمەیڵ یان وشەی نهێنی هەڵەیە' });
    }

    if (!user.verified && user.role !== 'admin') {
        return res.status(403).json({ success: false, message: 'ئەکاونتەکەت کۆنفێرم نەکراوە! تکایە پەیوەندی بە ئەدمینەوە بکە' });
    }

    res.json({ success: true, user });
});

// 2. خۆتۆمارکردنی بەکارهێنەران
app.post('/api/signup', async (req, res) => {
    const { name, email, password, platform } = req.body;
    const data = await loadUsersFromJSONBin();
    let users = data.users || [];

    if (users.some(u => u.email === email)) {
        return res.status(400).json({ success: false, message: 'ئەم ئیمەیڵە پێشتر تۆمارکراوە' });
    }

    const token = Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
    const newUser = {
        id: 'user_' + Date.now(),
        name,
        email,
        password,
        platform,
        joinedDate: new Date().toLocaleDateString('ku'),
        downloads: 0,
        level: 1,
        role: 'user',
        verified: false,
        token
    };

    users.push(newUser);
    const saved = await saveUsersToJSONBin(users);

    if (saved) {
        res.json({ success: true, message: 'ئەکاونت دروستکرا' });
    } else {
        res.status(500).json({ success: false, message: 'هەڵە لە دروستکردنی ئەکاونت' });
    }
});

// 3. کۆنفێرمکردنی ئیمەیڵ (لە ڕێگەی لینک)
app.post('/api/verify', async (req, res) => {
    const { userId, token } = req.body;
    const data = await loadUsersFromJSONBin();
    let users = data.users || [];

    const index = users.findIndex(u => u.id === userId && u.token === token);
    if (index !== -1) {
        users[index].verified = true;
        delete users[index].token;
        await saveUsersToJSONBin(users);
        return res.json({ success: true });
    }
    res.status(400).json({ success: false, message: 'تۆکن هەڵەیە' });
});

// 4. چوونەژوورەوەی ئەدمین
app.post('/api/admin/login', (req, res) => {
    const { username, password } = req.body;
    if (username === ADMIN_USER && password === ADMIN_PASS) {
        return res.json({
            success: true,
            message: 'بەخێربێیت بەڕێوەبەر',
            adminName: username,
            token: ADMIN_TOKEN
        });
    }
    res.status(401).json({ success: false, message: 'ناوی بەکارهێنەر یان وشەی نهێنی هەڵەیە' });
});

// 5. هێنانی بەکارهێنەران بۆ داشبۆردی ئەدمین
app.get('/api/admin/users', async (req, res) => {
    const authHeader = req.headers.authorization;
    if (authHeader !== `Bearer ${ADMIN_TOKEN}`) {
        return res.status(403).json({ success: false, message: 'دەسەڵاتت نییە' });
    }

    const data = await loadUsersFromJSONBin();
    res.json({ success: true, users: data.users || [] });
});

// 6. کۆنفێرمکردنی بەکارهێنەر بە دەستی لەلایەن ئەدمینەوە
app.post('/api/admin/verify-user', async (req, res) => {
    const authHeader = req.headers.authorization;
    if (authHeader !== `Bearer ${ADMIN_TOKEN}`) {
        return res.status(403).json({ success: false, message: 'دەسەڵاتت نییە' });
    }

    const { userId } = req.body;
    const data = await loadUsersFromJSONBin();
    let users = data.users || [];

    const userIndex = users.findIndex(u => u.id === userId);
    if (userIndex !== -1) {
        users[userIndex].verified = true;
        delete users[userIndex].token;
        await saveUsersToJSONBin(users);
        return res.json({ success: true });
    }
    res.status(404).json({ success: false, message: 'بەکارهێنەر نەدۆزرایەوە' });
});

// 7. سڕینەوەی بەکارهێنەر لەلایەن ئەدمینەوە
app.post('/api/admin/delete-user', async (req, res) => {
    const authHeader = req.headers.authorization;
    if (authHeader !== `Bearer ${ADMIN_TOKEN}`) {
        return res.status(403).json({ success: false, message: 'دەسەڵاتت نییە' });
    }

    const { userId } = req.body;
    const data = await loadUsersFromJSONBin();
    let users = data.users || [];

    users = users.filter(u => u.id !== userId);
    await saveUsersToJSONBin(users);
    res.json({ success: true });
});

// ============================================
// 8. پشکنینی کۆد (کۆدەکان تەنها لێرە لەسەر سێرڤەر دەمێننەوە)
// ============================================
// 👇 کۆدەکانی خۆت لێرە بنووسە (هەر کۆدێک لە نێوان ' ' و بە فاریزە جیا بکرێتەوە)
const VALID_CODES = [
    'CODE-1111',
    'CODE-2222',
    'CODE-3333'
];

// 👇 لینکی دابەزاندن - تەنها لەسەر سێرڤەر دەمێنێتەوە و دوای کۆدی دروست دەدرێتە بەکارهێنەر
const DOWNLOAD_LINK = 'https://www.mediafire.com/file/6rh8gj32924xnsi/GTA_San_Andreas_-_The_Definitive_Edition_kurdish.zip/file';

// ڕێگری لە حەدس کردنی کۆد: 10 هەوڵ لە خولەکێکدا بۆ هەر IP
const codeAttempts = new Map();
function tooManyAttempts(ip) {
    const now = Date.now();
    const list = (codeAttempts.get(ip) || []).filter(t => now - t < 60000);
    list.push(now);
    codeAttempts.set(ip, list);
    return list.length > 10;
}

// ڕیز بۆ ئەوەی دوو کەس لە یەک کاتدا یەک کۆد بەکار نەهێنن
let redeemQueue = Promise.resolve();

app.post('/api/redeem-code', (req, res) => {
    redeemQueue = redeemQueue.then(() => handleRedeem(req, res)).catch(err => {
        console.error('redeem error:', err);
        if (!res.headersSent) res.status(500).json({ success: false, message: 'هەڵەیەک ڕوویدا' });
    });
});

async function handleRedeem(req, res) {
    const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
    if (tooManyAttempts(ip)) {
        return res.status(429).json({ success: false, message: 'هەوڵی زۆرت دا، تکایە کەمێک چاوەڕێ بکە' });
    }

    const { userId } = req.body;
    const code = String(req.body.code || '').trim().toLowerCase();

    if (!userId || !code) {
        return res.status(400).json({ success: false, message: 'تکایە کۆدەکە بنووسە' });
    }

    const data = await loadUsersFromJSONBin();
    const users = data.users || [];

    const me = users.find(u => u.id === userId);
    if (!me) {
        return res.status(401).json({ success: false, message: 'سەرەتا بچۆ ژوورەوە' });
    }

    // ئایا ئەم کۆدە لە لیستی کۆدە دروستەکانە؟
    const isValid = VALID_CODES.some(c => c.trim().toLowerCase() === code);
    if (!isValid) {
        return res.json({ success: false, message: 'ئەم کۆدە هەڵەیە' });
    }

    // ئایا کەسێک پێشتر بەکاری هێناوە؟
    const owner = users.find(u => (u.usedCodes || []).includes(code));
    if (owner) {
        if (owner.id === me.id) {
            return res.json({ success: false, message: 'تۆ پێشتر ئەم کۆدەت بەکارهێناوە' });
        }
        return res.json({ success: false, message: 'ئەم کۆدە پێشتر بەکارهێنەرێکی تر بەکاری هێناوە' });
    }

    // تۆمارکردنی کۆدەکە بۆ ئەم بەکارهێنەرە
    me.usedCodes = [...(me.usedCodes || []), code];

    // 👇 ئەگەر دەتەوێت پاداشتێک بدەیتە بەکارهێنەر، لێرە بینووسە. نموونە:
    // me.level = (me.level || 1) + 1;

    const saved = await saveUsersToJSONBin(users);
    if (!saved) {
        return res.status(500).json({ success: false, message: 'هەڵە لە پاشەکەوتکردن' });
    }

    res.json({ success: true, unlocked: true, message: 'کۆدەکە دروستە ✅ ئێستا دەتوانیت دابەزێنیت' });
}

// ئایا ئەم بەکارهێنەرە کۆدێکی دروستی بەکارهێناوە؟ (بۆ کردنەوەی دوگمەی دابەزاندن)
async function userHasUnlocked(userId) {
    if (!userId) return false;
    const data = await loadUsersFromJSONBin();
    const user = (data.users || []).find(u => u.id === userId);
    return !!(user && (user.usedCodes || []).length > 0);
}

app.post('/api/download-status', async (req, res) => {
    const unlocked = await userHasUnlocked(req.body.userId);
    res.json({ success: true, unlocked });
});

app.post('/api/download-link', async (req, res) => {
    const unlocked = await userHasUnlocked(req.body.userId);
    if (!unlocked) {
        return res.status(403).json({ success: false, message: 'سەرەتا کۆدی دروست بنووسە' });
    }
    res.json({ success: true, link: DOWNLOAD_LINK });
});

// دەستپێکردنی سێرڤەر
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});

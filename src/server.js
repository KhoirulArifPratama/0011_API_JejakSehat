import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import mysql from 'mysql2/promise';

const app = express();
app.use(cors()); app.use(express.json());
const pool = mysql.createPool({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT || 3306), database: process.env.DB_NAME, user: process.env.DB_USER, password: process.env.DB_PASSWORD, connectionLimit: 10, waitForConnections: true, connectTimeout: 5000 });
const accessSecret = process.env.JWT_ACCESS_SECRET;
const refreshSecret = process.env.JWT_REFRESH_SECRET;
if (!accessSecret || !refreshSecret || accessSecret.startsWith('ganti_') || refreshSecret.startsWith('ganti_')) {
  throw new Error('JWT_ACCESS_SECRET dan JWT_REFRESH_SECRET wajib diisi dengan secret yang aman');
}
const hashToken = token => crypto.createHash('sha256').update(token).digest('hex');
const accessToken = user => jwt.sign({ id: user.id, role: user.role }, accessSecret, { expiresIn: '15m' });
const refreshToken = user => jwt.sign({ id: user.id }, refreshSecret, { expiresIn: '7d' });
const auth = (req, res, next) => {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) return res.status(401).json({ message: 'Authorization Bearer token wajib diisi' });
  try { req.user = jwt.verify(token, accessSecret); next(); } catch { res.status(401).json({ message: 'Access token tidak valid atau kedaluwarsa' }); }
};
const admin = (req, res, next) => req.user.role === 'ADMIN' ? next() : res.status(403).json({ message: 'Akses Admin diperlukan' });
const asyncRoute = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const validDate = value => {
  if (!value) return true;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value && date <= new Date();
};
const validPhone = value => !value || /^[0-9 +\-]+$/.test(value);
const validEmail = value => typeof value === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

app.get('/', (_, res) => res.json({ service: 'JejakSehat API', status: 'ok', message: 'Backend aktif', health: '/api/health' }));
app.get('/api/health', (_, res) => res.json({ service: 'JejakSehat API', status: 'ok' }));

app.post('/api/auth/register', asyncRoute(async (req, res) => { const nama = typeof req.body.nama === 'string' ? req.body.nama.trim() : ''; const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : ''; const password = typeof req.body.password === 'string' ? req.body.password : ''; if (nama.length < 3 || !validEmail(email) || password.length < 8) return res.status(422).json({ message: 'Nama minimal 3 karakter, email valid, dan password minimal 8 karakter' }); const [exists] = await pool.query('SELECT id FROM users WHERE email=?', [email]); if (exists.length) return res.status(409).json({ message: 'Email sudah terdaftar' }); const hash = await bcrypt.hash(password, 10); const [result] = await pool.query('INSERT INTO users (nama,email,password_hash) VALUES (?,?,?)', [nama, email, hash]); res.status(201).json({ id: result.insertId, nama, email, role: 'PASIEN' }); }));
app.post('/api/auth/login', asyncRoute(async (req, res) => { const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : ''; const password = typeof req.body.password === 'string' ? req.body.password : ''; if (!validEmail(email)) return res.status(422).json({ message: 'Format email tidak valid' }); if (password.length < 8) return res.status(422).json({ message: 'Password minimal 8 karakter' }); const [rows] = await pool.query('SELECT * FROM users WHERE email=?', [email]); const user = rows[0]; if (!user || !(await bcrypt.compare(password, user.password_hash))) return res.status(401).json({ message: 'Email atau password salah' }); const refresh = refreshToken(user); await pool.query('INSERT INTO refresh_tokens (user_id,token_hash,expires_at) VALUES (?,?,DATE_ADD(NOW(), INTERVAL 7 DAY))', [user.id, hashToken(refresh)]); res.json({ access_token: accessToken(user), refresh_token: refresh, user: { id: user.id, nama: user.nama, email: user.email, role: user.role } }); }));
app.post('/api/auth/refresh', asyncRoute(async (req, res) => { const token = req.body.refresh_token; if (!token) return res.status(401).json({ message: 'Refresh token wajib diisi' }); let payload; try { payload = jwt.verify(token, refreshSecret); } catch { return res.status(401).json({ message: 'Refresh token kedaluwarsa atau tidak valid' }); } const [rows] = await pool.query('SELECT u.* FROM users u JOIN refresh_tokens r ON r.user_id=u.id WHERE r.token_hash=? AND r.revoked=FALSE AND r.expires_at>NOW()', [hashToken(token)]); if (!rows.length || rows[0].id !== payload.id) return res.status(401).json({ message: 'Refresh token tidak valid' }); res.json({ access_token: accessToken(rows[0]) }); }));
app.post('/api/auth/logout', auth, asyncRoute(async (req, res) => { await pool.query('UPDATE refresh_tokens SET revoked=TRUE WHERE user_id=?', [req.user.id]); res.json({ message: 'Logout berhasil' }); }));
app.get('/api/auth/me', auth, asyncRoute(async (req, res) => { const [rows] = await pool.query('SELECT id,nama,email,role FROM users WHERE id=?', [req.user.id]); res.json(rows[0]); }));

app.use((err, _, res, __) => { console.error(err); res.status(500).json({ message: 'Terjadi kesalahan server' }); });
const port = Number(process.env.PORT || 3000);
app.listen(port, '0.0.0.0', () => console.log(`JejakSehat API berjalan di http://0.0.0.0:${port}`));

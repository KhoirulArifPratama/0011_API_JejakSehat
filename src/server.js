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
app.get('/api/anggota', auth, asyncRoute(async (req, res) => { const [rows] = await pool.query('SELECT * FROM anggota_keluarga WHERE user_id=? AND nama_lengkap LIKE ?', [req.user.id, `%${req.query.q || ''}%`]); res.json(rows); }));
app.post('/api/anggota', auth, asyncRoute(async (req, res) => { const { nama_lengkap, hubungan } = req.body; if (!nama_lengkap || nama_lengkap.length < 2 || !hubungan) return res.status(422).json({ message: 'Nama dan hubungan wajib diisi' }); if (!validDate(req.body.tanggal_lahir)) return res.status(422).json({ message: 'Tanggal lahir tidak boleh di masa depan' }); if (req.body.tinggi_cm != null && (req.body.tinggi_cm < 30 || req.body.tinggi_cm > 250)) return res.status(422).json({ message: 'Tinggi harus 30 sampai 250 cm' }); if (req.body.berat_kg != null && (req.body.berat_kg < 1 || req.body.berat_kg > 300)) return res.status(422).json({ message: 'Berat harus 1 sampai 300 kg' }); const [r] = await pool.query('INSERT INTO anggota_keluarga (user_id,nama_lengkap,hubungan,tanggal_lahir,jenis_kelamin,golongan_darah,tinggi_cm,berat_kg,catatan) VALUES (?,?,?,?,?,?,?,?,?)', [req.user.id,nama_lengkap,hubungan,req.body.tanggal_lahir||null,req.body.jenis_kelamin||null,req.body.golongan_darah||null,req.body.tinggi_cm||null,req.body.berat_kg||null,req.body.catatan||null]); res.status(201).json({ id:r.insertId, ...req.body }); }));
app.put('/api/anggota/:id', auth, asyncRoute(async (req, res) => { const fields = ['nama_lengkap','hubungan','tanggal_lahir','jenis_kelamin','golongan_darah','tinggi_cm','berat_kg','catatan']; const values = fields.map(f => req.body[f] ?? null); const [r] = await pool.query('UPDATE anggota_keluarga SET nama_lengkap=?,hubungan=?,tanggal_lahir=?,jenis_kelamin=?,golongan_darah=?,tinggi_cm=?,berat_kg=?,catatan=? WHERE id=? AND user_id=?', [...values, req.params.id, req.user.id]); if (!r.affectedRows) return res.status(404).json({ message: 'Anggota tidak ditemukan' }); res.json({ message: 'Anggota diperbarui' }); }));
app.delete('/api/anggota/:id', auth, asyncRoute(async (req, res) => { const [r] = await pool.query('DELETE FROM anggota_keluarga WHERE id=? AND user_id=?', [req.params.id, req.user.id]); if (!r.affectedRows) return res.status(404).json({ message: 'Anggota tidak ditemukan' }); res.status(204).end(); }));
app.get('/api/riwayat', auth, asyncRoute(async (req, res) => { const [rows] = await pool.query('SELECT r.*, a.nama_lengkap AS anggota_nama FROM riwayat_kesehatan r JOIN anggota_keluarga a ON a.id=r.anggota_id WHERE a.user_id=? AND (? = "" OR r.anggota_id=?) AND (? = "" OR r.kategori=?) AND r.nama LIKE ?', [req.user.id, req.query.anggota_id || '', req.query.anggota_id || 0, req.query.kategori || '', req.query.kategori || '', `%${req.query.q || ''}%`]); res.json(rows); }));
app.post('/api/riwayat', auth, asyncRoute(async (req, res) => { const { anggota_id, kategori, nama } = req.body; if (!anggota_id || !kategori || !nama) return res.status(422).json({ message: 'Anggota, kategori, dan nama wajib diisi' }); if (!['PENYAKIT','ALERGI'].includes(kategori)) return res.status(422).json({ message: 'Kategori harus PENYAKIT atau ALERGI' }); if (!validDate(req.body.tanggal_mulai)) return res.status(422).json({ message: 'Tanggal mulai tidak boleh di masa depan' }); if (kategori === 'ALERGI' && !req.body.tingkat_keparahan) return res.status(422).json({ message: 'Tingkat keparahan wajib untuk alergi' }); const [owner] = await pool.query('SELECT id FROM anggota_keluarga WHERE id=? AND user_id=?', [anggota_id, req.user.id]); if (!owner.length) return res.status(404).json({ message: 'Anggota tidak ditemukan' }); const [r] = await pool.query('INSERT INTO riwayat_kesehatan (anggota_id,kategori,nama,tanggal_mulai,status,tingkat_keparahan,gejala_reaksi,catatan) VALUES (?,?,?,?,?,?,?,?)', [anggota_id,kategori,nama,req.body.tanggal_mulai||null,req.body.status||'AKTIF',req.body.tingkat_keparahan||null,req.body.gejala_reaksi||null,req.body.catatan||null]); res.status(201).json({ id:r.insertId, ...req.body }); }));
app.put('/api/riwayat/:id', auth, asyncRoute(async (req, res) => { const [r] = await pool.query('UPDATE riwayat_kesehatan x JOIN anggota_keluarga a ON a.id=x.anggota_id SET x.kategori=?,x.nama=?,x.tanggal_mulai=?,x.status=?,x.tingkat_keparahan=?,x.gejala_reaksi=?,x.catatan=? WHERE x.id=? AND a.user_id=?', [req.body.kategori,req.body.nama,req.body.tanggal_mulai||null,req.body.status||'AKTIF',req.body.tingkat_keparahan||null,req.body.gejala_reaksi||null,req.body.catatan||null,req.params.id,req.user.id]); if (!r.affectedRows) return res.status(404).json({ message: 'Riwayat tidak ditemukan' }); res.json({ message: 'Riwayat diperbarui' }); }));
app.delete('/api/riwayat/:id', auth, asyncRoute(async (req, res) => { const [r] = await pool.query('DELETE r FROM riwayat_kesehatan r JOIN anggota_keluarga a ON a.id=r.anggota_id WHERE r.id=? AND a.user_id=?', [req.params.id, req.user.id]); if (!r.affectedRows) return res.status(404).json({ message: 'Riwayat tidak ditemukan' }); res.status(204).end(); }));

app.use((err, _, res, __) => { console.error(err); res.status(500).json({ message: 'Terjadi kesalahan server' }); });
const port = Number(process.env.PORT || 3000);
app.listen(port, '0.0.0.0', () => console.log(`JejakSehat API berjalan di http://0.0.0.0:${port}`));

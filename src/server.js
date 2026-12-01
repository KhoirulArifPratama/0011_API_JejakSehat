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

app.get('/', (_, res) => res.json({ service: 'JejakSehat API', status: 'ok', message: 'Backend aktif', health: '/api/health' }));
app.get('/api/health', (_, res) => res.json({ service: 'JejakSehat API', status: 'ok' }));

app.use((err, _, res, __) => { console.error(err); res.status(500).json({ message: 'Terjadi kesalahan server' }); });
const port = Number(process.env.PORT || 3000);
app.listen(port, '0.0.0.0', () => console.log(`JejakSehat API berjalan di http://0.0.0.0:${port}`));

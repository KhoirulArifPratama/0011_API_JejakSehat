# JejakSehat API

REST API untuk aplikasi JejakSehat, yaitu aplikasi Android untuk mengelola rekam medis keluarga. Repository ini khusus berisi backend; aplikasi Android berada di repository terpisah:

- Android: <https://github.com/KhoirulArifPratama/0011_JejakSehat>
- Backend: <https://github.com/KhoirulArifPratama/0011_API_JejakSehat>

## Teknologi

- Node.js 18+ dengan ES Module
- Express 4
- MySQL 8 melalui `mysql2/promise`
- JWT access token dan refresh token
- `bcryptjs` untuk hashing password
- `cors` dan `dotenv`

## Struktur Project

```text
0011_API_JejakSehat/
├── src/
│   ├── server.js        # Aplikasi Express dan seluruh endpoint
│   └── seed.js          # Seeder akun admin
├── API.md               # Kontrak endpoint lengkap
├── jejaksehat-api.http  # Contoh request manual
├── schema.sql           # Skema database MySQL
├── package.json
├── .env.example
└── README.md
```

## Prasyarat

- Node.js 18 atau lebih baru
- MySQL 8 yang berjalan

## Menjalankan

1. Instal dependency.

   ```bash
   npm install
   ```

2. Salin template environment lalu sesuaikan nilainya.

   ```bash
   copy .env.example .env
   ```

3. Buat database dan tabel.

   ```bash
   mysql -u root -p < schema.sql
   ```

4. Isi data admin dan data demo lengkap.

   ```bash
   npm run seed:demo
   ```

   Seeder demo membuat akun admin, dua akun pasien, 5 faskes, 7 anggota keluarga, 9 riwayat, 8 kunjungan, dan 9 metadata dokumen. Untuk hanya membuat akun admin, gunakan `npm run seed:admin`.

5. Jalankan server.

   ```bash
   npm start
   ```

Server berjalan di `http://localhost:3000` dengan base URL API `http://localhost:3000/api`.

## Variabel Environment

| Variabel | Contoh | Keterangan |
| --- | --- | --- |
| `PORT` | `3000` | Port server Express. |
| `DB_HOST` | `127.0.0.1` | Host MySQL. |
| `DB_PORT` | `3306` | Port MySQL. |
| `DB_NAME` | `jejaksehat` | Nama database. |
| `DB_USER` | `root` | User MySQL. |
| `DB_PASSWORD` | | Password MySQL. |
| `JWT_ACCESS_SECRET` | | Secret access token; wajib diisi dan aman. |
| `JWT_REFRESH_SECRET` | | Secret refresh token; wajib diisi dan aman. |
| `ADMIN_EMAIL` | `admin@jejaksehat.local` | Email akun admin hasil seeder. |
| `ADMIN_PASSWORD` | `Admin12345` | Password akun admin hasil seeder. |

Jangan commit file `.env`. Nilai secret yang diawali `ganti_` ditolak oleh server agar template tidak dipakai apa adanya di produksi.

## Script NPM

| Perintah | Fungsi |
| --- | --- |
| `npm start` | Menjalankan server. |
| `npm run dev` | Menjalankan server dengan mode watch. |
| `npm run seed:admin` | Membuat atau memperbarui akun admin. |
| `npm run seed:demo` | Mengisi data demo lengkap (akun, faskes, anggota, riwayat, kunjungan, dokumen). |

## Endpoint

Dokumentasi lengkap tersedia di [`API.md`](API.md). Ringkasannya:

- `POST /api/auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout`
- `GET /api/auth/me`
- CRUD `/api/anggota`, `/api/riwayat`, `/api/kunjungan`, `/api/dokumen` (khusus role PASIEN)
- `GET /api/faskes` untuk semua role, serta `POST`, `PUT`, `DELETE /api/faskes` khusus ADMIN
- `GET /api/health` untuk health check

Semua endpoint selain register, login, dan refresh memerlukan header `Authorization: Bearer <access_token>`.

## Aturan Akses dan Validasi

- Access token berlaku 15 menit; refresh token berlaku 7 hari dan disimpan sebagai hash di database.
- Logout mencabut seluruh refresh token milik pengguna.
- Role `ADMIN` hanya boleh mengelola faskes dan tidak dapat mengakses data medis pasien.
- Setiap data medis diperiksa kepemilikannya melalui `user_id` pemilik anggota keluarga.
- Faskes dengan kombinasi nama dan kota yang sama ditolak `409`.
- Nama pengguna hanya menerima huruf dan pemisah nama wajar; angka dan simbol ditolak.
- Telepon hanya menerima angka, spasi, `+`, dan `-` dengan panjang 10-15 digit; nomor HP wajib diisi saat register.
- Dokumen hanya menerima `image/jpeg` atau `image/png` dengan ukuran maksimal 5 MB.
- Tanggal lahir, tanggal mulai riwayat, dan tanggal kunjungan tidak boleh di masa depan.

Berkas gambar dokumen disimpan di perangkat Android; API hanya menyimpan metadata dokumen.

## Akun Demo

| Peran | Email | Password |
| --- | --- | --- |
| Admin | `admin@jejaksehat.local` | `Admin12345` |
| Pasien utama | `pasien@jejaksehat.local` | `Pasien12345` |
| Pasien kedua | `budi@jejaksehat.local` | `Pasien12345` |

Akun admin dibuat melalui seeder, bukan melalui endpoint register publik. Jalankan `npm run seed:demo` untuk membuat seluruh akun dan data dummy, atau `npm run seed:admin` untuk akun admin saja.

## Status Implementasi

- [x] Struktur project Express dan konfigurasi environment
- [x] Skema database MySQL
- [x] Autentikasi register, login, refresh, logout, dan profil
- [x] CRUD anggota keluarga
- [x] CRUD riwayat kesehatan
- [x] CRUD kunjungan
- [x] CRUD dokumen medis
- [x] CRUD faskes dengan pembatasan role
- [x] Seeder akun admin
- [x] Validasi input dan penanganan konflik data
- [x] Pengujian otomatis endpoint dengan database uji

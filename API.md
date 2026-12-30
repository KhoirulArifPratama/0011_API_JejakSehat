# Kontrak API JejakSehat

Base URL: `http://localhost:3000/api`

Semua respons menggunakan JSON. Endpoint selain register/login/refresh memerlukan header:

```http
Authorization: Bearer <access_token>
```

## Autentikasi

| Method | Endpoint | Keterangan |
| --- | --- | --- |
| POST | `/auth/register` | Membuat akun pasien baru. |
| POST | `/auth/login` | Mengembalikan access token dan refresh token. |
| POST | `/auth/refresh` | Memperbarui access token. |
| POST | `/auth/logout` | Mencabut refresh token aktif. |
| GET | `/auth/me` | Membaca profil pengguna terautentikasi. |

Body `POST /auth/register`: `nama` (3-100 karakter, hanya huruf dan pemisah nama wajar), `email` valid, `telepon` (wajib, 10-15 digit, boleh spasi/`+`/`-`), dan `password` (minimal 8 karakter, kombinasi huruf dan angka).

## Data Pengguna

| Method | Endpoint | Akses | Keterangan |
| --- | --- | --- | --- |
| GET | `/anggota` | PASIEN | Daftar anggota keluarga milik pengguna. |
| POST | `/anggota` | PASIEN | Menambah anggota keluarga. |
| PUT | `/anggota/:id` | PASIEN | Mengubah anggota keluarga. |
| DELETE | `/anggota/:id` | PASIEN | Menghapus anggota keluarga. |
| GET | `/riwayat` | PASIEN | Riwayat penyakit/alergi. Filter: `anggota_id`, `kategori`. |
| POST | `/riwayat` | PASIEN | Menambah riwayat kesehatan. |
| PUT | `/riwayat/:id` | PASIEN | Mengubah riwayat kesehatan. |
| DELETE | `/riwayat/:id` | PASIEN | Menghapus riwayat kesehatan. |
| GET | `/kunjungan` | PASIEN | Daftar kunjungan, diurutkan dari tanggal terbaru. |
| POST | `/kunjungan` | PASIEN | Menambah kunjungan. |
| PUT | `/kunjungan/:id` | PASIEN | Mengubah kunjungan, termasuk `riwayat_id`. |
| DELETE | `/kunjungan/:id` | PASIEN | Menghapus kunjungan. |
| GET | `/dokumen` | PASIEN | Metadata dokumen medis. |
| POST | `/dokumen` | PASIEN | Menyimpan metadata dokumen. |
| PUT | `/dokumen/:id` | PASIEN | Mengubah metadata dokumen. |
| DELETE | `/dokumen/:id` | PASIEN | Menghapus metadata dokumen. |
| GET | `/faskes` | Semua | Daftar faskes. Filter: `q` (nama/kota) dan `jenis`. |
| POST | `/faskes` | ADMIN | Menambah faskes. |
| PUT | `/faskes/:id` | ADMIN | Mengubah faskes. |
| DELETE | `/faskes/:id` | ADMIN | Menghapus faskes. |

Endpoint daftar mendukung query `q` untuk pencarian. Kepemilikan data dan role diperiksa oleh backend.

## Aturan Validasi

- `nama_lengkap` minimal 2 karakter; `hubungan` wajib diisi.
- Tanggal lahir, tanggal mulai riwayat, dan tanggal kunjungan tidak boleh di masa depan.
- Tinggi badan 30–250 cm dan berat badan 1–300 kg.
- Kategori riwayat hanya `PENYAKIT` atau `ALERGI`; alergi wajib memiliki tingkat keparahan.
- Kunjungan wajib memiliki faskes, tanggal, dan minimal salah satu dari keluhan atau diagnosis.
- Dokumen hanya menerima `image/jpeg` atau `image/png` dengan ukuran maksimal 5 MB (5120 KB).
- Nama dan kota faskes harus unik (perbandingan tanpa membedakan huruf besar/kecil).
- Telepon hanya menerima angka, spasi, `+`, dan `-`.

## Status Respons

| Status | Arti |
| --- | --- |
| 200 | Permintaan berhasil. |
| 201 | Data baru berhasil dibuat. |
| 204 | Data berhasil dihapus. |
| 401 | Token tidak ada, tidak valid, atau kedaluwarsa. |
| 403 | Role tidak memiliki akses ke data medis. |
| 404 | Data tidak ditemukan atau bukan milik pengguna. |
| 409 | Konflik data, misalnya email/faskes duplikat atau faskes masih dipakai. |
| 422 | Validasi input gagal. |
| 500 | Terjadi kesalahan server. |

## Catatan Integrasi Android

- Emulator memakai `http://10.0.2.2:3000/api/` atau `http://127.0.0.1:3000/api/` dengan `adb reverse tcp:3000 tcp:3000`.
- Saat menerima `401`, aplikasi memanggil `/auth/refresh` lalu mengulang request satu kali.
- Jika refresh gagal, token dihapus dari DataStore dan pengguna diarahkan ke layar login.
- Berkas gambar dokumen disimpan di perangkat; backend hanya menyimpan metadata.

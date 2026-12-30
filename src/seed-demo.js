import 'dotenv/config';
import bcrypt from 'bcryptjs';
import mysql from 'mysql2/promise';

/**
 * Seeder data demo JejakSehat.
 * Membuat akun admin, dua akun pasien, faskes, anggota keluarga, riwayat,
 * kunjungan, dan metadata dokumen medis yang saling terhubung.
 * Aman dijalankan berulang: data milik dua akun pasien demo akan dibuat ulang.
 */
const conn = await mysql.createConnection({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 3306),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD
});

const adminEmail = process.env.ADMIN_EMAIL || 'admin@jejaksehat.local';
const adminPassword = process.env.ADMIN_PASSWORD || 'Admin12345';
const patientEmail = 'pasien@jejaksehat.local';
const patient2Email = 'budi@jejaksehat.local';
const patientPassword = 'Pasien12345';

async function insert(sql, params = []) {
  const [result] = await conn.query(sql, params);
  return result.insertId;
}

async function ensurePhoneColumn() {
  const [cols] = await conn.query(
    `SELECT COUNT(*) AS total FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'telepon'`
  );
  if (!cols[0].total) {
    await conn.query('ALTER TABLE users ADD COLUMN telepon VARCHAR(20) NULL AFTER nama');
  }
}

async function upsertUser(nama, email, telepon, password, role) {
  const hash = await bcrypt.hash(password, 10);
  await conn.query(
    `INSERT INTO users (nama, email, telepon, password_hash, role)
     VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE nama=VALUES(nama), telepon=VALUES(telepon),
       password_hash=VALUES(password_hash), role=VALUES(role)`,
    [nama, email, telepon, hash, role]
  );
  const [rows] = await conn.query('SELECT id FROM users WHERE email=?', [email]);
  return rows[0].id;
}

async function upsertFaskes(nama, jenis, alamat, kota, telepon) {
  await conn.query(
    `INSERT INTO faskes (nama, jenis, alamat, kota, telepon) VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE jenis=VALUES(jenis), alamat=VALUES(alamat), telepon=VALUES(telepon)`,
    [nama, jenis, alamat, kota, telepon]
  );
  const [rows] = await conn.query('SELECT id FROM faskes WHERE nama=? AND kota=?', [nama, kota]);
  return rows[0].id;
}

async function addMember(userId, m) {
  return insert(
    `INSERT INTO anggota_keluarga
     (user_id, nama_lengkap, hubungan, tanggal_lahir, jenis_kelamin, golongan_darah, tinggi_cm, berat_kg, catatan)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [userId, m.nama, m.hubungan, m.lahir, m.jk, m.golDarah, m.tinggi, m.berat, m.catatan]
  );
}

async function addRiwayat(anggotaId, r) {
  return insert(
    `INSERT INTO riwayat_kesehatan
     (anggota_id, kategori, nama, tanggal_mulai, status, tingkat_keparahan, gejala_reaksi, catatan)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [anggotaId, r.kategori, r.nama, r.mulai, r.status, r.keparahan || null, r.gejala || null, r.catatan || null]
  );
}

async function addKunjungan(anggotaId, faskesId, riwayatId, k) {
  return insert(
    `INSERT INTO kunjungan
     (anggota_id, faskes_id, riwayat_id, tanggal_kunjungan, nama_dokter, keluhan, diagnosis, tindakan_terapi, catatan)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [anggotaId, faskesId, riwayatId, k.tanggal, k.dokter, k.keluhan, k.diagnosis, k.terapi, k.catatan || null]
  );
}

async function addDokumen(kunjunganId, d) {
  return insert(
    `INSERT INTO dokumen_medis
     (kunjungan_id, judul, jenis, nama_berkas, mime_type, ukuran_kb, tanggal_dokumen, catatan)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [kunjunganId, d.judul, d.jenis, d.berkas, d.mime, d.ukuran, d.tanggal, d.catatan || null]
  );
}

try {
  await ensurePhoneColumn();

  const adminId = await upsertUser('Administrator JejakSehat', adminEmail, '081200000001', adminPassword, 'ADMIN');
  const patientId = await upsertUser('Raka Pratama', patientEmail, '081234567890', patientPassword, 'PASIEN');
  const patient2Id = await upsertUser('Budi Santoso', patient2Email, '081298765432', patientPassword, 'PASIEN');

  // Bersihkan data medis milik dua pasien demo sebelum membuat ulang.
  for (const userId of [patientId, patient2Id]) {
    await conn.query(
      `DELETE d FROM dokumen_medis d
       JOIN kunjungan k ON k.id = d.kunjungan_id
       JOIN anggota_keluarga a ON a.id = k.anggota_id
       WHERE a.user_id = ?`, [userId]
    );
    await conn.query(
      `DELETE k FROM kunjungan k
       JOIN anggota_keluarga a ON a.id = k.anggota_id
       WHERE a.user_id = ?`, [userId]
    );
    await conn.query(
      `DELETE r FROM riwayat_kesehatan r
       JOIN anggota_keluarga a ON a.id = r.anggota_id
       WHERE a.user_id = ?`, [userId]
    );
    await conn.query('DELETE FROM anggota_keluarga WHERE user_id = ?', [userId]);
    await conn.query('DELETE FROM refresh_tokens WHERE user_id = ?', [userId]);
  }

  const faskes = {
    rsud: await upsertFaskes('RSUD Dr. Soetomo', 'RUMAH_SAKIT', 'Jl. Mayjen Prof. Dr. Moestopo No. 6-8', 'Surabaya', '031-5501000'),
    puskesmas: await upsertFaskes('Puskesmas Gubeng', 'PUSKESMAS', 'Jl. Raya Gubeng No. 34', 'Surabaya', '031-5031234'),
    klinik: await upsertFaskes('Klinik Sehat Sentosa', 'KLINIK', 'Jl. Diponegoro No. 21', 'Surabaya', '031-5678901'),
    lab: await upsertFaskes('Laboratorium Medika Utama', 'LABORATORIUM', 'Jl. Basuki Rahmat No. 45', 'Surabaya', '031-5312345'),
    apotek: await upsertFaskes('Apotek Sehat Bersama', 'APOTEK', 'Jl. Pemuda No. 12', 'Surabaya', '031-5123456')
  };

  // ===== Pasien utama: Raka Pratama =====
  const raka = await addMember(patientId, {
    nama: 'Raka Pratama', hubungan: 'DIRI_SENDIRI', lahir: '1995-04-12', jk: 'L',
    golDarah: 'O', tinggi: 172, berat: 68.5, catatan: 'Tidak ada riwayat operasi besar.'
  });
  const siti = await addMember(patientId, {
    nama: 'Siti Rahmawati', hubungan: 'PASANGAN', lahir: '1997-08-25', jk: 'P',
    golDarah: 'A', tinggi: 160, berat: 55.0, catatan: 'Alergi udang.'
  });
  const arka = await addMember(patientId, {
    nama: 'Arka Pratama', hubungan: 'ANAK', lahir: '2021-01-15', jk: 'L',
    golDarah: 'O', tinggi: 105, berat: 17.5, catatan: 'Anak aktif, imunisasi lengkap.'
  });
  const slamet = await addMember(patientId, {
    nama: 'Slamet Pratama', hubungan: 'ORANG_TUA', lahir: '1962-06-30', jk: 'L',
    golDarah: 'B', tinggi: 168, berat: 72.0, catatan: 'Hipertensi terkontrol.'
  });
  await addMember(patientId, {
    nama: 'Dewi Lestari', hubungan: 'SAUDARA', lahir: '1999-11-05', jk: 'P',
    golDarah: 'AB', tinggi: 158, berat: 49.0, catatan: 'Pemeriksaan rutin.'
  });

  const riwayatAsma = await addRiwayat(raka, {
    kategori: 'PENYAKIT', nama: 'Asma bronkial', mulai: '2015-03-10', status: 'TERKENDALI',
    keparahan: 'SEDANG', gejala: 'Sesak napas saat aktivitas berat', catatan: 'Menggunakan inhaler saat serangan.'
  });
  const riwayatDebu = await addRiwayat(raka, {
    kategori: 'ALERGI', nama: 'Alergi debu', mulai: '2018-07-01', status: 'AKTIF',
    keparahan: 'RINGAN', gejala: 'Bersin dan hidung tersumbat', catatan: 'Gunakan masker saat bersih-bersih.'
  });
  const riwayatUdang = await addRiwayat(siti, {
    kategori: 'ALERGI', nama: 'Alergi udang', mulai: '2010-05-20', status: 'AKTIF',
    keparahan: 'SEDANG', gejala: 'Gatal-gatal dan biduran', catatan: 'Hindari makanan laut.'
  });
  await addRiwayat(siti, {
    kategori: 'PENYAKIT', nama: 'Migrain', mulai: '2020-02-14', status: 'AKTIF',
    keparahan: 'RINGAN', gejala: 'Sakit kepala berdenyut', catatan: 'Istirahat cukup dan kurangi kafein.'
  });
  const riwayatHipertensi = await addRiwayat(slamet, {
    kategori: 'PENYAKIT', nama: 'Hipertensi', mulai: '2018-01-10', status: 'TERKENDALI',
    keparahan: 'SEDANG', gejala: 'Pusing ringan', catatan: 'Kontrol rutin tiap bulan.'
  });
  await addRiwayat(slamet, {
    kategori: 'PENYAKIT', nama: 'Diabetes melitus tipe 2', mulai: '2021-09-01', status: 'AKTIF',
    keparahan: 'SEDANG', gejala: 'Mudah lelah', catatan: 'Diet rendah gula dan olahraga ringan.'
  });
  const riwayatDbd = await addRiwayat(arka, {
    kategori: 'PENYAKIT', nama: 'Demam berdarah dengue', mulai: '2025-04-05', status: 'SEMBUH',
    keparahan: 'BERAT', gejala: 'Demam tinggi dan bintik merah', catatan: 'Riwayat rawat inap 4 hari.'
  });

  const k1 = await addKunjungan(raka, faskes.puskesmas, riwayatAsma, {
    tanggal: '2026-11-10', dokter: 'dr. Andi Wijaya', keluhan: 'Sesak napas ringan setelah olahraga',
    diagnosis: 'Asma bronkial terkendali', terapi: 'Inhaler salbutamol bila perlu', catatan: 'Kontrol 3 bulan.'
  });
  const k2 = await addKunjungan(raka, faskes.klinik, riwayatDebu, {
    tanggal: '2026-10-22', dokter: 'dr. Maya Sari', keluhan: 'Bersin pagi hari',
    diagnosis: 'Rhinitis alergi', terapi: 'Antihistamin 5 hari', catatan: 'Kurangi paparan debu.'
  });
  const k3 = await addKunjungan(siti, faskes.rsud, riwayatUdang, {
    tanggal: '2026-09-15', dokter: 'dr. Bambang Sutrisno', keluhan: 'Biduran setelah makan seafood',
    diagnosis: 'Urtikaria akut', terapi: 'Cetirizine 10 mg', catatan: 'Hindari udang.'
  });
  const k4 = await addKunjungan(slamet, faskes.rsud, riwayatHipertensi, {
    tanggal: '2026-11-20', dokter: 'dr. Ratna Dewi, Sp.PD', keluhan: 'Pusing dan tegang',
    diagnosis: 'Hipertensi terkontrol', terapi: 'Amlodipine 5 mg', catatan: 'Tekanan darah 130/85.'
  });
  const k5 = await addKunjungan(arka, faskes.puskesmas, riwayatDbd, {
    tanggal: '2025-04-08', dokter: 'dr. Andi Wijaya', keluhan: 'Demam tinggi 4 hari',
    diagnosis: 'DBD (riwayat, sudah sembuh)', terapi: 'Cairan dan paracetamol', catatan: 'Rawat inap 4 hari.'
  });
  const k6 = await addKunjungan(raka, faskes.lab, null, {
    tanggal: '2026-12-01', dokter: 'dr. Maya Sari', keluhan: 'Pemeriksaan kesehatan tahunan',
    diagnosis: 'Hasil dalam batas normal', terapi: 'Lanjutkan gaya hidup sehat', catatan: 'Kontrol 6 bulan.'
  });

  await addDokumen(k1, { judul: 'Resep inhaler asma', jenis: 'RESEP', berkas: 'resep-inhaler-2026-11.jpg', mime: 'image/jpeg', ukuran: 245, tanggal: '2026-11-10', catatan: 'Salbutamol inhaler.' });
  await addDokumen(k1, { judul: 'Edukasi asma terkendali', jenis: 'LAINNYA', berkas: 'edukasi-asma-2026-11.png', mime: 'image/png', ukuran: 180, tanggal: '2026-11-10', catatan: 'Leaflet edukasi.' });
  await addDokumen(k2, { judul: 'Resep antihistamin', jenis: 'RESEP', berkas: 'resep-antihistamin-2026-10.jpg', mime: 'image/jpeg', ukuran: 210, tanggal: '2026-10-22', catatan: 'Cetirizine.' });
  await addDokumen(k3, { judul: 'Resep urtikaria', jenis: 'RESEP', berkas: 'resep-urtikaria-2026-09.png', mime: 'image/png', ukuran: 198, tanggal: '2026-09-15', catatan: 'Antihistamin.' });
  await addDokumen(k4, { judul: 'Hasil kontrol hipertensi', jenis: 'LAINNYA', berkas: 'kontrol-hipertensi-2026-11.jpg', mime: 'image/jpeg', ukuran: 260, tanggal: '2026-11-20', catatan: 'Catatan tekanan darah.' });
  await addDokumen(k5, { judul: 'Catatan rawat inap DBD', jenis: 'LAINNYA', berkas: 'rawat-dbd-arka-2025.jpg', mime: 'image/jpeg', ukuran: 150, tanggal: '2025-04-08', catatan: 'Ringkasan rawat inap.' });
  await addDokumen(k6, { judul: 'Hasil laboratorium tahunan', jenis: 'HASIL_LAB', berkas: 'lab-tahunan-2026-12.png', mime: 'image/png', ukuran: 320, tanggal: '2026-12-01', catatan: 'Panel darah lengkap.' });

  // ===== Pasien kedua: Budi Santoso (uji isolasi data) =====
  const budi = await addMember(patient2Id, {
    nama: 'Budi Santoso', hubungan: 'DIRI_SENDIRI', lahir: '1990-02-02', jk: 'L',
    golDarah: 'A', tinggi: 175, berat: 78.0, catatan: 'Pekerja kantoran.'
  });
  const rina = await addMember(patient2Id, {
    nama: 'Rina Santoso', hubungan: 'PASANGAN', lahir: '1992-06-06', jk: 'P',
    golDarah: 'O', tinggi: 162, berat: 56.0, catatan: 'Alergi kacang.'
  });
  const riwayatGastritis = await addRiwayat(budi, {
    kategori: 'PENYAKIT', nama: 'Gastritis', mulai: '2022-03-03', status: 'AKTIF',
    keparahan: 'RINGAN', gejala: 'Nyeri ulu hati', catatan: 'Hindari makan terlambat.'
  });
  const riwayatKacang = await addRiwayat(rina, {
    kategori: 'ALERGI', nama: 'Alergi kacang', mulai: '2015-08-08', status: 'AKTIF',
    keparahan: 'BERAT', gejala: 'Sesak napas dan bengkak', catatan: 'Selalu bawa antihistamin.'
  });
  const b1 = await addKunjungan(budi, faskes.klinik, riwayatGastritis, {
    tanggal: '2026-10-05', dokter: 'dr. Maya Sari', keluhan: 'Nyeri ulu hati',
    diagnosis: 'Gastritis akut', terapi: 'Antasida 7 hari', catatan: 'Perbaiki pola makan.'
  });
  const b2 = await addKunjungan(rina, faskes.rsud, riwayatKacang, {
    tanggal: '2026-11-12', dokter: 'dr. Bambang Sutrisno', keluhan: 'Sesak setelah makan kacang',
    diagnosis: 'Reaksi alergi makanan', terapi: 'Antihistamin dan observasi', catatan: 'Edukasi menghindari kacang.'
  });
  await addDokumen(b1, { judul: 'Resep gastritis', jenis: 'RESEP', berkas: 'resep-gastritis-2026-10.jpg', mime: 'image/jpeg', ukuran: 200, tanggal: '2026-10-05' });
  await addDokumen(b2, { judul: 'Resume alergi kacang', jenis: 'LAINNYA', berkas: 'resume-alergi-kacang-2026-11.png', mime: 'image/png', ukuran: 170, tanggal: '2026-11-12', catatan: 'Ringkasan kunjungan.' });

  console.log('Data demo JejakSehat siap.');
  console.log(`Admin  : ${adminEmail} / ${adminPassword} (id ${adminId})`);
  console.log(`Pasien : ${patientEmail} / ${patientPassword} (id ${patientId})`);
  console.log(`Pasien2: ${patient2Email} / ${patientPassword} (id ${patient2Id})`);
  console.log('Faskes : 5 data | Anggota: 7 data | Riwayat: 9 data | Kunjungan: 8 data | Dokumen: 9 data');
} finally {
  await conn.end();
}

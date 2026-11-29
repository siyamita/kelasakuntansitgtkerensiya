# KelasKita — LMS Akuntansi

Aplikasi Learning Management System untuk dua jenis pengguna: **Guru** dan **Siswa**. Frontend dibangun dengan Vite + JavaScript dan backend menggunakan Supabase (Auth, PostgreSQL, dan Storage). Proyek dapat dijalankan lokal dan dideploy ke Netlify.

## Fitur yang tersedia

### Login dan akun
- Login dan registrasi dengan email serta kata sandi melalui Supabase Auth.
- Pendaftaran publik otomatis membuat akun dengan peran **Siswa**.
- Peran Guru diberikan oleh pengelola melalui Supabase agar pengguna umum tidak dapat mengangkat dirinya sendiri menjadi guru.
- Sesi login disimpan dengan mekanisme Supabase Auth.

### Guru
- Mengunggah materi pembelajaran dalam bentuk file atau tautan yang ditampilkan melalui embed.
- Membuat asesmen dengan instruksi teks, lampiran file soal, atau kuis/media tersemat.
- Menentukan mata pelajaran, nilai maksimal, dan batas waktu pengumpulan.
- Melihat kiriman siswa, membuka lampiran jawaban, memberikan nilai, dan menulis umpan balik.

### Siswa
- Melihat materi yang dibagikan guru.
- Membuka atau mengunduh file materi dan melihat tautan embed.
- Mengerjakan asesmen dengan jawaban teks, unggahan file, atau konfirmasi penyelesaian kuis tersemat.
- Memperbarui jawaban selama guru belum memberikan nilai.
- Melihat nilai dan umpan balik guru pada halaman Hasil belajar.

## 1. Persiapan Supabase

1. Buat proyek baru di [Supabase](https://supabase.com/).
2. Buka **SQL Editor** pada proyek Supabase.
3. Buka file `supabase/schema.sql` dari proyek ini, salin seluruh isinya, lalu jalankan di SQL Editor.
4. Buka **Project Settings → API** (atau **Data API / API Keys**, bergantung tampilan dashboard).
5. Salin **Project URL** dan **anon/public key** atau **publishable key**. Jangan gunakan `service_role` atau secret key di frontend.
6. Pada **Authentication → URL Configuration**, atur Site URL sesuai alamat lokal/deployment. Untuk pengembangan lokal tambahkan `http://localhost:5173` ke Redirect URLs. Setelah deploy, tambahkan domain Netlify Anda, misalnya `https://nama-situs.netlify.app/**`.
7. Untuk uji coba awal, pengelola dapat mematikan kewajiban verifikasi email pada **Authentication → Providers → Email**. Untuk penggunaan nyata, sebaiknya verifikasi email tetap diaktifkan dan SMTP disiapkan.

### Membuat akun Guru

Registrasi di halaman KelasKita selalu membuat akun Siswa. Ini disengaja sebagai kontrol keamanan. Untuk menjadikan akun tertentu sebagai Guru:

1. Daftarkan email guru melalui halaman Registrasi KelasKita seperti pengguna biasa.
2. Selesaikan verifikasi email jika fitur tersebut aktif, lalu login sekali agar profil terbentuk.
3. Buka **Supabase → SQL Editor** dan jalankan perintah berikut. Ganti email contoh dengan email guru yang terdaftar:

```sql
update public.profiles
set role = 'teacher'
where id = (
  select id from auth.users
  where lower(email) = lower('guru@sekolah.sch.id')
);
```

4. Logout dari KelasKita, lalu login kembali. Menu guru akan muncul.

Ulangi untuk setiap akun guru. Jangan memberikan akses SQL atau Supabase Dashboard kepada siswa.

## 2. Menjalankan di komputer lokal

Pastikan Node.js versi 20.19+ atau 22.12+ telah terpasang.

```bash
npm install
```

Salin `.env.example` menjadi `.env`, kemudian isi nilainya:

```env
VITE_SUPABASE_URL=https://YOUR-PROJECT.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_PUBLISHABLE_OR_ANON_KEY
```

Jalankan server lokal:

```bash
npm run dev
```

Buka alamat yang ditampilkan Vite, biasanya `http://localhost:5173`.

Untuk menguji hasil build produksi:

```bash
npm run build
npm run preview
```

## 3. Deploy ke Netlify

1. Unggah seluruh folder proyek ini ke repository GitHub.
2. Di Netlify, pilih **Add new site → Import an existing project**, lalu hubungkan repository.
3. Gunakan pengaturan build berikut:
   - **Build command:** `npm run build`
   - **Publish directory:** `dist`
4. Buka **Site configuration → Environment variables** dan tambahkan:
   - `VITE_SUPABASE_URL` = Project URL Supabase.
   - `VITE_SUPABASE_ANON_KEY` = anon/public atau publishable key Supabase.
5. Deploy atau trigger deploy ulang setelah environment variable disimpan.
6. Salin URL Netlify, lalu tambahkan ke **Authentication → URL Configuration → Redirect URLs** di Supabase.

File `netlify.toml` sudah menyertakan konfigurasi build dan fallback SPA.

## 4. Batasan dan catatan penggunaan

- Ukuran unggahan dibatasi **25 MB per file**. Batas ini dapat disesuaikan pada `supabase/schema.sql` dan kebijakan bucket Supabase.
- Tipe file yang diizinkan: PDF, dokumen/lembar kerja/presentasi Office, gambar umum, TXT, dan ZIP.
- File disimpan pada bucket privat. Aplikasi membuat signed URL yang berlaku selama satu jam untuk membuka file.
- Embed disediakan untuk domain yang diizinkan di fungsi `normalizeEmbedUrl()` pada `src/main.js`, termasuk YouTube, Google Forms/Drive, Canva, Genially, Quizizz, Wayground, Wordwall, LearningApps, Microsoft Forms, Kahoot, Padlet, dan Vimeo. Sebagian platform dapat menolak iframe karena kebijakan keamanan dari penyedia platform.
- Untuk Google Forms, gunakan tautan formulir yang dapat diakses siswa. Untuk Google Drive, pastikan izin file/link sudah diatur agar siswa dapat melihatnya.
- Pengiriman kuis eksternal tidak otomatis menarik nilai dari platform kuis. Siswa mengerjakan kuis pada embed, mengonfirmasi penyelesaian, dan guru menilai melalui KelasKita. Integrasi nilai otomatis memerlukan API resmi atau webhook dari platform kuis yang digunakan.
- Aplikasi ini belum menyediakan pengelolaan kelas/rombel, impor siswa massal, notifikasi email, atau integrasi nilai otomatis. Data materi dan asesmen saat ini tampil untuk semua akun yang sudah login pada satu ruang LMS.
- Sebelum dipakai pada skala sekolah, uji alur Guru dan Siswa dengan akun terpisah, periksa kebijakan RLS, siapkan backup database, dan atur kebijakan privasi sekolah.

## Struktur proyek

```text
kelaskita-lms/
├── index.html
├── netlify.toml
├── package.json
├── .env.example
├── .gitignore
├── README.md
├── src/
│   ├── main.js
│   └── style.css
└── supabase/
    └── schema.sql
```

## Teknologi

- Vite — development server dan build frontend.
- Vanilla JavaScript — antarmuka dan alur aplikasi.
- Supabase Auth — login dan registrasi.
- Supabase PostgreSQL + Row Level Security — penyimpanan data dan kontrol akses per peran.
- Supabase Storage — penyimpanan file privat.

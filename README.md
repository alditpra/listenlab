# ListenLab v21 untuk Cloudflare Pages

ListenLab adalah prototipe latihan menyimak bahasa Inggris berbasis SvelteKit. Setiap topik menggunakan satu rekaman yang diunggah pengelola. Pemutar mengambil rekaman dari R2 melalui aplikasi. Tidak ada pembaca teks otomatis, contoh suara perangkat, atau pemutar tautan eksternal.

## Latihan pertama

Instalasi baru memuat **30 draf dan 90 soal** beserta kosakata. File rekaman belum disertakan. Pelajar melihat katalog kosong sampai topik pertama diterbitkan. Panduan [Naskah rekaman contoh](docs/NASKAH-REKAMAN.md) berisi dialog untuk setiap topik.

1. Masuk sebagai pengelola. Buka **Topik & Audio** dari layar awal atau dari **Menu akun → Ruang pengelola**.
2. Klik ikon unggah pada draf. Pilih atau seret satu file MP3, M4A, WAV, OGG, atau AAC hingga 5 MiB. Browser harus dapat membaca durasi dan memutar format tersebut.
3. Dengarkan pratinjau. **Ganti file** memilih rekaman baru. **Batalkan pilihan** mengembalikan rekaman terakhir yang disimpan. Jika file tidak bisa dibaca, pilihan sebelumnya tetap tersedia.
4. Periksa aksen, judul, kosakata opsional, dan soal. Untuk impor CSV, gunakan kolom `tipe,pertanyaan,opsi_a,opsi_b,opsi_c,jawaban_benar`. Soal benar/salah memakai dua pilihan. Soal lain memakai tiga pilihan.
5. Pilih **Periksa → Buka tampilan pelajar** untuk mencoba latihan tanpa menyimpan nilai. Pilih **Simpan Draf** untuk menyimpan pekerjaan secara privat, atau **Terbitkan** untuk memasukkannya ke katalog.

Di editor, file baru dikirim saat draf disimpan atau topik diterbitkan. Opsi unggah cepat di menu baris langsung menyimpan rekaman. Saat mengubah topik yang sudah terbit, gunakan editor dan simpan sebagai revisi agar pelajar tetap memakai versi lama sampai revisi diterbitkan.

## Kuis dan hasil

Selama kuis, pilihan ditandai benar atau salah. Setelah soal terakhir, layar hasil menampilkan jumlah jawaban benar dan status kelulusan. Semua jawaban harus benar untuk lulus. Pelajar dapat memutar ulang rekaman utuh dengan kecepatan sebelumnya, mengulang kuis, kembali ke katalog atau pindah ke topik berikutnya jika tersedia. Hasil akhir tidak menampilkan daftar jawaban, pembahasan, atau cuplikan. Kosakata tetap tersedia dari katalog dan riwayat setelah kuis selesai.

## Memperbarui instalasi lama

Ekstrak ke folder baru dan pertahankan konfigurasi proyek, binding `DB` dan `AUDIO`, serta `AUTH_SECRET` asli. Cadangkan D1 dan R2 sebelum memperbarui. Gunakan instalasi lokal yang sama jika ingin mempertahankan data lokal. Folder `.wrangler/state` berisi data lokal dan tidak disertakan dalam ZIP.

Migrasi `0004_recordings_only.sql` mengembalikan topik tanpa file unggahan ke draf, termasuk topik yang sebelumnya hanya memakai teks atau tautan. Topik yang telah memakai rekaman tetap pada status sebelumnya. Akun, versi soal, dan riwayat nilai dipertahankan. Tabel materi awal dari versi lama tetap tersedia untuk riwayat migrasi. Aplikasi mengabaikan isian pembahasan lama saat membaca katalog.

`npm run dev` menerapkan migrasi lokal dan `npm run deploy` menerapkan migrasi produksi. Pada rilis lewat Git, jalankan `npm run db:remote` pada target yang sesuai sebelum menerbitkan kode. Jangan mengatur ulang katalog untuk menerapkan migrasi.

## Mulai dari komputer sendiri

Gunakan Node.js 24 LTS dan npm. Buka terminal di folder yang memuat `package.json`. Gunakan `npm ci` agar versi dependensi mengikuti `package-lock.json` dalam ZIP.

```sh
npm ci
npm run check
npm run dev
```

Buka [ListenLab lokal](http://127.0.0.1:8788). Perintah `dev` membuat `.dev.vars` lokal sekali, membangun frontend, menerapkan migrasi D1 lokal, lalu menjalankan Pages Functions dengan D1 dan R2 lokal. Jika Wrangler menampilkan konfirmasi migrasi, periksa bahwa targetnya lokal. Perubahan kode frontend akan terlihat setelah proses ini dijalankan ulang.

Untuk pengembangan dengan pemuatan ulang otomatis, biarkan server lokal tetap aktif, lalu jalankan `npm run dev:ui` di terminal kedua. Buka URL yang ditampilkan Vite. Permintaan `/api` diteruskan ke port 8788.

### Menjadi pengelola lokal

Daftarkan akun melalui **Masuk → Daftar**. Pastikan pendaftarannya berhasil dan Anda sedang masuk ke akun yang benar. Di terminal kedua, ganti contoh email berikut dengan alamat yang baru didaftarkan.

```sh
npm run admin:local -- saya@example.com
```

Muat ulang halaman. Pilih **Menu akun → Ruang pengelola**. Semua akun baru mendapat peran pelajar. Tombol masuk dengan akun contoh dari prototipe telah dihapus.

## Terbitkan proyek baru

Gunakan akun Cloudflare yang sudah mengaktifkan R2. Pilih nama Pages yang unik, misalnya `listenlab-kelas-saya`. Skrip akan membuat proyek Pages Direct Upload, database D1, dan bucket R2 pada akun yang dipilih. Cek akun dengan `whoami` sebelum menjalankan penyiapan.

```sh
npx wrangler login
npx wrangler whoami
npm run setup -- listenlab-kelas-saya
npm run deploy
```

- `setup` menulis nama proyek, UUID D1, dan nama bucket ke `wrangler.json`. Binding database bernama `DB` dan binding bucket bernama `AUDIO`. Bucket tetap privat.
- `setup` membuat secret `AUTH_SECRET` khusus produksi di Pages dan menyimpan salinannya di `.listenlab/production-secret.txt`. Pindahkan salinan ke pengelola kata sandi. Jangan membagikan folder `.listenlab`, `.dev.vars`, `.wrangler`, atau kredensial Cloudflare.
- **Jaga nilai AUTH_SECRET tetap sama.** Secret tersebut dipakai saat memverifikasi kata sandi. Jika diganti, akun yang sudah ada perlu mengatur ulang kredensial. Fitur reset kata sandi melalui email belum tersedia.
- Jika koneksi terhenti, jalankan kembali `setup` dengan nama yang sama dari folder yang sama. Skrip melanjutkan tahap yang belum ditandai selesai di `.listenlab/setup.json`. Jika resource sudah tercipta tetapi penanda belum tertulis, gunakan konfigurasi manual di bawah.
- `deploy` menjalankan tes Node, build SvelteKit, kompilasi Functions, migrasi D1 produksi yang belum diterapkan, lalu `wrangler pages deploy build` untuk cabang produksi `main`. Periksa target D1 pada konfirmasi migrasi. Jalankan perintah dari akar proyek agar Wrangler menyertakan folder `functions/`.
- Buka URL Pages yang dicetak Wrangler. Periksa menu **Pengelola → Cadangan Data → Uji koneksi** atau buka `/api/health`. Respons yang diharapkan memuat `database`, `audio`, dan `accounts`, semuanya bernilai `true`.
- Untuk pembaruan berikutnya cukup jalankan `npm run deploy`. Migrasi materi awal memakai nomor versi sehingga tidak diulang pada setiap rilis.

**Pengelola produksi** harus didaftarkan pada URL produksi. Hanya beri akses ke akun yang sudah Anda daftarkan dan periksa sendiri. Email di aplikasi belum melalui verifikasi kepemilikan. Jika email sudah dipakai orang lain, jangan promosikan akun tersebut.

```sh
npm run admin -- saya@example.com
```

Muat ulang halaman produksi, lalu buka **Menu akun → Ruang pengelola**. Perintah `admin` memakai D1 produksi. Akun dan rekaman lokal terpisah dari produksi. Jangan gunakan akun lokal sebagai bukti kepemilikan akun produksi.

### Jika proyek Pages, D1, atau R2 sudah ada

Lewati `setup` untuk resource yang sudah ada. Sesuaikan nama proyek dan cabang produksi dengan konfigurasi Anda. Gunakan database yang disiapkan khusus untuk ListenLab.

1. Buka `wrangler.json`. Isi `name`, `d1_databases[0].database_name`, `d1_databases[0].database_id` dan `r2_buckets[0].bucket_name`. Pertahankan nama binding `DB` dan `AUDIO`. Gunakan `npx wrangler d1 list` untuk melihat UUID.
2. Untuk proyek baru tanpa secret, buat rahasia acak sedikitnya 32 karakter, simpan salinannya di pengelola kata sandi, lalu masukkan melalui `npx wrangler pages secret put AUTH_SECRET --project-name nama-proyek`. Untuk database yang sudah berisi akun, pertahankan secret aslinya.
3. Untuk Direct Upload dengan cabang produksi `main`, gunakan `npm run deploy`. Jika proyek Anda memakai integrasi Git, konfigurasikan perintah build `npm run build`, direktori hasil `build`, dan Node.js 24. Jalankan `npm run db:remote` sebelum rilis yang memerlukan migrasi. Gunakan database, bucket, dan secret terpisah bila menyiapkan lingkungan pratinjau.
4. Setelah rilis, tes pendaftaran, pemutaran rekaman, penyimpanan nilai, dan unggahan menggunakan rekaman uji. Periksa ulang dalam jendela privat bahwa draf hanya dapat diakses pengelola.

## Isi migrasi

| Bagian | Perilaku |
| --- | --- |
| Tampilan | Komponen Svelte v21 mempertahankan warna navy dan mint, font, sidebar tanpa gulir kedua, topbar, mode gelap, dan pintasan v17. |
| Materi | Migrasi awal memuat 30 topik, 4 aksen, serta 8 kategori, lengkap dengan kosakata dan 90 soal. |
| Audio | R2 menyimpan file. D1 menyimpan ID, nama, ukuran, dan durasi. Server memeriksa file ketika rekaman baru diterbitkan. |
| Akun | Sesi menggunakan cookie HttpOnly. Setiap permintaan pengelola memeriksa peran akun. Pendaftaran terbuka. |
| Nilai | D1 menyimpan percobaan dan versi kuis. Server menghitung nilai berdasarkan urutan pilihan asli. Riwayat menampilkan 50 hasil terbaru. Kunci jawaban juga diperlukan di browser untuk menandai pilihan saat menjawab. Gunakan untuk latihan mandiri. |
| Tamu | Hasil berada di sesi tab. Saat masuk atau mendaftar, opsi gabungkan nilai mengirim jawaban tamu ke akun tersebut. |
| Koneksi terputus | Setelah katalog dimuat, hasil akun bisa mengantre di perangkat yang sama. Kuis yang dijeda tetap di sesi tab. Draf luring menggunakan IndexedDB. Buka kembali editor yang sama, pilih draf lalu simpan saat daring. Pembukaan awal dan streaming R2 memerlukan koneksi. |

### Memindahkan materi dari HTML v17

Bila pernah mengedit materi di prototipe, buka versi HTML di browser asal. Pada menu pengelola, unduh JSON dan setiap rekaman yang perlu dipindahkan. Katalog standar sudah dimasukkan melalui migrasi sehingga langkah ini khusus perubahan pribadi.

Di aplikasi baru buka **Ruang pengelola → Cadangan Data → Pilih file JSON**. Impor menggantikan katalog aktif setelah konfirmasi. Unduh salinan katalog tujuan dahulu. Akun demo, kata sandi, dan nilai dari prototipe tidak diimpor. Topik dengan ID rekaman yang tidak ditemukan masuk draf. Unggah ulang rekamannya dan periksa materi sebelum menerbitkan.

Batas unggahan 5 MiB per berkas untuk MP3, WAV, OGG, AAC, atau M4A. File baru dikirim saat materi disimpan atau melalui unggahan cepat. URL pemutar memakai `/api/audio/<id>` dengan dukungan HTTP Range. D1 menyimpan referensi rekaman untuk materi terbit dan revisi. Cadangan JSON hanya berisi katalog. Lakukan pencadangan D1 dan R2 secara terpisah untuk memulihkan seluruh layanan.

## Pola akses D1

- Penyimpanan biasa memakai `/api/admin/topics`, `/api/admin/accents`, atau `/api/admin/categories`. Edit mengirim satu item beserta nomor revisi. Perubahan status dan penghapusan massal mengirim daftar ID. Pemeriksaan revisi dan penulisan dilakukan dalam satu transaksi D1.
- `PUT /api/admin/catalog` dipakai untuk pemulihan atau pengaturan ulang katalog. Jika revisi bertabrakan, klien membandingkan item awal dengan katalog terbaru sebelum mencoba ulang.
- `GET /api/admin/users` menggunakan kursor waktu pendaftaran dan ID, maksimal 20 akun per halaman. Pencarian dan filter peran dijalankan di server. Statistik per akun dihitung untuk halaman terkait. Ringkasan mengambil 10 aktivitas terbaru dari seluruh akun.
- Riwayat yang dikirim ke perangkat dibatasi pada 50 hasil terbaru milik akun aktif. Pengelola menerima ringkasan untuk akun lain.

## Pemeriksaan

Jalankan dari folder proyek yang sudah memiliki dependensi. Hentikan server pengembangan sebelum menjalankan pengujian browser agar port 8788 tersedia.

```sh
npm run check
npx playwright install chromium
npm run test:ui
```

- `npm run check` menjalankan tes Node, membangun situs statis, dan mengompilasi Pages Functions.
- `npm run test:ui` memeriksa katalog, akses pengelola, unggah audio, jeda, hasil kuis, penyimpanan nilai, dan tampilan responsif di Chromium.
- Data uji memakai SQLite dan penyimpanan objek lokal. Tes membuat WAV singkat tanpa suara agar pengujian pemutar tidak memerlukan rekaman pengelola. File uji tidak menjadi materi di katalog.
- Setelah mengunggah rekaman asli, dengarkan di perangkat sasaran dan cocokkan percakapan dengan pertanyaan serta kunci jawaban.

## Susunan kode

- `src/routes/+page.svelte` memasang aplikasi sesudah halaman statis dimuat. `src/lib/components/` berisi lima layar utama.
- `src/lib/components/AdminUsers.svelte` menangani pencarian akun, filter, pagination dan fokus setelah membuka halaman berikut.
- `src/lib/client/runtime.js` memasang modul per fitur dan membersihkannya saat layar aplikasi dilepas. `state.js` membuat status awal untuk setiap instans.
- `src/lib/client/learn/` memuat katalog, audio, kuis dan navigasi. `session/` mengurus akun dan sinkronisasi hasil. `admin/` mengurus editor, draf, perubahan katalog, pengguna dan cadangan.
- `src/lib/client/shared/` memuat model, format, koneksi, dialog, transisi panel dan pintasan. Sebagian tampilan dinamis v17 tetap memakai fragmen HTML melalui `events.js`. `api.js` menangani permintaan, antrean hasil dan IndexedDB.
- `src/app.css`, `tailwind.config.cjs`, `static/fonts/`, dan `static/vendor/` menyediakan aset tampilan lokal dari v17.
- `functions/api/[[path]].js` meneruskan permintaan ke `server/handler.js`. Modul `items.js` menangani perubahan per item dan operasi massal. `directory.js` menangani statistik dan pagination. Modul lain mengurus katalog, akun, penilaian, dan audio.
- `migrations/` berisi skema serta materi awal. `static/seed.json` adalah salinan materi awal untuk fitur pemulihan pengelola.
- `scripts/` berisi perintah pengembangan lokal, konfigurasi dan deploy. `test/` berisi tes Node. `e2e/` berisi tes browser.

## Referensi

[SvelteKit adapter-static](https://svelte.dev/docs/kit/adapter-static) · [Bindings Pages Functions](https://developers.cloudflare.com/pages/functions/bindings/) · [Migrasi D1](https://developers.cloudflare.com/d1/reference/migrations/) · [API R2](https://developers.cloudflare.com/r2/api/workers/workers-api-reference/) · [Direct Upload](https://developers.cloudflare.com/pages/get-started/direct-upload/)

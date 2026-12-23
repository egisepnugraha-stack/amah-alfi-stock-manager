APLIKASI PEMPEK AMAH ALFI — V3.05 PATCH 23 (INPUT PENJUALAN CUKO DALAM ML)

ISI PAKET
- index.html, style.css, app.js: aplikasi web.
- config.js: URL dan Publishable Key Supabase serta VAPID PUBLIC KEY.
- sw.js dan manifest.webmanifest: dukungan PWA dan penerimaan Web Push.
- 09_trigger_notifikasi_perubahan_stok.sql: definisi fungsi dan trigger database untuk perubahan status stok.
- PETUNJUK_NOTIFIKASI_PUSH.txt: petunjuk pendaftaran perangkat dan pengujian.

PENTING
- Paket ini merupakan versi pengembangan V2/V3 terpisah; jangan menimpa situs V1.
- Deploy folder `out` ke situs Netlify V2 yang terpisah.
- Setiap HP harus mengizinkan notifikasi dan mendaftarkan perangkatnya sendiri.
- Push server dan trigger database sudah disiapkan pada proyek Supabase pengguna. File SQL disertakan sebagai dokumentasi/pemulihan; jangan dijalankan ulang tanpa memeriksa trigger yang sudah ada.
- Jangan pernah memasukkan VAPID PRIVATE KEY, PUSH_SENDER_SECRET, atau Supabase service_role key ke file frontend atau membagikannya.

MENJALANKAN DI PC
1. Ekstrak ZIP.
2. Buka terminal di folder `out` yang berisi index.html.
3. Jalankan: python -m http.server 8000
4. Buka: http://localhost:8000
5. Login menggunakan akun Supabase yang sudah terdaftar.

STATUS NOTIFIKASI
- Database memantau perubahan status stok bahan baku dan produk jadi (termasuk Cuko).
- Status dihitung dari jumlah stok dan stok_minimum pada masing-masing tabel.
- Push dikirim saat status berubah: Aman ke Menipis/Habis, Menipis ke Habis/Aman, Habis ke Menipis/Aman.
- Perangkat yang terdaftar menerima notifikasi; setiap HP perlu didaftarkan secara terpisah.
- Pengiriman push sudah berhasil diuji ke satu perangkat. Pengujian end-to-end perubahan stok dan pendaftaran HP kedua masih perlu dilakukan.

RIWAYAT FITUR UTAMA
- Dashboard stok dan produksi.
- Bahan baku, minimum stok, resep, produksi multi-varian, produk jadi, Cuko, paket/kemasan.
- Penjualan produk jadi, laporan, HPP, dan riwayat transaksi.
- PWA dengan service worker, notifikasi lokal, dan Browser Push.

CATATAN PEMBARUAN DASHBOARD
- Kartu ringkasan menampilkan Total Bahan dan Jenis Resep.
- Diagram bulat menampilkan perbandingan Stok Habis dan Stok Menipis.
- Diagram produksi harian menampilkan jumlah batch selama 7 hari terakhir, dengan garis tren.
- Grafik membaca data dari tabel produksi (kolom jumlah_batch dan dibuat_pada).
- Tampilan grafik menyesuaikan layar PC dan HP.
- Pembaruan ini hanya mengubah tampilan dashboard dan tidak mengubah tabel, RPC, atau aturan RLS Supabase.

PENTING: Paket ini telah diperiksa sintaks JavaScript dan struktur arsipnya. Koneksi Supabase dan hasil query grafik tetap perlu diverifikasi saat aplikasi dijalankan di browser dengan akun pengguna.


PEMBARUAN V3.01 — RESET DATA (INTEGRASI AWAL)
- Menambahkan menu Pengaturan yang hanya terlihat oleh pemilik.
- Pemeriksaan status PIN melalui RPC status_pin_reset.
- Pemasangan PIN reset pertama kali melalui RPC atur_pin_reset_pertama.
- Form reset dengan PIN 6 digit dan konfirmasi teks RESET DATA melalui RPC reset_data_uji_v2.
- Setelah reset, aplikasi menampilkan ringkasan audit dari log_reset_data.
- Cache PWA diperbarui agar perangkat mengambil aset V3.01.

PERSYARATAN DATABASE TAMBAHAN
- Fungsi status_pin_reset() harus sudah dibuat.
- Fungsi atur_pin_reset_pertama(text), verifikasi_pin_reset(text), dan
  reset_data_uji_v2(text,text) harus sudah tersedia dengan grants/RLS yang telah diaudit.
- Tabel konfigurasi_pin_reset dan log_reset_data harus sudah dibuat.
- Reset hanya satu kali; jangan jalankan untuk data operasional.
- Sebelum reset, hentikan penggunaan aplikasi oleh seluruh karyawan.
- Fitur ini belum diuji terhadap proyek Supabase pengguna secara langsung.


PEMBARUAN V3.02 — PEMBELIAN HPP
- Menu baru "Pembelian HPP" (hanya pemilik): formulir, pratinjau konversi, riwayat, pencarian/filter, pembatalan dengan alasan wajib.
- Pencatatan lewat RPC catat_pembelian(p_bahan_id, p_jumlah_beli, p_satuan_beli, p_harga_beli_satuan, p_keterangan, p_pemasok, p_tanggal).
- Pembatalan lewat RPC batalkan_pembelian(p_pembelian_id, p_alasan).
- Riwayat dibaca dari tabel hpp_pembelian. Stok, nilai persediaan, dan HPP dihitung database, bukan frontend.
- Tidak ada perubahan skema, RLS, trigger, atau fungsi database.
- ASUMSI yang perlu diverifikasi: nama kolom hpp_pembelian (dibaca fleksibel), nilai satuan_beli
  (gram, kilogram, mililiter, liter, butir, pcs), dan kolom bahan_baku.tanpa_hpp.
- Belum diuji terhadap database produksi.

PERBAIKAN V3.03
- Editor resep: tambah pilihan Kilogram dan Liter; otomatis dikonversi ke gram/ml sebelum disimpan ke database.
- Pembelian HPP: bila database menolak ejaan satuan "kilogram"/"liter", aplikasi mencoba ejaan lain (kg, l, dst.) dan mengingat yang berhasil.


PEMBARUAN V3.04 — DISESUAIKAN DENGAN DUMP SKEMA DATABASE 10 DES 2026
Dasar: dump_skema_amahalfi_2026-12-10.sql (struktur saja, tanpa data).
- Pembelian HPP: satuan beli dikirim persis sesuai CHECK database (kg, gram, liter, mililiter, butir, pcs).
  Logika coba-ejaan-lain dihapus. Validasi desimal: jumlah maks 3, harga maks 2 (sama dengan database).
- Transaksi Stok: database menolak stok masuk manual ("harus lewat Pembelian atau Saldo Awal").
  Menu kini hanya untuk STOK KELUAR. Stok masuk lewat Pembelian HPP (pemilik).
- Menu input Saldo Awal Stok Lama telah dihapus dari tampilan Pembelian HPP. Data historis/tabel hpp_saldo_awal dan RPC lama tidak dihapus agar catatan lama serta perhitungan HPP yang sudah ada tetap aman.
- Baru: tambah bahan dengan opsi "tanpa HPP" (hanya saat bahan dibuat).
- Baru: Stok Bahan menampilkan harga rata-rata dan nilai persediaan (pemilik).
- Baru: Riwayat produksi menampilkan biaya bahan (HPP) per produksi dan per bahan (pemilik, RPC lihat_hpp_produksi).
- Cache PWA: amah-alfi-shell-v3-04.

BELUM DIIMPLEMENTASIKAN (tabel ada di database, fungsi/RPC-nya belum ada)
- Produk jadi, varian resep, hasil produksi, produk gagal, stok produk jadi, transaksi produk jadi.
- Mengubah status tanpa HPP pada bahan yang sudah ada.

CATATAN KEAMANAN (lihat perbaikan_keamanan_opsional.sql, TIDAK dijalankan otomatis)
- hpp_pembelian dan hpp_saldo_awal terbaca semua akun login (USING true), termasuk karyawan.
- bahan_baku.harga_rata_rata dan nilai_persediaan juga terbaca karyawan lewat SELECT langsung.
- rls_auto_enable() masih bisa dieksekusi anon.
- Trigger cegah_ubah_satuan_bahan hanya aktif saat kolom satuan diubah, bukan tanpa_hpp.
Belum diuji terhadap proyek Supabase langsung. Uji dengan data percobaan dahulu.

V3.04b — FORM PEMBELIAN MODE KEMASAN
- Pilihan "Per kemasan": isi jumlah kemasan, isi per kemasan (mis. 500 g), harga per kemasan.
- Aplikasi mengonversi ke jumlah + satuan + harga per satuan (database tidak mengenal kemasan) dan menyimpan info kemasan di keterangan.
- Bila harga per satuan tidak bulat 2 desimal, dipilih satuan (gram/kg) dengan selisih pembulatan terkecil; selisih ditampilkan di ringkasan.


V3.04c — IKON BARU
- Ikon aplikasi (PWA, apple-touch-icon, favicon) diganti dengan logo Pempek Amah Alfi.
- Logo juga tampil di halaman login dan sidebar menggantikan teks "AA".
- Ditambah ikon maskable 512 untuk Android. Cache PWA: amah-alfi-shell-v3-04c.
- Setelah dipasang, hapus PWA lama dari layar utama dan pasang ulang agar ikon baru muncul.


V3.05 — PRODUK JADI & PRODUKSI MULTI VARIAN (berdasarkan files.zip: 01_schema.sql, 02_seed_data.sql, 03_rpc_functions.md)
- Menu Produksi: pilih resep + batch, lalu isi hasil per produk (layak jual, gagal, alasan gagal).
  Pempek Biasa (resep id 1) juga butuh berat adonan per produk dan total berat adonan aktual
  (total harus sama persis dengan jumlah semua produk x berat per produk). Resep lain hanya boleh satu produk.
  Dikirim lewat RPC proses_produksi_multi_varian. Resep tanpa produk terhubung memakai proses_produksi lama.
- Menu baru "Produk Jadi": stok, resep, berat standar, bahan isian; pemilik juga melihat HPP/unit, nilai persediaan,
  dan daftar produk gagal beserta kerugian.
- Riwayat produksi: tampil hasil per produk (layak, gagal, alasan; pemilik: HPP/unit dan kerugian).
- Dashboard: kartu produk jadi aktif dan total stok produk jadi.
- Cache PWA: amah-alfi-shell-v3-05. Ikon dari versi 04c dipertahankan.

CATATAN
- Kode fungsi proses_produksi_multi_varian tidak ada di files.zip (hanya kontraknya). Aplikasi mengikuti kontrak itu.
  Pesan error aslinya dari database ditampilkan apa adanya. UJI dengan data percobaan sebelum dipakai sungguhan.
- Perkiraan bahan isian di pratinjau memakai (layak + gagal) x jumlah per produk. Angka final dihitung database.
- Penjualan / penyesuaian stok produk jadi: tabel transaksi_produk_jadi ada, tetapi tidak ada fungsi RPC-nya, jadi belum ada di aplikasi.
- Pembatasan tampilan HPP produk jadi hanya di sisi aplikasi; stok_produk_jadi dan produk_gagal tetap terbaca semua akun login.
- Trigger cegah_ubah_satuan_bahan di skema baru sudah ikut mengunci perubahan tanpa_hpp saat ada stok.


V3.05 — INTEGRASI PENJUALAN PRODUK JADI (PATCH SALES 1)
- Menu Penjualan khusus pemilik.
- Input kanal: Langsung/Offline, GoFood, GrabFood, ShopeeFood.
- Input jumlah dan harga jual per produk saat transaksi; harga disimpan sebagai snapshot melalui RPC catat_penjualan.
- Input diskon transaksi dan komisi platform secara terpisah.
- RPC menghitung HPP dari stok produk jadi, mengurangi stok, menyimpan detail penjualan, dan mencatat ledger secara atomik.
- Riwayat menampilkan harga, HPP, diskon, komisi, serta laba berdasarkan snapshot transaksi.
- Cache PWA diperbarui ke amah-alfi-shell-v3-05-sales1.
- Integrasi frontend telah lolos pemeriksaan sintaks JavaScript. Belum diuji dengan sesi login Supabase aktif dan transaksi nyata; lakukan uji coba dengan data yang aman sebelum dipakai untuk penjualan sungguhan.


V3.05 PATCH 2 — PRODUK, CUKO, PAKET, PENJUALAN V2, LAPORAN
LANGKAH PASANG (URUTAN PENTING)
1. Backup / gunakan branch Supabase untuk percobaan. Jalankan 04_v305_modul_lanjutan.sql SEKALI di SQL Editor.
   Migrasi hanya MENAMBAH kolom/tabel/fungsi; tidak menghapus data. Satu-satunya UPDATE data lama:
   satuan jual Cuko botol -> ml, hanya bila belum ada stok/transaksi Cuko.
2. Ganti seluruh file aplikasi, buka ulang. Hapus PWA lama dari layar utama bila tampilan belum berubah
   (cache: amah-alfi-shell-v3-05-p2).
3. Menu Produk Jadi: isi HARGA STANDAR tiap produk (Ubah). Substitusi hanya jalan bila harga standar produk asli
   dan pengganti terisi dan sama. Isi juga harga tiap Paket (menu Paket & Kemasan).
4. Menu Paket & Kemasan: tandai bahan kemasan (box, plastik, dll) dengan centang.

FITUR BARU (semua khusus pemilik)
- Produk Jadi: tambah/ubah produk, satuan jual (default pcs), harga standar, aktif/nonaktif, resep, berat adonan,
  bahan isian, penanda boleh-substitusi. Tidak ada hapus. Satuan terkunci bila produk sudah punya stok/riwayat.
  RPC simpan_produk_jadi.
- Cuko: produksi dengan hasil aktual dalam ml (RPC proses_produksi_cuko). Stok & HPP per ml. 1 botol = 1.000 ml.
  Resep Cuko tidak lagi muncul di menu Produksi biasa (pakai menu Cuko).
- Paket & Kemasan: Paket 4, Paket 5, Hearty, Rumpi, Paket A, Paket Sale sudah di-seed (harga 0, isi sendiri).
  Cuko dalam komponen paket tercatat dalam ml. RPC simpan_paket.
- Penjualan V2: paket + produk satuan dalam satu transaksi, harga bisa diubah per baris (harga standar tersimpan
  sebagai snapshot), diskon, komisi, kanal GoFood/GrabFood/ShopeeFood/Langsung, kemasan opsional (hanya yang dipilih
  yang dipotong, biayanya masuk HPP), Cuko dijual dalam ml atau botol. RPC catat_penjualan_v2 (atomik).
  Substitusi: manual, 1 banding 1, hanya Telur Kecil/Lenjer/Kulit/Tahu/Baso Adaan dengan harga standar sama.
  Stok kurang -> transaksi ditolak; tidak ada penggantian diam-diam.
- Laporan: ringkasan bisnis, persediaan bahan, persediaan produk jadi, pembelian, produksi, versi resep,
  penjualan (lama + V2), COGS per produk, diskon & komisi. Unduh CSV.
- Menu Penjualan lama TIDAK diubah dan tetap berjalan. Gantikan setelah Penjualan V2 lulus uji.

PENGUJIAN YANG SUDAH DILAKUKAN
- SQL: diuji di PostgreSQL 16 lokal dengan skema + seed dari files.zip (bukan Supabase asli): produksi Cuko, penjualan
  paket+substitusi+kemasan, penolakan stok kurang / substitusi tak setara / bahan non-kemasan / bukan pemilik / anon,
  rollback utuh, migrasi bisa dijalankan ulang.
- Frontend: diuji di browser tiruan (jsdom) dengan database palsu: semua halaman baru terbuka tanpa error dan payload
  RPC sesuai. BELUM diuji di browser asli, di HP, maupun terhadap Supabase asli.

CHECKLIST UJI (data percobaan, cocokkan stok sebelum/sesudah)
 [ ] Produksi Cuko 1 batch -> stok bahan berkurang sesuai resep, stok Cuko = hasil ml, HPP/ml wajar.
 [ ] Jual Paket 4 x1 tanpa kemasan -> stok 4 produk -1, Cuko -80 ml.
 [ ] Jual dengan kemasan -> stok kemasan berkurang, HPP transaksi naik.
 [ ] Jual melebihi stok -> ditolak, stok tidak berubah.
 [ ] Substitusi Lenjer->Telur Kecil -> riwayat menandai "pengganti".
 [ ] Laporan Penjualan & COGS sama dengan riwayat transaksi.

RISIKO YANG DIKETAHUI
- Fungsi proses_produksi_multi_varian/catat_penjualan lama tidak ada di files.zip, jadi tidak ikut diuji.
- Penjualan V2 memakai tabel sendiri (penjualan_v2*), terpisah dari tabel penjualan lama; laporan menggabungkan keduanya.
- Pembatalan/retur penjualan V2 belum ada.
- Perilaku trigger/policy di Supabase asli yang tidak tercantum di skema ekspor tidak dapat diverifikasi di sini.


PEMBARUAN V3.05 PATCH 8 — KEMASAN BAWAAN PER PAKET
- Editor setiap paket kini menyediakan pilihan kemasan: Dus Kotak, Twin Bowl, Paper Bowl, atau tanpa kemasan bawaan. Daftar diambil dari bahan baku yang ditandai sebagai kemasan.
- Jumlah kemasan per paket dapat diatur (bilangan bulat minimal 1).
- Saat paket terjual, kemasan bawaan otomatis digabung dengan kemasan tambahan transaksi, dipotong stoknya, dan masuk HPP kemasan.
- Memperbaiki validasi jumlah paket: minimal 1 dan bilangan bulat (sebelumnya min 0,001 bertentangan dengan step 1).
- Database migration baru: 06_patch_kemasan_per_paket.sql. Jalankan SEKALI di Supabase SQL Editor setelah backup dan setelah memastikan file migrasi V3.05 sebelumnya sudah diterapkan.
- Migrasi tidak memilihkan kemasan untuk paket lama; atur kemasan masing-masing paket melalui menu Paket setelah migrasi. Riwayat transaksi lama tidak diubah.
- Jangan gunakan fitur penjualan patch ini sebelum migrasi SQL berhasil diterapkan. Belum diuji terhadap Supabase pengguna secara langsung.


PEMBARUAN V3.05 PATCH 9 — PENJUALAN RINGKAS & FORMAT RUPIAH
- Pilihan kemasan berada langsung pada setiap baris paket di tabel Paket & Produk: Dus Kotak, Twin Bowl, atau Paper Bowl. Setiap baris paket wajib memilih satu kemasan; produk satuan tidak memakai pilihan kemasan paket.
- Kemasan yang dipilih disimpan sebagai snapshot pada baris transaksi, stok bahan kemasan dipotong otomatis, dan HPP kemasan masuk ke HPP transaksi.
- Komisi platform diinput sebagai persentase (0–100%) dan dihitung dari total penjualan setelah diskon. Nilai nominal komisi tetap disimpan pada transaksi untuk menjaga kompatibilitas laporan/riwayat lama. Kanal Langsung otomatis 0%.
- Form Penjualan disederhanakan: kemasan tambahan terpisah dihapus dari alur biasa; pilihan kemasan menyatu dengan baris paket.
- Input nominal Rupiah: angka 1–3 digit dianggap ribuan (20 menjadi 20.000); angka 4 digit atau lebih dianggap nominal penuh (20000 menjadi 20.000). Format titik ribuan ditampilkan setelah kolom ditinggalkan. Berlaku pada harga pembelian, harga produk/paket, harga baris penjualan, diskon, dan nilai saldo awal.
- Migrasi database baru: 07_patch_penjualan_ringkas_komisi_persen.sql. Jalankan SEKALI setelah 06_patch_kemasan_per_paket.sql. Jangan menjalankan ulang migrasi sebelumnya.
- Migrasi belum diterapkan atau diuji pada proyek Supabase pengguna. Buat backup terlebih dahulu dan uji pada proyek yang sesuai.


PEMBARUAN PATCH 10 — PEMISAHAN STOK CUKO
- Ringkasan stok produk jadi hanya menjumlahkan produk dengan satuan pcs.
- Produk dengan satuan ml (Cuko) ditampilkan pada tabel tersendiri di atas tabel stok produk jadi.
- Nilai persediaan produk jadi tidak mencakup nilai persediaan Cuko; nilai Cuko ditampilkan pada tabel Cuko.
- Dashboard menampilkan total stok PCS dan tidak lagi menjumlahkan PCS dengan ML.
- Tidak ada perubahan skema database, RPC, RLS, data stok, HPP, atau riwayat.
- Cache PWA diperbarui agar browser mengambil app.js versi Patch 10.
- Tetap perlu diuji pada browser dengan koneksi Supabase proyek pengguna; perubahan ini belum diuji terhadap database live.


PEMBARUAN PATCH 11 — PERBAIKAN TOMBOL UBAH PRODUK
- Memperbaiki pemasangan tombol Ubah pada halaman Stok Produk Jadi setelah tabel Cuko (ml) dipisahkan.
- Setiap baris produk sekarang membawa ID produk, sehingga tombol Ubah terhubung ke produk yang benar dan tidak bergantung pada urutan tabel.
- Tombol Ubah tetap tersedia untuk produk PCS dan produk Cuko (ml) bagi akun pemilik.
- Tidak mengubah database, stok, HPP, riwayat, fungsi produksi, atau fungsi penjualan.


PEMBARUAN VISUAL V3.05 PATCH 11 UI
- Penyegaran palet hijau-krem, tipografi, kartu statistik, panel, tabel, tombol, dan input.
- Navigasi desktop dirapikan; navigasi HP menjadi baris horizontal yang dapat digulir.
- Area login dan header aplikasi diperbarui.
- Judul versi diselaraskan ke Patch 11.
- Cache PWA dinaikkan ke amah-alfi-shell-v3-05-p11-ui agar aset UI baru dimuat.
- Perubahan ini bersifat presentasi (HTML/CSS/cache); tidak mengubah app.js, skema database, RPC, atau RLS.
- Tetap uji login, navigasi, formulir, dan PWA di browser sebelum dipakai operasional.


PATCH 11 UI REFRESH — TABEL TOTAL STOK CUKO
- Halaman Produk Jadi menampilkan tabel Stok Cuko tepat di bawah empat kartu ringkasan.
- Ditambahkan baris total stok seluruh produk Cuko dalam ml.
- Untuk pemilik, total HPP/ml gabungan dihitung dari nilai persediaan total dibagi jumlah stok total; nilai persediaan Cuko ditampilkan terpisah.
- Perubahan hanya pada frontend; tidak mengubah skema database, RPC, maupun RLS.


PATCH UI — KARTU TOTAL STOK CUKO
- Panel tabel Stok Cuko diganti menjadi kartu statistik kelima tepat setelah empat kartu ringkasan pemilik.
- Kartu memakai ukuran dan gaya yang sama dengan kartu statistik lain, sehingga grid 4 kolom menyisakan tiga slot untuk kartu mendatang.
- Isi: Total stok produk cuko, jumlah gabungan dalam ml, dan keterangan 'Cuko tidak digabung'.
- Nilai dihitung dari stok_produk_jadi berdasarkan produk dengan satuan_jual ml; tidak ada perubahan database.


PATCH UI — INTEGRASI TABEL CUKO KE STOK PRODUK JADI
- Baris produk Cuko (satuan ml) sekarang ditampilkan di tabel 'Stok produk jadi', setelah daftar produk satuan pcs.
- Kolom resep, berat standar, dan bahan isian untuk baris Cuko diisi tanda '-'.
- Pemilik melihat HPP/ml dan nilai persediaan Cuko pada kolom HPP/unit dan nilai persediaan.
- Baris total stok Cuko menampilkan jumlah gabungan ml, HPP/ml gabungan tertimbang berdasarkan nilai persediaan, dan total nilai persediaan.
- Kartu ringkasan kelima 'Total stok produk cuko' tetap ditampilkan. Tidak ada perubahan database/RPC/RLS.

PATCH DASHBOARD — 8 SLOT DINAMIS + INFOGRAFIS STOK
- Dashboard kini menampilkan 8 slot kartu dalam grid 4 kolom x 2 baris. Setiap slot dapat diganti melalui tombol pensil; pilihan disimpan di localStorage browser.
- Sumber kartu mencakup ringkasan laporan bulan berjalan (omzet/penjualan bersih, laba bersih, HPP, jumlah transaksi) dan Produk Jadi (produk aktif, stok PCS, stok Cuko ml, nilai persediaan).
- Diagram Kondisi Stok Bahan dan Stok Produk Jadi memakai visual lingkaran infografis bersegmen dengan legenda titik warna untuk habis, menipis, dan aman.
- Diagram Produksi Harian tetap berupa diagram balok tujuh hari, ditampilkan di bawah dua diagram lingkaran.
- Data produksi diambil dari tabel produksi. Data laporan menggabungkan penjualan dan penjualan_v2 untuk bulan berjalan.
- Preferensi 8 slot tersimpan lokal per browser/perangkat, bukan sinkron antar perangkat.
- Tidak ada perubahan skema database, RPC, atau RLS.


PATCH FITUR ATUR MINIMUM PRODUK JADI
1. Buka Supabase Dashboard > SQL Editor.
2. Jalankan file 09_patch_minimum_produk_jadi.sql satu kali.
3. Unggah/deploy ulang file aplikasi dari ZIP ini.
4. Masuk sebagai PEMILIK, buka menu Produk Jadi, lalu tekan Atur minimum pada produk yang diinginkan.
5. Kolom Minimum dan Status akan mengikuti batas minimum yang disimpan. Nilai awal semua produk adalah 0; atur sesuai kebutuhan.

Catatan: fungsi database hanya mengizinkan pemilik mengubah batas minimum. Karyawan tetap dapat melihat status stok, tetapi tidak dapat mengubah batas minimum.


PEMBARUAN PATCH 12 — PERBAIKAN PEMBELIAN & PETUNJUK MIGRASI PAKET
- Pembelian HPP: kolom Jumlah pembelian (dan jumlah/isi kemasan) kini input teks desimal: bisa 1000, 1,5, atau 0.25.
- Petunjuk error "function ... not found in schema cache" kini menyebut urutan migrasi 04, 06, 07, 09 dan perintah NOTIFY pgrst.
- Cache PWA: amah-alfi-shell-v3-05-p12-fix.
- Pembelian HPP: pilihan "Cara mengisi harga" — default "Total harga seluruh pembelian" (harga per satuan dihitung otomatis), atau "Harga per satuan pembelian". Pratinjau menampilkan harga setara per kg/L dan peringatan bila harga per gram/ml tampak terlalu besar.
- Penjualan: pilihan Kemasan menampilkan semua bahan bertanda kemasan (sebelumnya hanya nama persis Dus Kotak/Twin Bowl/Paper Bowl).
- Penjualan: 8 kartu "Paket cepat" (Slot 1-8). Ketuk kartu untuk menambah paket ke form penjualan (ketuk lagi = jumlah +1). Tombol ✎ mengganti isi slot dengan paket aktif dari menu Paket & Kemasan, atau mengosongkannya. Kartu menampilkan harga dan perkiraan jumlah paket tersedia dari stok Produk Jadi. Susunan slot disimpan per perangkat (localStorage), seperti kartu Dashboard.
- Cache PWA: amah-alfi-shell-v3-05-p13-slot.

PEMBARUAN PATCH 14 — KOMPONEN PAKET DARI STOK BAHAN
- WAJIB jalankan 10_patch_komponen_paket_dari_bahan.sql di Supabase (setelah backup) SEBELUM memakai aplikasi ini.
- Menu Paket & Kemasan: tiap komponen punya pilihan Sumber: Produk Jadi / Stok Bahan. Jumlah bahan dalam satuan dasar bahan (g, ml, butir, pcs).
- Penjualan: stok bahan komponen dipotong saat paket terjual dan biayanya (harga rata-rata, kecuali bahan Tanpa HPP) masuk HPP; peringatan stok bahan kurang; kartu paket cepat ikut menghitung stok bahan.
- Cache PWA: amah-alfi-shell-v3-05-p14-komponen.


PEMBARUAN V3.05 PATCH 16 — PENJUALAN V2 HASIL AUDIT OPERASIONAL
Dasar paket: AmahAlfi_V2_backup.zip (backup aplikasi V2 pengguna).
Perubahan aplikasi:
- Pilihan kemasan terakhir diingat pada perangkat dan menjadi pilihan bawaan untuk baris paket berikutnya.
- Jumlah kemasan otomatis mengikuti jumlah paket; kasir tetap dapat mengubah jumlah kemasan secara manual.
- Diskon total terakhir disimpan sebagai nilai awal transaksi berikutnya dan tetap dapat diedit.
- Komisi disimpan terpisah untuk Langsung, GoFood, GrabFood, dan ShopeeFood. Kanal Langsung selalu 0% dan tidak dikenai komisi.
- Komponen paket yang stoknya kurang ditampilkan otomatis dalam area substitusi.
- Kasir dapat memilih produk jadi aktif apa pun sebagai pengganti; jumlah awal mengikuti kekurangan dan tetap dapat diedit.
- Peringatan stok tetap tampil selama masih ada kekurangan, termasuk bila stok produk pengganti tidak mencukupi.
- Riwayat transaksi mencatat produk pengganti melalui struktur snapshot yang sudah didukung RPC catat_penjualan_v2.
- HPP dan pemotongan stok tetap mengikuti produk pengganti yang benar-benar dikeluarkan; harga jual paket tetap dapat diedit terpisah.

DATABASE
- Fungsi catat_penjualan_v2 sudah diperbarui untuk mengizinkan semua produk jadi aktif sebagai pengganti tanpa syarat harga standar yang sama.
- Validasi jumlah setiap substitusi harus bilangan bulat positif sudah diterapkan dan diverifikasi aktif.
- Jangan jalankan ulang file SQL patch substitusi lama dari paket sebelumnya.
- Paket ini tidak mengubah config.js, kunci Supabase, tabel, data transaksi, atau RPC database.
- Cache PWA diperbarui menjadi amah-alfi-shell-v3-05-p16-sales-audit agar browser mengambil app.js terbaru.

CATATAN UJI
- Sintaks JavaScript telah diperiksa.
- Integrasi penuh tetap perlu diuji di browser menggunakan transaksi percobaan yang aman sebelum dipakai untuk transaksi nyata.


PATCH25 — HARGA DAN JUMLAH CUKO TERSIMPAN

Perubahan:
- Harga Cuko per ml tetap tersimpan di preferensi browser berdasarkan ID produk (melanjutkan Patch24).
- Jumlah Cuko terakhir dalam satuan ml juga disimpan berdasarkan ID produk.
- Saat Cuko dipilih pada baris penjualan baru, jumlah terakhir yang pernah dimasukkan otomatis diisikan kembali.
- Jika jumlah diubah (misalnya 250 ml menjadi 100 ml), nilai terbaru menjadi nilai otomatis untuk transaksi berikutnya.
- Saat satuan Cuko dikembalikan dari botol ke ml, jumlah ml terakhir juga dipulihkan.
- Jumlah dan harga tetap dapat diedit; penyimpanan preferensi tidak mengubah stok. Stok tetap dipotong hanya ketika transaksi berhasil disimpan, menggunakan jumlah ml aktual.

Contoh:
- Penjualan terakhir 250 ml → baris Cuko berikutnya otomatis 250 ml.
- Diubah menjadi 100 ml → transaksi berikutnya otomatis 100 ml.
- Harga Rp100/ml tetap tersimpan; 250 ml = Rp25.000 dan 100 ml = Rp10.000.

Catatan:
- Preferensi tersimpan di browser/perangkat yang digunakan (localStorage), bukan lintas perangkat.
- Tidak ada perubahan skema database, RPC, atau RLS.
- Tetap lakukan uji transaksi di Supabase sebelum digunakan operasional.

PATCH23 — TAMPILAN BARU & 12 SLOT PAKET CEPAT
- Paket cepat di Penjualan menjadi 12 slot; pilihan 8 slot lama tetap tersimpan.
- Warna menu samping dan kartu paket diperbarui.
- Cache PWA: amah-alfi-shell-v3-05-p23-slot12. Tidak ada perubahan database.

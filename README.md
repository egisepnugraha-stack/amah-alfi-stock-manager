# Amah Alfi Stock Manager — Patch 37

Aplikasi manajemen stok Pempek Amah Alfi. Patch ini dibangun di atas Patch 34.

## Perubahan Patch 35
- Pemakaian Plastik Cuko, Plastik Timun, dan Plastik Sambal dihitung otomatis berdasarkan komponen paket.
- Penjualan produk satuan Cuko/Sambal serta pempek satuan ikut menghitung plastik yang sesuai secara otomatis.
- Kantong plastik luar dipilih otomatis berdasarkan jumlah dus/kemasan dalam satu transaksi:
  - 1 dus: ukuran 15
  - 2 dus: ukuran 18
  - 3 dus: ukuran 28
  - 4–6 dus: ukuran 30
  - lebih dari 6 dus: ukuran 30 dengan jumlah kantong otomatis satu per maksimal 6 dus
  - Pempek Lenggang: ukuran 20
- Ukuran kantong luar tetap bisa diganti manual pada form penjualan, atau dipilih tidak digunakan.
- Semua plastik dan kantong mengurangi stok bahan kemasan dan masuk ke HPP penjualan berdasarkan harga rata-rata pembelian.
- Pilihan dus/wadah utama per paket tetap menggunakan alur lama; plastik otomatis tidak ditampilkan sebagai pilihan dus utama.
- Tampilan utama dipertahankan; hanya ditambahkan pilihan kantong luar di form penjualan.
- Fitur Patch 34 tetap dipertahankan: pengurangan stok produk jadi, riwayat HPP, dan 12 kartu paket cepat penjualan.

## Database
File `11_patch35_kemasan_otomatis.sql` menambahkan master bahan kemasan jika belum ada. Stok awal dan harga awal sengaja nol. Catat stok dan harga pembelian sebenarnya melalui menu Pembelian Bahan.

Pada database Amah Alfi yang terhubung, delapan bahan kemasan Patch 35 sudah ditambahkan dan ditandai sebagai kemasan.

## Aturan otomatis
- Plastik Cuko: satu per paket yang memiliki komponen Cuko; untuk penjualan Cuko atau pempek satuan di luar paket, satu per transaksi.
- Plastik Timun: satu per paket yang memiliki komponen bahan Timun.
- Plastik Sambal: satu per paket yang memiliki komponen Sambal; untuk penjualan Sambal satuan di luar paket, satu per transaksi.
- Kantong luar: satu transaksi; jumlah otomatis bertambah menjadi satu kantong ukuran 30 untuk setiap kelompok maksimal enam dus jika jumlahnya lebih dari enam.
- Pempek Lenggang menggunakan kantong ukuran 20 secara otomatis. Jika kondisi pesanan berbeda, ukuran bisa diganti pada form penjualan.

## Catatan
- Semua item plastik/kantong harus memiliki stok sebelum dipakai. Jika stok tidak cukup, transaksi ditolak agar stok dan HPP tidak salah.
- Gagal produksi tetap dicatat melalui Proses Produksi, bukan Pengurangan Stok Produk Jadi.


## Patch 36 — Perlengkapan pempek satuan

1. Setelah memperbarui file aplikasi, jalankan `12_patch36_perlengkapan_pempek_satuan.sql` di Supabase SQL Editor.
2. SQL ini menambahkan master perlengkapan yang belum ada: Dus Kotak, Mie, Timun, Sambal, Plastik Mie, dan Sendok Plastik; master plastik lain yang sudah ada ditandai sebagai kemasan. Stok dan harga item yang sudah ada tidak direset.
3. Catat pembelian dan harga aktual semua perlengkapan melalui menu Pembelian Bahan.
4. Untuk pempek satuan: mulai 4 pcs, dus dihitung per maksimal 5 pcs; Mie, Timun, dan Sambal dihitung per dus. Plastik Mie, Plastik Timun, Plastik Sambal, Plastik Cuko, dan Sendok Plastik dihitung per set 4 pcs (4–7 = 1 set, 8–11 = 2 set, dan seterusnya).
5. Kantong luar otomatis satu buah per transaksi mengikuti jumlah dus: 1 dus ukuran 15, 2 dus ukuran 18, 3 dus ukuran 28, dan 4–6 dus ukuran 30. Di atas 6 dus pilih ukuran secara manual.
6. Rumus Cuko 20 ml per pempek satuan tidak diubah. Harga produk yang pernah diketik disimpan pada perangkat/browser ini bila harga standar produk belum diisi.


## Patch 37 — Pemisahan kategori stok

1. Jalankan `13_patch37_kategori_stok_bahan.sql` di Supabase SQL Editor setelah migrasi Patch 36.
2. Menu **Stok Bahan** sekarang memisahkan persediaan menjadi tiga daftar: **Bahan Baku**, **Bahan Kemasan**, dan **Perlengkapan Penjualan**.
3. Saat menambah stok, pilih kategorinya. Kategori barang lama juga bisa diubah dari kolom Kategori pada baris stok.
4. Menu **Paket & Kemasan** hanya menampilkan barang dengan kategori **Bahan Kemasan**; Mie, Timun, Sambal, dan Sendok Plastik ditampilkan terpisah sebagai **Perlengkapan Penjualan** di menu Stok Bahan.
5. Pilihan bahan pada komponen paket hanya menampilkan kategori **Bahan Baku**. Pilihan wadah/kemasan transaksi hanya menampilkan kategori **Bahan Kemasan**.
6. Migrasi hanya menambahkan kolom kategori dan mengelompokkan data yang sudah ada. Jumlah stok, satuan, harga rata-rata, nilai persediaan, dan riwayat tidak diubah. Penanda internal `is_kemasan` tetap dijaga agar pemakaian otomatis Patch 35/36 tetap berjalan.
7. Tampilan umum, CSS, perhitungan kemasan otomatis, dan rumus Cuko 20 ml per pempek satuan tidak diubah.

## Patch 38 — Kartu dashboard dan pintasan stok produk jadi
- Kartu statistik Dashboard menggunakan warna gradasi, angka lebih menonjol, dan ikon dekoratif. Perubahan dibatasi pada `.dashboard-slot` sehingga kartu dan komponen di halaman Penjualan tidak diubah.
- Tombol `Lihat stok` pada panel `Stok produk jadi` kini membuka halaman `Produk Jadi`; panel `Kondisi stok` tetap membuka `Stok Bahan`.
- Tidak ada perubahan skema database atau migrasi SQL untuk Patch 38.


## Patch 39 — Perbaikan bug
- Nominal Rupiah dibaca apa adanya (500 = Rp500), tidak lagi otomatis ribuan.
- Koreksi pembelian, saldo awal produk jadi, unduh CSV, saldo awal kas, dan diskon diperbaiki.
- Kartu nilai rupiah disembunyikan dari tampilan karyawan.
- Jalankan `14_patch39_perbaikan.sql` di Supabase SQL Editor.

## Patch 40 — TikTok Shop
- Kanal TikTok Shop di Penjualan, komisi, dan harga paket.
- Jalankan `15_patch40_tiktok_shop.sql` di Supabase SQL Editor.


## Patch 41 — Stok boleh negatif untuk produksi dan penjualan
- Produksi tetap memotong seluruh bahan sesuai resep meskipun stok bahan tidak cukup; jumlah stok bahan dapat menjadi negatif.
- Penjualan produk jadi, komponen paket, dan kemasan tetap dapat disimpan meskipun stok tidak cukup; seluruh kuantitas pemakaian dicatat.
- HPP dihitung atas seluruh kuantitas yang dipakai/dijual menggunakan HPP rata-rata yang berlaku. Nilai persediaan tidak dibuat negatif; stok negatif dicatat sebagai defisit kuantitas.
- Pembelian berikutnya terlebih dahulu menutup defisit stok. Nilai persediaan baru hanya mengakui kuantitas yang tersisa setelah defisit tertutup, sehingga HPP rata-rata tidak melonjak karena stok negatif.
- Tidak mengubah resep, harga jual, rumus otomatis kemasan, atau tampilan utama.
- Migrasi database Patch 41 telah diterapkan pada Supabase yang terhubung.

PATCH32 — HARGA PAKET MULTI-KANAL

Dasar: Amah Alfi Patch31 (Cuko otomatis saat penjualan).

PERUBAHAN
- Pengaturan komisi GoFood, GrabFood, dan ShopeeFood satu kali untuk seluruh paket.
- Setiap paket tetap mempunyai harga offline masing-masing.
- Harga GoFood, GrabFood, dan ShopeeFood wajib diisi manual untuk setiap paket.
- Tidak ada perhitungan harga jual otomatis dari persentase komisi.
- Perubahan komisi hanya mengubah perhitungan potongan dan laba, bukan harga paket yang tersimpan.
- Saat kanal penjualan diganti, harga paket dan komisi otomatis mengikuti kanal yang dipilih.
- Harga Cuko dan produk satuan, stok, HPP, komponen paket, dan pencatatan penjualan tetap menggunakan alur sebelumnya.
- Komisi dan harga kanal tersimpan di Supabase sehingga sama di perangkat pemilik.

PENTING
- Komisi awal ketiga platform diset 0% karena tarif aktual tiap akun/toko belum dikonfirmasi. Isi persentase aktual di menu Paket & Kemasan > Komisi platform untuk estimasi potongan dan laba.
- Harga yang sudah kamu simpan tidak berubah saat komisi diedit. Promo, diskon, biaya tetap, pajak, atau potongan lain dari platform tetap perlu diperhitungkan sesuai kondisi akun.
- Harga transaksi masih dapat disesuaikan manual pada baris transaksi.

DATABASE
- Migrasi PATCH32_HARGA_PAKET_MULTI_KANAL.sql telah diterapkan pada proyek Supabase Amah Alfi yang digunakan untuk pengembangan ini.
- File SQL disertakan sebagai dokumentasi/pemasangan ulang bila diperlukan. Jangan jalankan pada proyek lain sebelum memastikan tabel public.paket dan fungsi public.is_pemilik() tersedia.

PEMASANGAN APLIKASI
1. Cadangkan aplikasi dan data seperti biasa.
2. Ekstrak ZIP.
3. Ganti file aplikasi dengan isi folder amah_alfi_patch32. Pertahankan config.js milik sendiri agar koneksi Supabase tidak berubah.
4. Buka ulang aplikasi / hard refresh. Service worker cache sudah diberi versi baru.
5. Buka Paket & Kemasan, masukkan komisi platform, lalu ubah tiap paket dan isi harga offline, GoFood, GrabFood, serta ShopeeFood secara manual. Paket yang belum memiliki harga platform akan ditandai "belum diatur" dan tidak dapat dipilih dengan harga otomatis saat transaksi.


REVISI ATURAN HARGA (HARGA TETAP)
- Harga offline dan harga jual masing-masing platform ditentukan manual oleh pemilik.
- Persentase komisi hanya digunakan untuk menghitung nilai komisi dan laba bersih transaksi.
- Mengubah komisi tidak mengubah kolom harga_manual di paket_harga_kanal.
- Saat kanal transaksi diganti, aplikasi mengambil harga manual yang tersimpan untuk kanal tersebut.
- Harga platform yang belum diisi ditampilkan sebagai belum diatur; aplikasi tidak membuat harga pengganti otomatis.

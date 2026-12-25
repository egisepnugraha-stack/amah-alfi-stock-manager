PATCH 34 — HAPUS RESEP DENGAN AMAN

Yang berubah:
- Tombol “Hapus resep” tersedia pada setiap resep di menu Resep > Daftar resep.
- Tombol hanya ditampilkan untuk akun pemilik.
- Aplikasi meminta konfirmasi sebelum menghapus.
- Resep yang sudah dipakai dalam riwayat produksi tidak dapat dihapus.
- Resep yang masih terhubung ke produk/varian tidak dapat dihapus; hubungan harus dilepas terlebih dahulu.
- Jika aman, detail komposisi, riwayat versi resep, dan data resep dihapus.
- Riwayat produksi, HPP produksi, stok, penjualan, dan transaksi tidak dihapus atau diubah.

CARA PEMASANGAN:
1. Ekstrak ZIP Patch34.
2. Buka Supabase > SQL Editor.
3. Buka file PATCH34_HAPUS_RESEP_AMAN.sql, salin seluruh isinya, lalu jalankan satu kali.
4. Unggah file aplikasi Patch34 ke GitHub untuk deployment.

Catatan: Patch ini menggunakan tabel produksi, produk_varian_resep, resep_detail, resep_versi, serta fungsi public.is_pemilik() yang sudah dipakai pada proyek Amah Alfi. Jika SQL menampilkan error, jangan lanjutkan deploy dahulu; kirim pesan error-nya.

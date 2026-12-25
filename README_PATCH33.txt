PATCH 33 — HAPUS PAKET DENGAN AMAN

Yang berubah:
- Tombol “Hapus paket” muncul saat membuka menu Ubah pada paket yang sudah ada.
- Paket yang belum pernah dipakai pada transaksi dapat dihapus permanen.
- Paket yang sudah pernah dipakai pada transaksi akan ditolak penghapusannya. Pesan akan meminta pemilik menonaktifkan paket.
- Riwayat penjualan tidak dihapus atau diubah.
- Harga kanal dan komponen paket ikut dibersihkan hanya setelah pemeriksaan menyatakan paket aman dihapus.

PENTING:
Jalankan PATCH33_HAPUS_PAKET_AMAN.sql satu kali di Supabase SQL Editor sebelum memakai tombol Hapus Paket.
Tidak perlu menjalankan ulang PATCH31 atau PATCH32 jika keduanya sudah diterapkan.
Tampilan CSS dan desain halaman tidak diubah.

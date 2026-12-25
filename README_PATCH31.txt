PATCH31 — CUKO OTOMATIS PENJUALAN

Dasar: Patch30_Saldo_Awal_Produk_Jadi.

PERUBAHAN
- Setiap produk satuan dengan satuan jual PCS di luar paket otomatis menambah kebutuhan Cuko 20 ml per buah.
- Cuko bawaan paket tetap mengikuti komposisi paket dan tidak dihitung dua kali.
- Paket A + 2 Lenjer tambahan = Cuko paket 80 ml + 40 ml = 120 ml.
- Kebutuhan Cuko otomatis terlihat pada ringkasan transaksi dan ikut pemeriksaan stok serta estimasi HPP.
- Harga tambahan Cuko otomatis Rp0; HPP dan stoknya tetap dibebankan sebagai pemakaian produk jadi Cuko.
- Penjualan Cuko manual (ml/botol) tetap diproses sebagai baris tersendiri.

CARA PEMASANGAN
1. Cadangkan data seperti biasa sebelum mengganti aplikasi.
2. Buka Supabase Dashboard > SQL Editor.
3. Buka file PATCH31_CUKO_OTOMATIS_PENJUALAN.sql, salin seluruh isinya, lalu Run satu kali.
4. Pastikan SQL selesai tanpa error.
5. Ganti folder aplikasi lama dengan isi folder amah_alfi_patch31 dari ZIP ini (pertahankan config.js milikmu jika berisi konfigurasi project sendiri).
6. Buka ulang aplikasi / lakukan hard refresh.

CATATAN
- Patch ini menggunakan produk jadi aktif bernama mengandung kata Cuko dengan satuan jual ml.
- Hanya baris produk satuan PCS yang memicu tambahan 20 ml. Komposisi paket tidak memicu tambahan otomatis.
- Fungsi lama catat_penjualan_v2 tetap dipertahankan; aplikasi Patch31 memanggil wrapper baru catat_penjualan_v2_otomatis_cuko.

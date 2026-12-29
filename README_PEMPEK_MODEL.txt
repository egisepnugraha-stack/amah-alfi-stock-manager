UPDATE AMAH ALFI - PEMPEK MODEL

Isi update:
1. Produk jadi dapat terhubung ke lebih dari satu resep.
2. Hasil Produksi dapat mencatat lebih dari satu produk untuk resep Tekwan.
3. Form Produk Jadi mendukung pilihan beberapa resep dan bahan isian per produk.
4. Service worker cache dinaikkan agar HP mengambil app.js dan style.css terbaru.

PENTING:
- Migrasi database 10_pempek_model_multi_resep.sql sudah diterapkan ke Supabase project Amah Alfi yang tersambung pada sesi ini.
- Jangan jalankan ulang migrasi kecuali diminta.
- Setelah file aplikasi diunggah, buka menu Produk Jadi, tambah produk "Pempek Model", satuan pcs, pilih resep "Pempek Biasa" dan "Tekwan", lalu tambah bahan isian "Tahu" sebanyak 1 pcs per produk.
- Isi harga standar Pempek Model sesuai harga jual yang ditetapkan sebelum produk dijual.
- Untuk Pempek Biasa, isi berat adonan standar sesuai ukuran Pempek Model. Resep Tekwan tidak memakai kolom berat adonan.

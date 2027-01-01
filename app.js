(() => {
  const $ = (s) => document.querySelector(s);
  const supabaseLib = window.supabase;
  let db, currentUser, profile, bahan = [], resep = [], details = [], versions = [], profiles = [], pembelian = [], purchaseBusy = false, salesBusy = false, produk = [], varian = [], varianBahan = [], stokJadi = [];
  let stockAlerts = [];
  const pages = ["dashboard", "penjualanv2", "laporan", "pembelian", "stok", "produkjadi", "paket", "produksi", "riwayat", "resep", "transaksi", "pengaturan"];
  const pageNames = { dashboard: "Dashboard", stok: "Stok Bahan", produksi: "Produksi", produkjadi: "Produk Jadi", resep: "Resep", paket: "Paket & Kemasan", penjualanv2: "Penjualan", laporan: "Laporan", transaksi: "Transaksi Stok", pembelian: "Pembelian Bahan", riwayat: "Riwayat", pengaturan: "Pengaturan" };
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const isOwner = () => profile?.peran === "pemilik";
  const fmt = (n) => new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 }).format(Number(n || 0));
  const unitLabel = u => u === "gram" ? "g" : u === "mililiter" ? "ml" : u;
  // Bumbu Tekwan JADI tetap disimpan dalam kg di database agar riwayat dan transaksi lama aman.
  // Khusus tampilan/input stok, gunakan gram (1 kg = 1.000 gram).
  const isBumbuTekwanGram = p => String(p?.nama_produk || "").trim().toLowerCase() === "bumbu tekwan jadi" && p?.satuan_jual === "kg";
  const productQtyUnit = p => isBumbuTekwanGram(p) ? "gram" : (p?.satuan_jual || "satuan");
  const productQtyValue = (p, n) => isBumbuTekwanGram(p) ? Number(n || 0) * 1000 : Number(n || 0);
  const productQtyText = (p, n) => `${fmt(productQtyValue(p, n))} ${productQtyUnit(p)}`;
  const productQtyToStorage = (p, n) => isBumbuTekwanGram(p) ? Number(n) / 1000 : Number(n);
  const productHppPerUnit = (p, n) => isBumbuTekwanGram(p) ? Number(n || 0) / 1000 : Number(n || 0);
  // Pengurangan stok produk jadi: gagal produksi tetap dicatat lewat proses produksi.
  const PENGURANGAN_PRODUK = {
    kedaluwarsa: { jenis: "kedaluwarsa_keluar", label: "Kedaluwarsa" },
    konsumsi_sendiri: { jenis: "konsumsi_sendiri_keluar", label: "Konsumsi sendiri" },
    rusak: { jenis: "rusak_keluar", label: "Rusak" },
    terbuang: { jenis: "terbuang_keluar", label: "Terbuang" },
    lainnya: { jenis: "lainnya_keluar", label: "Lainnya" }
  };
  const PENGURANGAN_LABEL = Object.fromEntries(Object.values(PENGURANGAN_PRODUK).map(x => [x.jenis, x.label]));
  const toBase = (value, unit) => {
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0) return NaN;
    if (unit === "kilogram" || unit === "liter") return n * 1000;
    return n;
  };
  const displayStock = (n, u) => {
    if (u === "gram" && Number(n) >= 1000) return `${fmt(Number(n) / 1000)} kg`;
    if (u === "mililiter" && Number(n) >= 1000) return `${fmt(Number(n) / 1000)} L`;
    return `${fmt(n)} ${unitLabel(u)}`;
  };
  const msg = (text, bad = false) => {
    $("#notice").textContent = text;
    $("#notice").className = "notice" + (bad ? " error" : "");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const hideMsg = () => $("#notice").classList.add("hidden");
  const latestVersion = (recipeId) => versions.find(v => Number(v.resep_id) === Number(recipeId));
  const recipeComposition = (r) => {
    const v = latestVersion(r.id);
    if (v && Array.isArray(v.komposisi)) return v.komposisi;
    return details.filter(d => Number(d.resep_id) === Number(r.id)).map(d => ({
      bahan_id: d.bahan_id, nama_bahan: bahan.find(b => Number(b.id) === Number(d.bahan_id))?.nama || "Bahan tidak ditemukan", jumlah: d.jumlah, satuan: d.satuan
    }));
  };

  async function init() {
    if (!supabaseLib || !window.AMAH_SUPABASE_URL || window.AMAH_SUPABASE_URL.includes("TEMPEL") ||
      !window.AMAH_SUPABASE_PUBLISHABLE_KEY || window.AMAH_SUPABASE_PUBLISHABLE_KEY.includes("TEMPEL")) {
      $("#loginMessage").textContent = "Isi Project URL dan Publishable Key di file config.js terlebih dahulu.";
      return;
    }
    db = supabaseLib.createClient(window.AMAH_SUPABASE_URL, window.AMAH_SUPABASE_PUBLISHABLE_KEY);
    const { data: { session } } = await db.auth.getSession();
    if (session) await enterApp(session.user);
    $("#loginForm").addEventListener("submit", login);
    $("#logoutBtn").addEventListener("click", logout);
    $("#nav").addEventListener("click", e => {
      const b = e.target.closest("[data-page]"); if (b) showPage(b.dataset.page);
    });
    $("#notificationBtn")?.addEventListener("click", showNotificationPanel);
    db.auth.onAuthStateChange((_event, session) => { if (!session) showLogin(); });
  }
  async function login(e) {
    e.preventDefault();
    $("#loginMessage").textContent = "Memeriksa akun...";
    const { data, error } = await db.auth.signInWithPassword({ email: $("#email").value.trim(), password: $("#password").value });
    if (error) { $("#loginMessage").textContent = error.message; return; }
    await enterApp(data.user);
  }
  async function logout() { await db.auth.signOut(); showLogin(); }
  function showLogin() { $("#appView").classList.add("hidden"); $("#loginView").classList.remove("hidden"); }
  async function enterApp(user) {
    currentUser = user;
    const { data, error } = await db.from("profil_pengguna").select("id,nama,peran").eq("id", user.id).maybeSingle();
    if (error || !data) { await db.auth.signOut(); $("#loginMessage").textContent = "Profil pengguna tidak ditemukan. Hubungi pemilik."; showLogin(); return; }
    profile = data;
    $("#loginView").classList.add("hidden"); $("#appView").classList.remove("hidden");
    $("#userLabel").textContent = profile.nama;
    $("#rolePill").textContent = isOwner() ? "PEMILIK" : "KARYAWAN";
    $("#settingsNav").classList.toggle("hidden", !isOwner());
    $("#purchaseNav").classList.toggle("hidden", !isOwner());
    document.querySelectorAll(".owner-nav").forEach(el => el.classList.toggle("hidden", !isOwner()));
    await loadAll(); refreshStockAlerts(true); showPage("dashboard");
  }
  async function loadAll() {
    const [b, r, d, v] = await Promise.all([
      db.from("bahan_baku").select("*").order("nama"),
      db.from("resep").select("*").order("nama_produk"),
      db.from("resep_detail").select("*"),
      db.from("resep_versi").select("id,resep_id,nomor_versi,nama_produk,komposisi,catatan,dibuat_pada,diubah_oleh").order("nomor_versi", { ascending: false })
    ]);
    if (b.error || r.error || d.error || v.error) { msg(b.error?.message || r.error?.message || d.error?.message || v.error?.message, true); return; }
    bahan = b.data || []; resep = r.data || []; details = d.data || []; versions = v.data || [];
    const [pj, vr, vb, sj] = await Promise.all([
      db.from("produk_jadi").select("*").order("nama_produk"),
      db.from("produk_varian_resep").select("*"),
      db.from("produk_varian_bahan").select("*"),
      db.from("stok_produk_jadi").select("*")
    ]);
    const e2 = pj.error || vr.error || vb.error || sj.error;
    if (e2) msg("Data produk jadi gagal dimuat: " + e2.message, true);
    produk = pj.data || []; varian = vr.data || []; varianBahan = vb.data || []; stokJadi = sj.data || [];
    if (currentUser) refreshStockAlerts();
  }
  function showPage(name) {
    pages.forEach(p => $("#" + p + "Page").classList.toggle("hidden", p !== name));
    document.querySelectorAll(".nav-item").forEach(b => b.classList.toggle("active", b.dataset.page === name));
    $("#pageTitle").textContent = pageNames[name]; hideMsg(); render(name);
  }
  function render(name) {
    if (name === "dashboard") renderDashboard();
    if (name === "stok") renderStock();
    if (name === "produksi") renderProduction();
    if (name === "produkjadi") renderProdukJadi();
    if (name === "paket") renderPaket();
    if (name === "penjualanv2") renderSalesV2();
    if (name === "laporan") renderReports();
    if (name === "resep") renderRecipes();
    if (name === "transaksi") renderTransactions();
    if (name === "pembelian") renderPurchases();
    if (name === "riwayat") renderHistory();
    if (name === "pengaturan") renderSettings();
  }
  function status(b) {
    if (Number(b.jumlah) <= 0) return ["Habis", "red"];
    if (Number(b.jumlah) <= Number(b.stok_minimum)) return ["Menipis", "amber"];
    return ["Aman", "green"];
  }

  // Notifikasi stok: pusat notifikasi selalu tersedia saat aplikasi dibuka.
  function collectStockAlerts() {
    const rows = [];
    bahan.forEach(b => { const st = status(b); if (st[0] !== "Aman") rows.push({ key: `bahan-${b.id}-${st[0]}`, category: "Stok Bahan", type: st[0], name: b.nama, detail: `${displayStock(b.jumlah, b.satuan)} tersisa · minimum ${displayStock(b.stok_minimum, b.satuan)}` }); });
    // Produk Jadi (termasuk Cuko dalam ml) memakai aturan status yang sama dengan Stok Bahan.
    produk.filter(p => p.aktif !== false).forEach(p => {
      const st = stokJadi.find(x => Number(x.produk_id) === Number(p.id));
      const qty = Number(st?.jumlah || 0), min = Number(p.stok_minimum || 0);
      const productStatus = status({ jumlah: qty, stok_minimum: min });
      if (productStatus[0] !== "Aman") rows.push({ key: `produk-${p.id}-${productStatus[0]}`, category: "Produk Jadi", type: productStatus[0], name: p.nama_produk, detail: `${productQtyText(p, qty)} tersisa · minimum ${productQtyText(p, min)}` });
    });
    return rows;
  }
  function refreshStockAlerts(silent = false) {
    const stored = localStorage.getItem("amah-stock-alert-keys");
    const previous = stored ? JSON.parse(stored) : null;
    stockAlerts = collectStockAlerts();
    const current = stockAlerts.map(x => x.key);
    const fresh = previous === null ? [] : stockAlerts.filter(x => !previous.includes(x.key));
    localStorage.setItem("amah-stock-alert-keys", JSON.stringify(current));
    const count = $("#notificationCount");
    if (count) { count.textContent = String(stockAlerts.length); count.classList.toggle("hidden", !stockAlerts.length); }
    if (!silent && fresh.length && "Notification" in window && Notification.permission === "granted") {
      const first = fresh[0]; new Notification("Peringatan stok Amah Alfi", { body: `${first.name}: ${first.type}. ${first.detail}`, icon: "./icons/icon-192.png", tag: first.key });
    }
  }
  function showNotificationPanel() {
    const existing = document.querySelector("#stockNotificationPanel"); if (existing) { existing.remove(); return; }
    const panel = document.createElement("div"); panel.id = "stockNotificationPanel"; panel.className = "notification-panel";
    panel.innerHTML = `<div class="panel-head"><h2>Notifikasi stok</h2><button class="small-btn" type="button" id="closeStockNotifications">Tutup</button></div>${stockAlerts.length ? stockAlerts.map(a => `<div class="notification-row"><span class="tag ${a.type === "Habis" ? "red" : "amber"}">${a.type}</span><div><b>${esc(a.name)}</b><small>${esc(a.category || "Stok") } · ${esc(a.detail)}</small></div></div>`).join("") : `<p class="muted">Semua stok dalam batas aman. 👍</p>`}<p class="muted notification-foot">Data diperbarui saat aplikasi memuat data stok.</p>`;
    document.body.appendChild(panel); panel.querySelector("#closeStockNotifications").onclick = () => panel.remove();
  }
  function urlBase64ToUint8Array(base64String) {
    const padding = "=".repeat((4 - base64String.length % 4) % 4);
    const raw = atob((base64String + padding).replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from([...raw].map(c => c.charCodeAt(0)));
  }
  async function enableBrowserPush() {
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) throw new Error("Browser ini belum mendukung notifikasi push.");
    if (!window.isSecureContext) throw new Error("Notifikasi hanya dapat diaktifkan melalui HTTPS atau localhost.");
    const vapid = String(window.AMAH_VAPID_PUBLIC_KEY || "").trim();
    if (!vapid) throw new Error("Kunci VAPID publik belum diatur. Lihat file PETUNJUK_NOTIFIKASI_PUSH.txt.");
    const permission = await Notification.requestPermission();
    if (permission !== "granted") throw new Error("Izin notifikasi belum diberikan.");
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(vapid) });
    const payload = subscription.toJSON();
    const { error } = await db.from("push_subscriptions").upsert({ user_id: currentUser.id, endpoint: payload.endpoint, p256dh: payload.keys.p256dh, auth: payload.keys.auth, user_agent: navigator.userAgent, updated_at: new Date().toISOString() }, { onConflict: "endpoint" });
    if (error) throw new Error("Izin browser aktif, tetapi penyimpanan langganan gagal: " + error.message);
    return true;
  }
  function donutChart(habis, low) {
    const total = habis + low;
    const radius = 66, circumference = 2 * Math.PI * radius;
    const habisPct = total ? habis / total : 0;
    const lowPct = total ? low / total : 0;
    const habisLen = circumference * habisPct;
    const lowLen = circumference * lowPct;
    return `<div class="donut-layout"><div class="donut-wrap"><svg viewBox="0 0 190 190" role="img" aria-label="Diagram bulat stok habis ${habis} dan stok menipis ${low}">
      <circle cx="95" cy="95" r="${radius}" fill="none" stroke="#edf1eb" stroke-width="25" />
      ${total ? `<circle cx="95" cy="95" r="${radius}" fill="none" stroke="#d85b51" stroke-width="25" stroke-dasharray="${habisLen} ${circumference-habisLen}" transform="rotate(-90 95 95)" />
      <circle cx="95" cy="95" r="${radius}" fill="none" stroke="#e7b34d" stroke-width="25" stroke-dasharray="${lowLen} ${circumference-lowLen}" stroke-dashoffset="-${habisLen}" transform="rotate(-90 95 95)" />` : ''}
      <text x="95" y="89" text-anchor="middle" class="donut-total">${total}</text><text x="95" y="109" text-anchor="middle" class="donut-caption">perlu dicek</text>
    </svg></div><div class="donut-legend"><div><i class="legend-dot red-dot"></i><span>Stok habis</span><b>${habis}</b><small>${total ? Math.round(habisPct*100) : 0}%</small></div><div><i class="legend-dot amber-dot"></i><span>Stok menipis</span><b>${low}</b><small>${total ? Math.round(lowPct*100) : 0}%</small></div></div></div>`;
  }
  function compactRupiah(value) {
    const n = Number(value || 0);
    if (Math.abs(n) >= 1_000_000_000) return `Rp ${(n / 1_000_000_000).toLocaleString("id-ID", { maximumFractionDigits: 1 })} M`;
    if (Math.abs(n) >= 1_000_000) return `Rp ${(n / 1_000_000).toLocaleString("id-ID", { maximumFractionDigits: 1 })} jt`;
    if (Math.abs(n) >= 1_000) return `Rp ${(n / 1_000).toLocaleString("id-ID", { maximumFractionDigits: 0 })} rb`;
    return rupiah(n);
  }
  function incomeChartMarkup(points) {
    const shortRp = n => {
      n = Number(n || 0);
      if (n >= 1e9) return "Rp " + (n / 1e9).toLocaleString("id-ID", { maximumFractionDigits: 2 }) + " M";
      if (n >= 1e6) return "Rp " + (n / 1e6).toLocaleString("id-ID", { maximumFractionDigits: 1 }) + " jt";
      if (n >= 1e3) return "Rp " + (n / 1e3).toLocaleString("id-ID", { maximumFractionDigits: 1 }) + " rb";
      return "Rp " + n.toLocaleString("id-ID", { maximumFractionDigits: 0 });
    };
    const max = Math.max(0, ...points.map(p => p.amount)), top = Math.max(max, 1) * 1.08;
    const bi = max > 0 ? points.findIndex(p => p.amount === max) : -1;
    const cols = points.map((p, i) => `<div class="ic-col${i === bi ? " best" : ""}" tabindex="0" title="${esc(p.full || p.label)}: ${rupiah(p.amount)}"><div class="ic-val">${shortRp(p.amount)}</div><div class="ic-bar" style="height:${(p.amount / top * 100).toFixed(2)}%"></div></div>`).join("");
    const labels = points.map(p => `<span>${esc(p.label)}</span>`).join("");
    return `<div class="income-legend"><span><i></i>Penjualan</span><span><i class="hi"></i>Tertinggi</span></div><div class="income-chart-scroll"><div class="ic-wrap" style="min-width:${Math.max(480, points.length * 66)}px" role="img" aria-label="Diagram balok hasil penjualan bersih"><div class="ic-chart">${cols}</div><div class="ic-labels">${labels}</div></div></div>`;
  }
  async function renderDashboard() {
    const today = new Date(); today.setHours(0,0,0,0);
    const start = new Date(today); start.setDate(start.getDate()-6);
    const days = Array.from({length:7}, (_,i) => { const d=new Date(start); d.setDate(start.getDate()+i); return { date:d, key:`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`, label:d.toLocaleDateString('id-ID',{weekday:'short'}), batches:0}; });
    const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
    const monthEnd = new Date(today.getFullYear(), today.getMonth()+1, 1);
    let sales = [], salesLoadError = false;
    let purchaseRows = [], productionRows = [], recipeVersionRows = [], hppFund = null, cashSummary = null;
    let purchaseLoadError = false, productionLoadError = false, recipeVersionLoadError = false, hppFundLoadError = false, cashSummaryLoadError = false;
    try {
      const [oldSales,newSales,purchases,productions,recipeVersions,fund,cash] = await Promise.all([
        db.from('penjualan').select('total_penjualan,total_hpp,laba_bersih,diskon,komisi_platform').gte('dibuat_pada',monthStart.toISOString()).lt('dibuat_pada',monthEnd.toISOString()),
        db.from('penjualan_v2').select('total_penjualan,total_hpp,laba_bersih,diskon,komisi_platform').gte('dibuat_pada',monthStart.toISOString()).lt('dibuat_pada',monthEnd.toISOString()),
        db.from('hpp_pembelian').select('total_pembelian,status').gte('dibuat_pada',monthStart.toISOString()).lt('dibuat_pada',monthEnd.toISOString()),
        db.from('produksi').select('jumlah_batch').gte('dibuat_pada',monthStart.toISOString()).lt('dibuat_pada',monthEnd.toISOString()),
        db.from('resep_versi').select('id'),
        isOwner() ? loadHppFundSummary() : Promise.resolve(null),
        isOwner() ? loadCashSummary() : Promise.resolve(null)
      ]);
      salesLoadError = !!(oldSales.error || newSales.error);
      sales = [...(oldSales.data||[]),...(newSales.data||[])];
      purchaseLoadError = !!purchases.error; purchaseRows = purchases.data || [];
      productionLoadError = !!productions.error; productionRows = productions.data || [];
      recipeVersionLoadError = !!recipeVersions.error; recipeVersionRows = recipeVersions.data || [];
      hppFund = fund; cashSummary = cash;
      cashSummaryLoadError = isOwner() && !cash;
    } catch (_) { salesLoadError = purchaseLoadError = productionLoadError = recipeVersionLoadError = hppFundLoadError = true; cashSummaryLoadError = true; }
    const salesSum = key => sales.reduce((n,x)=>n+Number(x[key]||0),0);
    const pcsProducts = produk.filter(p=>p.satuan_jual==='pcs');
    const pcsStock = pcsProducts.reduce((n,p)=>n+Number(stokJadi.find(x=>Number(x.produk_id)===Number(p.id))?.jumlah||0),0);
    const cukoProducts = produk.filter(p=>p.satuan_jual==='ml');
    const cukoStock = cukoProducts.reduce((n,p)=>n+Number(stokJadi.find(x=>Number(x.produk_id)===Number(p.id))?.jumlah||0),0);
    const activeProducts = produk.filter(p=>p.aktif!==false);
    const stockProductRows = activeProducts.map(p=>({p,st:stokJadi.find(x=>Number(x.produk_id)===Number(p.id))}));
    const prodHabis=stockProductRows.filter(x=>Number(x.st?.jumlah||0)<=0).length;
    const prodLow=stockProductRows.filter(x=>Number(x.st?.jumlah||0)>0 && Number(x.st?.jumlah||0)<=Number(x.p.stok_minimum||0) && Number(x.p.stok_minimum||0)>0).length;
    const prodSafe=Math.max(0,activeProducts.length-prodHabis-prodLow);
    const bahanHabis=bahan.filter(x=>Number(x.jumlah)<=0).length;
    const bahanLow=bahan.filter(x=>Number(x.jumlah)>0 && Number(x.jumlah)<=Number(x.stok_minimum)).length;
    const bahanSafe=Math.max(0,bahan.length-bahanHabis-bahanLow);
    const cards = [
      ['omzet','Penjualan bersih bulan ini',salesLoadError?'—':rupiah(salesSum('total_penjualan')),'Laporan · Penjualan · bulan berjalan'],
      ['laba','Laba bersih bulan ini',salesLoadError?'—':rupiah(salesSum('laba_bersih')),'Laporan · Ringkasan bisnis'],
      ['hpp','Total HPP / COGS bulan ini',salesLoadError?'—':rupiah(salesSum('total_hpp')),'Laporan · Penjualan · HPP'],
      ['transaksi','Jumlah transaksi bulan ini',salesLoadError?'—':fmt(sales.length),'Laporan · Penjualan'],
      ['diskon','Total diskon bulan ini',salesLoadError?'—':rupiah(salesSum('diskon')),'Laporan · Diskon & komisi'],
      ['komisi','Komisi platform bulan ini',salesLoadError?'—':rupiah(salesSum('komisi_platform')),'Laporan · Diskon & komisi'],
      ['pembelian','Pembelian bahan aktif bulan ini',purchaseLoadError?'—':rupiah(purchaseRows.filter(x=>x.status==='aktif').reduce((n,x)=>n+Number(x.total_pembelian||0),0)),'Laporan · Riwayat pembelian'],
      ['batch','Jumlah batch produksi bulan ini',productionLoadError?'—':fmt(productionRows.reduce((n,x)=>n+Number(x.jumlah_batch||0),0)),'Laporan · Riwayat produksi'],
      ['produk_aktif','Produk jadi aktif',fmt(activeProducts.length),'Persediaan produk jadi'],
      ['stok_pcs','Total stok produk jadi',`${fmt(pcsStock)} PCS`,'Persediaan produk jadi · Cuko terpisah'],
      ['stok_cuko','Total stok produk Cuko',`${fmt(cukoStock)} ml`,'Persediaan produk jadi · Cuko tidak digabung'],
      ['nilai_stok','Nilai persediaan produk jadi',rupiah(stockProductRows.reduce((n,x)=>n+Number(x.st?.nilai_persediaan||0),0)),'Laporan · Persediaan produk jadi'],
      ['nilai_bahan','Nilai persediaan bahan baku',rupiah(bahan.reduce((n,x)=>n+Number(x.nilai_persediaan||0),0)),'Laporan · Persediaan bahan baku'],
      ['versi_resep','Jumlah versi resep tersimpan',recipeVersionLoadError?'—':fmt(recipeVersionRows.length),'Laporan · Riwayat versi resep'],
      ...(isOwner() ? [['dana_hpp','Saldo alokasi dana pembelian HPP',hppFundLoadError || !hppFund?'—':rupiah(hppFund.saldo),'Laporan · Dana Pembelian HPP · sepanjang riwayat',(!hppFundLoadError && hppFund && Number(hppFund.saldo)<0)?'is-negative':'']] : [])
    ];
    const kartuPemilik = ['omzet','laba','hpp','transaksi','diskon','komisi','pembelian','nilai_stok','nilai_bahan','dana_hpp'];
    if (!isOwner()) for (let i = cards.length - 1; i >= 0; i--) if (kartuPemilik.includes(cards[i][0])) cards.splice(i, 1);
    let selected; try { selected=JSON.parse(localStorage.getItem('amah_dashboard_slots_v1')||'null'); } catch(_) {}
    if(!Array.isArray(selected)||selected.length!==8) selected=['omzet','laba','hpp','transaksi','produk_aktif','stok_pcs','stok_cuko','nilai_stok'];
    selected=selected.map((id,i)=>cards.some(c=>c[0]===id)?id:['omzet','laba','hpp','transaksi','produk_aktif','stok_pcs','stok_cuko','nilai_stok'][i]);
    if (!isOwner()) selected = cards.map(c => c[0]);
    const cardById=id=>cards.find(c=>c[0]===id)||cards[0];
    const cardIcons={omzet:'💰',laba:'📈',hpp:'🧾',transaksi:'🛒',diskon:'🏷️',komisi:'🤝',pembelian:'📦',batch:'⚙️',produk_aktif:'🍱',stok_pcs:'📊',stok_cuko:'🥣',nilai_stok:'💎',nilai_bahan:'🧺',versi_resep:'📖',dana_hpp:'💳'};
    const renderCards=()=>selected.map((id,i)=>{const c=cardById(id);return `<article class="stat dashboard-slot dashboard-slot-color-${i%8}${c[4]?' '+c[4]:''}" data-icon="${cardIcons[id]||'📌'}"><div class="slot-head"><span>Slot ${i+1}</span><button class="slot-edit" data-slot="${i}" title="Ganti kartu" aria-label="Ganti kartu">✎</button></div><span>${esc(c[1])}</span><strong>${esc(c[2])}</strong><small>${esc(c[3])}</small></article>`}).join('');
    const wheel=(title,desc,counts,link)=>{
      const total=counts.reduce((n,x)=>n+x.v,0)||1; let angle=0;
      const colors=['#d85b51','#e7b34d','#35a16d'];
      const stops=[]; counts.forEach((x,i)=>{const start=angle;angle+=x.v/total*360;stops.push(`${colors[i]} ${start}deg ${angle}deg`);});
      return `<section class="panel chart-panel"><div class="panel-head"><div><h2>${title}</h2><p class="muted">${desc}</p></div>${link?`<button class="small-btn" data-go="${link}">Lihat stok</button>`:''}</div><div class="stock-wheel-layout"><div class="stock-wheel" style="background:conic-gradient(from -90deg,${stops.join(',')})" role="img" aria-label="${title}: ${counts.map(x=>x.n+' '+x.v).join(', ')}"><div class="wheel-center"><b>${counts.reduce((n,x)=>n+x.v,0)}</b><small>total</small></div></div><div class="wheel-legend">${counts.map((x,i)=>`<div><i style="background:${colors[i]}"></i><span>${x.n}</span><b>${x.v}</b><small>${Math.round(x.v/total*100)}%</small></div>`).join('')}</div></div></section>`;
    };
    const attention=bahan.filter(b=>status(b)[0]!=='Aman').slice(0,8);
    $('#dashboardPage').innerHTML=`${isOwner() ? `<section class="panel cash-dashboard-panel"><div><span class="cash-dashboard-label">Dana tersedia aktual</span><strong>${cashSummaryLoadError || !cashSummary ? '—' : rupiah(cashSummary.saldo)}</strong><small>${cashSummaryLoadError || !cashSummary ? 'Data kas gagal dimuat. Periksa koneksi dan izin database.' : `Omzet masuk ${rupiah(cashSummary.masuk)} · Belanja bahan ${rupiah(cashSummary.belanja)} · Pengeluaran ${rupiah(cashSummary.pengeluaran)} · Penarikan ${rupiah(cashSummary.penarikan)}`}</small></div><button class="small-btn" type="button" data-go="laporan">Lihat rincian kas</button></section>` : ''}<div class="dashboard-slot-grid">${renderCards()}</div><div class="dashboard-grid dashboard-charts">${wheel('Kondisi stok','Bahan yang perlu diperhatikan',[{n:'Stok habis',v:bahanHabis},{n:'Stok menipis',v:bahanLow},{n:'Stok aman',v:bahanSafe}],'stok')}${wheel('Stok produk jadi','Indikator berdasarkan stok produk jadi',[{n:'Stok habis',v:prodHabis},{n:'Stok menipis',v:prodLow},{n:'Stok aman',v:prodSafe}],'produkjadi')}</div><section class="panel chart-panel income-panel"><div class="panel-head"><div><h2>Hasil Penjualan</h2><p class="muted">Harian · 7 hari terakhir · penjualan bersih</p></div><span id="incomeTotal" class="chart-total">Memuat...</span></div><div class="income-controls" role="group" aria-label="Periode diagram hasil penjualan"><button type="button" class="income-period active" data-income-mode="day">Harian</button><button type="button" class="income-period" data-income-mode="week">Mingguan</button><button type="button" class="income-period" data-income-mode="month">Bulanan</button></div><div id="incomeSummary" class="income-summary"></div><div id="platformProfitGrid" class="platform-profit-grid" aria-label="Laba bersih per platform"></div><div id="incomeChart" class="chart-loading">Memuat data penjualan...</div><p class="income-footnote">Nilai dihitung dari penjualan bersih (setelah diskon), menggabungkan transaksi lama dan V2. Arahkan kursor ke balok untuk melihat nilai lengkap.</p></section><div class="panel"><div class="panel-head"><h2>Perhatian stok</h2><button class="small-btn" data-go="stok">Lihat semua</button></div>${attention.map(b=>`<div class="list-row"><div><b>${esc(b.nama)}</b><small>${displayStock(b.jumlah,b.satuan)}</small></div><span class="tag ${status(b)[1]}">${status(b)[0]}</span></div>`).join('')||'<p class="muted">Belum ada peringatan stok.</p>'}</div>`;
    $('#dashboardPage').querySelectorAll('[data-go]').forEach(btn=>btn.onclick=()=>showPage(btn.dataset.go));
    $('#dashboardPage').querySelectorAll('[data-slot]').forEach(btn=>btn.onclick=()=>{const i=Number(btn.dataset.slot);const options=cards.map((c,j)=>`${j+1}. ${c[1]}`).join('\n');const answer=prompt(`Pilih kartu untuk Slot ${i+1}:\n${options}\n\nMasukkan nomor 1-${cards.length}`,String(cards.findIndex(c=>c[0]===selected[i])+1));if(answer===null)return;const n=Number(answer)-1;if(!Number.isInteger(n)||n<0||n>=cards.length){msg('Pilihan kartu tidak valid.',true);return;}selected[i]=cards[n][0];localStorage.setItem('amah_dashboard_slots_v1',JSON.stringify(selected));renderDashboard();});
    if (!isOwner()) $("#dashboardPage .income-panel")?.remove();
    let incomeMode = "day";
    const incomeLabels = { day: "Harian · 7 hari terakhir", week: "Mingguan · 8 minggu terakhir", month: `Bulanan · ${today.getFullYear()}` };
    async function refreshIncomeChart() {
      const chartEl = $("#incomeChart"), totalEl = $("#incomeTotal"), summaryEl = $("#incomeSummary");
      if (!chartEl) return;
      chartEl.innerHTML = '<div class="chart-loading">Memuat data penjualan...</div>';
      const buckets = [];
      const pad = n => String(n).padStart(2, "0");
      const keyDate = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
      let rangeStart, rangeEnd;
      if (incomeMode === "day") {
        for (let i = 6; i >= 0; i--) {
          const d = new Date(today); d.setDate(today.getDate() - i);
          const end = new Date(d); end.setDate(d.getDate() + 1);
          buckets.push({ key: keyDate(d), label: d.toLocaleDateString("id-ID", { weekday: "short" }), full: d.toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long" }), start: d, end, amount: 0 });
        }
        rangeStart = buckets[0].start; rangeEnd = buckets[buckets.length - 1].end;
      } else if (incomeMode === "week") {
        const monday = new Date(today); monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
        for (let i = 7; i >= 0; i--) {
          const d = new Date(monday); d.setDate(monday.getDate() - i * 7);
          const end = new Date(d); end.setDate(d.getDate() + 7);
          const last = new Date(end); last.setDate(end.getDate() - 1);
          buckets.push({ key: keyDate(d), label: `${d.getDate()}-${last.getDate()} ${last.toLocaleDateString("id-ID",{month:"short"})}`, start: d, end, amount: 0 });
        }
        rangeStart = buckets[0].start; rangeEnd = buckets[buckets.length - 1].end;
      } else {
        for (let m = 0; m < 12; m++) {
          const d = new Date(today.getFullYear(), m, 1), end = new Date(today.getFullYear(), m + 1, 1);
          buckets.push({ key: `${today.getFullYear()}-${pad(m+1)}`, label: d.toLocaleDateString("id-ID", { month: "short" }), start: d, end, amount: 0 });
        }
        rangeStart = buckets[0].start; rangeEnd = buckets[buckets.length - 1].end;
      }
      const [oldRows, newRows] = await Promise.all([
        tryRows(db.from("penjualan").select("total_penjualan,laba_bersih,kanal,dibuat_pada").gte("dibuat_pada", rangeStart.toISOString()).lt("dibuat_pada", rangeEnd.toISOString())),
        tryRows(db.from("penjualan_v2").select("total_penjualan,laba_bersih,kanal,dibuat_pada").gte("dibuat_pada", rangeStart.toISOString()).lt("dibuat_pada", rangeEnd.toISOString()))
      ]);
      const errors = [oldRows, newRows].filter(r => r.error).map(r => r.error.message);
      if (errors.length) {
        chartEl.innerHTML = `<p class="chart-error">Data hasil penjualan belum dapat dimuat: ${esc(errors.join("; "))}</p>`;
        if (totalEl) totalEl.textContent = "Tidak tersedia";
        if (summaryEl) summaryEl.innerHTML = "";
        return;
      }
      const rows = [...(oldRows.data || []), ...(newRows.data || [])];
      const platformKeys = ["gofood", "grabfood", "shopeefood", "tiktokshop"];
      const platformNames = { gofood: "GoFood", grabfood: "GrabFood", shopeefood: "ShopeeFood", tiktokshop: "TikTok Shop" };
      const platformProfit = Object.fromEntries(platformKeys.map(k => [k, { profit: 0, count: 0 }]));
      rows.forEach(row => {
        const dt = new Date(row.dibuat_pada);
        let key;
        if (incomeMode === "month") key = `${dt.getFullYear()}-${pad(dt.getMonth()+1)}`;
        else if (incomeMode === "week") {
          const monday = new Date(dt); monday.setHours(0,0,0,0); monday.setDate(dt.getDate() - ((dt.getDay() + 6) % 7));
          key = keyDate(monday);
        } else key = keyDate(dt);
        const bucket = buckets.find(b => b.key === key);
        if (bucket) bucket.amount += Number(row.total_penjualan || 0);
        const channel = String(row.kanal || "").toLowerCase();
        if (platformProfit[channel]) {
          platformProfit[channel].profit += Number(row.laba_bersih || 0);
          platformProfit[channel].count += 1;
        }
      });
      const platformGrid = $("#platformProfitGrid");
      if (platformGrid) platformGrid.innerHTML = platformKeys.map((key, i) => {
        const item = platformProfit[key];
        return `<article class="platform-profit-card platform-profit-${i}"><span>${platformNames[key]}</span><strong>${rupiah(item.profit)}</strong><small>Laba bersih · ${item.count} transaksi</small></article>`;
      }).join("");
      const total = buckets.reduce((n, b) => n + b.amount, 0);
      const average = buckets.length ? total / buckets.length : 0;
      const best = buckets.reduce((a, b) => b.amount > a.amount ? b : a, buckets[0]);
      if (totalEl) totalEl.textContent = rupiah(total);
      if (summaryEl) summaryEl.innerHTML = `<div><small>Total penghasilan</small><b>${rupiah(total)}</b></div><div><small>Rata-rata per ${incomeMode === "month" ? "bulan" : incomeMode === "week" ? "minggu" : "hari"}</small><b>${rupiah(average)}</b></div><div><small>${incomeMode === "month" ? "Bulan" : incomeMode === "week" ? "Minggu" : "Hari"} terbaik</small><b>${best && best.amount > 0 ? `${esc(best.label)} · ${rupiah(best.amount)}` : "Belum ada penjualan"}</b></div>`;
      chartEl.innerHTML = incomeChartMarkup(buckets);
      chartEl.dataset.periodLabel = incomeLabels[incomeMode];
    }
    $("#dashboardPage").querySelectorAll("[data-income-mode]").forEach(btn => {
      btn.addEventListener("click", () => {
        incomeMode = btn.dataset.incomeMode;
        $("#dashboardPage").querySelectorAll("[data-income-mode]").forEach(b => b.classList.toggle("active", b === btn));
        const description = $("#dashboardPage .income-panel .panel-head .muted");
        if (description) description.textContent = `${incomeLabels[incomeMode]} · penjualan bersih`;
        refreshIncomeChart();
      });
    });
    await refreshIncomeChart();
  }
  function renderStock() {
    const kategoriLabel = { bahan_baku: "Bahan baku", kemasan: "Bahan kemasan", perlengkapan_penjualan: "Perlengkapan penjualan" };
    const kategoriItems = kategori => bahan.filter(b => (b.kategori_stok || "bahan_baku") === kategori);
    const tabelKategori = (kategori, judul, deskripsi) => {
      const rows = kategoriItems(kategori);
      return `<div class="panel"><h2>${judul}</h2>${deskripsi ? `<p class="muted">${deskripsi}</p>` : ""}<div class="table-wrap"><table><thead><tr><th>Nama</th><th>Stok</th><th>Minimum</th><th>Status</th>${isOwner() ? "<th>Harga rata-rata</th><th>Nilai persediaan</th><th>Aksi</th>" : ""}</tr></thead><tbody>
      ${rows.map(b => `<tr><td><b>${esc(b.nama)}</b></td><td>${displayStock(b.jumlah, b.satuan)}</td><td>${displayStock(b.stok_minimum, b.satuan)}</td><td><span class="tag ${status(b)[1]}">${status(b)[0]}</span></td>${isOwner() ? `<td>${b.tanpa_hpp ? '<span class="tag">Tanpa HPP</span>' : rupiah(b.harga_rata_rata) + "/" + esc(unitLabel(b.satuan))}</td><td>${b.tanpa_hpp ? "-" : rupiah(b.nilai_persediaan)}</td><td><button class="text-btn" data-rename="${b.id}">Edit nama</button> <button class="text-btn" data-min="${b.id}">Atur minimum</button><label class="muted" style="display:block;margin-top:5px">Kategori<select data-category="${b.id}" style="max-width:180px"><option value="bahan_baku" ${kategori === "bahan_baku" ? "selected" : ""}>Bahan baku</option><option value="kemasan" ${kategori === "kemasan" ? "selected" : ""}>Bahan kemasan</option><option value="perlengkapan_penjualan" ${kategori === "perlengkapan_penjualan" ? "selected" : ""}>Perlengkapan penjualan</option></select></label></td>` : ""}</tr>`).join("") || `<tr><td colspan="${isOwner() ? 7 : 4}" class="muted">Belum ada ${judul.toLowerCase()}.</td></tr>`}</tbody></table></div></div>`;
    };
    $("#stokPage").innerHTML = `
      ${isOwner() ? `<div class="panel"><h2>Tambah stok</h2><form id="addMaterial" class="form-grid">
      <label>Nama bahan/barang<input name="nama" required placeholder="Contoh: Minyak goreng atau Dus Kotak"></label>
      <label>Kategori<select name="kategori_stok"><option value="bahan_baku">Bahan baku</option><option value="kemasan">Bahan kemasan</option><option value="perlengkapan_penjualan">Perlengkapan penjualan</option></select></label>
      <label>Satuan dasar<select name="satuan"><option value="gram">Gram</option><option value="mililiter">Mililiter</option><option value="butir">Butir</option><option value="pcs">Pcs</option></select></label>
      <label class="check-row"><input type="checkbox" name="tanpa_hpp"> Bahan tanpa HPP (mis. air): tidak dihitung ke biaya produksi</label>
      <button class="primary">Tambah stok</button></form></div>` : ""}
      ${tabelKategori("bahan_baku", "Bahan baku", "Bahan yang digunakan untuk produksi dan perhitungan HPP resep.")}
      ${tabelKategori("kemasan", "Bahan kemasan", "Dus, paper bowl, twin bowl, plastik, dan wadah yang digunakan untuk mengemas pesanan.")}
      ${tabelKategori("perlengkapan_penjualan", "Perlengkapan penjualan", "Mie, timun, sambal, sendok, dan perlengkapan tambahan yang terpakai saat transaksi.")}`;
    $("#addMaterial")?.addEventListener("submit", async e => {
      e.preventDefault(); const f = new FormData(e.target); const nama = String(f.get("nama")).trim();
      if (!nama) { msg("Nama bahan/barang wajib diisi.", true); return; }
      const kategori = String(f.get("kategori_stok") || "bahan_baku");
      const submitBtn = e.target.querySelector('button[type="submit"], button:not([type])');
      if (submitBtn) submitBtn.disabled = true;
      const { error } = await db.rpc("tambah_bahan_baku", {
        p_nama: nama,
        p_satuan: f.get("satuan"),
        p_stok_minimum: 0,
        p_tanpa_hpp: f.get("tanpa_hpp") === "on"
      });
      if (error) { if (submitBtn) submitBtn.disabled = false; msg(error.message, true); return; }
      const { error: categoryError } = await db.from("bahan_baku").update({ kategori_stok: kategori, is_kemasan: kategori !== "bahan_baku" }).eq("nama", nama);
      if (submitBtn) submitBtn.disabled = false;
      if (categoryError) { msg("Stok berhasil ditambahkan, tetapi kategorinya gagal disimpan: " + categoryError.message + MIGRASI_HINT, true); return; }
      await loadAll(); renderStock(); msg(`${kategoriLabel[kategori]} berhasil ditambahkan.`);
    });
    $("#stokPage").querySelectorAll("[data-category]").forEach(sel => sel.onchange = async () => {
      const id = Number(sel.dataset.category), kategori = sel.value, prior = bahan.find(b => Number(b.id) === id);
      if (!prior) return;
      sel.disabled = true;
      const { error } = await db.from("bahan_baku").update({ kategori_stok: kategori, is_kemasan: kategori !== "bahan_baku" }).eq("id", id);
      if (error) { sel.disabled = false; sel.value = prior.kategori_stok || "bahan_baku"; msg("Kategori gagal diubah: " + error.message + MIGRASI_HINT, true); return; }
      prior.kategori_stok = kategori; prior.is_kemasan = kategori !== "bahan_baku";
      renderStock(); msg(`Kategori ${prior.nama} dipindahkan ke ${kategoriLabel[kategori]}.`);
    });
    $("#stokPage").querySelectorAll("[data-rename]").forEach(btn => btn.onclick = async () => {
      const b = bahan.find(x => Number(x.id) === Number(btn.dataset.rename)); if (!b) return;
      const value = prompt(`Nama baru untuk bahan “${b.nama}”:`, b.nama); if (value === null) return;
      const nama = value.trim(); if (!nama) { msg("Nama bahan tidak boleh kosong.", true); return; }
      if (nama === b.nama) return;
      if (!confirm(`Ubah nama “${b.nama}” menjadi “${nama}”? Stok dan riwayat tetap memakai ID bahan yang sama.`)) return;
      const { error } = await db.rpc("edit_bahan_baku", { p_bahan_id: b.id, p_nama: nama, p_stok_minimum: b.stok_minimum });
      if (error) { msg(error.message, true); return; }
      await loadAll(); renderStock(); msg("Nama bahan berhasil diperbarui. Riwayat dan relasi resep tetap terhubung.");
    });
    $("#stokPage").querySelectorAll("[data-min]").forEach(btn => btn.onclick = async () => {
      const b = bahan.find(x => Number(x.id) === Number(btn.dataset.min)); if (!b) return;
      const v = prompt(`Batas minimum ${b.nama} dalam ${b.satuan}:`, b.stok_minimum); if (v === null) return;
      const n = Number(v); if (!Number.isFinite(n) || n < 0) { msg("Angka minimum tidak valid.", true); return; }
      const { error } = await db.rpc("edit_bahan_baku", { p_bahan_id: b.id, p_nama: b.nama, p_stok_minimum: n });
      if (error) { msg(error.message, true); return; } await loadAll(); renderStock(); msg("Batas minimum berhasil diperbarui.");
    });
  }
  const varianOf = rid => varian.filter(v => Number(v.resep_id) === Number(rid) && produk.find(p => Number(p.id) === Number(v.produk_id))?.aktif !== false);
  const produkOf = v => produk.find(p => Number(p.id) === Number(v.produk_id));
  function renderProduction() {
    $("#produksiPage").innerHTML = `<div class="panel narrow"><h2>Proses produksi</h2><p class="muted">Stok bahan dipotong otomatis sesuai resep dan jumlah batch. Isi hasil produksi per produk supaya stok produk jadi dan HPP-nya tercatat.</p>
      <form id="productionForm" novalidate><label>Resep<select name="resep" required>${resep.filter(r => isOwner() || !cukoRecipeIds().includes(Number(r.id))).map(r => `<option value="${r.id}">${esc(r.nama_produk)}</option>`).join("")}</select></label>
      <label>Jumlah batch<input name="batch" type="number" min="1" step="1" value="1" required></label>
      <div id="hasilBox"></div>
      <label>Catatan (opsional)<input name="catatan" placeholder="Contoh: produksi pagi"></label>
      <button class="primary">Periksa & proses produksi</button></form><div id="recipePreview" class="preview"></div></div>`;
    const form = $("#productionForm"); let totalTouched = false;
    const rid = () => Number(form.resep.value), isPempek = () => rid() === 1, isCuko = () => cukoRecipeIds().includes(rid());
    const num = n => { const v = form[n]; return v && v.value !== "" ? Number(v.value) : 0; };
    const drawHasil = () => {
      totalTouched = false;
      const vs = varianOf(rid()), box = $("#hasilBox");
      if (isCuko()) {
        const s = stokOf(vs[0]?.produk_id) || { jumlah: 0, hpp_rata_rata: 0 };
        box.innerHTML = `<p class="muted">Stok Cuko: ${fmt(s.jumlah)} ml (≈ ${fmt(Number(s.jumlah) / 1000)} botol) · HPP ${rupiah(Number(s.hpp_rata_rata) * 1000)}/botol</p>
          <label>Hasil aktual Cuko (ml)<input name="ml" type="number" min="0" step="0.001" inputmode="decimal" placeholder="Contoh: 7500"></label>`;
        return;
      }
      if (!vs.length) { box.innerHTML = `<p class="muted">Resep ini belum terhubung ke produk jadi. Produksi hanya memotong stok bahan.</p>`; return; }
      box.innerHTML = `<h3>Hasil produksi</h3>
        ${vs.map(v => { const pj = produkOf(v), n = esc(pj?.nama_produk || "Produk"), u = esc(productQtyUnit(pj));
          return `<div class="hasil-row"><b>${n}</b>
            <div class="two-col"><label>Layak jual (${u})<input name="l_${v.id}" type="number" min="0" step="1" inputmode="numeric" placeholder="0"></label>
            <label>Gagal (${u})<input name="g_${v.id}" type="number" min="0" step="1" inputmode="numeric" placeholder="0"></label></div>
            ${isPempek() ? `<label>Berat adonan per ${u} (g)<input name="b_${v.id}" type="number" min="0" step="any" inputmode="decimal" value="${v.berat_adonan_standar ?? ""}"></label>` : ""}
            <label>Alasan gagal (wajib bila ada yang gagal)<input name="a_${v.id}" maxlength="200" placeholder="Contoh: pecah saat direbus"></label></div>`; }).join("")}
        ${isPempek() ? `<label>Total berat adonan aktual (g)<input name="total" type="number" min="0" step="any" inputmode="decimal"></label><p class="muted" id="totalHint"></p>` : ""}`;
      if (isPempek()) form.total.addEventListener("input", () => { totalTouched = true; });
    };
    // Kumpulkan & validasi hasil sesuai kontrak proses_produksi_multi_varian
    const collect = () => {
      const vs = varianOf(rid()); if (!vs.length) return { rows: [], total: null, error: null };
      const rows = []; let sum = 0;
      for (const v of vs) {
        const pj = produkOf(v), lInput = num("l_" + v.id), gInput = num("g_" + v.id), nm = pj?.nama_produk || "Produk";
        if (!Number.isInteger(lInput) || !Number.isInteger(gInput) || lInput < 0 || gInput < 0) return { error: `${nm}: jumlah harus bilangan bulat 0 atau lebih.` };
        if (lInput + gInput === 0) continue;
        // Bumbu Tekwan diinput dalam gram, tetapi nilai yang dikirim ke database tetap kg.
        const l = productQtyToStorage(pj, lInput), g = productQtyToStorage(pj, gInput);
        const alasan = (form["a_" + v.id].value || "").trim();
        if (gInput > 0 && !alasan) return { error: `${nm}: alasan gagal wajib diisi.` };
        const row = { produk_id: Number(v.produk_id), jumlah_layak_jual: l, jumlah_gagal: g };
        if (g > 0) row.alasan_gagal = alasan;
        if (isPempek()) { const bw = num("b_" + v.id); if (!(bw > 0)) return { error: `${nm}: berat adonan per produk wajib diisi.` }; row.berat_adonan_aktual = bw; sum += (l + g) * bw; }
        rows.push({ ...row, _v: v });
      }
      if (!rows.length) return { error: "Isi hasil produksi minimal satu produk (layak jual atau gagal)." };
      let total = null;
      if (isPempek()) {
        total = num("total");
        if (!(total > 0)) return { error: "Isi total berat adonan aktual.", sum };
        if (Math.abs(total - sum) > 0.01) return { error: `Total berat adonan (${fmt(total)} g) harus sama dengan jumlah semua produk × berat per produk (${fmt(sum)} g).`, sum };
      }
      return { rows, total, sum, error: null };
    };
    const preview = () => {
      const r = resep.find(x => Number(x.id) === rid()), batch = Number(form.batch.value || 1);
      if (!r) { $("#recipePreview").innerHTML = "<p class='muted'>Belum ada resep.</p>"; return; }
      if (isPempek() && !totalTouched && form.total) { let sum = 0; varianOf(1).forEach(v => { sum += (num("l_" + v.id) + num("g_" + v.id)) * num("b_" + v.id); }); form.total.value = sum > 0 ? Math.round(sum * 100) / 100 : ""; $("#totalHint").textContent = sum > 0 ? "Otomatis dari jumlah × berat per produk. Ubah bila hasil timbangan berbeda, tapi harus sama persis agar bisa disimpan." : ""; }
      const need = new Map();
      recipeComposition(r).forEach(d => { const k = Number(d.bahan_id); need.set(k, { nama: d.nama_bahan, satuan: d.satuan, jml: (need.get(k)?.jml || 0) + Number(d.jumlah) * batch }); });
      const rowsIsi = [];
      varianOf(rid()).forEach(v => { const q = num("l_" + v.id) + num("g_" + v.id); if (!q) return;
        varianBahan.filter(x => Number(x.produk_varian_resep_id) === Number(v.id)).forEach(x => { const k = Number(x.bahan_id), cur = need.get(k); const add = Number(x.jumlah_per_produk) * q;
          rowsIsi.push(`${esc(produkOf(v)?.nama_produk)}: ${fmt(add)} ${unitLabel(x.satuan)} ${esc(bahan.find(z => Number(z.id) === k)?.nama || "")}`);
          need.set(k, { nama: cur?.nama || bahan.find(z => Number(z.id) === k)?.nama, satuan: x.satuan, jml: (cur?.jml || 0) + add }); }); });
      const lines = [...need.entries()].map(([k, d]) => { const b = bahan.find(x => Number(x.id) === k), kurang = b && d.satuan === b.satuan && Number(b.jumlah) < d.jml;
        return `<div class="list-row"><span>${esc(d.nama || b?.nama || "Bahan")}</span><b class="${kurang ? "red-text" : ""}">${fmt(d.jml)} ${unitLabel(d.satuan)}${kurang ? " · stok kurang" : ""}</b></div>`; }).join("");
      let hppCuko = "";
      if (isCuko() && num("ml") > 0) {
        const biaya = [...need.entries()].reduce((n, [k, d]) => { const b = bahan.find(x => Number(x.id) === k); return n + (b && !b.tanpa_hpp ? d.jml * Number(b.harga_rata_rata) : 0); }, 0);
        hppCuko = `<div class="list-row"><span>Estimasi HPP Cuko</span><b>${rupiah(biaya / num("ml"))}/ml · ${rupiah(biaya / num("ml") * 1000)}/botol</b></div>`;
      }
      $("#recipePreview").innerHTML = `<h3>Perkiraan kebutuhan bahan: ${batch} batch ${esc(r.nama_produk)}</h3>${lines || "<p class='muted'>Komposisi belum tersedia.</p>"}${rowsIsi.length ? `<p class="muted">Bahan isian dihitung ke perkiraan di atas. Angka final dihitung oleh database.</p>` : ""}${hppCuko}`;
    };
    form.resep.addEventListener("change", () => { drawHasil(); preview(); });
    form.addEventListener("input", preview); drawHasil(); preview();
    form.addEventListener("submit", async e => {
      e.preventDefault(); const batch = Number(form.batch.value), r = resep.find(x => Number(x.id) === rid());
      if (!Number.isInteger(batch) || batch < 1) { msg("Jumlah batch harus bilangan bulat positif.", true); return; }
      if (!r) { msg("Resep tidak ditemukan.", true); return; }
      if (isCuko()) {
        const ml = num("ml"), vr = varianOf(rid())[0];
        if (!vr) { msg("Produk Cuko tidak aktif.", true); return; }
        if (!(ml > 0) || !dec(ml, 3)) { msg("Hasil aktual (ml) harus lebih dari nol, maksimal 3 desimal.", true); return; }
        if (!confirm(`Proses ${r.nama_produk}, ${batch} batch dengan hasil ${fmt(ml)} ml? Stok bahan akan berkurang.`)) return;
        const tombol = form.querySelector("button.primary"); tombol.disabled = true;
        const res = await db.rpc("proses_produksi_cuko", { p_resep_id: rid(), p_jumlah_batch: batch, p_output_ml: ml, p_catatan: form.catatan.value.trim() || null });
        tombol.disabled = false;
        if (res.error) { msg("Produksi Cuko gagal: " + res.error.message, true); return; }
        await loadAll(); renderProduction(); msg(`Produksi Cuko #${res.data} tercatat: ${fmt(ml)} ml masuk stok.`);
        return;
      }
      const hasil = collect(); if (hasil.error) { msg(hasil.error, true); return; }
      const catatan = form.catatan.value.trim() || null; let call, ringkas;
      if (hasil.rows.length) {
        const data = { varian: hasil.rows.map(({ _v, ...x }) => x) }; if (isPempek()) data.berat_total_adonan_aktual = hasil.total;
        call = () => db.rpc("proses_produksi_multi_varian", { p_resep_id: rid(), p_jumlah_batch: batch, p_data_hasil: data, p_catatan: catatan });
        ringkas = hasil.rows.map(x => { const p = produkOf(x._v); return `${p?.nama_produk}: ${fmt(productQtyValue(p, x.jumlah_layak_jual))} ${productQtyUnit(p)} layak, ${fmt(productQtyValue(p, x.jumlah_gagal))} ${productQtyUnit(p)} gagal`; }).join("\n");
      } else { call = () => db.rpc("proses_produksi", { p_resep_id: rid(), p_jumlah_batch: batch, p_catatan: catatan }); ringkas = "(tanpa hasil produk)"; }
      if (!confirm(`Proses ${r.nama_produk}, ${batch} batch?\n${ringkas}\nStok bahan akan langsung berkurang.`)) return;
      const btn = form.querySelector("button.primary"); btn.disabled = true;
      const { data, error } = await call(); btn.disabled = false;
      if (error) { msg(error.message, true); return; }
      await loadAll(); renderProduction(); msg(`Produksi berhasil dicatat. Nomor produksi: ${data}`);
    });
  }
  async function renderProdukJadi() {
    $("#produkjadiPage").innerHTML = `<div class="panel"><p class="muted">Memuat produk jadi...</p></div>`;
    const [sj, g, waste] = await Promise.all([
      db.from("stok_produk_jadi").select("*"),
      db.from("produk_gagal").select("*").order("dibuat_pada", { ascending: false }).limit(100),
      db.from("transaksi_produk_jadi").select("id,produk_id,jenis,jumlah,hpp_snapshot,nilai_snapshot,keterangan,dibuat_pada,dibuat_oleh").in("jenis", Object.keys(PENGURANGAN_LABEL)).order("dibuat_pada", { ascending: false }).limit(100)
    ]);
    if (sj.error || g.error || waste.error) { msg((sj.error || g.error || waste.error).message, true); return; }
    stokJadi = sj.data || []; const gagal = g.data || [], wasteRows = waste.data || [], own = isOwner();
    // Ambil status terbaru setiap kali halaman Produk Jadi dimuat, termasuk setelah stok berubah.
    refreshStockAlerts();
    const produkPcs = produk.filter(p => p.satuan_jual === "pcs");
    const produkCuko = produk.filter(p => p.satuan_jual === "ml");
    const stokPcs = produkPcs.reduce((n, p) => n + Number(stokJadi.find(x => Number(x.produk_id) === Number(p.id))?.jumlah || 0), 0);
    const stokCuko = produkCuko.reduce((n, p) => n + Number(stokJadi.find(x => Number(x.produk_id) === Number(p.id))?.jumlah || 0), 0);
    const nilaiProdukPcs = produkPcs.reduce((n, p) => n + Number(stokJadi.find(x => Number(x.produk_id) === Number(p.id))?.nilai_persediaan || 0), 0);
    const nilaiCuko = produkCuko.reduce((n, p) => n + Number(stokJadi.find(x => Number(x.produk_id) === Number(p.id))?.nilai_persediaan || 0), 0);
    const hppCukoGabungan = stokCuko > 0 ? nilaiCuko / stokCuko : 0;
    const totalKerugian = gagal.reduce((n, x) => n + Number(x.total_kerugian || 0), 0);
    $("#produkjadiPage").innerHTML = `<div class="stats">
        <article class="stat"><span>Jenis produk aktif</span><strong>${produk.filter(p => p.aktif !== false && p.satuan_jual !== "ml").length}</strong><small>Produk jadi</small></article>
        <article class="stat"><span>Total stok produk jadi</span><strong>${fmt(stokPcs)}</strong><small>PCS · Cuko tidak digabung</small></article>
        ${own ? `<article class="stat"><span>Nilai persediaan produk jadi</span><strong>${rupiah(nilaiProdukPcs)}</strong><small>Tidak termasuk Cuko</small></article><article class="stat"><span>Kerugian produk gagal</span><strong class="red-text">${rupiah(totalKerugian)}</strong><small>100 catatan terakhir</small></article>` : ""}
        <article class="stat"><span>Total stok produk cuko</span><strong>${fmt(stokCuko)} ml</strong><small>Cuko tidak digabung</small></article></div>
      <div class="panel"><h2>Stok produk jadi</h2><div class="table-wrap"><table><thead><tr><th>Produk</th><th>Stok</th><th>Minimum</th><th>Status</th><th>Resep</th><th>Berat standar</th><th>Bahan isian</th>${own ? "<th>HPP/unit</th><th>Nilai persediaan</th>" : ""}</tr></thead><tbody>
      ${produk.filter(p => p.satuan_jual !== "ml").map(p => { const st = stokJadi.find(x => Number(x.produk_id) === Number(p.id)), v = varian.find(x => Number(x.produk_id) === Number(p.id)), rs = v && resep.find(x => Number(x.id) === Number(v.resep_id));
        const isi = v ? varianBahan.filter(x => Number(x.produk_varian_resep_id) === Number(v.id)).map(x => `${fmt(x.jumlah_per_produk)} ${unitLabel(x.satuan)} ${esc(bahan.find(b => Number(b.id) === Number(x.bahan_id))?.nama || "")}`).join(", ") : "";
        return `<tr data-produk-id="${p.id}"><td><b>${esc(p.nama_produk)}</b>${p.aktif === false ? ' <span class="tag amber">Nonaktif</span>' : ""}</td><td>${productQtyText(p, st?.jumlah)}</td><td>${productQtyText(p, p.stok_minimum || 0)}</td><td><span class="tag ${status({ jumlah: st?.jumlah || 0, stok_minimum: p.stok_minimum || 0 })[1]}">${status({ jumlah: st?.jumlah || 0, stok_minimum: p.stok_minimum || 0 })[0]}</span></td><td>${esc(rs?.nama_produk || "-")}</td><td>${v?.berat_adonan_standar ? fmt(v.berat_adonan_standar) + " " + esc(v.satuan_berat) : "-"}</td><td>${isi || "-"}</td>${own ? `<td>${rupiah(productHppPerUnit(p, st?.hpp_rata_rata))}${isBumbuTekwanGram(p) ? " / gram" : ""}</td><td>${rupiah(st?.nilai_persediaan)}</td>` : ""}</tr>`; }).join("")}
      ${produkCuko.map(p => { const st = stokJadi.find(x => Number(x.produk_id) === Number(p.id)); return `<tr class="cuko-stock-row" data-produk-id="${p.id}"><td><b>${esc(p.nama_produk)}</b> <span class="tag">Cuko</span></td><td>${fmt(st?.jumlah)} ml</td><td>${fmt(p.stok_minimum || 0)} ml</td><td><span class="tag ${status({ jumlah: st?.jumlah || 0, stok_minimum: p.stok_minimum || 0 })[1]}">${status({ jumlah: st?.jumlah || 0, stok_minimum: p.stok_minimum || 0 })[0]}</span></td><td>-</td><td>-</td><td>-</td>${own ? `<td>${rupiah(st?.hpp_rata_rata)} / ml</td><td>${rupiah(st?.nilai_persediaan)}</td>` : ""}</tr>`; }).join("")}
      ${produkCuko.length ? `<tr class="total-row cuko-total-row"><td><b>Total stok Cuko</b></td><td><b>${fmt(stokCuko)} ml</b></td><td colspan="5">Cuko tidak digabung ke total PCS</td>${own ? `<td><b>${rupiah(hppCukoGabungan)} / ml</b></td><td><b>${rupiah(nilaiCuko)}</b></td>` : ""}</tr>` : ""}
      ${!produk.some(p => p.satuan_jual !== "ml") && !produkCuko.length ? `<tr><td colspan="${own ? 9 : 7}">Belum ada produk jadi.</td></tr>` : ""}
      </tbody></table></div><p class="muted">Stok bertambah melalui Produksi dan berkurang melalui Penjualan atau Pengurangan Stok Produk Jadi. Riwayat penjualan menyimpan snapshot harga serta HPP saat transaksi. Cuko ditampilkan dalam ml dan tidak digabung ke total stok produk jadi dalam PCS.</p></div>
      ${own ? `<div class="panel"><h2>Catat pengurangan stok produk jadi</h2><p class="muted">Gunakan untuk produk yang sudah masuk stok, lalu kedaluwarsa, dikonsumsi sendiri, rusak, atau dibuang. Gagal produksi tetap dicatat pada proses produksi agar tidak dihitung dua kali.</p>
        <form id="wasteProductForm" class="form-grid">
          <label>Produk<select name="produk" required>${produk.map(p => { const st = stokJadi.find(x => Number(x.produk_id) === Number(p.id)); return `<option value="${p.id}">${esc(p.nama_produk)}${p.aktif === false ? " (Nonaktif)" : ""} — stok ${productQtyText(p, st?.jumlah || 0)}</option>`; }).join("")}</select></label>
          <label>Jumlah keluar<input name="jumlah" type="number" min="0.001" step="0.001" required placeholder="Masukkan jumlah"></label>
          <label>Alasan<select name="alasan" required>${Object.entries(PENGURANGAN_PRODUK).map(([key, v]) => `<option value="${key}">${v.label}</option>`).join("")}</select></label>
          <label>Keterangan tambahan<input name="ket" maxlength="250" placeholder="Contoh: tanggal produksi / catatan (opsional)"></label>
          <div><small id="wasteProductStock" class="muted">Stok tersedia akan ditampilkan di sini.</small></div>
          <div class="editor-actions"><button class="primary" type="submit">Simpan pengurangan stok</button></div>
        </form></div>
        <div class="panel"><h2>Riwayat pengurangan stok produk jadi</h2><div class="table-wrap"><table><thead><tr><th>Waktu</th><th>Produk</th><th>Alasan</th><th>Jumlah</th><th>Nilai HPP</th><th>Keterangan</th></tr></thead><tbody>
          ${wasteRows.map(x => { const p = prodById(x.produk_id); return `<tr><td>${fmtTgl(x.dibuat_pada)}</td><td>${esc(p?.nama_produk || `Produk #${x.produk_id}`)}</td><td>${esc(PENGURANGAN_LABEL[x.jenis] || x.jenis)}</td><td>${p ? productQtyText(p, x.jumlah) : `${fmt(x.jumlah)}`}</td><td class="red-text">${rupiah(x.nilai_snapshot)}</td><td>${esc(x.keterangan || "-")}</td></tr>`; }).join("") || `<tr><td colspan="6">Belum ada pengurangan stok.</td></tr>`}
        </tbody></table></div><p class="muted">Menampilkan 100 catatan terakhir. Nilai HPP dicatat sebagai nilai produk yang keluar dari persediaan, bukan pengeluaran kas baru.</p></div>` : ""}
      <div class="panel"><h2>Produk gagal saat produksi</h2><div class="table-wrap"><table><thead><tr><th>Waktu</th><th>Produk</th><th>Jumlah</th><th>Alasan</th><th>Produksi</th>${own ? "<th>Kerugian</th>" : ""}</tr></thead><tbody>
      ${gagal.map(x => `<tr><td>${new Date(x.dibuat_pada).toLocaleString("id-ID")}</td><td>${esc(x.nama_produk_snapshot)}</td><td>${fmt(x.jumlah_gagal)} ${esc(x.satuan_snapshot)}</td><td>${esc(x.alasan_gagal)}</td><td>#${x.produksi_id}</td>${own ? `<td class="red-text">${rupiah(x.total_kerugian)}</td>` : ""}</tr>`).join("") || `<tr><td colspan="6">Belum ada produk gagal.</td></tr>`}
      </tbody></table></div></div>`;
    if (own) {
      const form = $("#wasteProductForm");
      const productField = form.elements.produk, qtyField = form.elements.jumlah, stockHint = $("#wasteProductStock");
      const selectedProduct = () => produk.find(p => Number(p.id) === Number(productField.value));
      const refreshWasteStock = () => {
        const p = selectedProduct(), st = p && stokJadi.find(x => Number(x.produk_id) === Number(p.id));
        const available = Number(st?.jumlah || 0);
        qtyField.max = String(productQtyValue(p || {}, available));
        qtyField.step = ["pcs", "porsi", "butir"].includes(p?.satuan_jual) ? "1" : "0.001";
        qtyField.min = qtyField.step === "1" ? "1" : "0.001";
        stockHint.textContent = p ? `Stok tersedia: ${productQtyText(p, available)} · HPP ${rupiah(productHppPerUnit(p, st?.hpp_rata_rata))}/${productQtyUnit(p)}` : "Produk tidak ditemukan.";
      };
      productField.addEventListener("change", () => { qtyField.value = ""; refreshWasteStock(); });
      refreshWasteStock();
      form.addEventListener("submit", async e => {
        e.preventDefault();
        const p = selectedProduct(), st = p && stokJadi.find(x => Number(x.produk_id) === Number(p.id));
        if (!p || !st) { msg("Stok produk tidak ditemukan.", true); return; }
        const entered = Number(qtyField.value), qty = productQtyToStorage(p, entered), available = Number(st.jumlah || 0);
        if (!Number.isFinite(qty) || qty <= 0 || qty > available + 1e-9) { msg(`Jumlah tidak valid. Stok ${p.nama_produk} tersedia ${productQtyText(p, available)}.`, true); return; }
        if (["pcs", "porsi", "butir"].includes(p.satuan_jual) && !Number.isInteger(qty)) { msg("Jumlah produk harus bilangan bulat.", true); return; }
        const reason = PENGURANGAN_PRODUK[form.elements.alasan.value];
        if (!reason) { msg("Pilih alasan pengurangan stok.", true); return; }
        const estimatedLoss = qty === available ? Number(st.nilai_persediaan || 0) : Math.round(qty * Number(st.hpp_rata_rata || 0) * 100) / 100;
        const note = form.elements.ket.value.trim() || null;
        if (!confirm(`Kurangi stok ${p.nama_produk} sebanyak ${productQtyText(p, qty)} karena ${reason.label}?

Estimasi nilai HPP: ${rupiah(estimatedLoss)}
Stok akan berkurang dan transaksi tercatat di riwayat.`)) return;
        const button = form.querySelector("button[type=submit]"); button.disabled = true;
        const { data, error } = await db.rpc("catat_pengurangan_produk_jadi", { p_produk_id: p.id, p_jumlah: qty, p_alasan: form.elements.alasan.value, p_keterangan: note });
        button.disabled = false;
        if (error) { msg("Pengurangan stok gagal disimpan: " + error.message, true); return; }
        await loadAll(); await renderProdukJadi(); msg(`Pengurangan stok berhasil dicatat. Nomor transaksi: ${data}`);
      });
    }
  }
  function renderRecipes() {
    const recipeCards = resep.map(r => {
      const composition = recipeComposition(r), version = latestVersion(r.id);
      const rows = composition.map(d => `<div class="list-row"><span>${esc(d.nama_bahan || bahan.find(x => Number(x.id) === Number(d.bahan_id))?.nama || "Bahan tidak ditemukan")}</span><b>${fmt(d.jumlah)} ${unitLabel(d.satuan)}</b></div>`).join("");
      return `<details class="recipe"><summary>${esc(r.nama_produk)} <small>${composition.length} bahan · v${version?.nomor_versi || 1}</small></summary><div class="recipe-actions">${isOwner() ? `<button class="text-btn" data-edit-recipe="${r.id}">Edit resep</button><button class="text-btn" data-delete-recipe="${r.id}">Hapus resep</button>` : ""}</div>${rows || `<p class="muted">Komposisi belum tersedia.</p>`}</details>`;
    }).join("");
    $("#resepPage").innerHTML = `${isOwner() ? `<div class="panel panel-head"><div><h2>Pengelolaan resep</h2><p class="muted">Setiap penyimpanan membuat versi baru. Riwayat produksi lama tidak ikut berubah.</p></div><button id="newRecipeBtn" class="primary">+ Tambah resep</button></div>` : ""}
      <div class="panel"><h2>Daftar resep</h2>${recipeCards || `<p class="muted">Belum ada resep.</p>`}</div>
      ${isOwner() ? `<div id="recipeEditor" class="panel hidden"></div>` : ""}`;
    if (isOwner()) {
      $("#newRecipeBtn").onclick = () => openRecipeEditor(null);
      $("#resepPage").querySelectorAll("[data-edit-recipe]").forEach(btn => btn.onclick = () => openRecipeEditor(Number(btn.dataset.editRecipe)));
      $("#resepPage").querySelectorAll("[data-delete-recipe]").forEach(btn => btn.onclick = () => deleteRecipe(Number(btn.dataset.deleteRecipe)));
    }
  }
  async function deleteRecipe(recipeId) {
    if (!isOwner()) { msg("Hanya pemilik yang dapat menghapus resep.", true); return; }
    const r = resep.find(x => Number(x.id) === Number(recipeId));
    if (!r) { msg("Resep tidak ditemukan. Muat ulang halaman lalu coba lagi.", true); return; }
    if (!confirm(`Hapus resep “${r.nama_produk}”?\n\nResep yang sudah dipakai dalam produksi atau masih terhubung ke produk/varian akan ditolak penghapusannya. Riwayat produksi dan transaksi tidak akan dihapus.`)) return;
    const { data, error } = await db.rpc("hapus_resep_aman", { p_resep_id: recipeId });
    if (error) { msg(error.message || "Resep gagal dihapus.", true); return; }
    await loadAll(); renderRecipes();
    msg(typeof data === "string" && data ? data : `Resep “${r.nama_produk}” berhasil dihapus.`);
  }
  function openRecipeEditor(recipeId) {
    const r = recipeId == null ? null : resep.find(x => Number(x.id) === Number(recipeId));
    const composition = r ? recipeComposition(r) : [];
    const editor = $("#recipeEditor"); if (!editor) return;
    editor.classList.remove("hidden"); editor.innerHTML = `<div class="panel-head"><h2>${r ? "Edit resep" : "Tambah resep baru"}</h2><button type="button" class="small-btn" id="closeRecipeEditor">Tutup</button></div>
      <form id="recipeEditorForm"><label>Nama produk<input name="nama" required maxlength="120" value="${esc(r?.nama_produk || "")}" placeholder="Contoh: Pempek Lenjer"></label>
      <div class="panel-head ingredient-head"><h3>Komposisi per 1 batch</h3><button type="button" id="addIngredientRow" class="small-btn">+ Tambah bahan</button></div>
      <div id="ingredientRows"></div><label>Catatan versi (opsional)<input name="catatan" maxlength="250" placeholder="Contoh: penyesuaian takaran"></label>
      <div class="editor-actions"><button type="submit" class="primary">Simpan versi resep</button><span class="muted">Perubahan berlaku untuk produksi berikutnya.</span></div></form>`;
    const rows = $("#ingredientRows");
    const addRow = (item = {}) => {
      const row = document.createElement("div"); row.className = "ingredient-row";
      const options = bahan.map(b => `<option value="${b.id}" ${Number(b.id) === Number(item.bahan_id) ? "selected" : ""}>${esc(b.nama)}</option>`).join("");
      row.innerHTML = `<label>Bahan<select class="ingredient-id" required>${options}</select></label><label>Jumlah<input class="ingredient-qty" type="number" min="0.01" step="0.01" required value="${item.jumlah == null ? "" : esc(item.jumlah)}"></label><label>Satuan<select class="ingredient-unit" required>${["gram", "kilogram", "mililiter", "liter", "butir", "pcs"].map(u => `<option value="${u}" ${u === (item.satuan || "gram") ? "selected" : ""}>${unitName(u)}</option>`).join("")}</select></label><button type="button" class="remove-row" title="Hapus bahan" aria-label="Hapus bahan">×</button>`;
      row.querySelector(".remove-row").onclick = () => row.remove();
      row.querySelector(".ingredient-id").addEventListener("change", ev => { const bb = bahan.find(z => Number(z.id) === Number(ev.target.value)); if (bb) row.querySelector(".ingredient-unit").value = bb.satuan; });
      if (item.bahan_id == null) { const bb = bahan.find(z => Number(z.id) === Number(row.querySelector(".ingredient-id").value)); if (bb) row.querySelector(".ingredient-unit").value = bb.satuan; }
      rows.appendChild(row);
    };
    composition.forEach(addRow); if (!composition.length) addRow();
    $("#closeRecipeEditor").onclick = () => editor.classList.add("hidden");
    $("#addIngredientRow").onclick = () => addRow();
    $("#recipeEditorForm").onsubmit = async e => {
      e.preventDefault(); const form = e.currentTarget;
      const nama = form.nama.value.trim();
      // kg -> gram dan liter -> ml dikonversi di sini; database hanya menerima satuan dasar
      const komposisi = [...rows.querySelectorAll(".ingredient-row")].map(row => {
        const u = row.querySelector(".ingredient-unit").value, q = Number(row.querySelector(".ingredient-qty").value);
        const big = u === "kilogram" || u === "liter";
        return {
          bahan_id: Number(row.querySelector(".ingredient-id").value),
          jumlah: big ? Math.round(q * 1000 * 1e6) / 1e6 : q,
          satuan: u === "kilogram" ? "gram" : u === "liter" ? "mililiter" : u
        };
      });
      const mismatch = komposisi.find(x => { const bb = bahan.find(z => Number(z.id) === x.bahan_id); return bb && bb.satuan !== x.satuan; });
      if (mismatch) { msg(`Satuan untuk ${bahan.find(z => Number(z.id) === mismatch.bahan_id).nama} tidak cocok dengan satuan dasarnya (${bahan.find(z => Number(z.id) === mismatch.bahan_id).satuan}).`, true); return; }
      if (!nama) { msg("Nama produk wajib diisi.", true); return; }
      if (!komposisi.length || komposisi.some(x => !Number.isInteger(x.bahan_id) || !Number.isFinite(x.jumlah) || x.jumlah <= 0)) { msg("Setiap bahan harus dipilih dan takarannya harus lebih dari nol.", true); return; }
      if (new Set(komposisi.map(x => x.bahan_id)).size !== komposisi.length) { msg("Ada bahan yang dipilih lebih dari sekali. Gabungkan takarannya menjadi satu baris.", true); return; }
      const confirmText = r ? `Simpan perubahan resep ${r.nama_produk} sebagai versi baru?` : `Buat resep ${nama} dengan ${komposisi.length} bahan?`;
      if (!confirm(confirmText)) return;
      const { data, error } = await db.rpc("simpan_resep_versi", {
        p_resep_id: r ? r.id : null,
        p_nama_produk: nama,
        p_komposisi: komposisi,
        p_catatan: form.catatan.value.trim() || null
      });
      if (error) { msg(error.message, true); return; }
      await loadAll(); renderRecipes(); msg(`Resep berhasil disimpan. ID resep: ${data}. Versi baru sudah tercatat.`);
    };
    editor.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function renderTransactions() {
    $("#transaksiPage").innerHTML = `<div class="panel narrow"><h2>Catat stok keluar</h2><p class="muted">Untuk pemakaian atau pengurangan di luar produksi (rusak, terbuang, dll). Stok masuk tidak bisa dicatat di sini: gunakan menu <b>Pembelian HPP</b> (pemilik) agar nilai persediaan dan HPP ikut terhitung.</p><form id="transactionForm">
      <label>Bahan<select name="bahan" required>${bahan.map(b => `<option value="${b.id}">${esc(b.nama)} — stok ${displayStock(b.jumlah, b.satuan)}</option>`).join("")}</select></label>
      <label>Jenis transaksi<select name="jenis"><option value="keluar">Stok keluar</option></select></label>
      <label>Jumlah<input name="jumlah" type="number" min="0.01" step="0.01" required></label>
      <label>Satuan input<select name="unit"><option value="dasar">Satuan dasar</option><option value="kilogram">Kilogram (kg)</option><option value="gram">Gram (g)</option><option value="liter">Liter (L)</option><option value="mililiter">Mililiter (ml)</option><option value="butir">Butir</option><option value="pcs">Pcs</option></select></label>
      <label>Keterangan<input name="ket" placeholder="Contoh: bahan rusak / terbuang"></label><button class="primary">Simpan transaksi</button></form></div>`;
    const form = $("#transactionForm");
    form.addEventListener("submit", async e => {
      e.preventDefault(); const f = new FormData(form), b = bahan.find(x => Number(x.id) === Number(f.get("bahan"))); if (!b) return;
      let unit = f.get("unit"); if (unit === "dasar") unit = b.satuan;
      const compatible = (b.satuan === "gram" && ["gram", "kilogram"].includes(unit)) || (b.satuan === "mililiter" && ["mililiter", "liter"].includes(unit)) || (b.satuan === unit);
      if (!compatible) { msg(`Satuan tidak cocok untuk ${b.nama}.`, true); return; }
      const qty = toBase(f.get("jumlah"), unit); if (!Number.isFinite(qty)) { msg("Jumlah tidak valid.", true); return; }
      if (Math.abs(qty * 100 - Math.round(qty * 100)) > 1e-6) { msg("Jumlah maksimal 2 angka di belakang koma.", true); return; }
      if (!confirm(`Catat stok keluar ${displayStock(qty, b.satuan)} untuk ${b.nama}?`)) return;
      const { data, error } = await db.rpc("catat_transaksi_stok", { p_bahan_id: b.id, p_jenis: f.get("jenis"), p_jumlah: qty, p_keterangan: f.get("ket").trim() || null });
      if (error) { msg(error.message, true); return; } await loadAll(); renderTransactions(); msg(`Transaksi berhasil disimpan. Nomor transaksi: ${data}`);
    });
  }

  // ===== PEMBELIAN HPP (V3.02) =====
  // Seluruh perhitungan stok/HPP dilakukan database lewat RPC catat_pembelian & batalkan_pembelian.
  // Angka konversi di layar hanya pratinjau.
  const rupiah = (n) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(Number(n || 0));
  // Input nominal Rupiah dibaca apa adanya (500 = Rp500). Titik = ribuan, koma = desimal.
  const moneyValue = value => {
    if (typeof value === "number") return Number.isFinite(value) ? value : 0;
    const raw = String(value ?? "").replace(/[^0-9.,]/g, "");
    const n = /^\d+\.\d{1,2}$/.test(raw) ? Number(raw) : Number(raw.replace(/\./g, "").replace(",", "."));
    return Number.isFinite(n) ? n : 0;
  };
  const moneyText = value => new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 }).format(moneyValue(value));
  // Semua kolom nominal Rupiah diformat langsung saat diketik, termasuk form yang dibuat dinamis.
  const bindMoneyInput = input => {
    if (!input || input.dataset.moneyBound) return;
    input.dataset.moneyBound = "1"; input.type = "text"; input.inputMode = "decimal"; input.autocomplete = input.autocomplete || "off";
    const formatWhileTyping = () => {
      const before = input.value;
      const caret = input.selectionStart == null ? before.length : input.selectionStart;
      const digitsBeforeCaret = before.slice(0, caret).replace(/[^\d,]/g, "").length;
      const [whole, ...rest] = before.replace(/[^\d,]/g, "").split(",");
      let formatted = whole ? Number(whole).toLocaleString("id-ID", { maximumFractionDigits: 0 }) : "";
      if (rest.length) formatted = (formatted || "0") + "," + rest.join("").slice(0, 2);
      input.value = formatted;
      let pos = 0, seen = 0;
      while (pos < formatted.length && seen < digitsBeforeCaret) { if (/[\d,]/.test(formatted[pos])) seen++; pos++; }
      try { input.setSelectionRange(pos, pos); } catch (_) {}
    };
    if (/^\d+\.\d{1,2}$/.test(input.value)) input.value = input.value.replace(".", ",");
    input.addEventListener("input", formatWhileTyping);
    input.addEventListener("blur", () => { if (input.value.trim()) formatWhileTyping(); });
    if (input.value.trim()) formatWhileTyping();
  };
  const scanRupiahInputs = root => {
    const scope = root && root.querySelectorAll ? root : document;
    scope.querySelectorAll('input:not([data-money-bound])').forEach(input => {
      const label = input.closest("label");
      const labelText = (label?.innerText || label?.textContent || "").replace(/\s+/g, " ");
      const moneyName = /^(harga|harga_beli|harga_satuan|harga_standar|pk_harga|diskon|saldo_awal|nominal|jumlah_nominal|total_harga|biaya|jumlah_biaya|jumlah_penarikan|jumlah_pengeluaran)$/i.test(input.name || "");
      if (/\bRp\b|\(Rp\)/i.test(labelText) || moneyName) bindMoneyInput(input);
    });
  };
  scanRupiahInputs(document);
  const moneyInputObserver = new MutationObserver(records => records.forEach(record => record.addedNodes.forEach(node => {
    if (node.nodeType === 1) scanRupiahInputs(node);
  })));
  if (document.body) moneyInputObserver.observe(document.body, { childList: true, subtree: true });
  const pick = (row, keys) => { for (const k of keys) if (row && row[k] !== undefined && row[k] !== null) return row[k]; return null; };
  const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  // Ejaan satuan beli yang diizinkan database (CHECK hpp_pembelian_satuan_beli_check): kg, gram, liter, mililiter, butir, pcs
  const DB_UNIT = { gram: "gram", kilogram: "kg", mililiter: "mililiter", liter: "liter", butir: "butir", pcs: "pcs" };
  const unitsFor = (base) => base === "gram" ? ["gram", "kilogram"] : base === "mililiter" ? ["mililiter", "liter"] : [base];
  const unitName = (u) => ({ gram: "gram (g)", kilogram: "kilogram (kg)", mililiter: "mililiter (ml)", liter: "liter (L)", butir: "butir", pcs: "pcs" }[u] || u);
  const unitShort = (u) => ({ gram: "g", kilogram: "kg", mililiter: "ml", liter: "L" }[u] || u);
  function normPurchase(r) {
    const jumlah = Number(pick(r, ["jumlah_beli", "jumlah_pembelian", "jumlah"]) ?? 0);
    const harga = Number(pick(r, ["harga_beli_satuan", "harga_satuan", "harga_beli"]) ?? 0);
    const totalRaw = pick(r, ["total_pembelian", "total_harga", "total_nilai", "total"]);
    const st = pick(r, ["status", "status_pembelian"]);
    const batal = typeof st === "string" ? /batal/i.test(st)
      : (r.dibatalkan === true || r.dibatalkan_pada != null || r.batal === true || r.aktif === false);
    return {
      id: r.id, bahan_id: r.bahan_id,
      tanggal: pick(r, ["tanggal_pembelian", "tanggal", "dibuat_pada"]),
      jumlah, satuan: pick(r, ["satuan_beli", "satuan_pembelian", "satuan"]) || "",
      harga, total: totalRaw == null ? jumlah * harga : Number(totalRaw),
      pemasok: pick(r, ["pemasok", "nama_pemasok"]), keterangan: r.keterangan, batal,
      alasan: pick(r, ["alasan_pembatalan", "alasan_batal", "alasan"])
    };
  }
  async function loadPurchases() {
    const h = await db.from("hpp_pembelian").select("*").order("id", { ascending: false }).limit(500);
    if (h.error) return h.error;
    pembelian = (h.data || []).map(normPurchase);
    return null;
  }
  function purchaseError(err, fallback) {
    const t = String(err?.message || "");
    if (/saldo awal lebih dulu/i.test(t)) return `${fallback} Bahan ini memiliki stok yang belum memiliki nilai HPP. Periksa pengaturan bahan atau hubungi pemilik aplikasi. (${t})`;
    if (/pemilik|owner|permission|izin|hak akses|not allowed|denied/i.test(t)) return `${fallback} Hanya pemilik yang boleh melakukan ini. (${t})`;
    if (/transaksi.*setelah|setelah.*transaksi|sudah ada transaksi|stok.*cukup|tidak cukup/i.test(t)) return `${fallback} Pembatalan ditolak karena sudah ada transaksi stok setelah pembelian ini, atau stok tidak lagi cukup untuk dikembalikan. (${t})`;
    return `${fallback} ${t}`;
  }
  async function renderPurchases() {
    const page = $("#pembelianPage");
    if (!isOwner()) { page.innerHTML = `<div class="panel"><h2>Akses ditolak</h2><p class="muted">Menu ini hanya tersedia untuk pemilik.</p></div>`; return; }
    page.innerHTML = `<div class="panel"><p class="muted">Memuat data pembelian...</p></div>`;
    const err = await loadPurchases();
    const options = bahan.map(b => `<option value="${b.id}">${esc(b.nama)}</option>`).join("");
    page.innerHTML = `<div class="panel purchase-grid">
      <div><h2>Formulir pembelian</h2>
      <form id="purchaseForm" novalidate>
        <label>Bahan baku<select name="bahan" required><option value="">— Pilih bahan —</option>${options}</select></label>
        <div id="baseUnitInfo" class="muted">Satuan dasar: -</div>
        <div class="mode-row">
          <label class="check-row"><input type="radio" name="mode" value="satuan" checked> Per satuan (kg / gram / liter)</label>
          <label class="check-row"><input type="radio" name="mode" value="kemasan"> Per kemasan (bungkus, botol, dll)</label>
        </div>
        <div id="modeSatuan">
          <div class="two-col">
            <label>Jumlah pembelian<input name="jumlah" type="text" inputmode="decimal" autocomplete="off" placeholder="Contoh: 1000"></label>
            <label>Satuan pembelian<select name="unit"></select></label>
          </div>
          <label>Cara mengisi harga<select name="hmode"><option value="total">Total harga seluruh pembelian (paling mudah)</option><option value="unit">Harga per satuan pembelian</option></select></label>
          <label><span id="hargaLabel">Total harga pembelian (Rp)</span><input name="harga" type="text" inputmode="numeric" placeholder="Contoh: 20.000"></label>
        </div>
        <div id="modeKemasan" class="hidden">
          <div class="two-col">
            <label>Jumlah kemasan<input name="pk_n" type="text" inputmode="decimal" autocomplete="off" placeholder="Contoh: 1"></label>
            <label>Nama kemasan<input name="pk_nama" maxlength="30" value="bungkus" placeholder="bungkus / botol / dus"></label>
          </div>
          <div class="two-col">
            <label>Isi per kemasan<input name="pk_isi" type="text" inputmode="decimal" autocomplete="off" placeholder="Contoh: 500"></label>
            <label>Satuan isi<select name="pk_unit"></select></label>
          </div>
          <label>Harga per kemasan (Rp)<input name="pk_harga" type="text" inputmode="numeric" placeholder="Contoh: 9000"></label>
        </div>
        <label>Tanggal pembelian<input name="tanggal" type="date" required value="${todayStr()}"></label>
        <label>Nama pemasok (opsional)<input name="pemasok" maxlength="120" placeholder="Contoh: Toko Sumber Rejeki"></label>
        <label>Keterangan (opsional)<input name="ket" maxlength="250" placeholder="Contoh: belanja pasar pagi"></label>
        <div class="editor-actions"><button class="primary" type="submit" id="purchaseSubmit">Simpan Pembelian</button><button class="small-btn" type="button" id="purchaseReset">Reset Form</button></div>
      </form></div>
      <div><h2>Ringkasan sebelum disimpan</h2><div id="purchasePreview" class="preview"><p class="muted">Pilih bahan dan isi jumlah serta harga.</p></div></div>
    </div>
    <div class="panel"><h2>Riwayat pembelian</h2>
      ${err ? `<p class="chart-error">Riwayat tidak dapat dimuat: ${esc(err.message)}</p>` : ""}
      <div class="filter-row">
        <label>Cari<input id="fSearch" placeholder="Bahan, pemasok, keterangan"></label>
        <label>Bahan<select id="fBahan"><option value="">Semua bahan</option>${options}</select></label>
        <label>Dari tanggal<input id="fFrom" type="date"></label>
        <label>Sampai tanggal<input id="fTo" type="date"></label>
      </div>
      <div class="table-wrap"><table><thead><tr><th>Tanggal</th><th>Bahan</th><th>Jumlah</th><th>Harga satuan</th><th>Total</th><th>Pemasok</th><th>Status</th><th>Keterangan</th><th>Aksi</th></tr></thead><tbody id="purchaseRows"></tbody></table></div>
    </div>
    <div id="cancelPanel" class="panel danger-panel hidden"></div>`;

    const form = $("#purchaseForm");
    const selBahan = () => bahan.find(b => Number(b.id) === Number(form.bahan.value));
    const syncUnits = () => {
      const b = selBahan();
      form.unit.innerHTML = b ? unitsFor(b.satuan).map(u => `<option value="${u}">${unitName(u)}</option>`).join("") : "";
      form.pk_unit.innerHTML = form.unit.innerHTML;
      $("#baseUnitInfo").textContent = b ? `Satuan dasar: ${unitName(b.satuan)} · Stok saat ini: ${displayStock(b.jumlah, b.satuan)}${b.tanpa_hpp ? " · Bahan TANPA HPP" : ""}` : "Satuan dasar: -";
    };
    const r2 = n => Math.round(n * 100) / 100, r3 = n => Math.round(n * 1000) / 1000;
    // Angka bebas: 1000, 1,5 atau 0.25 (koma/titik = desimal). Spasi diabaikan; selain itu NaN.
    const qty = v => { const t = String(v ?? "").trim().replace(/\s/g, "").replace(",", "."); return /^\d*\.?\d+$|^\d+\.$/.test(t) ? Number(t) : NaN; };
    const isPack = () => form.mode.value === "kemasan";
    // Mode kemasan: ubah "n kemasan x isi x harga/kemasan" jadi jumlah + satuan + harga per satuan (database tidak mengenal kemasan).
    // Dipilih satuan (dasar atau kg/liter) yang selisih pembulatannya paling kecil terhadap total sebenarnya.
    const derivePack = () => {
      const b = selBahan(), n = qty(form.pk_n.value), isi = qty(form.pk_isi.value), hk = moneyValue(form.pk_harga.value), iu = form.pk_unit.value;
      if (!b || !(n > 0) || !(isi > 0) || form.pk_harga.value === "" || !(hk >= 0) || !iu) return null;
      const target = r2(n * hk), cands = [];
      const add = (unit, qty, perUnitPrice) => { const jumlah = r3(qty), harga = r2(perUnitPrice); cands.push({ unit, jumlah, harga, total: r2(jumlah * harga), diff: Math.abs(r2(jumlah * harga) - target) }); };
      add(iu, n * isi, hk / isi);
      if (iu === "gram") add("kilogram", n * isi / 1000, hk * 1000 / isi);
      if (iu === "mililiter") add("liter", n * isi / 1000, hk * 1000 / isi);
      cands.sort((x, y) => x.diff - y.diff);
      const c = cands[0];
      return { ...c, target, note: `${fmt(n)} ${(form.pk_nama.value || "kemasan").trim()} @ ${fmt(isi)} ${unitShort(iu)}` };
    };
    // Mode total: total harga / jumlah -> harga per satuan (database butuh harga per satuan).
    // Dipilih satuan (terpilih atau kg/L) dengan selisih pembulatan terkecil; seri -> satuan terpilih.
    const deriveTotal = (jml, unit, total) => {
      if (!(jml > 0) || !unit || !(total >= 0)) return null;
      const target = r2(total), cands = [];
      const add = (u, q, p) => { const jumlah = r3(q), harga = r2(p); cands.push({ unit: u, jumlah, harga, total: r2(jumlah * harga), diff: Math.abs(r2(jumlah * harga) - target), target }); };
      add(unit, jml, total / jml);
      if (unit === "gram") add("kilogram", jml / 1000, total * 1000 / jml);
      if (unit === "mililiter") add("liter", jml / 1000, total * 1000 / jml);
      cands.sort((x, y) => x.diff - y.diff);
      return cands[0];
    };
    const readForm = () => {
      if (isPack()) { const d = derivePack(); return { b: selBahan(), jumlah: d ? d.jumlah : NaN, harga: d ? d.harga : NaN, unit: d ? d.unit : "", pack: d }; }
      const jml = qty(form.jumlah.value), raw = moneyValue(form.harga.value);
      if (form.hmode.value === "total") { const d = deriveTotal(jml, form.unit.value, raw); return { b: selBahan(), jumlah: d ? d.jumlah : jml, harga: d ? d.harga : NaN, unit: d ? d.unit : form.unit.value, pack: null, tot: d }; }
      return { b: selBahan(), jumlah: jml, harga: raw, unit: form.unit.value, pack: null };
    };
    const validate = () => {
      const { b, jumlah, harga, unit, pack } = readForm();
      if (!b) return "Pilih bahan baku terlebih dahulu.";
      if (isPack()) {
        if (!pack) return "Isi jumlah kemasan, isi per kemasan, dan harga per kemasan dengan angka yang valid.";
        if (pack.jumlah <= 0) return "Jumlah pembelian terlalu kecil setelah dibulatkan.";
      } else {
        if (!form.jumlah.value || !Number.isFinite(jumlah) || jumlah <= 0) return "Jumlah pembelian harus lebih dari nol.";
        if (form.harga.value === "" || !Number.isFinite(harga) || harga < 0) return "Harga beli tidak boleh kosong atau negatif.";
      }
      if (!unitsFor(b.satuan).includes(unit)) return `Satuan ${unit || "-"} tidak cocok untuk ${b.nama} (satuan dasar ${b.satuan}).`;
      if (Math.abs(jumlah * 1000 - Math.round(jumlah * 1000)) > 1e-6) return "Jumlah pembelian maksimal 3 angka di belakang koma.";
      if (Math.abs(harga * 100 - Math.round(harga * 100)) > 1e-6) return "Harga beli maksimal 2 angka di belakang koma.";
      if (!form.tanggal.value) return "Tanggal pembelian wajib diisi.";
      return null;
    };
    const unitFactor = unit => (unit === "kilogram" || unit === "kg" || unit === "liter" || unit === "L") ? 1000 : 1;
    const normalizedPrice = (price, unit) => Number(price) / unitFactor(unit);
    const latestComparablePurchase = (b, unit) => {
      if (!b) return null;
      const candidates = pembelian
        .filter(p => !p.batal && Number(p.bahan_id) === Number(b.id) && Number(p.harga) > 0 && p.satuan)
        .sort((a, z) => String(z.tanggal || "").localeCompare(String(a.tanggal || "")) || Number(z.id) - Number(a.id));
      const p = candidates[0];
      return p ? { ...p, hargaDasar: normalizedPrice(p.harga, p.satuan) } : null;
    };
    const priceCheck = (b, price, unit) => {
      const prior = latestComparablePurchase(b, unit);
      const current = normalizedPrice(price, unit);
      if (!prior || !(current > 0) || !(prior.hargaDasar > 0)) return { prior, current, unusual: false };
      const ratio = current / prior.hargaDasar;
      return { prior, current, ratio, unusual: ratio >= 3 || ratio <= 1 / 3 };
    };
    const preview = () => {
      syncPreviewOnly();
    };
    const syncPreviewOnly = () => {
      const byTotal = form.hmode.value === "total";
      $("#hargaLabel").textContent = byTotal ? "Total harga pembelian (Rp)" : "Harga beli per satuan pembelian (Rp)";
      const { b, jumlah, harga, unit, pack } = readForm(); const el = $("#purchasePreview");
      if (!b || !(jumlah > 0)) { el.innerHTML = `<p class="muted">Pilih bahan dan isi jumlah serta harga.</p>`; return; }
      const base = toBase(jumlah, unit); const total = jumlah * (Number.isFinite(harga) ? harga : 0);
      const check = Number.isFinite(harga) ? priceCheck(b, harga, unit) : { prior: null, unusual: false };
      const comparison = check.prior && check.current > 0 ? `<div class="list-row"><span>Harga pembelian aktif sebelumnya</span><b>${rupiah(check.prior.harga)}/${unitShort(check.prior.satuan)}</b></div>
        <div class="list-row"><span>Perbandingan harga per satuan dasar</span><b>${check.ratio >= 1 ? `${fmt(check.ratio)}× lebih tinggi` : `${fmt(1 / check.ratio)}× lebih rendah`}</b></div>` : "";
      el.innerHTML = `<div class="list-row"><span>Bahan</span><b>${esc(b.nama)}</b></div>
        <div class="list-row"><span>Jumlah beli</span><b>${fmt(jumlah)} ${unitShort(unit)}</b></div>
        <div class="list-row"><span>Harga beli</span><b>${rupiah(harga)}/${unitShort(unit)}</b></div>
        ${(unit === "gram" || unit === "mililiter") && Number.isFinite(harga) ? `<div class="list-row"><span>Setara per ${unit === "gram" ? "kg" : "liter"}</span><b>${rupiah(harga * 1000)}</b></div>` : ""}
        <div class="list-row"><span>Konversi ke satuan dasar</span><b>${Number.isFinite(base) ? `${fmt(base)} ${unitShort(b.satuan)}` : "-"}</b></div>
        <div class="list-row"><span>Total pembelian</span><b>${rupiah(total)}</b></div>
        ${comparison}
        ${check.unusual ? `<div class="notice error"><b>PERIKSA HARGA!</b> Harga ini berbeda jauh dari pembelian aktif sebelumnya (${fmt(check.ratio)}×). Pastikan satuan harga dan total pembelian sudah benar sebelum melanjutkan.</div>` : ""}
        ${!byTotal && Number.isFinite(harga) && harga >= 1000 && (unit === "gram" || unit === "mililiter") ? `<p class="muted"><b>Periksa:</b> harga ${rupiah(harga)} dihitung <b>per ${unit === "gram" ? "gram" : "ml"}</b>, bukan per ${unit === "gram" ? "kg" : "liter"}. Jika yang Anda maksud total atau per ${unit === "gram" ? "kg" : "liter"}, ubah "Cara mengisi harga".</p>` : ""}
        ${pack ? `<p class="muted">Kemasan: ${esc(pack.note)}. Dikirim ke database sebagai ${fmt(jumlah)} ${unitShort(unit)} @ ${rupiah(harga)}/${unitShort(unit)}.${pack.diff > 0 ? ` Total tersimpan ${rupiah(pack.total)} (selisih pembulatan ${rupiah(pack.diff)} dari ${rupiah(pack.target)}).` : ""}</p>` : ""}
        ${b.tanpa_hpp ? `<p class="muted">Bahan ini <b>tanpa HPP</b>: stok bertambah, total tetap tercatat, tetapi nilai persediaan dan harga rata-rata tetap Rp0 dan tidak masuk biaya produksi.</p>`
          : `<p class="muted">Stok, nilai persediaan, dan harga rata-rata akan dihitung oleh database saat disimpan.</p>`}`;
    };
    const syncMode = () => { $("#modeSatuan").classList.toggle("hidden", isPack()); $("#modeKemasan").classList.toggle("hidden", !isPack()); };
    bindMoneyInput(form.harga); bindMoneyInput(form.pk_harga);
    form.querySelectorAll('input[name="mode"]').forEach(r => r.addEventListener("change", () => { syncMode(); preview(); }));
    form.bahan.addEventListener("change", () => { syncUnits(); preview(); });
    form.addEventListener("input", preview); form.addEventListener("change", preview);
    $("#purchaseReset").onclick = () => { form.reset(); form.tanggal.value = todayStr(); syncUnits(); syncMode(); preview(); };
    form.addEventListener("submit", async e => {
      e.preventDefault();
      if (purchaseBusy) return;
      const problem = validate(); if (problem) { msg(problem, true); return; }
      const { b, jumlah, harga, unit, pack } = readForm();
      const totalSave = r2(jumlah * harga);
      const check = priceCheck(b, harga, unit);
      const baseUnit = b.satuan === "gram" ? "gram" : b.satuan === "mililiter" ? "ml" : unitShort(b.satuan);
      const normalized = rupiah(check.current);
      const warning = check.unusual ? `\n\nPERINGATAN: Harga per ${baseUnit} adalah ${normalized}, berbeda ${fmt(check.ratio)}× dari pembelian aktif sebelumnya (${rupiah(check.prior.hargaDasar)}/${baseUnit}). Periksa kembali. Apakah tetap ingin menyimpan?` : "";
      const confirmText = pack
        ? `Simpan pembelian ${pack.note} ${b.nama} seharga ${rupiah(moneyValue(form.pk_harga.value))}/kemasan?\nTotal: ${rupiah(totalSave)}${warning}`
        : `Simpan pembelian ${fmt(jumlah)} ${unitShort(unit)} ${b.nama}?\nHarga: ${rupiah(harga)}/${unitShort(unit)}\nSetara: ${normalized}/${baseUnit}\nTotal: ${rupiah(totalSave)}${warning}`;
      if (!confirm(confirmText)) return;
      const ketFinal = [pack ? pack.note : null, form.ket.value.trim() || null].filter(Boolean).join(" · ") || null;
      purchaseBusy = true; const btn = $("#purchaseSubmit"); btn.disabled = true; btn.textContent = "Menyimpan...";
      const { error } = await db.rpc("catat_pembelian", {
        p_bahan_id: b.id, p_jumlah_beli: jumlah, p_satuan_beli: DB_UNIT[unit] || unit, p_harga_beli_satuan: harga,
        p_keterangan: ketFinal, p_pemasok: form.pemasok.value.trim() || null, p_tanggal: form.tanggal.value
      });
      purchaseBusy = false;
      if (error) { btn.disabled = false; btn.textContent = "Simpan Pembelian"; msg(purchaseError(error, "Pembelian gagal disimpan."), true); return; }
      await loadAll(); await renderPurchases(); msg("Pembelian berhasil disimpan. Stok dan riwayat sudah diperbarui.");
    });



    const bahanName = id => bahan.find(b => Number(b.id) === Number(id))?.nama || "-";
    const drawRows = () => {
      const q = $("#fSearch").value.trim().toLowerCase(), fb = $("#fBahan").value, from = $("#fFrom").value, to = $("#fTo").value;
      const rows = pembelian.filter(p => {
        const day = p.tanggal ? String(p.tanggal).slice(0, 10) : "";
        if (fb && Number(p.bahan_id) !== Number(fb)) return false;
        if (from && day < from) return false; if (to && day > to) return false;
        if (q && !`${bahanName(p.bahan_id)} ${p.pemasok || ""} ${p.keterangan || ""}`.toLowerCase().includes(q)) return false;
        return true;
      });
      $("#purchaseRows").innerHTML = rows.map(p => `<tr><td>${p.tanggal ? new Date(p.tanggal).toLocaleDateString("id-ID") : "-"}</td><td><b>${esc(bahanName(p.bahan_id))}</b></td><td>${fmt(p.jumlah)} ${esc(unitShort(p.satuan))}</td><td>${rupiah(p.harga)}</td><td>${rupiah(p.total)}</td><td>${esc(p.pemasok || "-")}</td><td><span class="tag ${p.batal ? "red" : "green"}">${p.batal ? "Dibatalkan" : "Aktif"}</span>${p.batal && p.alasan ? `<br><small class="muted">${esc(p.alasan)}</small>` : ""}</td><td>${esc(p.keterangan || "-")}</td><td>${p.batal ? "" : `<button class="text-btn" data-correct="${p.id}">Koreksi</button> <button class="text-btn" data-cancel="${p.id}">Batalkan</button>`}</td></tr>`).join("") || `<tr><td colspan="9">Belum ada pembelian yang cocok.</td></tr>`;
      $("#purchaseRows").querySelectorAll("[data-cancel]").forEach(btn => btn.onclick = () => openCancel(Number(btn.dataset.cancel)));
      $("#purchaseRows").querySelectorAll("[data-correct]").forEach(btn => btn.onclick = () => openCorrection(Number(btn.dataset.correct)));
    };
    ["#fSearch", "#fBahan", "#fFrom", "#fTo"].forEach(s => { $(s).addEventListener("input", drawRows); $(s).addEventListener("change", drawRows); });
    drawRows();

    function openCorrection(id) {
      const p = pembelian.find(x => Number(x.id) === Number(id)); if (!p || p.batal) return;
      const b = bahan.find(x => Number(x.id) === Number(p.bahan_id)); if (!b) { msg("Data bahan tidak ditemukan.", true); return; }
      const panel = $("#cancelPanel"); panel.classList.remove("hidden"); panel.classList.remove("danger-panel");
      const units = unitsFor(b.satuan);
      const selectedUnit = units.find(u => (DB_UNIT[u] || u) === p.satuan) || units[0];
      panel.innerHTML = `<h2>Koreksi pembelian #${p.id}</h2>
        <p><b>${esc(b.nama)}</b> · Data tersimpan: ${fmt(p.jumlah)} ${esc(unitShort(p.satuan))} × ${rupiah(p.harga)} = <b>${rupiah(p.total)}</b></p>
        <p class="muted">Koreksi akan memperbarui riwayat pembelian, stok, nilai persediaan, dan HPP rata-rata. Sistem hanya mengizinkan koreksi langsung jika belum ada transaksi stok setelah pembelian ini. Jika sudah ada pemakaian/produksi, sistem menolak agar HPP riwayat tidak salah.</p>
        <form id="correctionForm"><div class="form-grid">
          <label>Jumlah pembelian<input name="jumlah" type="number" min="0.001" step="0.001" required value="${p.jumlah}"></label>
          <label>Satuan pembelian<select name="unit">${units.map(u => `<option value="${u}" ${u===selectedUnit?'selected':''}>${esc(unitName(u))}</option>`).join("")}</select></label>
          <label>Harga per satuan pembelian (Rp)<input name="harga" data-money-bound="skip" type="number" min="0" step="0.01" required value="${p.harga}"></label>
          <label>Alasan koreksi<input name="alasan" required minlength="5" maxlength="250" placeholder="Contoh: harga seharusnya per kg"></label>
        </div><div id="correctionPreview" class="preview"></div>
        <div class="editor-actions"><button class="primary" type="submit" id="correctionSubmit">Simpan Koreksi</button><button class="small-btn" type="button" id="correctionClose">Tutup</button></div></form>`;
      const cf = $("#correctionForm");
      const preview = () => {
        const q = qty(cf.jumlah.value), h = Number(cf.harga.value), unit = cf.unit.value;
        const total = q > 0 && h >= 0 ? q*h : NaN;
        $("#correctionPreview").innerHTML = Number.isFinite(total) ? `<b>Pratinjau koreksi</b><p>${fmt(q)} ${esc(unitShort(unit))} × ${rupiah(h)} = <b>${rupiah(total)}</b></p><small>Stok dasar bertambah/berkurang sesuai selisih jumlah. Harga HPP per ${esc(unitShort(b.satuan))} akan dihitung ulang.</small>` : `<p class="muted">Isi jumlah dan harga untuk melihat total.</p>`;
      };
      [cf.jumlah,cf.unit,cf.harga].forEach(el => { el.addEventListener("input",preview); el.addEventListener("change",preview); }); preview();
      $("#correctionClose").onclick = () => panel.classList.add("hidden");
      cf.onsubmit = async e => {
        e.preventDefault(); if (purchaseBusy) return;
        const jumlah = qty(cf.jumlah.value), harga = Number(cf.harga.value), alasan = cf.alasan.value.trim();
        if (!(jumlah > 0) || !(harga >= 0) || alasan.length < 5) { msg("Periksa jumlah, harga, dan alasan koreksi.", true); return; }
        const total = jumlah * harga;
        if (!confirm(`Simpan koreksi pembelian #${p.id}?\n\n${b.nama}\n${fmt(jumlah)} ${unitShort(cf.unit.value)} × ${rupiah(harga)}\nTotal baru: ${rupiah(total)}\n\nAlasan: ${alasan}`)) return;
        purchaseBusy = true; const btn = $("#correctionSubmit"); btn.disabled = true; btn.textContent = "Memproses...";
        const { data, error } = await db.rpc("koreksi_pembelian_hpp", { p_pembelian_id: p.id, p_jumlah_beli: jumlah, p_satuan_beli: DB_UNIT[cf.unit.value] || cf.unit.value, p_harga_beli_satuan: harga, p_alasan: alasan });
        purchaseBusy = false;
        if (error) { btn.disabled = false; btn.textContent = "Simpan Koreksi"; msg(purchaseError(error, "Koreksi gagal."), true); return; }
        await loadAll(); await renderPurchases(); msg(`Koreksi pembelian #${p.id} berhasil. Total baru ${rupiah(data?.total_baru ?? total)}.`);
      };
      panel.scrollIntoView({ behavior: "smooth", block: "center" });
    }

    function openCancel(id) {
      const p = pembelian.find(x => Number(x.id) === Number(id)); if (!p) return;
      const panel = $("#cancelPanel"); panel.classList.remove("hidden");
      panel.innerHTML = `<h2>Batalkan pembelian #${p.id}</h2><p>${esc(bahanName(p.bahan_id))} · ${fmt(p.jumlah)} ${esc(unitShort(p.satuan))} · ${rupiah(p.total)}</p>
        <p class="muted">Stok akan dikembalikan oleh database. Pembatalan ditolak jika sudah ada transaksi stok setelah pembelian ini.</p>
        <form id="cancelForm"><label>Alasan pembatalan (wajib)<input name="alasan" required maxlength="250" placeholder="Contoh: salah input jumlah"></label>
        <div class="editor-actions"><button class="danger-btn" type="submit" id="cancelSubmit">Batalkan Pembelian</button><button class="small-btn" type="button" id="cancelClose">Tutup</button></div></form>`;
      $("#cancelClose").onclick = () => panel.classList.add("hidden");
      $("#cancelForm").onsubmit = async e => {
        e.preventDefault(); if (purchaseBusy) return;
        const alasan = e.currentTarget.alasan.value.trim();
        if (!alasan) { msg("Alasan pembatalan wajib diisi.", true); return; }
        if (!confirm(`Yakin membatalkan pembelian #${p.id}? Tindakan ini mengurangi stok kembali.`)) return;
        purchaseBusy = true; const btn = $("#cancelSubmit"); btn.disabled = true; btn.textContent = "Memproses...";
        const { error } = await db.rpc("batalkan_pembelian", { p_pembelian_id: p.id, p_alasan: alasan });
        purchaseBusy = false;
        if (error) { btn.disabled = false; btn.textContent = "Batalkan Pembelian"; msg(purchaseError(error, "Pembatalan gagal."), true); return; }
        await loadAll(); await renderPurchases(); msg("Pembelian berhasil dibatalkan dan stok diperbarui.");
      };
      panel.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }


  async function renderSettings() {
    const page = $("#pengaturanPage");
    page.innerHTML = isOwner() ? `<div class="panel narrow"><h2>Notifikasi stok</h2><p class="muted">Database memantau perubahan stok bahan baku dan produk jadi (termasuk Cuko). Notifikasi dikirim saat status berubah: Aman, Menipis, atau Habis. Daftarkan setiap HP agar masing-masing menerima pemberitahuan.</p><div class="editor-actions"><button id="allowStockNotifications" class="primary" type="button">Aktifkan izin notifikasi</button><span id="notificationPermission" class="muted"></span></div><hr><h3>Browser Push (aplikasi tertutup)</h3><p class="muted">Daftarkan perangkat ini untuk menerima notifikasi meskipun aplikasi tertutup. Setiap HP harus didaftarkan secara terpisah.</p><button id="subscribeBrowserPush" class="small-btn" type="button">Daftarkan perangkat untuk Push</button><p id="pushSetupStatus" class="muted"></p></div>` : `<div class="panel"><h2>Akses ditolak</h2><p class="muted">Menu ini hanya tersedia untuk pemilik.</p></div>`;
    if (!isOwner()) return;
    const perm = $("#notificationPermission");
    perm.textContent = "Status izin browser: " + ("Notification" in window ? Notification.permission : "tidak didukung");
    $("#allowStockNotifications").onclick = async () => { if (!("Notification" in window)) { msg("Browser tidak mendukung notifikasi.", true); return; } const p = await Notification.requestPermission(); perm.textContent = "Status izin browser: " + p; if (p === "granted") msg("Izin notifikasi berhasil diaktifkan."); };
    $("#subscribeBrowserPush").onclick = async () => { const out = $("#pushSetupStatus"); out.textContent = "Mendaftarkan perangkat..."; try { await enableBrowserPush(); out.textContent = "Perangkat berhasil didaftarkan untuk menerima notifikasi push saat status stok berubah."; } catch (e) { out.textContent = e.message; } };
  }

  async function renderHistory() {
    $("#riwayatPage").innerHTML = `<div class="panel"><h2>Riwayat produksi</h2><div id="productionHistory" class="muted">Memuat riwayat produksi...</div></div>
      <div class="panel"><h2>Riwayat transaksi stok bahan</h2><div class="table-wrap"><table><thead><tr><th>Waktu</th><th>Bahan</th><th>Jenis</th><th>Jumlah</th><th>Keterangan</th><th>Pencatat</th></tr></thead><tbody><tr><td colspan="6">Memuat riwayat...</td></tr></tbody></table></div></div>
      <div class="panel"><h2>Riwayat pengurangan stok produk jadi</h2><div class="table-wrap"><table><thead><tr><th>Waktu</th><th>Produk</th><th>Alasan</th><th>Jumlah</th><th>Nilai HPP</th><th>Keterangan</th><th>Pencatat</th></tr></thead><tbody id="productWasteHistory"><tr><td colspan="7">Memuat riwayat...</td></tr></tbody></table></div></div>`;
    const hppRes = isOwner() ? await db.rpc("lihat_hpp_produksi", { p_produksi_id: null }) : { data: [] };
    const hppRows = hppRes.error ? [] : (hppRes.data || []);
    const [hp, pg] = await Promise.all([
      db.from("hasil_produksi_detail").select("*").order("id"),
      db.from("produk_gagal").select("produksi_id,produk_id,jumlah_gagal,alasan_gagal,total_kerugian")
    ]);
    const hasilRows = hp.error ? [] : (hp.data || []), gagalRows = pg.error ? [] : (pg.data || []);
    const [p, d, t, u, wp] = await Promise.all([
      db.from("produksi").select("id,resep_id,jumlah_batch,diproses_oleh,catatan,dibuat_pada,nama_produk_snapshot,resep_versi_id").order("dibuat_pada", { ascending: false }).limit(100),
      db.from("produksi_detail").select("produksi_id,bahan_id,nama_bahan_snapshot,jumlah_per_batch,jumlah_digunakan,satuan").order("id"),
      db.from("transaksi_stok").select("id,bahan_id,jenis,jumlah,keterangan,dibuat_oleh,produksi_id,dibuat_pada").order("dibuat_pada", { ascending: false }).limit(100),
      db.from("profil_pengguna").select("id,nama,peran"),
      db.from("transaksi_produk_jadi").select("id,produk_id,jenis,jumlah,nilai_snapshot,keterangan,dibuat_oleh,dibuat_pada").in("jenis", Object.keys(PENGURANGAN_LABEL)).order("dibuat_pada", { ascending: false }).limit(100)
    ]);
    const err = p.error || d.error || t.error || u.error || wp.error;
    if (err) { msg(err.message, true); return; }
    profiles = u.data || [];
    const profileName = id => profiles.find(x => x.id === id)?.nama || (id === currentUser?.id ? profile?.nama : "Pengguna lain");
    const prodRows = p.data || [], detailRows = d.data || [];
    $("#productionHistory").innerHTML = prodRows.length ? prodRows.map(pr => {
      const used = detailRows.filter(x => Number(x.produksi_id) === Number(pr.id));
      const name = pr.nama_produk_snapshot || resep.find(x => Number(x.id) === Number(pr.resep_id))?.nama_produk || "Produk";
      return `<details class="production-record"><summary><span><b>${esc(name)}</b><small>${pr.jumlah_batch} batch · ${new Date(pr.dibuat_pada).toLocaleString("id-ID")}</small></span><span class="tag green">${esc(profileName(pr.diproses_oleh))}</span></summary>
        <div class="production-meta"><span>Nomor produksi: #${pr.id}</span><span>Versi resep: ${pr.resep_versi_id ? "#" + pr.resep_versi_id : "-"}</span><span>Pemroses: ${esc(profileName(pr.diproses_oleh))}</span>${isOwner() ? `<span>Biaya bahan (HPP): <b>${rupiah(hppRows.filter(h => Number(h.produksi_id) === Number(pr.id)).reduce((n, h) => n + Number(h.hpp_nilai_snapshot || 0), 0))}</b></span>` : ""}${pr.catatan ? `<span>Catatan: ${esc(pr.catatan)}</span>` : ""}</div>
        ${(() => { const hs = hasilRows.filter(h => Number(h.produksi_id) === Number(pr.id)); return hs.length ? `<h4>Hasil produksi</h4>${hs.map(h => { const gg = gagalRows.find(z => Number(z.produksi_id) === Number(pr.id) && Number(z.produk_id) === Number(h.produk_id)); return `<div class="list-row"><span>${esc(h.nama_produk_snapshot)}<small>${gg ? "Gagal " + fmt(gg.jumlah_gagal) + ": " + esc(gg.alasan_gagal) : "Tidak ada yang gagal"}</small></span><b>${fmt(h.jumlah_layak_jual)} ${esc(h.satuan_jual_snapshot)}${isOwner() ? " · HPP " + rupiah(h.hpp_per_unit) + "/unit" + (gg ? " · rugi " + rupiah(gg.total_kerugian) : "") : ""}</b></div>`; }).join("")}` : ""; })()}
        <h4>Bahan yang digunakan</h4>${used.map(x => `<div class="list-row"><span>${esc(x.nama_bahan_snapshot)}</span><b>${fmt(x.jumlah_digunakan)} ${unitLabel(x.satuan)}${isOwner() ? " · " + rupiah(hppRows.find(h => Number(h.produksi_id) === Number(pr.id) && Number(h.bahan_id) === Number(x.bahan_id))?.hpp_nilai_snapshot) : ""}</b></div>`).join("") || `<p class="muted">Rincian bahan belum tersedia.</p>`}</details>`;
    }).join("") : `<p class="muted">Belum ada riwayat produksi.</p>`;
    const body = $("#riwayatPage tbody");
    body.innerHTML = (t.data || []).map(x => {
      const b = bahan.find(z => Number(z.id) === Number(x.bahan_id));
      return `<tr><td>${new Date(x.dibuat_pada).toLocaleString("id-ID")}</td><td>${esc(b?.nama || "-")}</td><td>${esc(x.jenis)}</td><td>${displayStock(x.jumlah, b?.satuan || "")}</td><td>${esc(x.keterangan || "-")}</td><td>${esc(profileName(x.dibuat_oleh))}</td></tr>`;
    }).join("") || `<tr><td colspan="6">Belum ada transaksi.</td></tr>`;
    $("#productWasteHistory").innerHTML = (wp.data || []).map(x => {
      const p = prodById(x.produk_id), userName = profileName(x.dibuat_oleh);
      return `<tr><td>${fmtTgl(x.dibuat_pada)}</td><td>${esc(p?.nama_produk || `Produk #${x.produk_id}`)}</td><td>${esc(PENGURANGAN_LABEL[x.jenis] || x.jenis)}</td><td>${p ? productQtyText(p, x.jumlah) : fmt(x.jumlah)}</td><td class="red-text">${isOwner() ? rupiah(x.nilai_snapshot) : "-"}</td><td>${esc(x.keterangan || "-")}</td><td>${esc(userName)}</td></tr>`;
    }).join("") || `<tr><td colspan="7">Belum ada pengurangan stok produk jadi.</td></tr>`;
  }

  // =====================================================================
  // V3.05 MODUL LANJUTAN: Produk (tambah/ubah), Cuko, Paket, Penjualan V2, Laporan
  // Butuh 04_v305_modul_lanjutan.sql. Semua menu ini khusus pemilik.
  // =====================================================================
  let paket = [], paketKomp = [], v2Busy = false;
  const MIGRASI_HINT = " (Pastikan migrasi SQL sudah dijalankan berurutan: 04_v305_modul_lanjutan.sql, 06_patch_kemasan_per_paket.sql, 07_patch_penjualan_ringkas_komisi_persen.sql, 09_patch_minimum_produk_jadi.sql, 10_patch34_pengurangan_stok_produk_jadi.sql, 11_patch35_kemasan_otomatis.sql, 12_patch36_perlengkapan_pempek_satuan.sql, 13_patch37_kategori_stok_bahan.sql. Lalu jalankan: NOTIFY pgrst, 'reload schema';)";
  const prodById = id => produk.find(p => Number(p.id) === Number(id));
  const isMl = p => p?.satuan_jual === "ml";
  const cukoRecipeIds = () => varian.filter(v => isMl(prodById(v.produk_id))).map(v => Number(v.resep_id));
  const dec = (n, d) => Math.abs(n * 10 ** d - Math.round(n * 10 ** d)) < 1e-6;
  const denied = (el) => { el.innerHTML = `<div class="panel"><h2>Akses ditolak</h2><p class="muted">Menu ini hanya tersedia untuk pemilik.</p></div>`; };
  const dayStart = s => new Date(s + "T00:00:00");
  const localISO = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const stokOf = id => stokJadi.find(x => Number(x.produk_id) === Number(id));
  const hargaStd = o => Number(o?.harga_standar || 0);
  const kanalPlatform = ["gofood", "grabfood", "shopeefood", "tiktokshop"];
  const namaKanal = { gofood: "GoFood", grabfood: "GrabFood", shopeefood: "ShopeeFood", tiktokshop: "TikTok Shop" };
  let komisiPlatform = { gofood: 0, grabfood: 0, shopeefood: 0, tiktokshop: 0 }, hargaPaketKanal = [];
  const komisiUntuk = kanal => Number(komisiPlatform[kanal] || 0);
  const hargaPaketUntuk = (p, kanal) => {
    if (!p) return 0;
    if (kanal === "langsung") return hargaStd(p);
    const row = hargaPaketKanal.find(x => Number(x.paket_id) === Number(p.id) && x.kanal === kanal);
    return row && row.harga_manual != null ? Number(row.harga_manual) : 0;
  };
  async function loadHargaKanal() {
    const [c, h] = await Promise.all([
      db.from("pengaturan_komisi_platform").select("kanal,persentase"),
      db.from("paket_harga_kanal").select("paket_id,kanal,harga_manual")
    ]);
    if (c.error || h.error) throw new Error("Pengaturan harga kanal gagal dimuat: " + (c.error || h.error).message);
    komisiPlatform = { gofood: 0, grabfood: 0, shopeefood: 0, tiktokshop: 0 };
    (c.data || []).forEach(x => { komisiPlatform[x.kanal] = Number(x.persentase); });
    hargaPaketKanal = h.data || [];
  }

  async function loadPaket() {
    const [p, k] = await Promise.all([db.from("paket").select("*").order("id"), db.from("paket_komponen").select("*")]);
    if (p.error || k.error) { msg("Data paket gagal dimuat: " + (p.error || k.error).message + MIGRASI_HINT, true); return false; }
    paket = p.data || []; paketKomp = k.data || []; return true;
  }
  async function refreshStokJadi() {
    const { data } = await db.from("stok_produk_jadi").select("*"); if (data) stokJadi = data;
  }

  // ---------------------------------------------------------------- Produk jadi: tambah / ubah
  const baseRenderProdukJadi = renderProdukJadi;
  renderProdukJadi = async function () {
    await baseRenderProdukJadi();
    if (!isOwner()) return;
    const page = $("#produkjadiPage");
    // Baris produk diberi ID eksplisit agar tombol Ubah tidak bergantung pada
    // urutan tabel. Ini penting karena tabel Cuko (ml) dan produk PCS terpisah.
    page.querySelectorAll("tr[data-produk-id]").forEach(tr => {
      const p = prodById(Number(tr.dataset.produkId)), td = tr.firstElementChild;
      if (!p || !td) return;
      td.insertAdjacentHTML("beforeend", ` <button class="text-btn" data-edit-prod="${p.id}">Ubah</button> <button class="text-btn" data-min-produk="${p.id}">Atur minimum</button>${hargaStd(p) > 0 ? `<small class="muted"> · harga ${rupiah(hargaStd(p))}</small>` : ""}${p.boleh_substitusi ? ' <span class="tag green">Substitusi</span>' : ""}`);
    });
    page.insertAdjacentHTML("afterbegin", `<div class="panel panel-head"><div><h2>Kelola produk jadi</h2><p class="muted">Tambah atau ubah produk, satuan jual, harga standar, resep, dan bahan isian. Produk tidak dihapus; nonaktifkan agar riwayat tetap utuh.</p></div><button class="primary" id="newProdBtn">+ Tambah produk</button></div>
      <div class="panel"><h2>Saldo awal stok fisik</h2><p class="muted">Untuk semua produk yang sudah tersedia secara fisik sebelum pencatatan stok di aplikasi. Tidak memotong bahan baku dan tidak membuat riwayat produksi.</p>
      <form id="openingFinishedStockForm" class="form-grid"><label>Produk jadi<select name="produk" required><option value="">Pilih produk</option>${produk.filter(p => p.aktif !== false).map(p => `<option value="${p.id}">${esc(p.nama_produk)} (${esc(productQtyUnit(p))})</option>`).join("")}</select></label>
      <div class="two-col"><label>Jumlah stok fisik<input name="jumlah" type="text" inputmode="decimal" placeholder="Contoh: 100" required></label><label>HPP per satuan (Rp)<input name="hpp" data-money-bound="skip" type="text" inputmode="decimal" placeholder="Contoh: 2000" required></label></div>
      <p class="muted" id="openingStockPreview">Pilih produk, lalu masukkan jumlah dan HPP per satuan. Nilai persediaan dihitung otomatis.</p>
      <div class="editor-actions"><button class="primary" type="submit">Catat saldo awal</button></div></form>
      <p class="muted">Catatan: hanya dapat dicatat satu kali per produk, selama stok masih nol dan belum ada transaksi stok. Produk yang sudah memiliki stok atau riwayat tidak dapat diberi saldo awal lagi.</p></div>
      <div id="prodEditor"></div>`);
    const openingForm = $("#openingFinishedStockForm");
    const parseOpeningNumber = value => { const raw = String(value ?? "").trim().replace(/\s/g, ""); if (!raw) return NaN; return Number(raw.includes(",") || /^[1-9]\d{0,2}(\.\d{3})+$/.test(raw) ? raw.replace(/\./g, "").replace(",", ".") : raw); };
    const updateOpeningPreview = () => {
      const f = new FormData(openingForm), q = parseOpeningNumber(f.get("jumlah")), h = parseOpeningNumber(f.get("hpp"));
      const total = q * h; $("#openingStockPreview").textContent = Number.isFinite(total) && q > 0 && h >= 0 ? `Nilai persediaan awal: ${rupiah(total)}` : "Nilai persediaan dihitung otomatis setelah jumlah dan HPP diisi.";
    };
    openingForm.querySelectorAll("input,select").forEach(el => el.addEventListener("input", updateOpeningPreview));
    openingForm.addEventListener("submit", async e => {
      e.preventDefault(); if (!isOwner()) { msg("Fitur ini hanya untuk pemilik.", true); return; }
      const f = new FormData(openingForm), p = prodById(Number(f.get("produk"))), q = parseOpeningNumber(f.get("jumlah")), h = parseOpeningNumber(f.get("hpp"));
      if (!p || !Number.isFinite(q) || q <= 0 || !Number.isFinite(h) || h < 0) { msg("Pilih produk, isi jumlah lebih dari nol, dan HPP nol atau lebih dengan format angka yang benar.", true); return; }
      const qtyStorage = productQtyToStorage(p, q), hppStorage = isBumbuTekwanGram(p) ? h * 1000 : h;
      if (!Number.isFinite(qtyStorage) || qtyStorage <= 0 || !Number.isFinite(hppStorage)) { msg("Jumlah atau HPP tidak valid.", true); return; }
      const submit = openingForm.querySelector('button[type="submit"]'); submit.disabled = true;
      const { error } = await db.rpc("catat_saldo_awal_produk_jadi_manual", { p_produk_id: p.id, p_jumlah: qtyStorage, p_hpp_per_unit: hppStorage });
      submit.disabled = false;
      if (error) { msg("Saldo awal gagal dicatat: " + error.message + (/function|schema cache/i.test(error.message) ? " Jalankan file PATCH30_SALDO_AWAL_PRODUK_JADI_MANUAL.sql di Supabase SQL Editor, lalu NOTIFY pgrst, 'reload schema';" : ""), true); return; }
      openingForm.reset(); updateOpeningPreview(); await loadAll(); await renderProdukJadi(); msg(`Saldo awal ${p.nama_produk} berhasil dicatat.`);
    });
    $("#newProdBtn").onclick = () => productEditor(null);
    page.querySelectorAll("[data-edit-prod]").forEach(b => b.onclick = () => productEditor(Number(b.dataset.editProd)));
    page.querySelectorAll("[data-min-produk]").forEach(btn => btn.onclick = async () => {
      const p = prodById(Number(btn.dataset.minProduk)); if (!p) return;
      const unit = productQtyUnit(p);
      const value = prompt(`Batas minimum ${p.nama_produk} dalam ${unit}:`, productQtyValue(p, p.stok_minimum ?? 0));
      if (value === null) return;
      const minimumInput = Number(value), minimum = productQtyToStorage(p, minimumInput);
      if (!Number.isFinite(minimumInput) || minimumInput < 0 || !Number.isFinite(minimum)) { msg("Angka minimum tidak valid. Masukkan angka nol atau lebih.", true); return; }
      btn.disabled = true;
      const { error } = await db.rpc("atur_minimum_produk_jadi", { p_produk_id: p.id, p_stok_minimum: minimum });
      btn.disabled = false;
      if (error) { msg("Batas minimum gagal diperbarui: " + error.message + (/function|schema cache/i.test(error.message) ? " Jalankan file 09_patch_minimum_produk_jadi.sql di Supabase SQL Editor." : ""), true); return; }
      await loadAll(); await renderProdukJadi(); msg("Batas minimum produk berhasil diperbarui.");
    });
  };
  function productEditor(id) {
    const p = id ? prodById(id) : null, productVariants = p ? varian.filter(x => Number(x.produk_id) === Number(p.id)) : [];
    const v = productVariants.find(x => Number(x.resep_id) === 1) || productVariants[0];
    const isi = v ? varianBahan.filter(x => Number(x.produk_varian_resep_id) === Number(v.id)) : [];
    const box = $("#prodEditor");
    const unitOpts = ["pcs", "porsi", "botol", "ml", "bungkus", "pak", "gram", "kg"].map(u => `<option ${((p?.satuan_jual) || "pcs") === u ? "selected" : ""}>${u}</option>`).join("");
    box.innerHTML = `<div class="panel"><h2>${p ? "Ubah produk" : "Produk baru"}</h2><form id="prodForm">
      <div class="two-col"><label>Nama produk<input name="nama" required maxlength="80" value="${esc(p?.nama_produk || "")}"></label>
      <label>Satuan jual<select name="satuan">${unitOpts}</select></label></div>
      <div class="two-col"><label>Harga standar (Rp)<input name="harga" type="text" inputmode="numeric" value="${hargaStd(p)}"></label>
      <div class="recipe-multi"><span class="field-label">Terhubung ke resep produksi</span><div class="recipe-checks">${resep.map(r => `<label class="check-row"><input type="checkbox" name="resep_ids" value="${r.id}" ${productVariants.some(x => Number(x.resep_id) === Number(r.id)) ? "checked" : ""}> ${esc(r.nama_produk)}</label>`).join("")}</div></div></div>
      <div class="two-col"><label>Berat adonan standar (g, opsional)<input name="berat" type="number" min="0" step="any" value="${v?.berat_adonan_standar ?? ""}"></label>
      <div><label class="check-row"><input type="checkbox" name="aktif" ${p?.aktif === false ? "" : "checked"}> Produk aktif</label>
      <label class="check-row"><input type="checkbox" name="subs" ${p?.boleh_substitusi ? "checked" : ""}> Boleh jadi pengganti / digantikan (substitusi)</label></div></div>
      <div class="catalog-photo-editor"><label>Foto produk (opsional)<input id="produkFotoInput" name="foto" type="file" accept="image/jpeg,image/png,image/webp"><small class="muted">JPG, PNG, WEBP · maksimal 5 MB. Foto tampil di katalog POS.</small></label><div class="catalog-photo-preview" id="produkFotoPreview">${p?.foto_path ? `<img src="${esc(fotoKatalogUrl(p.foto_path))}" alt="Foto produk">` : `<span>Belum ada foto</span>`}</div>${p?.foto_path ? `<button type="button" class="text-btn" id="hapusFotoProduk">Hapus foto produk</button>` : ""}</div>
      <div class="panel-head ingredient-head"><h3>Bahan isian per produk</h3><button type="button" class="small-btn" id="addIsi">+ Bahan isian</button></div>
      <div id="isiRows"></div><p class="muted">Satuan isian otomatis mengikuti satuan stok bahan. Isian hanya disimpan bila resep dipilih.</p>
      <div class="editor-actions"><button class="primary" type="submit">Simpan produk</button><button type="button" class="text-btn" id="cancelProd">Batal</button></div></form></div>`;
    bindMoneyInput($("#prodForm [name=harga]"));
    const pf=$("#produkFotoInput"), pp=$("#produkFotoPreview"); pf.onchange=()=>{const file=pf.files?.[0];if(!file)return;if(!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>5*1024*1024){pf.value="";msg("Foto harus JPG, PNG, WEBP dan maksimal 5 MB.",true);return;}pp.innerHTML=`<img src="${URL.createObjectURL(file)}" alt="Pratinjau foto produk">`;};
    if(p) $("#hapusFotoProduk")?.addEventListener("click",async()=>{const b=$("#hapusFotoProduk");b.disabled=true;try{await hapusFotoKatalog("produk_jadi",p.id,p.foto_path);await loadAll();productEditor(p.id);msg("Foto produk dihapus.");}catch(err){b.disabled=false;msg("Foto gagal dihapus: "+err.message,true);}});
    const rows = $("#isiRows");
    const addIsi = (x) => {
      const d = document.createElement("div"); d.className = "two-col isi-row";
      d.innerHTML = `<label>Bahan<select class="isi-bahan">${bahan.map(b => `<option value="${b.id}" ${x && Number(x.bahan_id) === Number(b.id) ? "selected" : ""}>${esc(b.nama)} (${unitLabel(b.satuan)})</option>`).join("")}</select></label>
        <label>Jumlah per produk<input class="isi-jml" type="number" min="0" step="any" value="${x?.jumlah_per_produk ?? ""}"></label>`;
      d.insertAdjacentHTML("beforeend", `<button type="button" class="remove-row" title="Hapus">×</button>`);
      d.querySelector(".remove-row").onclick = () => d.remove(); rows.appendChild(d);
    };
    isi.forEach(addIsi); $("#addIsi").onclick = () => addIsi(null);
    $("#cancelProd").onclick = () => { box.innerHTML = ""; };
    $("#prodForm").onsubmit = async e => {
      e.preventDefault(); const f = e.target;
      const harga = moneyValue(f.elements.harga.value); if (!dec(harga, 2) || harga < 0) { msg("Harga standar maksimal 2 desimal dan tidak negatif.", true); return; }
      const isian = [...rows.querySelectorAll(".isi-row")].map(r => { const bid = Number(r.querySelector(".isi-bahan").value); return { bahan_id: bid, jumlah_per_produk: Number(r.querySelector(".isi-jml").value), satuan: bahan.find(b => Number(b.id) === bid)?.satuan }; });
      if (isian.some(x => !(x.jumlah_per_produk > 0))) { msg("Jumlah bahan isian harus lebih dari nol.", true); return; }
      if (new Set(isian.map(x => x.bahan_id)).size !== isian.length) { msg("Bahan isian yang sama cukup satu baris.", true); return; }
      const resepIds = [...f.querySelectorAll('input[name="resep_ids"]:checked')].map(x => Number(x.value));
      const { data, error } = await db.rpc("simpan_produk_jadi_multi_resep", {
        p_id: p ? p.id : null, p_nama: f.elements.nama.value, p_satuan: f.elements.satuan.value, p_aktif: f.elements.aktif.checked, p_harga_standar: harga,
        p_boleh_substitusi: f.elements.subs.checked, p_resep_ids: resepIds,
        p_berat_standar: f.elements.berat.value ? Number(f.elements.berat.value) : null, p_isian: isian
      });
      if (error) { msg("Produk gagal disimpan: " + error.message + (/function|schema cache/i.test(error.message) ? MIGRASI_HINT : ""), true); return; }
      const fotoFile=f.elements.foto.files?.[0]; if(fotoFile){try{const fotoPath=await simpanFotoKatalog("produk",data,fotoFile,p?.foto_path);const {error:fe}=await db.from("produk_jadi").update({foto_path:fotoPath}).eq("id",data);if(fe)throw fe;}catch(err){msg("Produk tersimpan, tetapi foto gagal disimpan: "+err.message,true);return;}}
      await loadAll(); await renderProdukJadi(); msg(`Produk tersimpan (ID ${data}).`);
    };
    box.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  // ---------------------------------------------------------------- Reset data (pemilik)
  const TABEL_CADANGAN = ["bahan_baku", "stok_produk_jadi", "transaksi_stok", "transaksi_produk_jadi", "produksi", "produksi_detail", "hasil_produksi_detail", "hasil_produksi_bahan_detail", "produk_gagal", "hpp_pembelian", "hpp_saldo_awal", "penjualan", "penjualan_detail", "penjualan_v2", "penjualan_v2_baris", "penjualan_v2_item", "penjualan_v2_kemasan", "penjualan_v2_bahan", "hpp_pembelian_koreksi_log"];
  async function unduhCadangan() {
    const hasil = {};
    for (const t of TABEL_CADANGAN) {
      hasil[t] = [];
      for (let dari = 0; ; dari += 1000) {
        const { data, error } = await db.from(t).select("*").order(t === "stok_produk_jadi" ? "produk_id" : "id").range(dari, dari + 999);
        if (error) throw new Error(`${t}: ${error.message}`);
        hasil[t].push(...data);
        if (data.length < 1000) break;
      }
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(hasil)], { type: "application/json" }));
    a.download = `cadangan-amah-alfi-${new Date().toISOString().slice(0, 19).replace(/:/g, "-")}.json`;
    a.click();
  }
  const baseRenderSettings = renderSettings;
  renderSettings = async function () {
    await baseRenderSettings();
    if (!isOwner()) return;
    const page = $("#pengaturanPage"), { data: adaPin, error } = await db.rpc("status_pin_reset");
    if (error) { msg("Status PIN reset gagal dimuat: " + error.message, true); return; }
    page.querySelector("#resetPanel")?.remove();
    const opsi = {
      riwayat: ["Reset History", "Dihapus: riwayat penjualan, produksi, pembelian, saldo awal, dan transaksi (laporan ikut kosong).", "Tetap: stok bahan, produk jadi, Cuko, nilai persediaan, HPP rata-rata, bahan, resep, produk, paket, akun."],
      default: ["Reset All to Default", "Dihapus: semua riwayat; stok bahan, produk jadi, Cuko, nilai persediaan, dan HPP menjadi 0.", "Tetap: daftar bahan, resep, produk, paket, akun, dan PIN."]
    };
    const isiPin = `<label>PIN reset (6 angka)<input name="pin" type="password" inputmode="numeric" maxlength="6" autocomplete="off" required></label>`;
    page.insertAdjacentHTML("beforeend", `<div id="resetPanel"><h2>Reset Data</h2>${adaPin
      ? Object.entries(opsi).map(([mode, [judul, hapus, tetap]]) => `<div class="panel narrow"><h3 class="red-text">${judul}</h3><p>${hapus}</p><p class="muted">${tetap} Tidak bisa dibatalkan.</p>
        <form data-mode="${mode}">${isiPin}<label><input name="setuju" type="checkbox" required> Saya paham data akan dihapus permanen</label><button class="primary">${judul}</button></form></div>`).join("")
      : `<div class="panel narrow"><p class="muted">Buat PIN reset dulu.</p><form data-mode="pin">${isiPin}<button class="primary">Simpan PIN</button></form></div>`}</div>`);
    let sibuk = false;
    page.querySelectorAll("#resetPanel form").forEach(f => f.onsubmit = async e => {
      e.preventDefault();
      if (sibuk) return;
      const mode = f.dataset.mode, pin = f.elements.pin.value, btn = f.querySelector("button");
      f.reset(); // PIN wajib diketik ulang setiap kali
      if (!/^\d{6}$/.test(pin)) { msg("PIN harus tepat 6 angka.", true); return; }
      if (mode === "pin") {
        const r = await db.rpc("atur_pin_reset_pertama", { p_pin: pin });
        if (r.error) { msg(r.error.message, true); return; }
        await renderSettings(); msg("PIN reset tersimpan."); return;
      }
      const judul = opsi[mode][0];
      if (!confirm(`${judul}: data akan dihapus permanen. Lanjutkan?`)) return;
      sibuk = true; btn.disabled = true;
      try {
        await unduhCadangan();
        if (!confirm(`Pastikan file cadangan sudah terunduh. Jalankan ${judul} sekarang?`)) return;
        const r = await db.rpc("reset_data", { p_pin: pin, p_mode: mode });
        if (r.error) { msg("Reset gagal: " + r.error.message, true); return; }
        if (!r.data?.berhasil) { msg("PIN salah.", true); return; }
        await loadAll(); await renderSettings(); msg(`${judul} berhasil.`);
      } catch (err) { msg("Reset dibatalkan: " + err.message, true); }
      finally { sibuk = false; btn.disabled = false; }
    });
  };

  // Foto katalog bersama untuk produk jadi dan paket (Supabase Storage).
  const FOTO_KATALOG_BUCKET = "amah-alfi-foto-katalog";
  function fotoKatalogUrl(path) { if (!path) return ""; if (/^https?:\/\//i.test(path)) return path; return db.storage.from(FOTO_KATALOG_BUCKET).getPublicUrl(path).data.publicUrl; }
  async function simpanFotoKatalog(jenis, id, file, pathLama) {
    if (!file) return pathLama || null; if (!isOwner()) throw new Error("Hanya pemilik yang boleh mengubah foto katalog.");
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error("Format foto harus JPG, PNG, atau WEBP."); if (file.size > 5*1024*1024) throw new Error("Ukuran foto maksimal 5 MB.");
    const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg", path = `${jenis}/${id}/${Date.now()}.${ext}`;
    const { error } = await db.storage.from(FOTO_KATALOG_BUCKET).upload(path,file,{upsert:true,contentType:file.type,cacheControl:"3600"}); if(error) throw error;
    if(pathLama && !/^https?:\/\//i.test(pathLama)){ const {error:re}=await db.storage.from(FOTO_KATALOG_BUCKET).remove([pathLama]); if(re) console.warn(re.message); } return path;
  }
  async function hapusFotoKatalog(tabel,id,path){ if(!isOwner()) throw new Error("Hanya pemilik yang boleh menghapus foto."); const {error}=await db.from(tabel).update({foto_path:null}).eq("id",id); if(error) throw error; if(path && !/^https?:\/\//i.test(path)){const {error:re}=await db.storage.from(FOTO_KATALOG_BUCKET).remove([path]); if(re) console.warn(re.message);} }

  // ---------------------------------------------------------------- Paket & bahan kemasan
  async function renderPaket() {
    const page = $("#paketPage"); if (!isOwner()) return denied(page);
    page.innerHTML = `<div class="panel"><p class="muted">Memuat paket...</p></div>`;
    if (!(await loadPaket())) { page.innerHTML = `<div class="panel"><h2>Paket belum siap</h2><p class="muted">Tabel paket belum bisa dibaca.${MIGRASI_HINT}</p></div>`; return; }
    try { await loadHargaKanal(); } catch (e) { page.innerHTML = `<div class="panel"><h2>Pengaturan harga belum siap</h2><p class="muted">${esc(e.message)}. Muat ulang aplikasi.</p></div>`; return; }
    const kom = id => paketKomp.filter(k => Number(k.paket_id) === Number(id)).map(k => { if (k.bahan_id) { const b = bahan.find(x => Number(x.id) === Number(k.bahan_id)); return `${fmt(k.jumlah)} ${esc(unitLabel(b?.satuan || ""))} ${esc(b?.nama || "?")} <span class="tag green">bahan</span>`; } const p = prodById(k.produk_id); return `${fmt(k.jumlah)} ${isMl(p) ? "ml " : ""}${esc(p?.nama_produk || "?")}`; }).join(", ");
    page.innerHTML = `<div class="panel"><h2>Komisi platform</h2><p class="muted">Atur satu kali di sini. Berlaku untuk semua paket dan tersimpan di Supabase, jadi sama di HP dan komputer.</p><form id="komisiPlatformForm"><div class="three-col">${kanalPlatform.map(k => `<label>${namaKanal[k]} (%)<input name="${k}" type="number" min="0" max="99.99" step="0.01" value="${komisiUntuk(k)}" required></label>`).join("")}</div><button class="primary" type="submit">Simpan komisi platform</button></form></div>
      <div class="panel panel-head"><div><h2>Paket penjualan</h2><p class="muted">Setiap paket memiliki harga offline dan harga jual tersendiri untuk tiap platform. Komisi hanya untuk menghitung potongan dan laba; tidak pernah mengubah harga jual.</p></div><button class="primary" id="newPaketBtn">+ Paket baru</button></div>
      <div id="paketEditor"></div>
      <div class="panel"><div class="table-wrap"><table><thead><tr><th>Paket</th><th>Komposisi</th><th>Offline</th><th>GoFood</th><th>GrabFood</th><th>ShopeeFood</th><th>TikTok Shop</th><th></th></tr></thead><tbody>
      ${paket.map(p => `<tr><td><b>${esc(p.nama)}</b>${p.aktif ? "" : ' <span class="tag amber">Nonaktif</span>'}</td><td style="white-space:normal">${kom(p.id)}</td><td>${Number(p.harga_standar) > 0 ? rupiah(p.harga_standar) : '<span class="red-text">belum diisi</span>'}</td>${kanalPlatform.map(k => { const h = hargaPaketUntuk(p,k); return `<td>${h > 0 ? rupiah(h) : '<span class="red-text">belum diatur</span>'}<small class="muted">manual</small></td>`; }).join("")}<td><button class="text-btn" data-edit-paket="${p.id}">Ubah</button></td></tr>`).join("") || `<tr><td colspan="8">Belum ada paket.</td></tr>`}</tbody></table></div></div>
      <div class="panel"><h2>Bahan kemasan</h2><p class="muted">Daftar ini hanya menampilkan barang berkategori Bahan Kemasan. Atur kategori dan tambah stok melalui menu Stok Bahan. Stok kemasan dipotong saat dipilih atau digunakan otomatis pada transaksi.</p>
      ${bahan.filter(b => (b.kategori_stok || "bahan_baku") === "kemasan").map(b => `<div class="list-row"><div><b>${esc(b.nama)}</b><small>${displayStock(b.jumlah, b.satuan)}</small></div><span class="tag">Bahan kemasan</span></div>`).join("") || '<p class="muted">Belum ada bahan kemasan. Tambahkan dari menu Stok Bahan.</p>'}</div>`;
    $("#komisiPlatformForm").onsubmit = async e => {
      e.preventDefault(); const f = e.currentTarget;
      const rows = kanalPlatform.map(k => ({ kanal: k, persentase: Number(f.elements[k].value) }));
      if (rows.some(x => !Number.isFinite(x.persentase) || x.persentase < 0 || x.persentase >= 100)) { msg("Komisi harus antara 0 sampai kurang dari 100%.", true); return; }
      const { error } = await db.from("pengaturan_komisi_platform").upsert(rows, { onConflict: "kanal" });
      if (error) { msg("Komisi gagal disimpan: " + error.message, true); return; }
      await loadHargaKanal(); await renderPaket(); msg("Komisi platform tersimpan dan berlaku untuk semua paket.");
    };
    $("#newPaketBtn").onclick = () => paketEditor(null);
    page.querySelectorAll("[data-edit-paket]").forEach(b => b.onclick = () => paketEditor(Number(b.dataset.editPaket)));
  }
  function paketEditor(id) {
    const p = id ? paket.find(x => Number(x.id) === Number(id)) : null, box = $("#paketEditor");
    const kategoriKomponen = { bahan_baku: "Bahan Baku", kemasan: "Bahan Kemasan", perlengkapan_penjualan: "Perlengkapan Penjualan" };
    const kategoriBahan = b => b?.kategori_stok || (b?.is_kemasan ? "kemasan" : "bahan_baku");
    const bahanOpts = (kategori, sel) => bahan.filter(b => kategoriBahan(b) === kategori || Number(sel) === Number(b.id)).map(b => `<option value="${b.id}" ${Number(sel) === Number(b.id) ? "selected" : ""}>${esc(b.nama)} (stok ${displayStock(b.jumlah, b.satuan)})</option>`).join("");
    const prodOpts = sel => produk.filter(x => x.aktif !== false).map(x => `<option value="${x.id}" ${Number(sel) === Number(x.id) ? "selected" : ""}>${esc(x.nama_produk)} (${esc(x.satuan_jual)})</option>`).join("");
    box.innerHTML = `<div class="panel"><h2>${p ? "Ubah paket" : "Paket baru"}</h2><form id="paketForm"><div class="two-col"><label>Nama paket<input name="nama" required maxlength="60" value="${esc(p?.nama || "")}"></label><label>Harga offline (Rp)<input name="harga" type="text" inputmode="numeric" value="${p?.harga_standar ?? 0}"></label></div>
      <div class="catalog-photo-editor"><label>Foto paket (opsional)<input id="paketFotoInput" name="foto" type="file" accept="image/jpeg,image/png,image/webp"><small class="muted">JPG, PNG, WEBP · maksimal 5 MB. Foto tampil di kartu POS.</small></label><div class="catalog-photo-preview" id="paketFotoPreview">${p?.foto_path ? `<img src="${esc(fotoKatalogUrl(p.foto_path))}" alt="Foto paket">` : `<span>Belum ada foto</span>`}</div>${p?.foto_path ? `<button type="button" class="text-btn" id="hapusFotoPaket">Hapus foto paket</button>` : ""}</div>
      <div class="panel"><h3>Harga jual per platform</h3><p class="muted">Isi harga jual yang ingin kamu pasang di masing-masing aplikasi. Harga ini disimpan tetap. Perubahan komisi tidak akan mengubahnya.</p><div class="three-col">${kanalPlatform.map(k => { const row = hargaPaketKanal.find(x => Number(x.paket_id)===Number(p?.id) && x.kanal===k); return `<label>${namaKanal[k]} (Rp)<input name="harga_${k}" type="text" inputmode="numeric" placeholder="Wajib diisi" value="${row && row.harga_manual != null ? row.harga_manual : ""}" required></label>`; }).join("")}</div></div>
      <label class="check-row"><input type="checkbox" name="aktif" ${p && !p.aktif ? "" : "checked"}> Paket aktif</label>
      <div class="panel-head ingredient-head"><h3>Komponen</h3><button type="button" class="small-btn" id="addKomp">+ Komponen</button></div><div id="kompRows"></div>
      <div class="editor-actions"><button class="primary" type="submit">Simpan paket</button>${p ? '<button type="button" class="text-btn" id="deletePaketBtn">Hapus paket</button>' : ''}<button type="button" class="text-btn" id="cancelPaket">Batal</button></div></form></div>`;
    box.querySelectorAll('#paketForm input[name^="harga_"]').forEach(bindMoneyInput);
    bindMoneyInput(box.querySelector('#paketForm [name="harga"]'));
    const pf = $("#paketFotoInput"), pp = $("#paketFotoPreview"); pf.onchange = () => { const file=pf.files?.[0]; if(!file)return; if(!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>5*1024*1024){pf.value="";msg("Foto harus JPG, PNG, WEBP dan maksimal 5 MB.",true);return;} pp.innerHTML=`<img src="${URL.createObjectURL(file)}" alt="Pratinjau foto paket">`; };
    if(p) $("#hapusFotoPaket")?.addEventListener("click",async()=>{const b=$("#hapusFotoPaket");b.disabled=true;try{await hapusFotoKatalog("paket",p.id,p.foto_path);await loadPaket();paketEditor(p.id);msg("Foto paket dihapus.");}catch(err){b.disabled=false;msg("Foto gagal dihapus: "+err.message,true);}});
    const rows = $("#kompRows");
    const add = k => { const d = document.createElement("div"); d.className = "komp-row komp-row3";
      const savedBahan = k?.bahan_id ? bahan.find(x => Number(x.id) === Number(k.bahan_id)) : null;
      const src0 = k?.bahan_id ? kategoriBahan(savedBahan) : "produk";
      d.innerHTML = `<label>Sumber<select class="k-src"><option value="produk" ${src0 === "produk" ? "selected" : ""}>Produk Jadi</option><option value="bahan_baku" ${src0 === "bahan_baku" ? "selected" : ""}>Bahan Baku</option><option value="kemasan" ${src0 === "kemasan" ? "selected" : ""}>Bahan Kemasan</option><option value="perlengkapan_penjualan" ${src0 === "perlengkapan_penjualan" ? "selected" : ""}>Perlengkapan Penjualan</option></select></label><label>Komponen<select class="k-prod"></select></label><label><span class="k-jml-label">Jumlah</span><input class="k-jml" type="text" inputmode="decimal" autocomplete="off" value="${k?.jumlah ?? 1}"></label><button type="button" class="remove-row" title="Hapus">×</button>`;
      const setLabel = () => { const src = d.querySelector(".k-src").value, b = src !== "produk" ? bahan.find(x => Number(x.id) === Number(d.querySelector(".k-prod").value)) : null;
        d.querySelector(".k-jml-label").textContent = src !== "produk" ? `Jumlah (${unitLabel(b?.satuan || "")})` : "Jumlah (Cuko dalam ml)"; };
      const fillRow = keepSel => { const src = d.querySelector(".k-src").value;
        d.querySelector(".k-prod").innerHTML = src === "produk" ? prodOpts(keepSel ? k?.produk_id : "") : bahanOpts(src, keepSel ? k?.bahan_id : ""); setLabel(); };
      d.querySelector(".k-src").onchange = () => fillRow(false); d.querySelector(".k-prod").onchange = setLabel;
      fillRow(true);
      d.querySelector(".remove-row").onclick = () => d.remove(); rows.appendChild(d); };
    paketKomp.filter(k => p && Number(k.paket_id) === Number(p.id)).forEach(add); if (!p) add(null);
    $("#addKomp").onclick = () => add(null); $("#cancelPaket").onclick = () => { box.innerHTML = ""; };
    if (p) $("#deletePaketBtn").onclick = async () => {
      if (!confirm(`Hapus paket “${p.nama}” secara permanen?\n\nJika paket sudah pernah dipakai dalam transaksi, sistem akan menolak penghapusan agar riwayat penjualan, HPP, stok, dan laporan tetap aman.`)) return;
      const btn = $("#deletePaketBtn"); btn.disabled = true; btn.textContent = "Memeriksa...";
      const { error } = await db.rpc("hapus_paket", { p_id: p.id });
      if (error) { btn.disabled = false; btn.textContent = "Hapus paket"; msg("Paket tidak dihapus: " + error.message, true); return; }
      box.innerHTML = ""; await loadPaket(); await loadHargaKanal(); await renderPaket(); msg(`Paket “${p.nama}” berhasil dihapus.`);
    };
    $("#paketForm").onsubmit = async e => {
      e.preventDefault(); const f = e.target, harga = moneyValue(f.elements.harga.value);
      if (!dec(harga, 2) || harga < 0) { msg("Harga offline maksimal 2 desimal dan tidak negatif.", true); return; }
      const hargaKanal = kanalPlatform.map(k => ({ kanal: k, nilai: moneyValue(f.elements[`harga_${k}`].value) }));
      if (hargaKanal.some(x => !String(f.elements[`harga_${x.kanal}`].value || "").trim() || !Number.isFinite(x.nilai) || x.nilai <= 0)) { msg("Isi harga jual lebih dari nol untuk GoFood, GrabFood, ShopeeFood, dan TikTok Shop. Harga tidak dihitung otomatis.", true); return; }
      const num = v => { const t = String(v ?? "").trim().replace(/\s/g, "").replace(",", "."); return /^\d*\.?\d+$|^\d+\.$/.test(t) ? Number(t) : NaN; };
      const komponen = [...rows.querySelectorAll(".komp-row")].map(r => { const src = r.querySelector(".k-src").value, id = Number(r.querySelector(".k-prod").value), jumlah = num(r.querySelector(".k-jml").value);
        return src === "produk" ? { sumber: "produk", produk_id: id, jumlah } : { sumber: "bahan", bahan_id: id, jumlah }; });
      if (!komponen.length || komponen.some(k => !(k.jumlah > 0) || !(k.bahan_id || k.produk_id))) { msg("Isi minimal satu komponen yang dipilih dengan jumlah lebih dari nol.", true); return; }
      if (new Set(komponen.map(k => k.sumber + ":" + (k.bahan_id || k.produk_id))).size !== komponen.length) { msg("Komponen yang sama cukup satu baris.", true); return; }
      const bad = komponen.find(k => k.sumber === "bahan" && (!dec(k.jumlah, 3) || (["butir", "pcs"].includes(bahan.find(x => Number(x.id) === k.bahan_id)?.satuan) && !Number.isInteger(k.jumlah))));
      if (bad) { msg(`Jumlah ${bahan.find(x => Number(x.id) === bad.bahan_id)?.nama || "bahan"} maksimal 3 desimal (butir/pcs bilangan bulat).`, true); return; }
      const { data, error } = await db.rpc("simpan_paket", { p_id: p ? p.id : null, p_nama: f.elements.nama.value, p_harga_standar: harga, p_aktif: f.elements.aktif.checked, p_komponen: komponen, p_kemasan_bahan_id: null, p_jumlah_kemasan: 1 });
      if (error) { msg("Paket gagal disimpan: " + error.message + (/function|schema cache/i.test(error.message) ? MIGRASI_HINT : ""), true); return; }
      const priceRows = hargaKanal.map(x => ({ paket_id: data, kanal: x.kanal, harga_manual: x.nilai }));
      const { error: priceError } = await db.from("paket_harga_kanal").upsert(priceRows, { onConflict: "paket_id,kanal" });
      if (priceError) { msg("Paket tersimpan, tetapi harga platform gagal disimpan: " + priceError.message, true); return; }
      const fotoFile=f.elements.foto.files?.[0]; if(fotoFile){try{const fotoPath=await simpanFotoKatalog("paket",data,fotoFile,p?.foto_path);const {error:fe}=await db.from("paket").update({foto_path:fotoPath}).eq("id",data);if(fe)throw fe;}catch(err){msg("Paket tersimpan, tetapi foto gagal disimpan: "+err.message,true);await loadPaket();await renderPaket();return;}}
      await loadPaket(); await renderPaket(); msg(`Paket dan harga per kanal tersimpan (ID ${data}).`);
    };
    box.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  // ---------------------------------------------------------------- Penjualan V2
  async function renderSalesV2() {
    const page = $("#penjualanv2Page"); if (!isOwner()) return denied(page);
    page.innerHTML = `<div class="panel"><p class="muted">Memuat data penjualan...</p></div>`;
    const ok = await loadPaket(); await refreshStokJadi();
    try { await loadHargaKanal(); } catch (e) { page.innerHTML = `<div class="panel"><h2>Harga kanal belum siap</h2><p class="muted">${esc(e.message)}</p></div>`; return; }
    const hist = await db.from("penjualan_v2").select("*").order("dibuat_pada", { ascending: false }).limit(30);
    if (!ok || hist.error) { page.innerHTML = `<div class="panel"><h2>Penjualan belum siap</h2><p class="muted">${esc(hist.error?.message || "Data paket tidak bisa dibaca.")}${MIGRASI_HINT}</p></div>`; return; }
    // Semua bahan yang dicentang sebagai kemasan (menu Paket & Kemasan) muncul; tidak lagi bergantung pada ejaan nama persis.
    const kemasanList = bahan.filter(b => (b.kategori_stok || (b.is_kemasan ? "kemasan" : "bahan_baku")) === "kemasan" && !/^(mie|timun|sambal|plastik cuko|plastik mie|plastik timun|plastik sambal|sendok plastik|kantong plastik\s*\d+)/i.test(String(b.nama || "").trim()));
    const kantongList = bahan.filter(b => (b.kategori_stok || (b.is_kemasan ? "kemasan" : "bahan_baku")) === "kemasan" && /^kantong plastik\s*(15|18|20|28|30)$/i.test(String(b.nama || "").trim()));
    let outerBagMode = "auto", outerBagManualId = null;
    let lines = [], uid = 0;
    const PREF_KEY = "amah_penjualan_v2_prefs_v1";
    let salesPrefs = {}; try { salesPrefs = JSON.parse(localStorage.getItem(PREF_KEY) || "{}") || {}; } catch (_) { salesPrefs = {}; }
    const saveSalesPrefs = () => { try { localStorage.setItem(PREF_KEY, JSON.stringify(salesPrefs)); } catch (_) {} };
    page.innerHTML = `<div class="pos-page">
      <form id="v2Form" class="pos-form">
        <div class="pos-workspace">
          <section class="panel pos-catalog">
            <div class="pos-section-heading"><div><span class="pos-eyebrow">KATALOG PENJUALAN</span><h2>Pilih menu</h2><p class="muted">Pilih paket atau produk untuk memasukkannya ke keranjang.</p></div></div>
            <div class="pos-catalog-tabs" role="tablist" aria-label="Jenis katalog">
              <button type="button" class="pos-catalog-tab active" data-catalog-tab="paket" role="tab" aria-selected="true">📦 Paket Cepat <span id="v2SlotCount"></span></button>
              <button type="button" class="pos-catalog-tab" data-catalog-tab="produk" role="tab" aria-selected="false">🍽️ Produk Satuan <span id="posProductSlotCount"></span></button>
            </div>
            <div class="pos-catalog-panel" data-catalog-panel="paket" role="tabpanel">
              <div class="pos-catalog-panel-head"><div><strong>Paket Cepat</strong><small class="muted">Ketuk kartu untuk menambahkan. Ikon pensil untuk mengganti.</small></div><div class="slot-toolbar"><button type="button" class="small-btn" id="v2DelSlot" aria-expanded="false">− Hapus slot</button><button type="button" class="small-btn" id="v2AddSlot">+ Tambah slot</button></div></div><div id="v2DelPicker" class="slot-del-picker" hidden></div>
              <div id="v2Slots" class="paket-slot-grid"></div>
            </div>
            <div class="pos-catalog-panel" data-catalog-panel="produk" role="tabpanel" hidden>
              <div class="pos-product-heading"><div><strong>Produk Satuan</strong><small class="muted">Pilih produk atau atur kartu melalui ikon pensil.</small></div><input id="posProductSearch" type="search" placeholder="Cari produk..."><div class="slot-toolbar"><button type="button" class="small-btn" id="posDelProductSlot" aria-expanded="false">− Hapus slot</button><button type="button" class="small-btn" id="posAddProductSlot">+ Tambah slot</button></div></div><div id="posDelPicker" class="slot-del-picker" hidden></div>
              <div id="posProductGrid" class="pos-product-grid"></div>
            </div>
          </section>
          <section class="panel pos-checkout pos-summary-panel">
            <div class="pos-transaction-meta">
              <div class="pos-transaction-meta-heading"><span class="pos-eyebrow">TRANSAKSI BARU</span><span class="muted">Informasi penjualan</span></div>
              <div class="pos-order-meta">
                <label>Kanal penjualan<select name="kanal"><option value="langsung">Langsung / Offline</option><option value="gofood">GoFood</option><option value="grabfood">GrabFood</option><option value="shopeefood">ShopeeFood</option><option value="tiktokshop">TikTok Shop</option></select></label>
                <label>Catatan (opsional)<input name="catatan" maxlength="500" placeholder="Tambahkan catatan pesanan..."></label>
              </div>
            </div>
            <label class="pos-voucher">Diskon/voucher resto (Rp)<input name="diskon" type="text" inputmode="numeric" value="0"></label>
            <div class="pos-section-heading pos-checkout-heading"><div><span class="pos-eyebrow">RINGKASAN TRANSAKSI</span><h2>Ringkasan sementara</h2><p class="muted">Periksa total dan estimasi sebelum menyimpan.</p></div><span class="pos-cart-icon" aria-hidden="true">🧾</span></div>
            <div class="preview pos-preview" id="v2Preview"></div>
            <div class="editor-actions pos-save-actions"><button class="primary" id="v2Save" type="submit">Simpan penjualan</button></div>
          </section>
        </div>
        <section class="panel pos-order-items">
          <div class="pos-section-heading pos-order-heading"><div><span class="pos-eyebrow">DETAIL TRANSAKSI</span><h2>Item pesanan</h2><p class="muted">Tambah paket atau produk satuan, lalu atur jumlah, harga, dan kemasannya.</p></div><div class="pos-add-actions"><button type="button" class="small-btn" id="v2AddPaket">+ Paket</button><button type="button" class="small-btn" id="v2AddProduk">+ Produk</button></div></div>
          <p class="pos-helper muted">Pemakaian Cuko, perlengkapan, kemasan, dan kantong luar dihitung otomatis sesuai aturan Amah Alfi.</p>
          <div id="v2Lines" class="pos-lines"></div><div id="v2Short"></div>
          <div class="pos-order-bottom">
            <div class="pos-extra-settings">
              <label>Kantong plastik luar<select id="v2OuterBag"><option value="auto">Otomatis</option><option value="">Tidak digunakan</option>${kantongList.map(b => `<option value="${b.id}">${esc(b.nama)}</option>`).join("")}</select><small class="muted">Ukuran dipilih otomatis dari jumlah dus, bisa diganti manual.</small></label>
              <div id="v2AutoPackagingInfo" class="pos-auto-info muted">Plastik cuko, timun, dan sambal dihitung otomatis dari isi paket.</div>
            </div>
            <details class="pos-flash-settings"><summary>Harga Flash Sale ShopeeFood (atur sekali)</summary><div id="v2FlashPrices"></div></details>
            <div class="pos-discount-grid">
              <label>Order Amount (Rp)<input name="order_amount" type="text" inputmode="numeric" placeholder="Contoh: 60.500"><small class="muted">Boleh kosong. Isi hanya kalau angka ShopeeFood berbeda.</small></label>
              <label style="display:none">Potongan Flash Sale (Rp)<input name="flash_sale" type="text" inputmode="numeric" value="0"><small class="muted">Isi bagian yang ditanggung resto.</small></label>
              <label>Komisi platform (%)<input name="komisi_persen" type="number" min="0" max="99.99" step="0.01" value="0" readonly><small class="muted">Mengikuti pengaturan komisi global.</small></label>
            </div>
          </div>
        </section>
      </form>
      <div class="panel pos-history"><div class="pos-section-heading"><div><span class="pos-eyebrow">AKTIVITAS TERBARU</span><h2>Riwayat penjualan</h2><p class="muted">30 transaksi terakhir</p></div></div><div id="v2Hist" class="muted">Memuat...</div></div>
    </div>`;
    const f = $("#v2Form");
    // Tab katalog: menampilkan satu jenis katalog pada satu waktu agar area kasir lebih lega.
    const setCatalogTab = name => {
      document.querySelectorAll(".pos-catalog-tab").forEach(btn => {
        const active = btn.dataset.catalogTab === name;
        btn.classList.toggle("active", active);
        btn.setAttribute("aria-selected", active ? "true" : "false");
      });
      document.querySelectorAll(".pos-catalog-panel").forEach(panel => {
        panel.hidden = panel.dataset.catalogPanel !== name;
      });
    };
    document.querySelectorAll(".pos-catalog-tab").forEach(btn => btn.addEventListener("click", () => setCatalogTab(btn.dataset.catalogTab)));
    const qtyBase = L => { const q = Number(L.qty) || 0; return L.tipe === "produk" && isMl(prodById(L.ref)) && L.unit === "botol" ? q * 1000 : q; };
    // Harga Cuko saat satuan ml adalah harga tepat per 1 ml (contoh Rp100/ml),
    // bukan nominal Rupiah umum yang menganggap angka pendek sebagai ribuan.
    const isMlLine = L => L.tipe === "produk" && isMl(prodById(L.ref));
    const lineHargaValue = L => {
      if (isMlLine(L) && L.unit === "ml") return Math.max(0, Number(String(L.harga ?? "").replace(",", ".")) || 0);
      const h = moneyValue(L.harga);
      return isMlLine(L) && L.unit === "botol" ? h / 1000 : h;
    };
    const komponen = L => L.tipe === "paket" ? paketKomp.filter(k => Number(k.paket_id) === Number(L.ref) && k.produk_id != null).map(k => ({ produk_id: Number(k.produk_id), jumlah: Number(k.jumlah) * (Number(L.qty) || 0) }))
      : L.ref ? [{ produk_id: Number(L.ref), jumlah: qtyBase(L) }] : [];
    const bahanNeeds = () => { const m = {}; lines.forEach(L => { if (L.tipe !== "paket") return; paketKomp.filter(k => Number(k.paket_id) === Number(L.ref) && k.bahan_id != null).forEach(k => { m[k.bahan_id] = (m[k.bahan_id] || 0) + Number(k.jumlah) * (Number(L.qty) || 0); }); }); return m; };
    // Cuko otomatis: setiap pempek satuan di luar paket membutuhkan 20 ml.
    // Komponen Cuko yang sudah tercantum di dalam paket tidak dihitung ulang.
    const cukoAutoQty = () => lines.reduce((total, L) => {
      if (L.tipe !== "produk") return total;
      const p = prodById(L.ref);
      return total + (p?.satuan_jual === "pcs" ? qtyBase(L) * 20 : 0);
    }, 0);
    const cukoProduct = () => produk.find(p => p.aktif !== false && isMl(p) && /cuko/i.test(p.nama_produk || ""));
    const normName = v => String(v || "").trim().toLowerCase().replace(/\s+/g, " ");
    const bahanNamed = name => bahan.find(b => normName(b.nama) === normName(name));
    const kemasanNamed = name => bahan.find(b => b.is_kemasan && normName(b.nama) === normName(name));
    const directPempekQty = () => lines.reduce((n, L) => {
      if (L.tipe !== "produk" || !L.ref) return n;
      const p = prodById(L.ref);
      return n + (p?.satuan_jual === "pcs" ? Math.max(0, qtyBase(L)) : 0);
    }, 0);
    const directPempekDusQty = () => {
      const q = directPempekQty();
      return q >= 4 ? Math.ceil(q / 5) : 0;
    };
    // Set plastik dihitung per kelipatan empat pempek: 4-7=1, 8-11=2, dst.
    const directPempekSetQty = () => {
      const q = directPempekQty();
      return q >= 4 ? Math.floor(q / 4) : 0;
    };
    const getAutoOuterBag = () => {
      const selectedLines = lines.filter(L => L.ref && Number(L.qty) > 0);
      if (!selectedLines.length) return null;
      const packageUnits = selectedLines.filter(L => L.tipe === "paket").reduce((n, L) => n + Math.max(0, Number(L.qty) || 0) * Math.max(1, Number(L.jumlah_kemasan) || 1), 0);
      const totalDus = packageUnits + directPempekDusQty();
      if (totalDus <= 0) return null;
      const hasLenggang = selectedLines.some(L => /lenggang/i.test(
        (L.tipe === "paket" ? paket.find(x => Number(x.id) === Number(L.ref))?.nama : prodById(L.ref)?.nama_produk) || ""
      ));
      let size;
      if (hasLenggang) size = 20;
      else if (totalDus === 1) size = 15;
      else if (totalDus === 2) size = 18;
      else if (totalDus === 3) size = 28;
      else if (totalDus <= 6) size = 30;
      else return null; // Di atas 6 dus perlu pemilihan kantong manual.
      // Satu kantong luar untuk satu transaksi, termasuk pesanan beberapa dus.
      const item = kemasanNamed(`Kantong Plastik ${size}`);
      return item ? { item, qty: 1, size, packageUnits: totalDus } : null;
    };
    const selectedOuterBag = () => {
      if (outerBagMode === "none") return null;
      if (outerBagMode === "manual") {
        const item = bahan.find(b => Number(b.id) === Number(outerBagManualId) && b.is_kemasan);
        return item ? { item, qty: 1, manual: true } : null;
      }
      return getAutoOuterBag();
    };
    const autoPackagingNeeds = () => {
      const m = {};
      const add = (item, qty) => { if (item && Number(qty) > 0) m[item.id] = (m[item.id] || 0) + Number(qty); };
      const plasticCuko = kemasanNamed("Plastik Cuko"), plasticMie = kemasanNamed("Plastik Mie"),
        plasticTimun = kemasanNamed("Plastik Timun"), plasticSambal = kemasanNamed("Plastik Sambal"),
        sendok = kemasanNamed("Sendok Plastik");
      let directCuko = false;
      let paketGasQty = 0;
      lines.forEach(L => {
        const qty = Math.max(0, Number(L.qty) || 0);
        if (!qty) return;
        if (L.tipe === "paket") {
          const parts = paketKomp.filter(k => Number(k.paket_id) === Number(L.ref));
          // Gas 3 kg berlaku otomatis untuk SEMUA paket, termasuk paket baru,
          // tanpa melihat komposisi atau jumlah pcs di dalam paket.
          paketGasQty += qty;
          if (parts.some(k => k.produk_id != null && /cuko/i.test(prodById(k.produk_id)?.nama_produk || ""))) add(plasticCuko, qty);
          if (parts.some(k => k.produk_id != null && /sambal/i.test(prodById(k.produk_id)?.nama_produk || ""))) add(plasticSambal, qty);
          if (parts.some(k => k.bahan_id != null && /timun/i.test(bahan.find(b => Number(b.id) === Number(k.bahan_id))?.nama || ""))) add(plasticTimun, qty);
          // Sendok otomatis mengikuti jumlah pempek pcs dalam paket: 1 sendok per 4 pcs.
          const pempekPcsDalamPaket = parts.reduce((n, part) => {
            if (part.produk_id == null) return n;
            const product = prodById(part.produk_id);
            return n + (product?.satuan_jual === "pcs" ? Math.max(0, Number(part.jumlah) || 0) : 0);
          }, 0);
          const sendokPaketQty = Math.floor(pempekPcsDalamPaket / 4) * qty;
          if (sendokPaketQty > 0) add(sendok, sendokPaketQty);
        } else {
          const product = prodById(L.ref);
          if (/cuko/i.test(product?.nama_produk || "")) directCuko = true;
        }
      });
      // Pempek satuan: mulai 4 pcs mendapat dus dan perlengkapan per dus.
      // Mie Kuning dan Timun tetap memakai aturan lama: masing-masing 50 g/dus.
      // Gas 3 kg: 50 g untuk paket pertama, lalu bertambah 20 g per paket berikutnya.
      // Gas paket dihitung untuk seluruh paket tanpa pengecualian.
      // Sambal tetap mengikuti aturan lama: 1 pcs/dus.
      // Plastik pendamping dan sendok dihitung per set: 4-7=1, 8-11=2, dst.
      const dusQty = directPempekDusQty(), setQty = directPempekSetQty();
      if (dusQty > 0) {
        add(kemasanNamed("Dus Kotak"), dusQty);
        add(bahanNamed("Mie Kuning"), 50 * dusQty);
        add(bahanNamed("Timun"), 50 * dusQty);
        add(bahanNamed("Sambal"), dusQty);
      }
      const gasPackageCount = dusQty + paketGasQty;
      if (gasPackageCount > 0) {
        const gasQty = 50 + (20 * (gasPackageCount - 1));
        add(bahanNamed("Gas 3 kg") || bahanNamed("Gas3kg") || bahanNamed("Gas 3kg"), gasQty);
      }
      if (setQty > 0) {
        add(plasticMie, setQty);
        add(plasticTimun, setQty);
        add(plasticSambal, setQty);
        add(plasticCuko, setQty);
        add(sendok, setQty);
      }
      // Penjualan Cuko langsung tetap memakai satu plastik Cuko seperti sebelumnya.
      if (directCuko) add(plasticCuko, 1);
      const bag = selectedOuterBag(); if (bag) add(bag.item, bag.qty);
      return m;
    };
    const renderOuterBagControl = () => {
      const select = $("#v2OuterBag"); if (!select) return;
      const auto = getAutoOuterBag();
      const autoLabel = auto ? `Otomatis — ${auto.item.nama} (${fmt(auto.qty)} pcs)` : "Otomatis — kantong belum tersedia";
      select.innerHTML = `<option value="auto">${esc(autoLabel)}</option><option value="">Tidak digunakan</option>${kantongList.map(b => `<option value="${b.id}">${esc(b.nama)}</option>`).join("")}`;
      select.value = outerBagMode === "manual" ? String(outerBagManualId || "") : outerBagMode === "none" ? "" : "auto";
    };
    const needs = () => { const m = {}; lines.forEach(L => { komponen(L).forEach(k => { m[k.produk_id] = (m[k.produk_id] || 0) + k.jumlah; });
      L.subs.forEach(s => { const q = Number(s.qty) || 0; if (s.from && s.to && q > 0) { m[s.from] = (m[s.from] || 0) - q; m[s.to] = (m[s.to] || 0) + q; } }); });
      const autoCuko = cukoAutoQty(), cuko = cukoProduct();
      if (autoCuko > 0 && cuko) m[cuko.id] = (m[cuko.id] || 0) + autoCuko;
      return m; };
    const candidates = from => produk.filter(p => p.aktif !== false && Number(p.id) !== Number(from));
    const lineHarga = L => L.tipe === "paket" ? hargaPaketUntuk(paket.find(p => Number(p.id) === Number(L.ref)), f.elements.kanal.value) : hargaStd(prodById(L.ref));
    const newLine = tipe => { lines.push({ id: ++uid, tipe, ref: "", qty: 1, unit: "ml", harga: "", subs: [] }); drawLines(); };
    const reconcileAutoSubs = () => {
      const saved = new Map();
      lines.forEach(L => (L.subs || []).forEach(x => saved.set(`${L.id}:${x.from}`, { to: x.to || "", qty: x.qty, customQty: !!x.customQty })));
      lines.forEach(L => { L.subs = []; });
      const demand = {};
      lines.forEach(L => komponen(L).forEach(k => { demand[k.produk_id] = (demand[k.produk_id] || 0) + k.jumlah; }));
      Object.entries(demand).forEach(([id, total]) => {
        let shortage = 0; // Stok kurang tidak otomatis memaksa substitusi; stok boleh minus.
        if (shortage <= 1e-9) return;
        for (const L of lines) {
          if (L.tipe !== "paket") continue;
          const part = komponen(L).find(k => Number(k.produk_id) === Number(id));
          if (!part || shortage <= 1e-9) continue;
          const qty = Math.min(shortage, part.jumlah);
          const prior = saved.get(`${L.id}:${id}`);
          L.subs.push({ from: Number(id), to: prior?.to || "", qty: prior?.customQty ? Math.min(Number(prior.qty) || qty, qty) : qty, maxQty: qty, customQty: !!prior?.customQty, auto: true });
          shortage -= qty;
        }
      });
    };
    const drawLines = () => {
      reconcileAutoSubs();
      $("#v2Lines").innerHTML = lines.map(L => {
        const opts = L.tipe === "paket" ? paket.filter(p => p.aktif).map(p => `<option value="${p.id}" ${Number(L.ref) === Number(p.id) ? "selected" : ""}>${esc(p.nama)}</option>`)
          : produk.filter(p => p.aktif !== false).map(p => `<option value="${p.id}" ${Number(L.ref) === Number(p.id) ? "selected" : ""}>${esc(p.nama_produk)} · stok ${fmt(stokOf(p.id)?.jumlah)} ${esc(p.satuan_jual)}</option>`);
        const ml = L.tipe === "produk" && isMl(prodById(L.ref));
        return `<div class="v2-line" data-id="${L.id}"><div class="v2-grid">
          <label>${L.tipe === "paket" ? "Paket" : "Produk"}<select data-f="ref"><option value="">Pilih...</option>${opts.join("")}</select></label>
          <label>Jumlah<input data-f="qty" type="number" min="${L.tipe === "paket" ? 1 : 0.001}" step="${L.tipe === "paket" ? 1 : "any"}" value="${L.qty}"></label>
          ${ml ? `<label>Satuan<select data-f="unit"><option value="ml" ${L.unit === "ml" ? "selected" : ""}>ml</option><option value="botol" ${L.unit === "botol" ? "selected" : ""}>botol (1.000 ml)</option></select></label>` : ""}
          <label>Harga per ${L.tipe === "paket" ? "paket" : ml ? L.unit : "unit"} (Rp)<input data-f="harga" type="${ml && L.unit === "ml" ? "number" : "text"}" ${ml && L.unit === "ml" ? 'min="0" step="0.01" inputmode="decimal"' : 'inputmode="numeric"'} value="${L.harga}"></label>
          ${L.tipe === "paket" ? `<label>Kemasan<select data-f="kemasan"><option value="">Pilih kemasan...</option>${kemasanList.map(b => `<option value="${b.id}" ${Number(L.kemasan) === Number(b.id) ? "selected" : ""}>${esc(b.nama)}</option>`).join("")}</select></label><label>Kemasan per paket<input data-f="jumlah_kemasan" type="number" min="1" step="1" value="${L.jumlah_kemasan || 1}"></label>` : ""}
          <button type="button" class="remove-row" data-act="del" title="Hapus">×</button></div>
          ${L.subs.map((s, i) => `<div class="v2-sub" data-i="${i}"><label>Komponen kurang<select data-s="from" disabled><option value="${s.from}">${esc(prodById(s.from)?.nama_produk || "Produk")}</option></select></label>
            <label>Produk pengganti<select data-s="to"><option value="">Pilih produk pengganti...</option>${candidates(s.from).map(p => `<option value="${p.id}" ${Number(s.to) === Number(p.id) ? "selected" : ""}>${esc(p.nama_produk)} · stok ${fmt(stokOf(p.id)?.jumlah)} ${esc(p.satuan_jual)}</option>`).join("")}</select></label>
            <label>Jumlah diganti<input data-s="qty" type="number" min="1" max="${s.maxQty || s.qty}" step="1" value="${s.qty}"></label></div>`).join("")}</div>`;
      }).join("") || `<p class="muted">Tambahkan paket atau produk satuan.</p>`;
      $("#v2Lines").querySelectorAll('[data-f="harga"]').forEach(input => {
        const L = lines.find(x => x.id === Number(input.closest(".v2-line")?.dataset.id));
        if (!(L && isMlLine(L) && L.unit === "ml")) bindMoneyInput(input);
      });
      update();
    };
    const toPayload = () => lines.map(L => {
      const o = { tipe: L.tipe, jumlah: qtyBase(L), harga_satuan: lineHargaValue(L), kemasan_bahan_id: L.tipe === "paket" && (L.kemasan) ? Number(L.kemasan) : null, jumlah_kemasan: Number(L.jumlah_kemasan || 1), substitusi: L.subs.filter(s => s.from && s.to && Number(s.qty) > 0).map(s => ({ produk_id: Number(s.from), pengganti_id: Number(s.to), jumlah: Number(s.qty) })) };
      if (L.tipe === "paket") o.paket_id = Number(L.ref); else o.produk_id = Number(L.ref); return o; });
    const orderAmount = () => f.elements.kanal.value === "langsung" || !f.elements.order_amount.value.trim() ? null : moneyValue(f.elements.order_amount.value);
    const syncFlashSale = (subtotal, oa) => {
      const el = f.elements.flash_sale;
      f.elements.order_amount.disabled = f.elements.kanal.value === "langsung";
      el.readOnly = oa !== null;
      if (oa !== null) { el.value = Math.max(0, Math.round(subtotal - oa)).toLocaleString("id-ID"); el.dataset.auto = "1"; }
      else {
        const potongan = f.elements.kanal.value !== "shopeefood" ? 0 : lines.reduce((n, L) => {
          const fs = L.tipe === "paket" ? moneyValue(salesPrefs.flashPaket?.[String(L.ref)] || "") : 0;
          return n + (fs > 0 ? Math.max(0, lineHargaValue(L) - fs) * qtyBase(L) : 0);
        }, 0);
        el.value = Math.round(potongan).toLocaleString("id-ID"); el.readOnly = true;
      }
    };
    const update = () => {
      const m = needs(), short = Object.entries(m).filter(([id, n]) => n > Number(stokOf(id)?.jumlah || 0) + 1e-9);
      const kmNeed = {};
      lines.forEach(L => { if (L.tipe !== "paket") return; const kid = Number(L.kemasan || 0); if (kid) kmNeed[kid] = (kmNeed[kid] || 0) + Number(L.jumlah_kemasan || 1) * (Number(L.qty) || 0); });
      const autoKm = autoPackagingNeeds();
      Object.entries(autoKm).forEach(([id, qty]) => { kmNeed[id] = (kmNeed[id] || 0) + Number(qty); });
      const shortKm = Object.entries(kmNeed).filter(([id, n]) => n > Number(bahan.find(x => Number(x.id) === Number(id))?.jumlah || 0) + 1e-9);
      renderOuterBagControl();
      const autoKmInfo = Object.entries(autoKm).map(([id, qty]) => { const b = bahan.find(x => Number(x.id) === Number(id)); return `${esc(b?.nama || "Perlengkapan")}: ${displayStock(qty, b?.satuan || "")}`; });
      $("#v2AutoPackagingInfo").innerHTML = autoKmInfo.length ? `Otomatis terpakai: ${autoKmInfo.join(" · ")}` : "Perlengkapan pempek satuan: dus dan isi per dus; plastik dan sendok per set 4 pcs.";
      const bn = bahanNeeds(), shortBh = Object.entries(bn).filter(([id, n]) => n > Number(bahan.find(x => Number(x.id) === Number(id))?.jumlah || 0) + 1e-9);
      const notices = [];
      if (shortBh.length) notices.push(shortBh.map(([id, n]) => { const b = bahan.find(x => Number(x.id) === Number(id)); return `Stok bahan ${esc(b?.nama || "?")} akan menjadi minus: tersedia ${displayStock(b?.jumlah || 0, b?.satuan || "")}, pemakaian ${displayStock(n, b?.satuan || "")}.`; }).join("<br>"));
      if (short.length) notices.push(`${short.map(([id, n]) => `Stok ${esc(prodById(id)?.nama_produk)} akan menjadi minus: tersedia ${fmt(stokOf(id)?.jumlah)}, terjual ${fmt(n)} ${esc(prodById(id)?.satuan_jual || "")}.`).join("<br>")}<br>Penjualan tetap dapat disimpan; stok akan tercatat negatif sampai ada produksi atau stok masuk.`);
      if (shortKm.length) notices.push(`${shortKm.map(([id, n]) => { const b = bahan.find(x => Number(x.id) === Number(id)); const kategori = b?.kategori_stok || (b?.is_kemasan ? "kemasan" : "bahan_baku"); const label = kategori === "kemasan" ? "Stok kemasan" : kategori === "perlengkapan_penjualan" ? "Stok perlengkapan" : "Stok bahan"; return `${label} ${esc(b?.nama || "?")} akan menjadi minus: tersedia ${displayStock(b?.jumlah || 0,b?.satuan || "")}, pemakaian ${displayStock(n, b?.satuan || "")}.`; }).join("<br>")}`);
      const bukanKemasan = Object.keys(autoKm).map(id => bahan.find(x => Number(x.id) === Number(id))).filter(b => b && !b.is_kemasan);
      if (bukanKemasan.length) notices.push(`Pindahkan ${bukanKemasan.map(b => esc(b.nama)).join(", ")} ke kategori Perlengkapan penjualan di menu Stok Bahan agar penjualan bisa disimpan.`);
      const totalDus = lines.reduce((n, L) => n + (L.tipe === "paket" && L.ref ? (Number(L.qty) || 0) * Math.max(1, Number(L.jumlah_kemasan) || 1) : 0), 0) + directPempekDusQty();
      if (totalDus > 6 && outerBagMode === "auto") notices.push("Lebih dari 6 dus: pilih ukuran kantong plastik luar secara manual.");
      $("#v2Short").innerHTML = notices.length ? `<div class="notice error">${notices.join("<br>")}</div>` : "";
      const subtotal = lines.reduce((n, L) => n + qtyBase(L) * lineHargaValue(L), 0);
      const oa = orderAmount(); syncFlashSale(subtotal, oa);
      const hppP = Object.entries(m).reduce((n, [id, q]) => n + Math.max(q, 0) * Number(stokOf(id)?.hpp_rata_rata || 0), 0);
      const hppKPrimary = lines.reduce((n, L) => { if (L.tipe !== "paket") return n; const kid = Number(L.kemasan || 0); const b = bahan.find(x => Number(x.id) === kid); return n + (b && !b.tanpa_hpp ? (Number(L.jumlah_kemasan || 1) * (Number(L.qty) || 0) * Number(b.harga_rata_rata)) : 0); }, 0);
      const hppKAuto = Object.entries(autoKm).reduce((n, [id, qty]) => { const b = bahan.find(x => Number(x.id) === Number(id)); return n + (b && !b.tanpa_hpp ? Number(qty) * Number(b.harga_rata_rata || 0) : 0); }, 0);
      const hppK = hppKPrimary + hppKAuto;
      const hppB = Object.entries(bn).reduce((n, [id, q]) => { const b = bahan.find(x => Number(x.id) === Number(id)); return n + (b && !b.tanpa_hpp ? q * Number(b.harga_rata_rata) : 0); }, 0);
      const flash = moneyValue(f.elements.flash_sale.value), voucher = moneyValue(f.elements.diskon.value), dsk = flash + voucher, pct = f.elements.kanal.value === "langsung" ? 0 : Number(f.elements.komisi_persen.value || 0), total = subtotal - dsk, kms = Math.round(total * pct) / 100, laba = total - hppP - hppK - hppB - kms;
      const autoCuko = cukoAutoQty();
      $("#v2Preview").innerHTML = `<h3>Perhitungan transaksi</h3><div class="list-row"><span>Subtotal</span><b>${rupiah(subtotal)}</b></div><div class="list-row"><span>Potongan Flash Sale</span><b>${rupiah(flash)}</b></div><div class="list-row"><span>Diskon/voucher resto</span><b>${rupiah(voucher)}</b></div><div class="list-row"><span>Total penjualan</span><b>${rupiah(total)}</b></div>
        ${autoCuko > 0 ? `<div class="list-row"><span>Cuko otomatis untuk pempek tambahan</span><b>${fmt(autoCuko)} ml</b></div>` : ""}
        <div class="list-row"><span>Estimasi HPP produk (termasuk Cuko)</span><b>${rupiah(hppP)}</b></div><div class="list-row"><span>Estimasi biaya seluruh kemasan (dus, plastik, kantong)</span><b>${rupiah(hppK)}</b></div>${hppB > 0 || Object.keys(bn).length ? `<div class="list-row"><span>Estimasi biaya bahan komponen</span><b>${rupiah(hppB)}</b></div>` : ""}<div class="list-row"><span>Komisi platform (${fmt(pct)}%)</span><b>${rupiah(kms)}</b></div>
        <div class="list-row"><span>Estimasi laba bersih</span><b class="${laba < 0 ? "red-text" : ""}">${rupiah(laba)}</b></div><small class="muted">Nilai final dihitung database.</small>`;
    };
    $("#v2OuterBag").addEventListener("change", e => {
      if (e.target.value === "auto") { outerBagMode = "auto"; outerBagManualId = null; }
      else if (e.target.value === "") { outerBagMode = "none"; outerBagManualId = null; }
      else { outerBagMode = "manual"; outerBagManualId = Number(e.target.value); }
      update();
    });
    $("#v2AddPaket").onclick = () => newLine("paket"); $("#v2AddProduk").onclick = () => newLine("produk");
    // ---- Kartu paket cepat: jumlah slot bisa ditambah/dihapus; awal 12 slot ----
    const SLOT_KEY = "amah_penjualan_slots_v1", SLOT_N = 12, aktif = () => paket.filter(p => p.aktif);
    let slots; try { slots = JSON.parse(localStorage.getItem(SLOT_KEY) || "null"); } catch (_) { slots = null; }
    if (!Array.isArray(slots)) slots = aktif().slice(0, SLOT_N).map(p => String(p.id));
    slots = Array.from({ length: slots.length || SLOT_N }, (_, i) => { const id = slots[i]; return id && aktif().some(p => String(p.id) === String(id)) ? String(id) : ""; });
    let editSlot = -1;
    const saveSlots = () => { try { localStorage.setItem(SLOT_KEY, JSON.stringify(slots)); } catch (_) {} };
    const tersedia = id => { const ks = paketKomp.filter(k => Number(k.paket_id) === Number(id)); if (!ks.length) return null; return Math.max(0, Math.min(...ks.map(k => Math.floor((Number(k.bahan_id ? bahan.find(x => Number(x.id) === Number(k.bahan_id))?.jumlah : stokOf(k.produk_id)?.jumlah) || 0) / (Number(k.jumlah) || 1))))); };
    const drawSlots = () => {
      $("#v2SlotCount").textContent = `${slots.length} slot`;
      $("#v2Slots").innerHTML = slots.map((id, i) => {
        const p = id ? paket.find(x => String(x.id) === String(id)) : null;
        const head = `<div class="slot-head"><span>Slot ${i + 1}</span><span class="slot-actions"><button type="button" class="slot-edit" data-edit="${i}" title="Ganti paket" aria-label="Ganti paket slot ${i + 1}">✎</button></span></div>`;
        if (editSlot === i) return `<article class="paket-slot">${head}<select data-slotsel="${i}"><option value="">Kosongkan slot</option>${aktif().map(x => `<option value="${x.id}" ${String(x.id) === String(id) ? "selected" : ""}>${esc(x.nama)}</option>`).join("")}</select></article>`;
        if (!p) return `<article class="paket-slot empty">${head}<button type="button" class="slot-pick" data-edit="${i}"><strong>+ Pilih paket</strong><small>Slot kosong</small></button></article>`;
        const t = tersedia(p.id);
        return `<article class="paket-slot pos-photo-card">${head}${p.foto_path ? `<img class="pos-card-photo" src="${esc(fotoKatalogUrl(p.foto_path))}" alt="${esc(p.nama)}" loading="lazy">` : `<div class="pos-card-photo pos-card-placeholder">📦</div>`}<button type="button" class="slot-pick" data-pick="${p.id}"><strong>${esc(p.nama)}</strong><small>${hargaPaketUntuk(p, f.elements.kanal.value) > 0 ? rupiah(hargaPaketUntuk(p, f.elements.kanal.value)) : "Harga belum diatur"} · ${t === null ? "komponen kosong" : `tersedia ${fmt(t)}`}</small></button></article>`;
      }).join("");
    };
    const addPaketLine = id => {
      const p = paket.find(x => String(x.id) === String(id)); if (!p) return;
      const ex = lines.find(L => L.tipe === "paket" && String(L.ref) === String(id));
      if (ex) { const oldQty = Number(ex.qty) || 0; ex.qty = String(oldQty + 1); }
      else { const h = hargaPaketUntuk(p, f.elements.kanal.value); lines.push({ id: ++uid, tipe: "paket", ref: String(id), qty: 1, unit: "ml", harga: h > 0 ? h : "", subs: [], kemasan: salesPrefs.kemasan || "", jumlah_kemasan: 1, kemasanManual: false }); }
      drawLines(); $("#v2Lines").scrollIntoView({ behavior: "smooth", block: "nearest" });
    };
    // ---- Hapus slot: tombol membuka daftar pilihan slot yang akan dihapus ----
    const slotPicker = (btnSel, boxSel, getSlots, nameOf, afterDelete) => {
      const btn = $(btnSel), box = $(boxSel);
      const close = () => { box.hidden = true; btn.setAttribute("aria-expanded", "false"); };
      const draw = () => {
        box.innerHTML = `<strong>Pilih slot yang akan dihapus</strong><div class="slot-del-list">${getSlots().map((id, i) => `<button type="button" data-remove="${i}">Slot ${i + 1}<small>${esc(nameOf(id) || "Kosong")}</small></button>`).join("")}</div><button type="button" class="text-btn" data-remove-cancel>Batal</button>`;
      };
      btn.addEventListener("click", () => { if (!box.hidden) return close(); draw(); box.hidden = false; btn.setAttribute("aria-expanded", "true"); });
      box.addEventListener("click", e => {
        if (e.target.closest("[data-remove-cancel]")) return close();
        const item = e.target.closest("[data-remove]"); if (!item) return;
        const list = getSlots(), i = Number(item.dataset.remove);
        if (list.length <= 1) { msg("Minimal harus ada 1 slot.", true); return; }
        if (list[i] && !confirm(`Hapus slot ${i + 1} (${nameOf(list[i])})? Data di katalog tidak ikut terhapus.`)) return;
        list.splice(i, 1); close(); afterDelete();
      });
      return close;
    };
    const closePaketPicker = slotPicker("#v2DelSlot", "#v2DelPicker", () => slots, id => paket.find(x => String(x.id) === String(id))?.nama, () => { editSlot = -1; saveSlots(); drawSlots(); });
    // ---- Katalog produk satuan: 12 slot yang dapat diatur pemilik, terpisah dari data master produk ----
    const PRODUCT_SLOT_KEY = "amah_penjualan_produk_slots_v1", PRODUCT_SLOT_N = 12;
    const produkAktifJual = () => produk.filter(x => x.aktif !== false && x.satuan_jual !== "ml");
    let productSlots;
    try { productSlots = JSON.parse(localStorage.getItem(PRODUCT_SLOT_KEY) || "null"); } catch (_) { productSlots = null; }
    if (!Array.isArray(productSlots)) productSlots = produkAktifJual().slice(0, PRODUCT_SLOT_N).map(p => String(p.id));
    productSlots = Array.from({ length: productSlots.length || PRODUCT_SLOT_N }, (_, i) => {
      const id = productSlots[i];
      return id && produkAktifJual().some(p => String(p.id) === String(id)) ? String(id) : "";
    });
    let editProductSlot = -1, productSearch = "";
    const saveProductSlots = () => { try { localStorage.setItem(PRODUCT_SLOT_KEY, JSON.stringify(productSlots)); } catch (_) {} };
    const drawProductCatalog = () => {
      $("#posProductSlotCount").textContent = `${productSlots.length} slot`;
      const query = productSearch.trim().toLocaleLowerCase();
      const visibleSlots = productSlots.map((id, i) => ({ id, i })).filter(x => {
        if (!query) return true;
        const p = produk.find(y => String(y.id) === String(x.id));
        return p && p.nama_produk.toLocaleLowerCase().includes(query);
      });
      $("#posProductGrid").innerHTML = visibleSlots.map(({ id, i }) => {
        const p = id ? produk.find(x => String(x.id) === String(id) && x.aktif !== false && x.satuan_jual !== "ml") : null;
        const head = `<div class="pos-product-slot-head"><span>Slot ${i + 1}</span><span class="slot-actions"><button type="button" class="slot-edit" data-product-edit="${i}" title="Ganti produk" aria-label="Ganti produk slot ${i + 1}">✎</button></span></div>`;
        if (editProductSlot === i) return `<article class="pos-product-card pos-product-slot-edit">${head}<select data-product-slotsel="${i}"><option value="">Kosongkan slot</option>${produkAktifJual().map(x => `<option value="${x.id}" ${String(x.id) === String(id) ? "selected" : ""}>${esc(x.nama_produk)}</option>`).join("")}</select></article>`;
        if (!p) return `<article class="pos-product-card pos-product-slot-empty">${head}<button type="button" class="pos-product-slot-pick" data-product-edit="${i}"><strong>+ Pilih produk</strong><small>Slot kosong</small></button></article>`;
        return `<article class="pos-product-card pos-product-slot-filled">${head}<button type="button" class="pos-product-slot-add" data-pos-product="${p.id}">${p.foto_path ? `<img src="${esc(fotoKatalogUrl(p.foto_path))}" alt="${esc(p.nama_produk)}" loading="lazy">` : `<span class="pos-product-placeholder">🍽️</span>`}<span class="pos-product-name">${esc(p.nama_produk)}</span><span class="pos-product-meta">${rupiah(hargaStd(p))} · stok ${fmt(stokOf(p.id)?.jumlah)}</span><span class="pos-product-add">+ Tambah</span></button></article>`;
      }).join("") || `<p class="muted">Produk tidak ditemukan pada slot yang dipilih.</p>`;
    };
    $("#posProductGrid").addEventListener("click",e=>{
      const edit=e.target.closest("[data-product-edit]");
      if(edit){editProductSlot=editProductSlot===Number(edit.dataset.productEdit)?-1:Number(edit.dataset.productEdit);drawProductCatalog();return;}
      const card=e.target.closest("[data-pos-product]");if(!card)return;
      const id=Number(card.dataset.posProduct),ex=lines.find(L=>L.tipe==="produk"&&Number(L.ref)===id);
      if(ex)ex.qty=String((Number(ex.qty)||0)+1);
      else{const p=prodById(id);lines.push({id:++uid,tipe:"produk",ref:String(id),qty:1,unit:"pcs",harga:String(hargaStd(p)||0),subs:[],kemasan:"",jumlah_kemasan:1,kemasanManual:false});}
      drawLines();
    });
    $("#posProductGrid").addEventListener("change",e=>{
      const i=e.target.dataset.productSlotsel;if(i===undefined)return;
      productSlots[Number(i)]=e.target.value;editProductSlot=-1;saveProductSlots();drawProductCatalog();
    });
    const closeProductPicker = slotPicker("#posDelProductSlot", "#posDelPicker", () => productSlots, id => produk.find(x => String(x.id) === String(id))?.nama_produk, () => { editProductSlot = -1; saveProductSlots(); drawProductCatalog(); });
    $("#posAddProductSlot").addEventListener("click",()=>{closeProductPicker();productSlots.push("");productSearch="";$("#posProductSearch").value="";editProductSlot=-1;saveProductSlots();drawProductCatalog();});
    $("#posProductSearch").addEventListener("input",e=>{productSearch=e.target.value;drawProductCatalog();});
    drawProductCatalog();
    $("#v2Slots").addEventListener("click", e => {
      const ed = e.target.closest("[data-edit]"), pk = e.target.closest("[data-pick]");
      if (ed)  { editSlot = editSlot === Number(ed.dataset.edit) ? -1 : Number(ed.dataset.edit); drawSlots(); }
      else if (pk) addPaketLine(pk.dataset.pick);
    });
    $("#v2Slots").addEventListener("change", e => { const i = e.target.dataset.slotsel; if (i === undefined) return; slots[Number(i)] = e.target.value; editSlot = -1; saveSlots(); drawSlots(); });
    $("#v2AddSlot").addEventListener("click", () => { closePaketPicker(); slots.push(""); editSlot = -1; saveSlots(); drawSlots(); });
    drawSlots();
    f.elements.komisi_persen.value = "0";
    bindMoneyInput(f.elements.diskon);
    bindMoneyInput(f.elements.flash_sale);
    bindMoneyInput(f.elements.order_amount);
    $("#v2FlashPrices").innerHTML = paket.filter(p => p.aktif).map(p => `<label>${esc(p.nama)}<input data-flash="${p.id}" type="text" inputmode="numeric" value="${esc(salesPrefs.flashPaket?.[String(p.id)] || "")}" placeholder="Kosong = tidak Flash Sale"></label>`).join("");
    $("#v2FlashPrices").addEventListener("input", e => {
      const id = e.target.dataset.flash; if (!id) return;
      salesPrefs.flashPaket ||= {}; salesPrefs.flashPaket[id] = e.target.value.trim(); saveSalesPrefs(); update();
    });
    f.elements.order_amount.addEventListener("input", update);
    f.elements.flash_sale.addEventListener("input", update);
    f.elements.diskon.addEventListener("input", update);
    const syncChannelPrices = () => {
      const kanal = f.elements.kanal.value;
      f.elements.komisi_persen.value = String(kanal === "langsung" ? 0 : komisiUntuk(kanal));
      lines.forEach(L => { if (L.tipe === "paket") { const h = lineHarga(L); L.harga = h > 0 ? String(h) : ""; } });
      drawSlots(); drawLines();
    };
    f.elements.kanal.addEventListener("change", () => { syncChannelPrices(); });
    f.elements.komisi_persen.disabled = true;
    const lineOf = el => lines.find(L => L.id === Number(el.closest(".v2-line")?.dataset.id));
    $("#v2Lines").addEventListener("input", e => { const L = lineOf(e.target); if (!L) return; const s = e.target.dataset.s, fl = e.target.dataset.f;
      if (fl === "qty" || fl === "harga" || fl === "jumlah_kemasan") {
        if (fl === "jumlah_kemasan") L.kemasanManual = true;
        L[fl] = e.target.value;
        if (fl === "harga" && L.tipe === "produk" && !isMlLine(L)) {
          salesPrefs.hargaProduk ||= {};
          salesPrefs.hargaProduk[String(L.ref)] = String(e.target.value ?? "");
          saveSalesPrefs();
        }
        // Simpan jumlah Cuko terakhir dalam ml agar otomatis dipakai pada penjualan berikutnya.
        if (fl === "qty" && isMlLine(L) && L.unit === "ml") {
          salesPrefs.cukoJumlah ||= {};
          salesPrefs.cukoJumlah[String(L.ref)] = String(e.target.value ?? "");
          saveSalesPrefs();
        }
        update();
      }
      if (s === "qty") { const sub = L.subs[Number(e.target.closest(".v2-sub").dataset.i)]; sub.qty = e.target.value; sub.customQty = true; update(); } });
    $("#v2Lines").addEventListener("change", e => { const L = lineOf(e.target); if (!L) return; const fl = e.target.dataset.f, s = e.target.dataset.s; if (fl === "harga" && isMlLine(L) && L.unit === "ml") { salesPrefs.cukoHarga ||= {}; salesPrefs.cukoHarga[String(L.ref)] = String(e.target.value ?? ""); saveSalesPrefs(); }
      if (fl === "harga" && L.tipe === "produk" && !isMlLine(L)) { salesPrefs.hargaProduk ||= {}; salesPrefs.hargaProduk[String(L.ref)] = String(e.target.value ?? ""); saveSalesPrefs(); }
      if (fl === "ref") { L.ref = e.target.value; L.subs = []; const h = lineHarga(L); L.harga = h > 0 ? h : (L.tipe === "produk" ? (salesPrefs.hargaProduk?.[String(L.ref)] || "") : ""); const selectedProduct = prodById(L.ref); if (L.tipe === "produk" && isMl(selectedProduct)) { salesPrefs.cukoHarga ||= {}; const remembered = salesPrefs.cukoHarga[String(L.ref)]; if (remembered !== undefined && remembered !== null && remembered !== "") L.harga = remembered; else if (!(Number(L.harga) > 0)) L.harga = 100; salesPrefs.cukoJumlah ||= {}; const rememberedQty = salesPrefs.cukoJumlah[String(L.ref)]; if (rememberedQty !== undefined && rememberedQty !== null && Number(rememberedQty) > 0) L.qty = rememberedQty; } const pk = paket.find(p => Number(p.id) === Number(L.ref)); L.kemasan = L.tipe === "paket" ? (salesPrefs.kemasan || "") : ""; L.jumlah_kemasan = 1; L.kemasanManual = false; drawLines(); }
      if (fl === "kemasan") { L.kemasan = e.target.value; salesPrefs.kemasan = e.target.value; saveSalesPrefs(); update(); }
      if (fl === "unit") {
        const oldPricePerMl = lineHargaValue(L);
        L.unit = e.target.value;
        const p = prodById(L.ref);
        if (hargaStd(p) > 0) L.harga = L.unit === "botol" ? hargaStd(p) * 1000 : hargaStd(p);
        else L.harga = L.unit === "botol" ? oldPricePerMl * 1000 : oldPricePerMl;
        if (L.unit === "ml" && isMlLine(L)) {
          const rememberedQty = salesPrefs.cukoJumlah?.[String(L.ref)];
          if (rememberedQty !== undefined && Number(rememberedQty) > 0) L.qty = rememberedQty;
        }
        drawLines();
      }
      if (fl === "qty" && L.tipe === "paket") drawLines();
      if (s === "from" || s === "to") { const sub = L.subs[Number(e.target.closest(".v2-sub").dataset.i)]; sub[s] = e.target.value; if (s === "from") sub.to = ""; drawLines(); } });
    $("#v2Lines").addEventListener("input", e => { const L = lineOf(e.target); if (!L || e.target.dataset.f !== "harga") return; if (isMlLine(L) && L.unit === "ml") { salesPrefs.cukoHarga ||= {}; salesPrefs.cukoHarga[String(L.ref)] = String(e.target.value ?? ""); } else if (L.tipe === "produk") { salesPrefs.hargaProduk ||= {}; salesPrefs.hargaProduk[String(L.ref)] = String(e.target.value ?? ""); } saveSalesPrefs(); });
    $("#v2Lines").addEventListener("click", e => { const a = e.target.dataset.act, L = lineOf(e.target); if (!a || !L) return;
      if (a === "del") { lines = lines.filter(x => x !== L); drawLines(); }
      if (a === "addsub") { /* substitusi dibuat otomatis dari komponen yang kekurangan stok */ }
      if (a === "delsub") { L.subs.splice(Number(e.target.dataset.i), 1); drawLines(); } });
    f.onsubmit = async e => {
      e.preventDefault(); if (v2Busy) return;
      if (!lines.length || lines.some(L => !L.ref || !(qtyBase(L) > 0) || L.harga === "" || lineHargaValue(L) < 0)) { msg("Lengkapi produk/paket, jumlah, dan harga pada setiap baris.", true); return; }
      if (lines.some(L => L.tipe === "paket" && !L.kemasan)) { msg("Pilih Dus Kotak, Twin Bowl, atau Paper Bowl untuk setiap paket.", true); return; }
      const payload = toPayload();
      if (payload.some(o => !dec(o.jumlah, 3) || !dec(o.harga_satuan, 2) || (o.tipe === "paket" && !Number.isInteger(o.jumlah)))) { msg("Jumlah maksimal 3 desimal (paket bilangan bulat), harga maksimal 2 desimal. Harga per botol Cuko harus kelipatan Rp10.", true); return; }
      // Kekurangan stok tidak memblokir penjualan. Database tetap mencatat seluruh pemakaian dan HPP.
      update();
      const flash = moneyValue(f.elements.flash_sale.value), voucher = moneyValue(f.elements.diskon.value), dsk = flash + voucher, pct = f.elements.kanal.value === "langsung" ? 0 : Number(f.elements.komisi_persen.value || 0), subtotal = payload.reduce((n, o) => n + o.jumlah * o.harga_satuan, 0), totalAfterDiscount = subtotal - dsk, kms = Math.round(totalAfterDiscount * pct) / 100;
      const oa = orderAmount();
      if (oa !== null && !(oa > 0 && oa <= subtotal)) { msg("Order Amount harus lebih dari 0 dan tidak melebihi subtotal.", true); return; }
      if (![flash, voucher].every(n => Number.isInteger(n) && n >= 0) || dsk > subtotal || !Number.isFinite(pct) || pct < 0 || pct > 100) { msg("Diskon harus Rupiah yang valid dan tidak melebihi subtotal; komisi harus 0–100%.", true); return; }
      if (lines.some(L => L.tipe === "paket" && L.kemasan && (!Number.isInteger(Number(L.jumlah_kemasan || 1)) || Number(L.jumlah_kemasan || 1) < 1))) { msg("Jumlah kemasan per paket harus bilangan bulat minimal 1.", true); return; }
      const nSub = payload.reduce((n, o) => n + o.substitusi.length, 0);
      const kemasanOtomatis = Object.entries(autoPackagingNeeds()).map(([id, jumlah]) => ({ bahan_id: Number(id), jumlah: Number(jumlah) }));
      if (!confirm(`Simpan penjualan (${payload.length} baris${nSub ? `, ${nSub} substitusi` : ""})? Komisi ${fmt(pct)}% = ${rupiah(kms)}. Stok produk, perlengkapan dus, plastik, sendok, dan kantong luar akan dipotong otomatis.`)) return;
      v2Busy = true; const btn = $("#v2Save"); btn.disabled = true; btn.textContent = "Menyimpan...";
      const { data, error } = await db.rpc("catat_penjualan_v2_otomatis_cuko", { p_kanal: f.elements.kanal.value, p_baris: payload, p_kemasan: kemasanOtomatis, p_diskon: dsk, p_komisi: kms, p_catatan: [f.elements.catatan.value.trim(), flash > 0 ? `Flash Sale ${rupiah(flash)}, voucher resto ${rupiah(voucher)}` : ""].filter(Boolean).join(" | ") || null });
      v2Busy = false; if (error) { btn.disabled = false; btn.textContent = "Simpan penjualan"; msg("Penjualan gagal disimpan: " + error.message, true); return; }
      await loadAll(); await renderSalesV2(); msg(`Penjualan #${data} berhasil dicatat.`);
    };
    drawLines();
    f.elements.komisi_persen.disabled = f.elements.kanal.value === "langsung";
    const hs = hist.data || [], ids = hs.map(h => h.id);
    const [b, it, km] = ids.length ? await Promise.all([db.from("penjualan_v2_baris").select("*").in("penjualan_id", ids).order("id"), db.from("penjualan_v2_item").select("*").in("penjualan_id", ids).order("id"), db.from("penjualan_v2_kemasan").select("*").in("penjualan_id", ids)]) : [{ data: [] }, { data: [] }, { data: [] }];
    $("#v2Hist").innerHTML = hs.map(h => `<details class="production-record"><summary><span><b>V2 #${h.id} · ${esc(h.kanal)}</b><small>${new Date(h.dibuat_pada).toLocaleString("id-ID")}</small></span><b>${rupiah(h.total_penjualan)}</b></summary>
      <div class="production-meta"><span>Subtotal: <b>${rupiah(h.subtotal)}</b></span><span>Diskon: <b>${rupiah(h.diskon)}</b></span><span>HPP produk: <b>${rupiah(h.total_hpp_produk)}</b></span><span>Kemasan: <b>${rupiah(h.total_hpp_kemasan)}</b></span><span>Komisi: <b>${rupiah(h.komisi_platform)}</b></span><span>Laba bersih: <b class="${Number(h.laba_bersih) < 0 ? "red-text" : ""}">${rupiah(h.laba_bersih)}</b></span>${h.catatan ? `<span>Catatan: ${esc(h.catatan)}</span>` : ""}</div>
      ${(b.data || []).filter(x => x.penjualan_id === h.id).map(x => `<div class="list-row"><span><b>${esc(x.nama_snapshot)}</b><small>${fmt(x.jumlah)} × ${rupiah(x.harga_satuan)}${x.harga_standar_snapshot != null && Number(x.harga_standar_snapshot) !== Number(x.harga_satuan) ? ` (harga standar ${rupiah(x.harga_standar_snapshot)})` : ""}</small></span><b>${rupiah(x.subtotal)}</b></div>
        ${(it.data || []).filter(i => i.baris_id === x.id).map(i => `<div class="list-row sub-row"><span>↳ ${esc(i.nama_produk_snapshot)}${i.nama_diminta_snapshot ? ` <span class="tag amber">pengganti ${esc(i.nama_diminta_snapshot)}</span>` : ""}</span><b>${fmt(i.jumlah)} ${esc(i.satuan_snapshot)} · HPP ${rupiah(i.nilai_hpp)}</b></div>`).join("")}`).join("")}
      ${(km.data || []).filter(x => x.penjualan_id === h.id).map(x => `<div class="list-row"><span>Kemasan: ${esc(x.nama_snapshot)}</span><b>${fmt(x.jumlah)} ${esc(unitLabel(x.satuan_snapshot))} · ${rupiah(x.nilai_hpp)}</b></div>`).join("")}</details>`).join("") || `<p class="muted">Belum ada transaksi V2.</p>`;
  }

  // ---------------------------------------------------------------- Laporan
  const csvEsc = v => { const s = String(v ?? ""); return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const fmtTgl = s => s ? new Date(s).toLocaleString("id-ID", { dateStyle: "short", timeStyle: "short" }) : "-";
  async function tryRows(q) { const r = await q; return r.error ? { data: [], error: r.error } : r; }
  // Baca seluruh riwayat dengan paginasi agar saldo seumur riwayat tidak terpotong batas 1.000 baris Supabase.
  async function fetchAllRows(buildQuery) {
    const rows = []; let offset = 0; const pageSize = 1000;
    while (true) {
      const { data, error } = await buildQuery().range(offset, offset + pageSize - 1);
      if (error) throw error;
      const batch = data || []; rows.push(...batch);
      if (batch.length < pageSize) break;
      offset += pageSize;
    }
    return rows;
  }
  // Saldo kas aktual: seluruh penjualan masuk, pembelian aktif keluar, ditambah pengeluaran dan penarikan.
  // HPP tidak dikurangi lagi dari kas karena pembelian bahan sudah menjadi arus kas keluar.
  async function loadCashSummary() {
    const cfg = await db.from("pengaturan_kas").select("saldo_awal,mulai_pencatatan_pada,diperbarui_pada").eq("id", true).single();
    if (cfg.error) throw cfg.error;
    const baseline = cfg.data.mulai_pencatatan_pada || cfg.data.diperbarui_pada;
    const [oldSales, newSales, purchases, mutations] = await Promise.all([
      fetchAllRows(() => db.from("penjualan").select("id,total_penjualan,laba_bersih,dibuat_pada").gte("dibuat_pada", baseline).order("id", { ascending: true })),
      fetchAllRows(() => db.from("penjualan_v2").select("id,total_penjualan,laba_bersih,dibuat_pada").gte("dibuat_pada", baseline).order("id", { ascending: true })),
      fetchAllRows(() => db.from("hpp_pembelian").select("id,total_pembelian,status,dibuat_pada").eq("status", "aktif").gte("dibuat_pada", baseline).order("id", { ascending: true })),
      fetchAllRows(() => db.from("mutasi_kas").select("id,jenis,kategori,jumlah,tanggal,catatan,dibuat_pada").gte("dibuat_pada", baseline).order("id", { ascending: true }))
    ]);
    const sum = (rows, key) => rows.reduce((n, x) => n + Number(x[key] || 0), 0);
    const masuk = sum(oldSales, "total_penjualan") + sum(newSales, "total_penjualan");
    const belanja = sum(purchases, "total_pembelian");
    const pengeluaran = sum(mutations.filter(x => x.jenis === "pengeluaran"), "jumlah");
    const penarikan = sum(mutations.filter(x => x.jenis === "penarikan"), "jumlah");
    const tambahSaldo = sum(mutations.filter(x => x.jenis === "tambah_saldo"), "jumlah");
    const laba = sum(oldSales, "laba_bersih") + sum(newSales, "laba_bersih");
    const saldoAwal = Number(cfg.data.saldo_awal || 0);
    return { baseline, saldoAwal, masuk, belanja, pengeluaran, penarikan, tambahSaldo, laba, saldo: saldoAwal + masuk + tambahSaldo - belanja - pengeluaran - penarikan };
  }

  async function loadHppFundSummary() {
    const [oldSales, newSales, purchases] = await Promise.all([
      fetchAllRows(() => db.from('penjualan').select('id,total_hpp').order('id', { ascending: true })),
      fetchAllRows(() => db.from('penjualan_v2').select('id,total_hpp').order('id', { ascending: true })),
      fetchAllRows(() => db.from('hpp_pembelian').select('id,total_pembelian,status').eq('status', 'aktif').order('id', { ascending: true }))
    ]);
    const sum = (rows, key) => rows.reduce((n, row) => n + Number(row[key] || 0), 0);
    const alokasiLama = sum(oldSales, 'total_hpp'), alokasiV2 = sum(newSales, 'total_hpp');
    const totalAlokasi = alokasiLama + alokasiV2, totalPembelian = sum(purchases, 'total_pembelian');
    return { alokasiLama, alokasiV2, totalAlokasi, totalPembelian, saldo: totalAlokasi - totalPembelian,
      jumlahPenjualan: oldSales.length + newSales.length, jumlahPembelian: purchases.length };
  }
  const reportDefs = {
    ringkasan: { label: "Ringkasan bisnis", range: true, async run(a, b) {
      const [v1, v2, pb, pr, bh, sj] = await Promise.all([
        tryRows(db.from("penjualan").select("kanal,subtotal,diskon,total_penjualan,total_hpp,komisi_platform,laba_bersih").gte("dibuat_pada", a).lt("dibuat_pada", b)),
        tryRows(db.from("penjualan_v2").select("kanal,subtotal,diskon,total_penjualan,total_hpp,komisi_platform,laba_bersih").gte("dibuat_pada", a).lt("dibuat_pada", b)),
        tryRows(db.from("hpp_pembelian").select("total_pembelian").eq("status", "aktif").gte("dibuat_pada", a).lt("dibuat_pada", b)),
        tryRows(db.from("produksi").select("jumlah_batch").gte("dibuat_pada", a).lt("dibuat_pada", b)),
        tryRows(db.from("bahan_baku").select("nilai_persediaan")), tryRows(db.from("stok_produk_jadi").select("nilai_persediaan"))]);
      const all = [...(v1.data || []), ...(v2.data || [])], S = k => all.reduce((n, x) => n + Number(x[k] || 0), 0);
      const kanal = {}; all.forEach(x => { const k = kanal[x.kanal] ||= { n: 0, omzet: 0, diskon: 0, komisi: 0, hpp: 0, laba: 0 }; k.n++; k.omzet += Number(x.total_penjualan); k.diskon += Number(x.diskon); k.komisi += Number(x.komisi_platform); k.hpp += Number(x.total_hpp); k.laba += Number(x.laba_bersih); });
      const notes = [v1, v2].filter(r => r.error).map(r => r.error.message);
      return { summary: [["Jumlah transaksi", all.length], ["Penjualan bersih", rupiah(S("total_penjualan"))], ["Total HPP (COGS)", rupiah(S("total_hpp"))], ["Diskon", rupiah(S("diskon"))], ["Komisi platform", rupiah(S("komisi_platform"))], ["Laba bersih", rupiah(S("laba_bersih"))],
        ["Pembelian bahan (aktif)", rupiah((pb.data || []).reduce((n, x) => n + Number(x.total_pembelian), 0))], ["Batch produksi", fmt((pr.data || []).reduce((n, x) => n + Number(x.jumlah_batch), 0))],
        ["Persediaan bahan (saat ini)", rupiah((bh.data || []).reduce((n, x) => n + Number(x.nilai_persediaan), 0))], ["Persediaan produk jadi (saat ini)", rupiah((sj.data || []).reduce((n, x) => n + Number(x.nilai_persediaan), 0))]],
        cols: ["Kanal", "Transaksi", "Penjualan bersih", "Diskon", "Komisi", "HPP", "Laba bersih"],
        rows: Object.entries(kanal).map(([k, v]) => [k, v.n, v.omzet, v.diskon, v.komisi, v.hpp, v.laba]), money: [2, 3, 4, 5, 6], note: notes.length ? "Sebagian data tidak terbaca: " + notes.join("; ") : "Penjualan menggabungkan menu Penjualan lama dan Penjualan V2." }; } },
    dana_hpp: { label: "Dana Pembelian HPP", async run() {
      const d = await loadHppFundSummary();
      const saldoLabel = d.saldo < 0 ? `Defisit alokasi ${rupiah(Math.abs(d.saldo))}` : d.saldo > 0 ? `Surplus alokasi ${rupiah(d.saldo)}` : rupiah(0);
      return {
        summary: [["Total alokasi HPP penjualan", rupiah(d.totalAlokasi)], ["Total pembelian bahan aktif", rupiah(d.totalPembelian)], ["Saldo dana HPP", saldoLabel], ["Transaksi penjualan", fmt(d.jumlahPenjualan)], ["Pembelian aktif", fmt(d.jumlahPembelian)]],
        cols: ["Komponen", "Nilai", "Keterangan"],
        rows: [["Alokasi dari penjualan lama", d.alokasiLama, "Akumulasi total_hpp"], ["Alokasi dari penjualan V2", d.alokasiV2, "Akumulasi total_hpp"], ["Total alokasi HPP", d.totalAlokasi, "Penjualan lama + V2"], ["Pembelian bahan aktif", d.totalPembelian, "hpp_pembelian dengan status aktif"], ["Saldo berjalan", d.saldo, "Total alokasi dikurangi pembelian aktif"]],
        money: [1], note: "Saldo ini adalah indikator alokasi dana internal, bukan saldo kas/bank dan tidak mengurangi laba bersih. HPP diambil dari kolom total_hpp pada seluruh transaksi penjualan lama dan V2; pembelian dihitung dari total_pembelian dengan status aktif. Riwayat dibaca seluruhnya dengan paginasi. Fungsi pembatalan penjualan belum ditemukan pada hasil audit fungsi yang dikirim, sehingga laporan mengikuti transaksi penjualan yang masih tersimpan."
      };
    } },
    bahan: { label: "Persediaan bahan baku", async run() {
      const r = await db.from("bahan_baku").select("*").order("nama"); if (r.error) throw r.error;
      const rows = r.data.map(x => [x.nama, Number(x.jumlah), x.satuan, Number(x.stok_minimum), status(x)[0], x.tanpa_hpp ? "Tanpa HPP" : "Dengan HPP", Number(x.harga_rata_rata), Number(x.nilai_persediaan)]);
      return { summary: [["Total nilai persediaan bahan", rupiah(r.data.reduce((n, x) => n + Number(x.nilai_persediaan), 0))], ["Jenis bahan", r.data.length]], cols: ["Bahan", "Stok", "Satuan", "Minimum", "Status", "HPP", "Harga rata-rata", "Nilai"], rows, money: [6, 7] }; } },
    produkjadi: { label: "Persediaan produk jadi", async run() {
      const r = await db.from("stok_produk_jadi").select("*"); if (r.error) throw r.error;
      const rows = produk.map(p => { const s = r.data.find(x => Number(x.produk_id) === Number(p.id)); return [p.nama_produk, productQtyValue(p, s?.jumlah), productQtyUnit(p), productHppPerUnit(p, s?.hpp_rata_rata), Number(s?.nilai_persediaan || 0), p.aktif === false ? "Nonaktif" : "Aktif"]; });
      return { summary: [["Total nilai persediaan produk jadi", rupiah(r.data.reduce((n, x) => n + Number(x.nilai_persediaan), 0))]], cols: ["Produk", "Stok", "Satuan", "HPP/unit", "Nilai", "Status"], rows, money: [3, 4] }; } },
    pengurangan_produk: { label: "Pengurangan stok produk jadi", range: true, async run(a, b) {
      const r = await db.from("transaksi_produk_jadi").select("produk_id,jenis,jumlah,hpp_snapshot,nilai_snapshot,keterangan,dibuat_pada").in("jenis", Object.keys(PENGURANGAN_LABEL)).gte("dibuat_pada", a).lt("dibuat_pada", b).order("dibuat_pada", { ascending: false });
      if (r.error) throw r.error;
      const rows = (r.data || []).map(x => { const p = prodById(x.produk_id); return [fmtTgl(x.dibuat_pada), p?.nama_produk || `Produk #${x.produk_id}`, PENGURANGAN_LABEL[x.jenis] || x.jenis, p ? productQtyValue(p, x.jumlah) : Number(x.jumlah), p ? productQtyUnit(p) : "-", Number(x.hpp_snapshot || 0), Number(x.nilai_snapshot || 0), x.keterangan || "-"]; });
      const total = (r.data || []).reduce((n, x) => n + Number(x.nilai_snapshot || 0), 0);
      const grouped = Object.entries(PENGURANGAN_LABEL).map(([jenis, label]) => [label, (r.data || []).filter(x => x.jenis === jenis).length, rupiah((r.data || []).filter(x => x.jenis === jenis).reduce((n, x) => n + Number(x.nilai_snapshot || 0), 0))]);
      return { summary: [["Jumlah transaksi", (r.data || []).length], ["Total nilai stok berkurang", rupiah(total)], ...grouped.map(x => [`Jumlah · ${x[0]}`, fmt(x[1])]), ...grouped.map(x => [`Nilai · ${x[0]}`, x[2]])], cols: ["Waktu", "Produk", "Alasan", "Jumlah", "Satuan", "HPP/unit", "Nilai HPP keluar", "Keterangan"], rows, money: [5, 6], note: "Laporan ini memisahkan produk kedaluwarsa, konsumsi sendiri, rusak, terbuang, dan lainnya. Gagal produksi tetap dilaporkan pada riwayat produksi. Nilai HPP adalah nilai persediaan yang keluar, bukan arus kas baru dan tidak otomatis mengubah laba penjualan." };
    } },
    pembelian: { label: "Riwayat pembelian", range: true, async run(a, b) {
      const r = await db.from("hpp_pembelian").select("*").gte("dibuat_pada", a).lt("dibuat_pada", b).order("dibuat_pada", { ascending: false }); if (r.error) throw r.error;
      const rows = r.data.map(x => [x.tanggal_pembelian, bahan.find(z => Number(z.id) === Number(x.bahan_id))?.nama || x.bahan_id, `${fmt(x.jumlah_beli)} ${x.satuan_beli}`, Number(x.harga_beli_satuan), Number(x.total_pembelian), x.pemasok || "-", x.status]);
      return { summary: [["Total pembelian aktif", rupiah(r.data.filter(x => x.status === "aktif").reduce((n, x) => n + Number(x.total_pembelian), 0))], ["Jumlah pembelian", r.data.length]], cols: ["Tanggal", "Bahan", "Jumlah", "Harga satuan", "Total", "Pemasok", "Status"], rows, money: [3, 4] }; } },
    produksi: { label: "Riwayat produksi", range: true, async run(a, b) {
      const [p, h] = await Promise.all([db.from("produksi").select("id,nama_produk_snapshot,jumlah_batch,resep_versi_id,dibuat_pada").gte("dibuat_pada", a).lt("dibuat_pada", b).order("dibuat_pada", { ascending: false }), db.from("hasil_produksi_detail").select("*").gte("dibuat_pada", a).lt("dibuat_pada", b)]);
      if (p.error) throw p.error; const hs = h.data || [], rows = [];
      p.data.forEach(x => { const mine = hs.filter(y => Number(y.produksi_id) === Number(x.id)); if (!mine.length) rows.push([fmtTgl(x.dibuat_pada), x.id, x.nama_produk_snapshot, x.jumlah_batch, "-", "-", 0, 0]); mine.forEach(y => rows.push([fmtTgl(x.dibuat_pada), x.id, x.nama_produk_snapshot, x.jumlah_batch, y.nama_produk_snapshot, `${fmt(y.jumlah_layak_jual)} ${y.satuan_jual_snapshot}`, Number(y.total_biaya), Number(y.hpp_per_unit || 0)])); });
      return { summary: [["Jumlah produksi", p.data.length], ["Total batch", fmt(p.data.reduce((n, x) => n + x.jumlah_batch, 0))], ["Total biaya produksi", rupiah(hs.reduce((n, x) => n + Number(x.total_biaya), 0))]], cols: ["Waktu", "Produksi #", "Resep", "Batch", "Produk", "Hasil layak jual", "Total biaya", "HPP/unit"], rows, money: [6, 7] }; } },
    resep: { label: "Riwayat versi resep", async run() {
      const r = await db.from("resep_versi").select("*").order("resep_id").order("nomor_versi", { ascending: false }); if (r.error) throw r.error;
      return { summary: [["Jumlah versi tersimpan", r.data.length]], cols: ["Resep", "Versi", "Tanggal", "Komposisi", "Catatan"], rows: r.data.map(x => [x.nama_produk, x.nomor_versi, fmtTgl(x.dibuat_pada), (x.komposisi || []).map(c => `${c.nama_bahan} ${fmt(c.jumlah)} ${unitLabel(c.satuan)}`).join("; "), x.catatan || ""]) }; } },
    penjualan: { label: "Penjualan", range: true, async run(a, b) {
      const [v1, v2] = await Promise.all([tryRows(db.from("penjualan").select("*").gte("dibuat_pada", a).lt("dibuat_pada", b)), tryRows(db.from("penjualan_v2").select("*").gte("dibuat_pada", a).lt("dibuat_pada", b))]);
      const all = [...(v1.data || []).map(x => ({ ...x, src: "Lama" })), ...(v2.data || []).map(x => ({ ...x, src: "V2" }))].sort((x, y) => new Date(y.dibuat_pada) - new Date(x.dibuat_pada));
      return { summary: [["Transaksi", all.length], ["Penjualan bersih", rupiah(all.reduce((n, x) => n + Number(x.total_penjualan), 0))], ["Laba bersih", rupiah(all.reduce((n, x) => n + Number(x.laba_bersih), 0))]],
        cols: ["Waktu", "Sumber", "No", "Kanal", "Subtotal", "Diskon", "Total", "HPP", "Komisi", "Laba bersih"], rows: all.map(x => [fmtTgl(x.dibuat_pada), x.src, x.id, x.kanal, Number(x.subtotal), Number(x.diskon), Number(x.total_penjualan), Number(x.total_hpp), Number(x.komisi_platform), Number(x.laba_bersih)]), money: [4, 5, 6, 7, 8, 9] }; } },
    kas: { label: "Kas tersedia", async run() {
      const cfg = await db.from("pengaturan_kas").select("saldo_awal,mulai_pencatatan_pada,diperbarui_pada").eq("id", true).single();
      if (cfg.error) throw cfg.error;
      const baseline = cfg.data.mulai_pencatatan_pada || cfg.data.diperbarui_pada;
      const [oldSales, newSales, purchases, mutations] = await Promise.all([
        fetchAllRows(() => db.from("penjualan").select("id,total_penjualan,laba_bersih,dibuat_pada").gte("dibuat_pada", baseline).order("id", { ascending: true })),
        fetchAllRows(() => db.from("penjualan_v2").select("id,total_penjualan,laba_bersih,dibuat_pada").gte("dibuat_pada", baseline).order("id", { ascending: true })),
        fetchAllRows(() => db.from("hpp_pembelian").select("id,total_pembelian,status,dibuat_pada").eq("status", "aktif").gte("dibuat_pada", baseline).order("id", { ascending: true })),
        fetchAllRows(() => db.from("mutasi_kas").select("id,jenis,kategori,jumlah,tanggal,catatan,dibuat_pada").gte("dibuat_pada", baseline).order("id", { ascending: true }))
      ]);
      const sum = (rows, key) => rows.reduce((n, x) => n + Number(x[key] || 0), 0);
      const masuk = sum(oldSales, "total_penjualan") + sum(newSales, "total_penjualan");
      const belanja = sum(purchases, "total_pembelian");
      const pengeluaran = sum(mutations.filter(x => x.jenis === "pengeluaran"), "jumlah");
      const penarikan = sum(mutations.filter(x => x.jenis === "penarikan"), "jumlah");
      const tambahSaldo = sum(mutations.filter(x => x.jenis === "tambah_saldo"), "jumlah");
      const laba = sum(oldSales, "laba_bersih") + sum(newSales, "laba_bersih");
      const saldoAwal = Number(cfg.data.saldo_awal || 0);
      const saldo = saldoAwal + masuk + tambahSaldo - belanja - pengeluaran - penarikan;
      const rows = [
        ...oldSales.map(x => [fmtTgl(x.dibuat_pada), "Penjualan", "Penjualan lama", Number(x.total_penjualan), "Masuk"]),
        ...newSales.map(x => [fmtTgl(x.dibuat_pada), "Penjualan", "Penjualan V2", Number(x.total_penjualan), "Masuk"]),
        ...purchases.map(x => [fmtTgl(x.dibuat_pada), "Pembelian bahan", "Pembelian aktif", Number(x.total_pembelian), "Keluar"]),
        ...mutations.map(x => [x.tanggal, x.jenis === "penarikan" ? "Penarikan pemilik" : x.jenis === "tambah_saldo" ? "Tambah saldo" : "Pengeluaran", [x.kategori, x.catatan].filter(Boolean).join(" · ") || "-", Number(x.jumlah), x.jenis === "tambah_saldo" ? "Masuk" : "Keluar"])
      ].sort((x,y) => new Date(y[0]) - new Date(x[0]));
      return { summary: [["Saldo awal pencatatan", rupiah(saldoAwal)], ["Uang masuk dari penjualan", rupiah(masuk)], ["Tambah saldo", rupiah(tambahSaldo)], ["Belanja bahan", rupiah(belanja)], ["Pengeluaran usaha", rupiah(pengeluaran)], ["Penarikan pemilik", rupiah(penarikan)], ["Saldo kas aktual (Rp)", rupiah(saldo)], ["Laba bersih penjualan", rupiah(laba)]],
        cols: ["Tanggal", "Jenis", "Keterangan", "Jumlah", "Arus"], rows,
        money: [3], note: `Perhitungan dimulai sejak pencatatan kas pertama (${fmtTgl(baseline)}). Tambah saldo menambah kas, bukan omzet atau laba. Pembelian bahan mengurangi kas; HPP tidak dipotong lagi. Penarikan pemilik mengurangi kas, tetapi bukan biaya dan tidak mengurangi laba bersih.` };
    } },
    cogs: { label: "COGS per produk", range: true, async run(a, b) {
      const [it, km, v1, bk] = await Promise.all([tryRows(db.from("penjualan_v2_item").select("produk_id,nama_produk_snapshot,satuan_snapshot,jumlah,nilai_hpp,penjualan_v2!inner(dibuat_pada)").gte("penjualan_v2.dibuat_pada", a).lt("penjualan_v2.dibuat_pada", b)),
        tryRows(db.from("penjualan_v2_kemasan").select("nama_snapshot,satuan_snapshot,jumlah,nilai_hpp,penjualan_v2!inner(dibuat_pada)").gte("penjualan_v2.dibuat_pada", a).lt("penjualan_v2.dibuat_pada", b)), tryRows(db.from("penjualan").select("id").gte("dibuat_pada", a).lt("dibuat_pada", b)),
        tryRows(db.from("penjualan_v2_bahan").select("nama_snapshot,satuan_snapshot,jumlah,nilai_hpp,penjualan_v2!inner(dibuat_pada)").gte("penjualan_v2.dibuat_pada", a).lt("penjualan_v2.dibuat_pada", b))]);
      const ids = (v1.data || []).map(x => x.id), d1 = ids.length ? await tryRows(db.from("penjualan_detail").select("produk_id,nama_produk_snapshot,satuan_snapshot,jumlah,nilai_hpp_snapshot").in("penjualan_id", ids)) : { data: [] };
      const m = {}; (it.data || []).forEach(x => { const k = m[x.nama_produk_snapshot] ||= { u: x.satuan_snapshot, q: 0, c: 0 }; k.q += Number(x.jumlah); k.c += Number(x.nilai_hpp); });
      (d1.data || []).forEach(x => { const k = m[x.nama_produk_snapshot] ||= { u: x.satuan_snapshot, q: 0, c: 0 }; k.q += Number(x.jumlah); k.c += Number(x.nilai_hpp_snapshot); });
      const rows = Object.entries(m).map(([n, v]) => [n, v.q, v.u, v.c, v.q ? v.c / v.q : 0]);
      (km.data || []).forEach(x => rows.push(["Kemasan: " + x.nama_snapshot, Number(x.jumlah), x.satuan_snapshot, Number(x.nilai_hpp), Number(x.jumlah) ? Number(x.nilai_hpp) / Number(x.jumlah) : 0]));
      (bk.data || []).forEach(x => rows.push(["Bahan paket: " + x.nama_snapshot, Number(x.jumlah), x.satuan_snapshot, Number(x.nilai_hpp), Number(x.jumlah) ? Number(x.nilai_hpp) / Number(x.jumlah) : 0]));
      return { summary: [["Total COGS", rupiah(rows.reduce((n, r) => n + r[3], 0))]], cols: ["Produk / bahan", "Terjual", "Satuan", "COGS", "COGS/unit"], rows, money: [3, 4], note: "Berdasarkan snapshot HPP saat transaksi (penjualan lama dan V2)." }; } },
    diskon: { label: "Diskon & komisi platform", range: true, async run(a, b) { const r = await reportDefs.ringkasan.run(a, b);
      return { summary: r.summary.filter(s => /Diskon|Komisi/.test(s[0])), cols: r.cols.filter((_, i) => [0, 1, 3, 4].includes(i)), rows: r.rows.map(x => [x[0], x[1], x[3], x[4]]), money: [2, 3], note: r.note }; } }
  };
  async function renderReports() {
    const page = $("#laporanPage"); if (!isOwner()) return denied(page);
    const now = new Date(), first = new Date(now.getFullYear(), now.getMonth(), 1);
    const openingCfg = await db.from("pengaturan_kas").select("saldo_awal").eq("id", true).single();
    if (openingCfg.error) { page.innerHTML = `<div class="panel"><p class="chart-error">Pengaturan kas gagal dimuat: ${esc(openingCfg.error.message)}</p></div>`; return; }
    page.innerHTML = `<div class="panel"><h2>Laporan bisnis</h2><p class="muted">Semua angka dibaca dari data transaksi yang tersimpan, bukan perkiraan.</p>
      <div class="panel"><h3>Saldo awal kas</h3><p class="muted">Saldo awal simulasi saat ini ${rupiah(openingCfg.data.saldo_awal)}. Jika sudah menghitung uang usaha sebenarnya, masukkan jumlah aktual. Mengubah saldo awal akan memulai ulang perhitungan kas dari waktu penyimpanan.</p>
      <form id="cashOpeningForm" class="form-grid"><label>Saldo kas aktual (Rp)<input name="saldo_awal" type="text" inputmode="numeric" autocomplete="off" value="${Number(openingCfg.data.saldo_awal || 0).toLocaleString("id-ID")}" required></label><div class="editor-actions"><button class="small-btn" type="submit">Simpan saldo awal</button></div></form></div>
      <div class="panel"><h3>Catat mutasi kas</h3><p class="muted">Tambah saldo menambah kas tanpa mengubah omzet atau laba. Pengeluaran dan penarikan pemilik mengurangi kas; penarikan bukan biaya usaha.</p>
      <form id="cashMutationForm" class="form-grid"><label>Jenis<select name="jenis" required><option value="tambah_saldo">Tambah saldo</option><option value="pengeluaran">Pengeluaran usaha</option><option value="penarikan">Penarikan pemilik</option></select></label>
      <label>Kategori<input name="kategori" placeholder="Contoh: gas, listrik, kebutuhan pribadi"></label>
      <label>Jumlah (Rp)<input name="jumlah" type="text" inputmode="numeric" autocomplete="off" required placeholder="Contoh: 50.000"></label>
      <label>Tanggal<input name="tanggal" type="date" value="${localISO(now)}" required></label>
      <label class="full">Catatan<input name="catatan" placeholder="Keterangan tambahan (opsional)"></label>
      <div class="editor-actions"><button class="primary" type="submit">Simpan pencatatan</button></div></form></div>
      <div class="filter-row"><label>Dari<input id="rpFrom" type="date" value="${localISO(first)}"></label>
      <label>Sampai<input id="rpTo" type="date" value="${localISO(now)}"></label>
      <label>&nbsp;<button class="primary" id="rpRun" type="button">Perbarui semua laporan</button></label></div>
      <p class="muted">Semua tabel laporan ditampilkan sekaligus. Rentang tanggal diterapkan pada laporan yang memiliki filter periode; laporan kondisi saat ini tetap menampilkan keadaan terkini.</p></div><div id="rpOut"></div>`;
    let last = null;
    // Format nominal saat diketik: 50000 menjadi 50.000, tanpa mengubah nilai angka yang disimpan.
    const formatNominalInput = input => {
      if (!input || input.dataset.nominalFormatBound) return;
      input.dataset.nominalFormatBound = "1";
      input.type = "text"; input.inputMode = "numeric"; input.autocomplete = "off";
      const format = () => {
        const before = input.value;
        const digitsBeforeCaret = before.slice(0, input.selectionStart ?? before.length).replace(/\D/g, "").length;
        const digits = before.replace(/\D/g, "");
        const formatted = digits ? Number(digits).toLocaleString("id-ID", { maximumFractionDigits: 0 }) : "";
        input.value = formatted;
        let pos = 0, seen = 0;
        while (pos < formatted.length && seen < digitsBeforeCaret) { if (/\d/.test(formatted[pos])) seen++; pos++; }
        try { input.setSelectionRange(pos, pos); } catch (_) {}
      };
      input.addEventListener("input", format);
      if (input.value) format();
    };
    const nominalValue = value => Number(String(value ?? "").replace(/\D/g, "") || 0);
    const openingForm = $("#cashOpeningForm");
    formatNominalInput(openingForm.elements.saldo_awal);
    openingForm.onsubmit = async e => {
      e.preventDefault();
      const amount = nominalValue(openingForm.elements.saldo_awal.value);
      if (!Number.isFinite(amount) || amount < 0) { msg("Saldo awal tidak boleh negatif.", true); return; }
      if (!confirm("Simpan saldo awal? Perhitungan kas akan dimulai ulang dari sekarang.")) return;
      const { error } = await db.from("pengaturan_kas").update({ saldo_awal: amount, mulai_pencatatan_pada: new Date().toISOString(), diperbarui_pada: new Date().toISOString() }).eq("id", true);
      if (error) { msg("Gagal memperbarui saldo awal: " + error.message, true); return; }
      msg("Saldo awal kas berhasil diperbarui. Perhitungan kas dimulai ulang dari sekarang."); await renderReports();
    };
    const cashForm = $("#cashMutationForm");
    formatNominalInput(cashForm.elements.jumlah);
    cashForm.onsubmit = async e => {
      e.preventDefault();
      const f = e.currentTarget, amount = nominalValue(f.elements.jumlah.value);
      if (!Number.isFinite(amount) || amount <= 0) { msg("Jumlah harus lebih dari nol.", true); return; }
      const { error } = await db.from("mutasi_kas").insert({ jenis: f.elements.jenis.value, kategori: f.elements.kategori.value.trim() || null, jumlah: amount, tanggal: f.elements.tanggal.value, catatan: f.elements.catatan.value.trim() || null });
      if (error) { msg("Gagal menyimpan pencatatan kas: " + error.message, true); return; }
      msg("Pencatatan kas berhasil disimpan."); f.reset(); f.elements.tanggal.value = localISO(new Date());
      await run();
    };
    const run = async () => {
      const from = $("#rpFrom").value, to = $("#rpTo").value;
      if (!from || !to || to < from) { msg("Periksa rentang tanggal.", true); return; }
      const a = dayStart(from).toISOString(), nextDay = dayStart(to); nextDay.setDate(nextDay.getDate() + 1);
      const b = nextDay.toISOString();
      const out = $("#rpOut");
      out.innerHTML = `<div class="panel"><p class="muted">Memuat seluruh tabel laporan...</p></div>`;
      const groups = [
        { title: "Ringkasan & Keuangan", keys: ["ringkasan", "kas", "dana_hpp", "penjualan", "diskon", "cogs"] },
        { title: "Persediaan", keys: ["bahan", "produkjadi", "pengurangan_produk"] },
        { title: "Operasional", keys: ["pembelian", "produksi", "resep"] }
      ];
      const moneyFmt = (v, isMoney) => isMoney ? rupiah(v) : typeof v === "number" ? fmt(v) : esc(v);
      out.innerHTML = "";
      for (const group of groups) {
        const heading = document.createElement("section");
        heading.className = "panel";
        heading.innerHTML = `<h2>${esc(group.title)}</h2>`;
        out.appendChild(heading);
        for (const key of group.keys) {
          const def = reportDefs[key];
          const section = document.createElement("section");
          section.className = "panel";
          section.innerHTML = `<h3>${esc(def.label)}</h3><p class="muted">Memuat...</p>`;
          out.appendChild(section);
          try {
            const data = await def.run(def.range ? a : undefined, def.range ? b : undefined);
            const money = new Set(data.money || []);
            const summary = (data.summary || []).length ? `<div class="stats">${data.summary.map(s => `<article class="stat"><span>${esc(s[0])}</span><strong style="font-size:20px">${esc(s[1])}</strong></article>`).join("")}</div>` : "";
            const table = `<div class="table-wrap"><table><thead><tr>${data.cols.map(c => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${data.rows.map(r => `<tr>${r.map((v,i) => `<td>${moneyFmt(v,money.has(i))}</td>`).join("")}</tr>`).join("") || `<tr><td colspan="${data.cols.length}">Tidak ada data pada periode ini.</td></tr>`}</tbody></table></div>`;
            section.innerHTML = `<h3>${esc(def.label)}</h3>${data.note ? `<p class="muted">${esc(data.note)}</p>` : ""}${summary}<div class="editor-actions report-toggle-actions"><button class="small-btn" type="button" data-report-toggle="${key}" aria-expanded="false">▼ Tampilkan laporan</button></div><div data-report-details="${key}" hidden>${table}<div class="editor-actions"><button class="small-btn" type="button" data-report-csv="${key}">Unduh CSV</button></div></div>`;
            const toggle = section.querySelector("[data-report-toggle]");
            const details = section.querySelector("[data-report-details]");
            toggle.onclick = () => {
              const expanded = toggle.getAttribute("aria-expanded") === "true";
              toggle.setAttribute("aria-expanded", String(!expanded));
              details.hidden = expanded;
              toggle.textContent = expanded ? "▼ Tampilkan laporan" : "▲ Sembunyikan laporan";
            };
            section.querySelector("[data-report-csv]").onclick = () => {
              const lines = [data.cols, ...data.rows].map(r => r.map(csvEsc).join(",")).join("\n");
              const url = URL.createObjectURL(new Blob(["\ufeff" + lines], { type: "text/csv;charset=utf-8" }));
              const link = document.createElement("a"); link.href = url; link.download = `laporan_${key}_${def.range ? from : "kini"}_${def.range ? to : ""}.csv`; link.click(); URL.revokeObjectURL(url);
            };
          } catch (err) {
            section.innerHTML = `<h3>${esc(def.label)}</h3><p class="chart-error">Laporan gagal dimuat: ${esc(err.message)}</p>`;
          }
        }
      }
    };
    $("#rpRun").onclick = run;
    run();
  }

  init().catch(e => { $("#loginMessage").textContent = e.message; });
})();

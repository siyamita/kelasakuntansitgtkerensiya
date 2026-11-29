import { createClient } from '@supabase/supabase-js';
import './style.css';

const env = import.meta.env;
const SUPABASE_URL = env.VITE_SUPABASE_URL;
const SUPABASE_KEY = env.VITE_SUPABASE_ANON_KEY;
const root = document.querySelector('#app');

const state = {
  supabase: null,
  user: null,
  profile: null,
  page: 'dashboard',
  materials: [],
  assessments: [],
  submissions: [],
  teacherAssessments: [],
  studentProfiles: {},
  loading: false,
};

const isTeacher = () => state.profile?.role === 'teacher';
const roleLabel = () => isTeacher() ? 'Guru' : 'Siswa';
const initials = (name = 'Pengguna') => name.trim().split(/\s+/).slice(0, 2).map((x) => x[0]?.toUpperCase() || '').join('');
const esc = (value = '') => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const dateLabel = (value, withTime = false) => {
  if (!value) return 'Tidak ditentukan';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Tidak ditentukan';
  return new Intl.DateTimeFormat('id-ID', withTime
    ? { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }
    : { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
};
const fileSize = (bytes) => bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
const toast = (message, kind = 'success') => {
  const old = document.querySelector('.toast');
  if (old) old.remove();
  const node = document.createElement('div');
  node.className = `toast ${kind}`;
  node.innerHTML = `<span class="toast-dot"></span><span>${esc(message)}</span>`;
  document.body.append(node);
  window.setTimeout(() => node.remove(), 3600);
};

function escapeError(error) {
  const message = error?.message || 'Terjadi kesalahan. Silakan coba kembali.';
  if (/Invalid login credentials/i.test(message)) return 'Email atau kata sandi tidak sesuai.';
  if (/Email not confirmed/i.test(message)) return 'Email belum diverifikasi. Periksa kotak masuk email Anda.';
  if (/User already registered/i.test(message)) return 'Email tersebut sudah terdaftar. Silakan masuk.';
  if (/Password should be at least/i.test(message)) return 'Kata sandi terlalu pendek. Gunakan minimal 6 karakter.';
  if (/row-level security/i.test(message)) return 'Akses ditolak oleh aturan keamanan. Pastikan akun dan peran Anda sudah benar.';
  return message;
}

function renderConfigError() {
  root.innerHTML = `
    <main class="config-screen">
      <div class="config-card">
        <div class="brand-mark large">K<span>+</span></div>
        <p class="eyebrow">PERSIAPAN LMS</p>
        <h1>Hubungkan KelasKita ke Supabase</h1>
        <p class="muted">Aplikasi sudah siap, tetapi alamat proyek dan public key Supabase belum diatur.</p>
        <ol class="setup-list">
          <li>Buat proyek di Supabase.</li>
          <li>Salin file <code>.env.example</code> menjadi <code>.env</code>.</li>
          <li>Isi <code>VITE_SUPABASE_URL</code> dan <code>VITE_SUPABASE_ANON_KEY</code>.</li>
          <li>Jalankan SQL pada <code>supabase/schema.sql</code>, lalu mulai ulang server.</li>
        </ol>
        <div class="config-note"><strong>Catatan keamanan:</strong> gunakan project URL dan anon/publishable key. Jangan pernah memasukkan <em>service_role key</em> ke aplikasi browser.</div>
      </div>
    </main>`;
}

function renderAuth(mode = 'login', notice = '') {
  const signup = mode === 'signup';
  root.innerHTML = `
    <main class="auth-layout">
      <section class="auth-visual">
        <div class="visual-top"><div class="brand-lockup"><div class="brand-mark">K<span>+</span></div><span>KelasKita</span></div><span class="visual-pill"><span class="live-dot"></span> Ruang belajar digital</span></div>
        <div class="visual-copy">
          <span class="eyebrow light">EKOSISTEM PEMBELAJARAN AKUNTANSI</span>
          <h1>Belajar lebih terarah.<br><em>Mengajar lebih berdampak.</em></h1>
          <p>Satu ruang untuk membagikan materi, mengerjakan asesmen, dan bertumbuh bersama.</p>
          <div class="visual-features"><div><span class="feature-icon">▤</span><span>Materi terpusat</span></div><div><span class="feature-icon">✓</span><span>Asesmen interaktif</span></div><div><span class="feature-icon">↗</span><span>Umpan balik terarah</span></div></div>
        </div>
        <div class="visual-bottom"><span>Ruang belajar yang menghubungkan guru dan siswa.</span><span>© ${new Date().getFullYear()} KelasKita</span></div>
        <div class="visual-orb orb-one"></div><div class="visual-orb orb-two"></div>
      </section>
      <section class="auth-panel">
        <div class="auth-card">
          <div class="mobile-brand"><div class="brand-mark">K<span>+</span></div><b>KelasKita</b></div>
          <span class="eyebrow">SELAMAT DATANG</span>
          <h2>${signup ? 'Buat akun baru' : 'Masuk ke ruang kelas'}</h2>
          <p class="auth-subtitle">${signup ? 'Daftarkan diri untuk mulai menggunakan KelasKita.' : 'Masukkan akun Anda untuk melanjutkan pembelajaran.'}</p>
          ${notice ? `<div class="inline-alert">${esc(notice)}</div>` : ''}
          <form id="auth-form" class="form-stack">
            ${signup ? `<label>Nama lengkap<input name="full_name" type="text" placeholder="Contoh: Anisa Putri" autocomplete="name" required minlength="2" /></label>` : ''}
            <label>Alamat email<div class="input-icon"><span>✉</span><input name="email" type="email" placeholder="nama@email.com" autocomplete="email" required /></div></label>
            <label>Kata sandi<div class="input-icon"><span>⌑</span><input name="password" type="password" placeholder="Minimal 6 karakter" autocomplete="${signup ? 'new-password' : 'current-password'}" required minlength="6" /></div></label>
            ${signup ? `<label>Konfirmasi kata sandi<input name="confirm_password" type="password" placeholder="Ulangi kata sandi" autocomplete="new-password" required minlength="6" /></label><p class="form-hint">Pendaftaran publik membuat akun dengan peran <b>Siswa</b>. Akun guru diaktifkan oleh pengelola melalui Supabase.</p>` : `<div class="form-between"><span></span><span class="secure-label">♢ Koneksi aman</span></div>`}
            <button class="btn btn-primary btn-full" type="submit"><span>${signup ? 'Daftar akun' : 'Masuk ke KelasKita'}</span><span class="btn-arrow">→</span></button>
          </form>
          <p class="auth-switch">${signup ? 'Sudah memiliki akun?' : 'Belum memiliki akun?'} <button type="button" class="text-button" id="auth-toggle">${signup ? 'Masuk' : 'Daftar sekarang'}</button></p>
          ${!signup ? '<p class="auth-switch"><button type="button" class="text-button" id="resend-confirmation">Kirim ulang email verifikasi</button></p>' : ''}
          <div class="auth-foot"><span>✦</span> Dibangun untuk pengalaman belajar yang bermakna</div>
        </div>
      </section>
    </main>`;

  document.querySelector('#auth-toggle').addEventListener('click', () => renderAuth(signup ? 'login' : 'signup'));
  document.querySelector('#resend-confirmation')?.addEventListener('click', async (event) => {
    const emailInput = document.querySelector('#auth-form input[name="email"]');
    const email = String(emailInput?.value || '').trim().toLowerCase();
    if (!email) {
      toast('Masukkan alamat email terlebih dahulu, lalu kirim ulang verifikasi.', 'error');
      emailInput?.focus();
      return;
    }
    const button = event.currentTarget;
    button.disabled = true;
    try {
      const { error } = await state.supabase.auth.resend({
        type: 'signup',
        email,
        options: { emailRedirectTo: window.location.origin },
      });
      if (error) throw error;
      toast('Permintaan email verifikasi baru berhasil dikirim. Periksa kotak masuk dan folder spam.');
    } catch (error) {
      toast(escapeError(error), 'error');
    } finally {
      button.disabled = false;
    }
  });
  document.querySelector('#auth-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get('email')).trim().toLowerCase();
    const password = String(form.get('password'));
    const submit = event.currentTarget.querySelector('button[type="submit"]');
    submit.disabled = true;
    submit.innerHTML = '<span class="spinner"></span><span>Memproses...</span>';
    try {
      if (signup) {
        const fullName = String(form.get('full_name')).trim();
        if (password !== String(form.get('confirm_password'))) throw new Error('Konfirmasi kata sandi belum sama.');
        const { data, error } = await state.supabase.auth.signUp({
          email,
          password,
          options: {
            data: { full_name: fullName },
            // Kembali ke origin tempat aplikasi dibuka (misalnya localhost:5173),
            // bukan ke Site URL bawaan Supabase yang mungkin masih localhost:3000.
            emailRedirectTo: window.location.origin,
          },
        });
        if (error) throw error;
        if (data.session) {
          await loadUser(data.user);
        } else {
          renderAuth('login', 'Pendaftaran berhasil. Periksa email untuk verifikasi, lalu masuk ke akun Anda.');
        }
      } else {
        const { data, error } = await state.supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        await loadUser(data.user);
      }
    } catch (error) {
      toast(escapeError(error), 'error');
      submit.disabled = false;
      submit.innerHTML = `<span>${signup ? 'Daftar akun' : 'Masuk ke KelasKita'}</span><span class="btn-arrow">→</span>`;
    }
  });
}

async function loadUser(user) {
  state.user = user;
  const { data: profile, error } = await state.supabase.from('profiles').select('*').eq('id', user.id).maybeSingle();
  if (error) throw error;
  if (!profile) {
    const { data: created, error: createError } = await state.supabase.from('profiles')
      .insert({ id: user.id, full_name: user.user_metadata?.full_name || user.email?.split('@')[0] || 'Pengguna', role: 'student' })
      .select().single();
    if (createError) throw createError;
    state.profile = created;
  } else {
    state.profile = profile;
  }
  state.page = 'dashboard';
  await renderApp();
}

function navItems() {
  const common = [
    { id: 'dashboard', label: 'Ringkasan', icon: '⌂', group: 'MENU UTAMA' },
    { id: 'materials', label: 'Materi belajar', icon: '▤' },
    { id: 'assessments', label: 'Asesmen', icon: '✓' },
  ];
  if (isTeacher()) common.push({ id: 'submissions', label: 'Penilaian siswa', icon: '✎', badge: state.submissions.filter((s) => s.score === null).length || null });
  else common.push({ id: 'results', label: 'Hasil belajar', icon: '◷' });
  return common;
}

async function fetchCoreData() {
  const [materials, assessments] = await Promise.all([
    state.supabase.from('materials').select('*').order('created_at', { ascending: false }),
    state.supabase.from('assessments').select('*').order('created_at', { ascending: false }),
  ]);
  if (materials.error) throw materials.error;
  if (assessments.error) throw assessments.error;
  state.materials = materials.data || [];
  state.assessments = assessments.data || [];

  if (isTeacher()) {
    state.teacherAssessments = state.assessments.filter((item) => item.teacher_id === state.user.id);
    const ids = state.teacherAssessments.map((a) => a.id);
    if (ids.length) {
      const { data, error } = await state.supabase.from('submissions').select('*').in('assessment_id', ids).order('submitted_at', { ascending: false });
      if (error) throw error;
      state.submissions = data || [];
      const studentIds = [...new Set(state.submissions.map((s) => s.student_id))];
      if (studentIds.length) {
        const { data: people, error: peopleError } = await state.supabase.from('profiles').select('id,full_name').in('id', studentIds);
        if (peopleError) throw peopleError;
        state.studentProfiles = Object.fromEntries((people || []).map((p) => [p.id, p.full_name]));
      }
    } else {
      state.submissions = [];
      state.studentProfiles = {};
    }
  } else {
    const { data, error } = await state.supabase.from('submissions').select('*').eq('student_id', state.user.id).order('submitted_at', { ascending: false });
    if (error) throw error;
    state.submissions = data || [];
  }
}

function renderShell() {
  const links = navItems();
  root.innerHTML = `
    <div class="app-shell">
      <aside class="sidebar" id="sidebar">
        <div class="sidebar-brand"><div class="brand-mark">K<span>+</span></div><div><b>KelasKita</b><small>LEARNING SPACE</small></div></div>
        <div class="workspace-label">WORKSPACE <span>⌄</span></div>
        <div class="role-switch"><div class="role-avatar ${isTeacher() ? 'teacher' : ''}">${isTeacher() ? 'G' : 'S'}</div><div><b>Kelas Akuntansi</b><small>Akses ${roleLabel()}</small></div><span class="role-chevron">⌄</span></div>
        <nav class="side-nav">
          <span class="nav-caption">${links[0].group}</span>
          ${links.map((item) => `<button class="nav-link ${state.page === item.id ? 'active' : ''}" data-page="${item.id}"><span class="nav-icon">${item.icon}</span><span>${item.label}</span>${item.badge ? `<small class="nav-badge">${item.badge}</small>` : ''}</button>`).join('')}
        </nav>
        <div class="sidebar-bottom"><div class="help-card"><div class="help-icon">✦</div><b>Butuh bantuan?</b><p>Hubungi guru atau pengelola kelas untuk bantuan akses.</p><a href="mailto:" id="help-link">Pusat bantuan <span>↗</span></a></div><div class="sidebar-footer"><span>Versi 1.0.0</span><span>© KelasKita</span></div></div>
      </aside>
      <main class="main-area">
        <header class="topbar"><button class="mobile-menu" id="mobile-menu" aria-label="Buka menu">☰</button><div class="breadcrumb"><span>Workspace</span><b>/</b><strong>${esc(pageTitle(state.page))}</strong></div><div class="topbar-right"><span class="top-date">${new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date())}</span><div class="top-divider"></div><div class="profile-menu"><div class="profile-avatar">${esc(initials(state.profile.full_name))}</div><div class="profile-meta"><b>${esc(state.profile.full_name)}</b><small>${roleLabel()}</small></div><button class="logout-button" id="logout" title="Keluar">↗</button></div></div></header>
        <section class="page-content" id="page-content"><div class="loading-state"><span class="spinner dark"></span><p>Menyiapkan ruang belajar...</p></div></section>
      </main>
    </div>`;
  root.querySelectorAll('[data-page]').forEach((button) => button.addEventListener('click', async () => {
    state.page = button.dataset.page;
    root.querySelector('#sidebar').classList.remove('open');
    await renderPage();
    root.querySelectorAll('[data-page]').forEach((node) => node.classList.toggle('active', node.dataset.page === state.page));
    root.querySelector('.breadcrumb strong').textContent = pageTitle(state.page);
  }));
  document.querySelector('#mobile-menu').addEventListener('click', () => root.querySelector('#sidebar').classList.toggle('open'));
  document.querySelector('#logout').addEventListener('click', async () => {
    await state.supabase.auth.signOut();
    state.user = null; state.profile = null;
    renderAuth('login');
  });
}

function pageTitle(page) {
  return ({ dashboard: 'Ringkasan', materials: 'Materi belajar', assessments: 'Asesmen', submissions: 'Penilaian siswa', results: 'Hasil belajar' })[page] || 'Ringkasan';
}

async function renderApp() {
  await fetchCoreData();
  renderShell();
  await renderPage();
}

async function refresh() {
  await fetchCoreData();
  renderShell();
  await renderPage();
}

async function renderPage() {
  const host = document.querySelector('#page-content');
  if (!host) return;
  host.innerHTML = '<div class="loading-state"><span class="spinner dark"></span><p>Memuat data...</p></div>';
  if (state.page === 'dashboard') host.innerHTML = renderDashboard();
  if (state.page === 'materials') host.innerHTML = renderMaterials();
  if (state.page === 'assessments') host.innerHTML = renderAssessments();
  if (state.page === 'submissions') host.innerHTML = renderSubmissions();
  if (state.page === 'results') host.innerHTML = renderResults();
  bindPageEvents();
}

function pageHeader(eyebrow, title, description, action = '') {
  return `<div class="page-heading"><div><span class="eyebrow">${eyebrow}</span><h1>${title}</h1><p>${description}</p></div>${action ? `<div class="heading-actions">${action}</div>` : ''}</div>`;
}

function renderDashboard() {
  const myMaterials = state.materials.length;
  const myAssessments = state.assessments.length;
  const submittedIds = new Set(state.submissions.map((s) => s.assessment_id));
  const pending = isTeacher()
    ? state.submissions.filter((s) => s.score === null).length
    : state.assessments.filter((a) => !submittedIds.has(a.id)).length;
  const graded = isTeacher() ? state.submissions.filter((s) => s.score !== null).length : state.submissions.filter((s) => s.score !== null).length;
  const roleGreeting = isTeacher() ? 'Kelola pembelajaran kelas Anda dengan lebih mudah.' : 'Siap melanjutkan proses belajar hari ini?';
  const nextAssessments = isTeacher()
    ? state.teacherAssessments.slice(0, 4)
    : state.assessments.slice(0, 4);
  const action = isTeacher()
    ? `<button class="btn btn-primary" data-action="new-material">＋ Tambah materi</button><button class="btn btn-secondary" data-action="new-assessment">＋ Buat asesmen</button>`
    : `<button class="btn btn-primary" data-page="assessments">Lihat asesmen <span>→</span></button>`;
  return `${pageHeader('DASHBOARD', `Halo, ${esc(state.profile.full_name.split(' ')[0])} 👋`, roleGreeting, action)}
    <div class="welcome-strip"><div class="welcome-copy"><span class="welcome-kicker">${isTeacher() ? 'TEACHER SPACE' : 'STUDENT SPACE'}</span><h2>${isTeacher() ? 'Ciptakan pengalaman belajar yang bermakna.' : 'Setiap progres kecil membawa Anda lebih dekat pada tujuan.'}</h2><p>${isTeacher() ? 'Bagikan sumber belajar, susun asesmen, dan berikan umpan balik untuk perkembangan siswa.' : 'Akses materi dari guru, selesaikan asesmen, dan pantau hasil belajar Anda dalam satu tempat.'}</p></div><div class="welcome-illustration"><div class="illustration-paper"><span>AK</span><div></div><div></div><div class="short-line"></div><b>+${isTeacher() ? 'Guru' : 'Siswa'}</b></div><div class="illustration-circle"></div><div class="illustration-spark">✦</div></div></div>
    <div class="section-heading"><div><h3>Aktivitas pembelajaran</h3><p>Ringkasan aktivitas di ruang kelas Anda</p></div><span class="updated-label"><span class="live-dot"></span> Data terbaru</span></div>
    <div class="stats-grid">
      <article class="stat-card"><div class="stat-top"><span class="stat-icon purple">▤</span><span class="stat-caption">TOTAL MATERI</span></div><div class="stat-number">${myMaterials}</div><div class="stat-foot">Sumber belajar tersedia</div></article>
      <article class="stat-card"><div class="stat-top"><span class="stat-icon blue">✓</span><span class="stat-caption">TOTAL ASESMEN</span></div><div class="stat-number">${isTeacher() ? state.teacherAssessments.length : myAssessments}</div><div class="stat-foot">Tugas dan evaluasi</div></article>
      <article class="stat-card"><div class="stat-top"><span class="stat-icon orange">◷</span><span class="stat-caption">${isTeacher() ? 'PERLU DINILAI' : 'BELUM DIKERJAKAN'}</span></div><div class="stat-number">${pending}</div><div class="stat-foot">${isTeacher() ? 'Kiriman menunggu penilaian' : 'Asesmen menunggu dikerjakan'}</div></article>
      <article class="stat-card"><div class="stat-top"><span class="stat-icon green">☆</span><span class="stat-caption">${isTeacher() ? 'SUDAH DINILAI' : 'HASIL DITERIMA'}</span></div><div class="stat-number">${graded}</div><div class="stat-foot">${isTeacher() ? 'Kiriman telah diberi nilai' : 'Penilaian dari guru'}</div></article>
    </div>
    <div class="dashboard-columns"><section class="content-card"><div class="card-heading"><div><h3>${isTeacher() ? 'Asesmen yang Anda buat' : 'Asesmen terbaru'}</h3><p>${isTeacher() ? 'Pantau tugas yang dibagikan kepada siswa.' : 'Jangan lewatkan tugas dari guru Anda.'}</p></div><button class="link-button" data-page="assessments">Lihat semua <span>→</span></button></div>
      ${nextAssessments.length ? `<div class="compact-list">${nextAssessments.map((item) => {
        const submitted = state.submissions.find((s) => s.assessment_id === item.id);
        const label = isTeacher() ? `${state.submissions.filter((s) => s.assessment_id === item.id).length} kiriman` : submitted ? (submitted.score === null ? 'Menunggu penilaian' : 'Sudah dinilai') : 'Belum dikerjakan';
        return `<div class="compact-item"><div class="compact-icon">${item.assessment_type === 'embed' ? '↗' : item.assessment_type === 'file' ? '▧' : '✎'}</div><div class="compact-info"><b>${esc(item.title)}</b><small>${esc(item.subject)} · ${dateLabel(item.created_at)}</small></div><span class="status-pill ${submitted?.score !== null && submitted ? 'done' : ''}">${label}</span><button class="icon-button" data-open-assessment="${item.id}" aria-label="Buka asesmen">→</button></div>`;
      }).join('')}</div>` : emptyState('Belum ada asesmen', 'Asesmen yang dibagikan akan tampil di sini.', '✓')}
    </section><section class="content-card progress-card"><div class="card-heading"><div><h3>Ruang belajar</h3><p>Fitur utama KelasKita</p></div><span class="mini-star">✦</span></div><div class="feature-list"><div class="feature-row"><span class="feature-row-icon purple">▤</span><div><b>Materi terpusat</b><small>File dan tautan pembelajaran</small></div><button data-page="materials">→</button></div><div class="feature-row"><span class="feature-row-icon blue">✓</span><div><b>Asesmen fleksibel</b><small>Teks, file, dan kuis tersemat</small></div><button data-page="assessments">→</button></div><div class="feature-row"><span class="feature-row-icon green">✎</span><div><b>Umpan balik</b><small>Nilai dan catatan guru</small></div><button data-page="${isTeacher() ? 'submissions' : 'results'}">→</button></div></div><div class="tip-box"><span>✦</span><p><b>Tips belajar</b><br>${isTeacher() ? 'Berikan umpan balik yang spesifik agar siswa mengetahui bagian yang sudah baik dan perlu ditingkatkan.' : 'Biasakan membuka materi sebelum mengerjakan asesmen agar belajar lebih terarah.'}</p></div></section></div>`;
}

function emptyState(title, description, icon = '▤') {
  return `<div class="empty-state"><div class="empty-icon">${icon}</div><b>${title}</b><p>${description}</p></div>`;
}

function renderMaterials() {
  const action = isTeacher() ? `<button class="btn btn-primary" data-action="new-material">＋ Tambah materi</button>` : '';
  return `${pageHeader('PERPUSTAKAAN KELAS', 'Materi belajar', 'Temukan materi dan sumber belajar yang dibagikan oleh guru.', action)}
    <div class="toolbar"><div class="search-field"><span>⌕</span><input id="material-search" type="search" placeholder="Cari judul atau mata pelajaran..." /></div><span class="result-count"><b>${state.materials.length}</b> materi tersedia</span></div>
    ${state.materials.length ? `<div class="resource-grid" id="material-grid">${state.materials.map((item) => materialCard(item)).join('')}</div>` : emptyState('Belum ada materi', 'Materi yang diunggah guru akan muncul di halaman ini.', '▤')}`;
}

function materialCard(item) {
  return `<article class="resource-card" data-search="${esc(`${item.title} ${item.subject} ${item.description || ''}`.toLowerCase())}"><div class="resource-cover ${item.resource_type === 'file' ? 'cover-file' : 'cover-link'}"><div class="cover-top"><span>${item.resource_type === 'file' ? 'DOKUMEN' : 'SUMBER ONLINE'}</span><span class="cover-dots">•••</span></div><div class="cover-symbol">${item.resource_type === 'file' ? '▤' : '↗'}</div><div class="cover-lines"><i></i><i></i><i></i></div><span class="cover-corner">${item.resource_type === 'file' ? 'PDF / FILE' : 'EMBED'}</span></div><div class="resource-body"><div class="resource-meta"><span class="subject-chip">${esc(item.subject)}</span><span class="resource-date">${dateLabel(item.created_at)}</span></div><h3>${esc(item.title)}</h3><p>${esc(item.description || 'Tidak ada deskripsi materi.')}</p><div class="resource-footer"><span class="file-kind">${item.resource_type === 'file' ? '▧ File materi' : '↗ Tautan tersemat'}</span><button class="text-action" data-open-material="${item.id}">Buka materi <span>→</span></button></div></div></article>`;
}

function renderAssessments() {
  const visibleAssessments = isTeacher() ? state.teacherAssessments : state.assessments;
  const action = isTeacher() ? `<button class="btn btn-primary" data-action="new-assessment">＋ Buat asesmen</button>` : '';
  return `${pageHeader('EVALUASI PEMBELAJARAN', 'Asesmen', isTeacher() ? 'Buat tugas, bagikan kuis, dan pantau penyelesaian siswa.' : 'Kerjakan asesmen yang diberikan guru dan periksa status pengumpulan Anda.', action)}
    <div class="toolbar"><div class="search-field"><span>⌕</span><input id="assessment-search" type="search" placeholder="Cari asesmen..." /></div><span class="result-count"><b>${visibleAssessments.length}</b> asesmen</span></div>
    ${visibleAssessments.length ? `<div class="assessment-list" id="assessment-list">${visibleAssessments.map((item) => assessmentCard(item)).join('')}</div>` : emptyState('Belum ada asesmen', isTeacher() ? 'Buat asesmen pertama untuk kelas Anda.' : 'Asesmen baru dari guru akan muncul di sini.', '✓')}`;
}

function assessmentCard(item) {
  const submission = !isTeacher() ? state.submissions.find((s) => s.assessment_id === item.id) : null;
  const typeLabel = ({ text: 'Teks', file: 'File tugas', embed: 'Kuis tersemat' })[item.assessment_type];
  const status = isTeacher() ? null : submission ? (submission.score === null ? 'Menunggu penilaian' : `Nilai ${submission.score}`) : 'Belum dikerjakan';
  const statusClass = submission?.score !== null && submission ? 'graded' : submission ? 'submitted' : 'pending';
  const due = item.due_at ? `Batas ${dateLabel(item.due_at, true)}` : 'Tanpa batas waktu';
  return `<article class="assessment-card" data-search="${esc(`${item.title} ${item.subject} ${item.instructions}`.toLowerCase())}"><div class="assessment-type-icon ${item.assessment_type}">${item.assessment_type === 'text' ? '✎' : item.assessment_type === 'file' ? '▧' : '↗'}</div><div class="assessment-main"><div class="assessment-badges"><span class="subject-chip">${esc(item.subject)}</span><span class="type-chip">${typeLabel}</span>${!isTeacher() ? `<span class="status-pill ${statusClass}">${status}</span>` : ''}</div><h3>${esc(item.title)}</h3><p>${esc(item.instructions)}</p><div class="assessment-meta"><span>◷ ${due}</span><span>☆ Maks. ${item.max_score} poin</span><span>＋ Dibuat ${dateLabel(item.created_at)}</span></div></div><div class="assessment-action">${isTeacher() ? `<button class="btn btn-secondary btn-small" data-review-assessment="${item.id}">Lihat kiriman <span>→</span></button>` : `<button class="btn ${submission ? 'btn-secondary' : 'btn-primary'} btn-small" data-open-assessment="${item.id}">${submission ? 'Lihat kiriman' : 'Kerjakan'} <span>→</span></button>`}</div></article>`;
}

function renderSubmissions() {
  const needsReview = state.submissions.filter((s) => s.score === null);
  const reviewed = state.submissions.filter((s) => s.score !== null);
  const filter = state.teacherAssessments;
  return `${pageHeader('PUSAT PENILAIAN', 'Penilaian siswa', 'Periksa jawaban, berikan nilai, dan sampaikan umpan balik kepada siswa.')}
    <div class="review-summary"><div><span class="review-summary-icon orange">◷</span><div><small>Menunggu penilaian</small><b>${needsReview.length}</b></div></div><div><span class="review-summary-icon green">✓</span><div><small>Sudah dinilai</small><b>${reviewed.length}</b></div></div><div><span class="review-summary-icon blue">▤</span><div><small>Total asesmen dibuat</small><b>${filter.length}</b></div></div></div>
    <section class="content-card submission-card"><div class="card-heading"><div><h3>Daftar pengumpulan</h3><p>Kiriman siswa dari asesmen yang Anda buat.</p></div><select id="submission-filter" class="filter-select"><option value="all">Semua status</option><option value="pending">Menunggu penilaian</option><option value="graded">Sudah dinilai</option></select></div>
      ${state.submissions.length ? `<div class="table-wrap"><table class="data-table"><thead><tr><th>SISWA</th><th>ASESMEN</th><th>DIKUMPULKAN</th><th>STATUS</th><th>NILAI</th><th></th></tr></thead><tbody id="submission-rows">${state.submissions.map((s) => submissionRow(s)).join('')}</tbody></table></div>` : emptyState('Belum ada pengumpulan', 'Kiriman siswa akan muncul setelah mereka mengumpulkan asesmen.', '✎')}
    </section>`;
}

function submissionRow(s) {
  const assessment = state.assessments.find((a) => a.id === s.assessment_id);
  return `<tr data-status="${s.score === null ? 'pending' : 'graded'}"><td><div class="student-cell"><div class="student-avatar">${esc(initials(state.studentProfiles[s.student_id] || 'Siswa'))}</div><b>${esc(state.studentProfiles[s.student_id] || 'Siswa')}</b></div></td><td><span class="table-strong">${esc(assessment?.title || 'Asesmen')}</span><small class="table-sub">${esc(assessment?.subject || 'Akuntansi')}</small></td><td>${dateLabel(s.submitted_at, true)}</td><td><span class="status-pill ${s.score === null ? 'pending' : 'graded'}">${s.score === null ? 'Perlu dinilai' : 'Selesai dinilai'}</span></td><td><b>${s.score === null ? '—' : `${s.score} / ${assessment?.max_score ?? 100}`}</b></td><td><button class="table-action" data-grade="${s.id}">${s.score === null ? 'Nilai' : 'Lihat'} →</button></td></tr>`;
}

function renderResults() {
  const graded = state.submissions.filter((s) => s.score !== null);
  const waiting = state.submissions.filter((s) => s.score === null);
  const avg = graded.length ? (graded.reduce((sum, s) => sum + Number(s.score), 0) / graded.length).toFixed(1) : '—';
  return `${pageHeader('PROGRES BELAJAR', 'Hasil belajar', 'Lihat perkembangan, nilai, dan umpan balik yang diberikan guru.')}
    <div class="result-highlight"><div><span class="welcome-kicker">RINGKASAN HASIL</span><h2>Terus bertumbuh melalui proses belajar.</h2><p>Setiap asesmen adalah kesempatan untuk memahami materi dengan lebih baik.</p></div><div class="result-score"><span>Rata-rata nilai</span><b>${avg}</b><small>${graded.length} asesmen dinilai</small></div></div>
    <div class="review-summary student-summary"><div><span class="review-summary-icon blue">▤</span><div><small>Total dikumpulkan</small><b>${state.submissions.length}</b></div></div><div><span class="review-summary-icon orange">◷</span><div><small>Menunggu penilaian</small><b>${waiting.length}</b></div></div><div><span class="review-summary-icon green">✓</span><div><small>Sudah dinilai</small><b>${graded.length}</b></div></div></div>
    <section class="content-card"><div class="card-heading"><div><h3>Riwayat asesmen</h3><p>Nilai dan catatan dari guru Anda.</p></div></div>${state.submissions.length ? `<div class="result-list">${state.submissions.map((s) => {
      const a = state.assessments.find((item) => item.id === s.assessment_id);
      return `<article class="result-item"><div class="result-item-icon">${s.score === null ? '◷' : '✓'}</div><div class="result-item-main"><b>${esc(a?.title || 'Asesmen')}</b><small>${esc(a?.subject || 'Akuntansi')} · Dikumpulkan ${dateLabel(s.submitted_at)}</small>${s.feedback ? `<p class="feedback-preview">“${esc(s.feedback)}”</p>` : ''}</div><div class="result-item-score">${s.score === null ? `<span class="status-pill pending">Menunggu</span>` : `<b>${s.score}<small> / ${a?.max_score ?? 100}</small></b><span>Nilai</span>`}</div></article>`;
    }).join('')}</div>` : emptyState('Belum ada hasil', 'Setelah mengumpulkan asesmen, status dan hasilnya akan tampil di sini.', '☆')}</section>`;
}

function bindPageEvents() {
  document.querySelectorAll('#page-content [data-page]').forEach((button) => button.addEventListener('click', async () => {
    state.page = button.dataset.page;
    renderShell(); await renderPage();
  }));
  document.querySelectorAll('[data-action="new-material"]').forEach((button) => button.addEventListener('click', openMaterialModal));
  document.querySelectorAll('[data-action="new-assessment"]').forEach((button) => button.addEventListener('click', openAssessmentModal));
  document.querySelectorAll('[data-open-material]').forEach((button) => button.addEventListener('click', () => openMaterial(button.dataset.openMaterial)));
  document.querySelectorAll('[data-open-assessment]').forEach((button) => button.addEventListener('click', () => openAssessment(button.dataset.openAssessment)));
  document.querySelectorAll('[data-review-assessment]').forEach((button) => button.addEventListener('click', () => {
    state.page = 'submissions'; renderShell(); renderPage();
  }));
  document.querySelectorAll('[data-grade]').forEach((button) => button.addEventListener('click', () => openGradeModal(button.dataset.grade)));
  const materialSearch = document.querySelector('#material-search');
  if (materialSearch) materialSearch.addEventListener('input', () => filterCards('#material-grid .resource-card', materialSearch.value));
  const assessmentSearch = document.querySelector('#assessment-search');
  if (assessmentSearch) assessmentSearch.addEventListener('input', () => filterCards('#assessment-list .assessment-card', assessmentSearch.value));
  const submissionFilter = document.querySelector('#submission-filter');
  if (submissionFilter) submissionFilter.addEventListener('change', () => document.querySelectorAll('#submission-rows tr').forEach((row) => {
    row.hidden = submissionFilter.value !== 'all' && row.dataset.status !== submissionFilter.value;
  }));
}

function filterCards(selector, query) {
  const needle = query.trim().toLowerCase();
  document.querySelectorAll(selector).forEach((card) => { card.hidden = !card.dataset.search.includes(needle); });
}

function showModal(title, content, size = '') {
  closeModal();
  const wrap = document.createElement('div');
  wrap.className = 'modal-backdrop';
  wrap.id = 'active-modal';
  wrap.innerHTML = `<section class="modal-panel ${size}" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="modal-header"><div><span class="eyebrow">KELASKITA</span><h2>${title}</h2></div><button class="modal-close" type="button" aria-label="Tutup">×</button></div><div class="modal-content">${content}</div></section>`;
  document.body.append(wrap);
  wrap.addEventListener('click', (event) => { if (event.target === wrap) closeModal(); });
  wrap.querySelector('.modal-close').addEventListener('click', closeModal);
  return wrap;
}

function closeModal() { document.querySelector('#active-modal')?.remove(); }

function fileField(name, label, accept = '.pdf,.doc,.docx,.xls,.xlsx,.csv,.ppt,.pptx,.png,.jpg,.jpeg,.webp,.txt,.zip') {
  return `<label class="file-drop" for="${name}"><span class="file-drop-icon">↑</span><b>${label}</b><small>PDF, Office, gambar, TXT, atau ZIP · Maks. 25 MB</small><span class="file-selected" id="${name}-name">Belum ada file dipilih</span><input id="${name}" name="${name}" type="file" accept="${accept}" /></label>`;
}

function updateFileLabel(inputId) {
  const input = document.getElementById(inputId);
  const label = document.getElementById(`${inputId}-name`);
  if (input && label) label.textContent = input.files?.[0] ? `${input.files[0].name} · ${fileSize(input.files[0].size)}` : 'Belum ada file dipilih';
}

function bindFileLabel(inputId) {
  document.getElementById(inputId)?.addEventListener('change', () => updateFileLabel(inputId));
}

function toggleFormType(typeSelectId, sections) {
  const select = document.getElementById(typeSelectId);
  const update = () => Object.entries(sections).forEach(([key, id]) => {
    const element = document.getElementById(id);
    if (element) element.hidden = select.value !== key;
  });
  select.addEventListener('change', update); update();
}

async function uploadFile(bucket, file, folder) {
  if (!file) return null;
  if (file.size > 25 * 1024 * 1024) throw new Error('Ukuran file melebihi batas 25 MB.');
  const safeName = file.name.normalize('NFKD').replace(/[^a-zA-Z0-9._-]/g, '_').slice(-100) || 'file';
  const path = `${state.user.id}/${folder}-${crypto.randomUUID()}-${safeName}`;
  const { error } = await state.supabase.storage.from(bucket).upload(path, file, { cacheControl: '3600', upsert: false });
  if (error) throw error;
  return path;
}

async function signedFileUrl(bucket, path) {
  if (!path) return null;
  const { data, error } = await state.supabase.storage.from(bucket).createSignedUrl(path, 60 * 60);
  if (error) throw error;
  return data.signedUrl;
}

const EMBED_HOSTS = [
  'youtube.com', 'www.youtube.com', 'youtu.be', 'youtube-nocookie.com', 'www.youtube-nocookie.com',
  'docs.google.com', 'forms.gle', 'drive.google.com', 'www.canva.com', 'canva.com', 'view.genially.com', 'genially.com',
  'quizizz.com', 'www.quizizz.com', 'wayground.com', 'www.wayground.com', 'wordwall.net', 'www.wordwall.net',
  'learningapps.org', 'www.learningapps.org', 'forms.office.com', 'onedrive.live.com', 'kahoot.it', 'kahoot.com',
  'www.kahoot.com', 'padlet.com', 'www.padlet.com', 'vimeo.com', 'player.vimeo.com'
];

function normalizeEmbedUrl(raw) {
  let url;
  try { url = new URL(raw.trim()); } catch { throw new Error('Masukkan tautan yang valid dan diawali https://'); }
  if (!['https:', 'http:'].includes(url.protocol)) throw new Error('Jenis tautan tidak didukung.');
  const host = url.hostname.toLowerCase();
  if (!EMBED_HOSTS.includes(host)) throw new Error('Domain ini belum termasuk daftar embed yang didukung. Gunakan tautan YouTube, Google Forms/Drive, Canva, Genially, Quizizz, Wordwall, atau platform yang tersedia.');
  url.protocol = 'https:';
  if (host === 'youtu.be') {
    const id = url.pathname.split('/').filter(Boolean)[0];
    if (!id) throw new Error('Tautan YouTube tidak memiliki ID video.');
    return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}`;
  }
  if (host.includes('youtube.com') && url.pathname === '/watch') {
    const id = url.searchParams.get('v');
    if (!id) throw new Error('Tautan YouTube tidak memiliki ID video.');
    return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}`;
  }
  if (host === 'drive.google.com') {
    const match = url.pathname.match(/\/file\/d\/([^/]+)/);
    if (match) return `https://drive.google.com/file/d/${encodeURIComponent(match[1])}/preview`;
  }
  if (host === 'docs.google.com' && url.pathname.includes('/forms/')) {
    url.searchParams.set('embedded', 'true');
  }
  return url.toString();
}

function embedFrame(url, title = 'Konten tersemat') {
  const host = new URL(url).hostname.toLowerCase();
  if (!EMBED_HOSTS.includes(host)) return `<div class="embed-fallback"><p>Tautan ini tidak dapat ditampilkan sebagai embed.</p><a class="btn btn-secondary" href="${esc(url)}" target="_blank" rel="noopener noreferrer">Buka tautan ↗</a></div>`;
  return `<div class="embed-frame"><iframe src="${esc(url)}" title="${esc(title)}" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen sandbox="allow-scripts allow-forms allow-same-origin allow-popups allow-presentation"></iframe></div>`;
}

async function openMaterialModal() {
  const modal = showModal('Tambah materi belajar', `
    <form id="material-form" class="modal-form">
      <label>Judul materi<input name="title" placeholder="Contoh: Konsep Dasar Persediaan" required maxlength="120" /></label>
      <label>Mata pelajaran<input name="subject" value="Akuntansi" placeholder="Contoh: Akuntansi Keuangan" required maxlength="80" /></label>
      <label>Deskripsi materi<textarea name="description" rows="3" placeholder="Tuliskan gambaran singkat materi..."></textarea></label>
      <label>Jenis sumber belajar<select name="resource_type" id="material-type"><option value="file">Upload file</option><option value="embed">Tautan / embed</option></select></label>
      <div id="material-file-section">${fileField('material-file', 'Pilih file materi')}</div>
      <div id="material-embed-section" hidden><label>Tautan materi<input name="embed_url" type="url" placeholder="https://..." /><small class="field-hint">Mendukung YouTube, Google Forms/Drive, Canva, Genially, Quizizz, Wordwall, dan lainnya.</small></label></div>
      <div class="form-note">Materi akan langsung dapat diakses oleh semua siswa yang sudah login.</div>
      <div class="modal-actions"><button type="button" class="btn btn-secondary" data-cancel>Batalkan</button><button class="btn btn-primary" type="submit">Simpan materi <span>→</span></button></div>
    </form>`, 'modal-medium');
  modal.querySelector('[data-cancel]').addEventListener('click', closeModal);
  bindFileLabel('material-file');
  toggleFormType('material-type', { file: 'material-file-section', embed: 'material-embed-section' });
  modal.querySelector('#material-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const type = String(form.get('resource_type'));
    const file = modal.querySelector('#material-file')?.files?.[0];
    const submit = event.currentTarget.querySelector('[type="submit"]');
    try {
      submit.disabled = true; submit.innerHTML = '<span class="spinner"></span> Menyimpan...';
      let filePath = null; let embedUrl = null;
      if (type === 'file') {
        if (!file) throw new Error('Pilih file materi terlebih dahulu.');
        filePath = await uploadFile('learning-materials', file, 'materi');
      } else {
        embedUrl = normalizeEmbedUrl(String(form.get('embed_url') || ''));
      }
      const { error } = await state.supabase.from('materials').insert({
        teacher_id: state.user.id,
        title: String(form.get('title')).trim(),
        subject: String(form.get('subject')).trim(),
        description: String(form.get('description') || '').trim(),
        resource_type: type,
        file_path: filePath,
        embed_url: embedUrl,
      });
      if (error) throw error;
      closeModal(); toast('Materi berhasil dibagikan.'); await refresh();
    } catch (error) {
      toast(escapeError(error), 'error'); submit.disabled = false; submit.innerHTML = 'Simpan materi <span>→</span>';
    }
  });
}

async function openAssessmentModal() {
  const modal = showModal('Buat asesmen baru', `
    <form id="assessment-form" class="modal-form">
      <label>Judul asesmen<input name="title" placeholder="Contoh: Latihan Kartu Persediaan" required maxlength="120" /></label>
      <label>Mata pelajaran<input name="subject" value="Akuntansi" required maxlength="80" /></label>
      <label>Petunjuk dan instruksi<textarea name="instructions" rows="4" placeholder="Tuliskan tujuan, langkah pengerjaan, dan ketentuan asesmen..." required></textarea></label>
      <label>Jenis asesmen<select name="assessment_type" id="assessment-type"><option value="text">Teks / jawaban tertulis</option><option value="file">Lampiran file soal</option><option value="embed">Kuis atau tautan tersemat</option></select></label>
      <div id="assessment-file-section" hidden>${fileField('assessment-file', 'Pilih file soal')}</div>
      <div id="assessment-embed-section" hidden><label>Tautan kuis atau media<input name="embed_url" type="url" placeholder="https://..." /><small class="field-hint">Tempel tautan berbagi/embed dari platform kuis atau media pembelajaran.</small></label></div>
      <div class="form-row"><label>Nilai maksimal<input name="max_score" type="number" min="1" max="10000" value="100" required /></label><label>Batas pengumpulan <input name="due_at" type="datetime-local" /></label></div>
      <div class="form-note">Siswa dapat mengirim jawaban berupa teks, file, atau konfirmasi penyelesaian kuis tersemat. Guru menilai dan memberi umpan balik melalui menu Penilaian siswa.</div>
      <div class="modal-actions"><button type="button" class="btn btn-secondary" data-cancel>Batalkan</button><button class="btn btn-primary" type="submit">Publikasikan asesmen <span>→</span></button></div>
    </form>`, 'modal-medium');
  modal.querySelector('[data-cancel]').addEventListener('click', closeModal);
  bindFileLabel('assessment-file');
  toggleFormType('assessment-type', { file: 'assessment-file-section', embed: 'assessment-embed-section' });
  modal.querySelector('#assessment-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const type = String(form.get('assessment_type'));
    const file = modal.querySelector('#assessment-file')?.files?.[0];
    const submit = event.currentTarget.querySelector('[type="submit"]');
    try {
      submit.disabled = true; submit.innerHTML = '<span class="spinner"></span> Mempublikasikan...';
      let attachmentPath = null; let embedUrl = null;
      if (type === 'file') {
        if (!file) throw new Error('Pilih file soal terlebih dahulu.');
        attachmentPath = await uploadFile('assessment-files', file, 'soal');
      } else if (type === 'embed') {
        embedUrl = normalizeEmbedUrl(String(form.get('embed_url') || ''));
      }
      const dueValue = String(form.get('due_at') || '');
      const { error } = await state.supabase.from('assessments').insert({
        teacher_id: state.user.id,
        title: String(form.get('title')).trim(),
        subject: String(form.get('subject')).trim(),
        instructions: String(form.get('instructions')).trim(),
        assessment_type: type,
        attachment_path: attachmentPath,
        embed_url: embedUrl,
        max_score: Number(form.get('max_score')),
        due_at: dueValue ? new Date(dueValue).toISOString() : null,
      });
      if (error) throw error;
      closeModal(); toast('Asesmen berhasil dipublikasikan.'); await refresh();
    } catch (error) {
      toast(escapeError(error), 'error'); submit.disabled = false; submit.innerHTML = 'Publikasikan asesmen <span>→</span>';
    }
  });
}

async function openMaterial(id) {
  const item = state.materials.find((material) => material.id === id);
  if (!item) return;
  let content = '';
  try {
    if (item.resource_type === 'embed') {
      content = `${embedFrame(item.embed_url, item.title)}<div class="modal-description">${esc(item.description || '')}</div>`;
    } else {
      const url = await signedFileUrl('learning-materials', item.file_path);
      content = `<div class="file-preview"><div class="file-preview-icon">▤</div><div><b>${esc(item.title)}</b><small>File materi · Tautan berlaku 1 jam</small></div></div><a class="btn btn-primary btn-full" href="${esc(url)}" target="_blank" rel="noopener noreferrer">Buka / unduh file <span>↗</span></a><p class="modal-description">${esc(item.description || '')}</p>`;
    }
  } catch (error) { content = `<div class="inline-alert">${esc(escapeError(error))}</div>`; }
  const modal = showModal(esc(item.title), `<div class="detail-meta"><span class="subject-chip">${esc(item.subject)}</span><span>${dateLabel(item.created_at)}</span></div>${content}`, 'modal-large');
  modal.querySelectorAll('iframe').forEach((frame) => frame.addEventListener('load', () => {}));
}

async function openAssessment(id) {
  const item = state.assessments.find((assessment) => assessment.id === id);
  if (!item) return;
  if (isTeacher()) {
    state.page = 'submissions'; renderShell(); await renderPage(); return;
  }
  const existing = state.submissions.find((s) => s.assessment_id === item.id);
  let attachment = '';
  if (item.assessment_type === 'file' && item.attachment_path) {
    try {
      const url = await signedFileUrl('assessment-files', item.attachment_path);
      attachment = `<a class="attachment-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer"><span>▤</span><span><b>Lihat file soal</b><small>File dari guru · Buka di tab baru</small></span><strong>↗</strong></a>`;
    } catch { attachment = '<div class="inline-alert">Lampiran soal tidak dapat dibuka.</div>'; }
  }
  const embed = item.assessment_type === 'embed' ? embedFrame(item.embed_url, item.title) : '';
  const modal = showModal(existing ? 'Status pengumpulan' : 'Kerjakan asesmen', `
    <div class="assessment-detail"><div class="detail-meta"><span class="subject-chip">${esc(item.subject)}</span><span class="type-chip">${({ text: 'Teks', file: 'File tugas', embed: 'Kuis tersemat' })[item.assessment_type]}</span></div><h3>${esc(item.title)}</h3><p class="assessment-instructions">${esc(item.instructions)}</p><div class="detail-facts"><span>☆ Nilai maksimal <b>${item.max_score}</b></span><span>◷ Batas <b>${dateLabel(item.due_at, true)}</b></span></div>${attachment}${embed}
      ${existing ? `<div class="submission-status-box"><span class="status-pill ${existing.score === null ? 'submitted' : 'graded'}">${existing.score === null ? 'Menunggu penilaian guru' : 'Sudah dinilai'}</span>${existing.score !== null ? `<b class="score-big">${existing.score} <small>/ ${item.max_score}</small></b>` : ''}${existing.response_text ? `<div class="submitted-answer"><small>JAWABAN ANDA</small><p>${esc(existing.response_text)}</p></div>` : ''}${existing.feedback ? `<div class="teacher-feedback"><small>UMPAN BALIK GURU</small><p>${esc(existing.feedback)}</p></div>` : ''}${existing.score === null ? `<p class="small-muted">Jawaban telah dikirim pada ${dateLabel(existing.submitted_at, true)}. Anda masih dapat memperbarui jawaban sebelum guru memberikan nilai.</p>` : ''}</div>` : ''}
      ${!existing || existing.score === null ? `<form id="student-submission-form" class="modal-form submission-form"><label>${item.assessment_type === 'embed' ? 'Catatan / jawaban tambahan (opsional)' : 'Jawaban tertulis'}<textarea name="response_text" rows="4" placeholder="Tuliskan jawaban atau catatan pengerjaan...">${esc(existing?.response_text || '')}</textarea></label>${fileField('submission-file', 'Lampirkan jawaban (opsional)')} ${item.assessment_type === 'embed' ? `<label class="check-line"><input type="checkbox" name="completed_external" ${existing?.completed_external ? 'checked' : ''} /><span>Saya sudah menyelesaikan kuis atau aktivitas pada konten di atas.</span></label>` : ''}<div class="form-note">Maksimal ukuran file 25 MB. Setelah dikirim, guru dapat memberikan nilai dan umpan balik.</div><div class="modal-actions"><button type="button" class="btn btn-secondary" data-cancel>Tutup</button><button type="submit" class="btn btn-primary">${existing ? 'Perbarui jawaban' : 'Kirim jawaban'} <span>→</span></button></div></form>` : `<div class="modal-actions"><button type="button" class="btn btn-secondary" data-cancel>Tutup</button></div>`}
    </div>`, 'modal-large');
  modal.querySelector('[data-cancel]')?.addEventListener('click', closeModal);
  bindFileLabel('submission-file');
  modal.querySelector('#student-submission-form')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const responseText = String(form.get('response_text') || '').trim();
    const file = modal.querySelector('#submission-file')?.files?.[0];
    const completedExternal = Boolean(form.get('completed_external'));
    if (!responseText && !file && !completedExternal) {
      toast(item.assessment_type === 'embed' ? 'Centang konfirmasi setelah menyelesaikan kuis, atau isi jawaban/lampiran.' : 'Isi jawaban atau lampirkan file sebelum mengirim.', 'error');
      return;
    }
    const submit = event.currentTarget.querySelector('[type="submit"]');
    try {
      submit.disabled = true; submit.innerHTML = '<span class="spinner"></span> Mengirim...';
      const filePath = file ? await uploadFile('submission-files', file, 'jawaban') : existing?.file_path || null;
      const payload = {
        assessment_id: item.id,
        student_id: state.user.id,
        response_text: responseText || null,
        file_path: filePath,
        completed_external: completedExternal,
        submitted_at: new Date().toISOString(),
      };
      const { error } = existing
        ? await state.supabase.from('submissions').update(payload).eq('id', existing.id)
        : await state.supabase.from('submissions').insert(payload);
      if (error) throw error;
      closeModal(); toast('Jawaban berhasil dikirim kepada guru.'); await refresh();
    } catch (error) {
      toast(escapeError(error), 'error'); submit.disabled = false; submit.innerHTML = `${existing ? 'Perbarui jawaban' : 'Kirim jawaban'} <span>→</span>`;
    }
  });
}

async function openGradeModal(submissionId) {
  const item = state.submissions.find((s) => s.id === submissionId);
  if (!item) return;
  const assessment = state.assessments.find((a) => a.id === item.assessment_id);
  const studentName = state.studentProfiles[item.student_id] || 'Siswa';
  let fileLink = '';
  if (item.file_path) {
    try {
      const url = await signedFileUrl('submission-files', item.file_path);
      fileLink = `<a class="attachment-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer"><span>▤</span><span><b>Lihat file jawaban</b><small>Lampiran siswa · Buka di tab baru</small></span><strong>↗</strong></a>`;
    } catch { fileLink = '<div class="inline-alert">Lampiran jawaban tidak dapat dibuka.</div>'; }
  }
  const modal = showModal('Periksa jawaban siswa', `
    <div class="grade-student"><div class="student-avatar large-avatar">${esc(initials(studentName))}</div><div><b>${esc(studentName)}</b><small>${esc(assessment?.title || 'Asesmen')} · Dikumpulkan ${dateLabel(item.submitted_at, true)}</small></div><span class="status-pill ${item.score === null ? 'pending' : 'graded'}">${item.score === null ? 'Belum dinilai' : 'Sudah dinilai'}</span></div>
    <div class="answer-box"><span class="eyebrow">JAWABAN SISWA</span>${item.response_text ? `<p>${esc(item.response_text)}</p>` : '<p class="small-muted">Siswa tidak menulis jawaban tambahan.</p>'}${item.completed_external ? '<div class="external-complete">✓ Siswa mengonfirmasi telah menyelesaikan kuis tersemat.</div>' : ''}${fileLink}</div>
    <form id="grading-form" class="modal-form"><div class="form-row"><label>Nilai <span class="field-hint">Maksimal ${assessment?.max_score ?? 100}</span><input name="score" type="number" min="0" max="${assessment?.max_score ?? 100}" step="0.01" value="${item.score ?? ''}" placeholder="Masukkan nilai" required /></label><div class="grade-scale"><span>SKALA PENILAIAN</span><b>0 — ${assessment?.max_score ?? 100}</b></div></div><label>Umpan balik guru<textarea name="feedback" rows="4" placeholder="Tuliskan apresiasi, koreksi, dan saran perbaikan...">${esc(item.feedback || '')}</textarea></label><div class="form-note">Nilai dan umpan balik akan dapat dilihat siswa pada menu Hasil belajar.</div><div class="modal-actions"><button type="button" class="btn btn-secondary" data-cancel>Tutup</button><button type="submit" class="btn btn-primary">Simpan penilaian <span>→</span></button></div></form>`, 'modal-large');
  modal.querySelector('[data-cancel]').addEventListener('click', closeModal);
  modal.querySelector('#grading-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const score = Number(form.get('score'));
    if (score < 0 || score > Number(assessment?.max_score ?? 100)) { toast(`Nilai harus berada pada rentang 0–${assessment?.max_score ?? 100}.`, 'error'); return; }
    const submit = event.currentTarget.querySelector('[type="submit"]');
    try {
      submit.disabled = true; submit.innerHTML = '<span class="spinner"></span> Menyimpan...';
      const { error } = await state.supabase.from('submissions').update({
        score,
        feedback: String(form.get('feedback') || '').trim() || null,
        graded_at: new Date().toISOString(),
        graded_by: state.user.id,
      }).eq('id', item.id);
      if (error) throw error;
      closeModal(); toast('Penilaian berhasil disimpan.'); await refresh();
    } catch (error) {
      toast(escapeError(error), 'error'); submit.disabled = false; submit.innerHTML = 'Simpan penilaian <span>→</span>';
    }
  });
}

async function init() {
  if (!SUPABASE_URL || !SUPABASE_KEY || SUPABASE_URL.includes('YOUR-PROJECT')) {
    renderConfigError(); return;
  }
  // Supabase mengirimkan error verifikasi di URL hash. Tampilkan pesan yang
  // ramah saat link kedaluwarsa, lalu bersihkan hash error dari address bar.
  const callbackParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const callbackError = callbackParams.get('error_code') || callbackParams.get('error');
  let callbackNotice = '';
  if (callbackError === 'otp_expired') {
    callbackNotice = 'Tautan konfirmasi email sudah kedaluwarsa atau sudah pernah digunakan. Masukkan email Anda, lalu pilih “Kirim ulang email verifikasi” untuk menerima tautan baru.';
    window.history.replaceState({}, document.title, window.location.pathname + window.location.search);
  } else if (callbackError) {
    callbackNotice = callbackParams.get('error_description') || 'Verifikasi email belum berhasil. Silakan kirim ulang email verifikasi.';
    window.history.replaceState({}, document.title, window.location.pathname + window.location.search);
  }

  state.supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { autoRefreshToken: true, persistSession: true, detectSessionInUrl: true },
  });
  const { data: { session }, error } = await state.supabase.auth.getSession();
  if (error) { renderAuth('login', escapeError(error)); return; }
  if (session?.user) {
    try { await loadUser(session.user); }
    catch (loadError) { renderAuth('login', escapeError(loadError)); }
  } else {
    renderAuth('login', callbackNotice);
  }
  state.supabase.auth.onAuthStateChange(async (event, sessionState) => {
    if (event === 'SIGNED_OUT') {
      state.user = null; state.profile = null; renderAuth('login');
    } else if (event === 'TOKEN_REFRESHED' && sessionState?.user) {
      state.user = sessionState.user;
    }
  });
}

init().catch((error) => {
  console.error(error);
  renderAuth('login', escapeError(error));
});

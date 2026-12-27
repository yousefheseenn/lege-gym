'use strict';
/* Lege Gym — offline gym weight + attendance log.
   All data lives in localStorage on the device. No server, no account. */
(function () {

  /* ---------------- constants ---------------- */
  const KEY = 'legegym.v1';
  const DEF_GROUPS = ['صدر', 'ضهر', 'كتف', 'دراع', 'رجل', 'بطن', 'كارديو'];
  const WEEK = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  const WD = ['ح', 'ن', 'ث', 'ر', 'خ', 'ج', 'س'];
  const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

  const app = document.getElementById('app');
  const root = document.getElementById('sheet-root');
  const fab = document.getElementById('fab');

  let db = null;
  let sheet = null;
  let calY = new Date().getFullYear();
  let calM = new Date().getMonth();
  let installEvt = null;
  let lastRoute = null;

  /* ---------------- icons ---------------- */
  const ICONS = {
    plus: '<path d="M12 5.4v13.2M5.4 12h13.2"/>',
    x: '<path d="M6.4 6.4l11.2 11.2M17.6 6.4L6.4 17.6"/>',
    check: '<path d="M4.8 12.6l4.6 4.6L19.2 7.4"/>',
    edit: '<path d="M4 20h3.6L19 8.6 15.4 5 4 16.4z"/><path d="M13.8 6.6l3.6 3.6"/>',
    trash: '<path d="M4.5 7h15M9.5 7V4.8h5V7M6.5 7l.9 12.2h9.2L17.5 7"/><path d="M10.4 10.6v5.6M13.6 10.6v5.6"/>',
    left: '<path d="M14.5 5.5L8 12l6.5 6.5"/>',
    right: '<path d="M9.5 5.5L16 12l-6.5 6.5"/>',
    calendar: '<rect x="3.4" y="5.4" width="17.2" height="15.2" rx="3"/><path d="M8 3.2v4.2M16 3.2v4.2"/>',
    install: '<path d="M12 4v10.4M8 10.8l4 3.6 4-3.6M5.5 19.5h13"/>',
    download: '<path d="M12 4v10.4M8 10.8l4 3.6 4-3.6M5.5 19.5h13"/>',
    upload: '<path d="M12 19.5V9M8 12.6l4-3.6 4 3.6M5.5 4.5h13"/>',
    chart: '<path d="M4 19V9M10 19V5M16 19v-7M22 19H2"/>'
  };
  function ic(name, cls) {
    return '<svg class="i' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" aria-hidden="true">' + (ICONS[name] || '') + '</svg>';
  }

  /* ---------------- utils ---------------- */
  const pad = n => String(n).padStart(2, '0');
  const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const dstr = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const todayStr = () => dstr(new Date());
  const pd = s => { const a = String(s || '').split('-').map(Number); return new Date(a[0], (a[1] || 1) - 1, a[2] || 1); };
  const fmtW = w => { const n = Number(w) || 0; return Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, ''); };
  const fmtD = s => { const d = pd(s); return WEEK[d.getDay()] + ' ' + d.getDate() + ' ' + MONTHS[d.getMonth()]; };
  const fmtShort = s => { const d = pd(s); return d.getDate() + ' ' + MONTHS[d.getMonth()]; };
  function rel(s) {
    const diff = Math.round((pd(todayStr()) - pd(s)) / 864e5);
    if (diff <= 0) return 'النهاردة';
    if (diff === 1) return 'امبارح';
    if (diff < 7) return 'قبل ' + diff + ' أيام';
    if (diff < 30) return 'قبل ' + Math.round(diff / 7) + ' أسابيع';
    return fmtShort(s);
  }

  /* ---------------- data ---------------- */
  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const d = JSON.parse(raw);
        return {
          v: 1,
          groups: Array.isArray(d.groups) ? d.groups : [],
          exercises: Array.isArray(d.exercises) ? d.exercises : [],
          sets: Array.isArray(d.sets) ? d.sets : [],
          visits: Array.isArray(d.visits) ? d.visits : []
        };
      }
    } catch (e) { console.warn('load failed', e); }
    return {
      v: 1,
      groups: DEF_GROUPS.map(n => ({ id: uid('g'), name: n })),
      exercises: [],
      sets: [],
      visits: []
    };
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(db)); }
    catch (e) { toast('مش قدرنا نحفظ البيانات'); }
  }
  const G = id => db.groups.find(g => g.id === id);
  const E = id => db.exercises.find(e => e.id === id);
  const setsOf = eid => db.sets.filter(s => s.eid === eid)
    .sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : (a.t || 0) - (b.t || 0));
  const lastSet = eid => { const a = setsOf(eid); return a.length ? a[a.length - 1] : null; };
  const exOfGroup = gid => db.exercises.filter(e => e.gid === gid);
  const visitsIn = (y, m) => db.visits.filter(d => d.startsWith(y + '-' + pad(m + 1))).sort();

  /* ---------------- toast ---------------- */
  let toastT = null;
  function toast(msg) {
    const box = document.getElementById('toast');
    box.innerHTML = '<div class="t show">' + esc(msg) + '</div>';
    clearTimeout(toastT);
    toastT = setTimeout(() => { const t = box.querySelector('.t'); if (t) t.classList.remove('show'); }, 2200);
  }

  /* ---------------- calendar ---------------- */
  function calHTML(y, m, size) {
    const first = new Date(y, m, 1);
    const start = first.getDay();
    const days = new Date(y, m + 1, 0).getDate();
    const t = todayStr();
    const on = new Set(visitsIn(y, m));
    let h = '<div class="cal ' + (size || 'mini') + '">';
    WD.forEach(w => { h += '<div class="dow">' + w + '</div>'; });
    for (let i = 0; i < start; i++) h += '<div class="cell blank"></div>';
    for (let d = 1; d <= days; d++) {
      const ds = y + '-' + pad(m + 1) + '-' + pad(d);
      const cls = 'cell' + (on.has(ds) ? ' on' : '') + (ds === t ? ' today' : '');
      h += '<button type="button" class="' + cls + '" data-act="toggle-day" data-date="' + ds + '">' + d + '</button>';
    }
    h += '</div>';
    return h;
  }

  /* ---------------- sparkline ---------------- */
  function spark(pts) {
    if (!pts || pts.length < 2) return '';
    const w = 300, h = 52, min = Math.min.apply(null, pts), max = Math.max.apply(null, pts);
    const span = (max - min) || 1, step = w / (pts.length - 1);
    let d = '';
    pts.forEach((v, i) => {
      const x = (i * step).toFixed(1), y = (h - ((v - min) / span) * (h - 12) - 6).toFixed(1);
      d += (i ? 'L' : 'M') + x + ' ' + y;
    });
    return '<svg class="spark" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none" dir="ltr" aria-hidden="true">' +
      '<path class="base" d="M0 ' + (h - 6) + ' L' + w + ' ' + (h - 6) + '"/><path d="' + d + '"/></svg>';
  }

  /* ---------------- shared blocks ---------------- */
  function topbar() {
    return '<header class="topbar"><div class="brand"><span class="logo">LG</span><span class="brand-name">Lege Gym</span></div>' +
      '<div class="date">' + fmtD(todayStr()) + '</div></header>';
  }
  function secTitle(t, href, label, count) {
    return '<div class="sec"><h2>' + esc(t) + '</h2>' +
      (href ? '<a class="more" href="' + href + '">' + esc(label || 'الكل') + '</a>'
        : (count != null ? '<span class="count num">' + count + '</span>' : '')) + '</div>';
  }

  /* ---------------- home ---------------- */
  function viewHome() {
    const t = todayStr();
    const went = db.visits.indexOf(t) >= 0;
    const now = new Date();
    const mc = visitsIn(now.getFullYear(), now.getMonth()).length;

    /* today's sets */
    const todays = db.sets.filter(s => s.d === t).sort((a, b) => (b.t || 0) - (a.t || 0));
    const byEx = new Map();
    todays.forEach(s => { if (!byEx.has(s.eid)) byEx.set(s.eid, []); byEx.get(s.eid).push(s); });

    let todayHTML;
    if (!byEx.size) {
      todayHTML = '<div class="empty">لسه مسجلتش أوزان النهاردة.<br>اضغط <b>+</b> و سجّل أول تمرين.</div>';
    } else {
      todayHTML = '<div class="card">';
      byEx.forEach((sets, eid) => {
        const ex = E(eid);
        const g = ex ? G(ex.gid) : null;
        todayHTML += '<div class="row"><div class="row-main"><div class="row-title">' + esc(ex ? ex.name : 'تمرين محذوف') + '</div>' +
          '<div class="row-sub">' + esc(g ? g.name : '') + '</div></div>' +
          '<div class="chips">' + sets.map(s =>
            '<button class="set-pill" data-act="open-log" data-eid="' + s.eid + '" data-sid="' + s.id + '">' +
            '<span class="set-w num">' + fmtW(s.w) + '</span><span class="set-r">كجم' + (s.r ? ' · ' + s.r : '') + '</span></button>'
          ).join('') + '</div></div>';
      });
      todayHTML += '</div>';
    }

    /* last per muscle group */
    const lastRows = [];
    db.groups.forEach(g => {
      let best = null;
      exOfGroup(g.id).forEach(ex => {
        const l = lastSet(ex.id);
        if (l && (!best || l.d > best.s.d || (l.d === best.s.d && (l.t || 0) > (best.s.t || 0)))) best = { ex: ex, s: l };
      });
      if (best) lastRows.push({ g: g, ex: best.ex, s: best.s });
    });
    lastRows.sort((a, b) => a.s.d < b.s.d ? 1 : a.s.d > b.s.d ? -1 : 0);
    const lastHTML = lastRows.length
      ? '<div class="card">' + lastRows.slice(0, 6).map(r =>
        '<a class="row" href="#/e/' + r.ex.id + '"><div class="row-main"><div class="row-title">' + esc(r.g.name) + ' — ' + esc(r.ex.name) + '</div>' +
        '<div class="row-sub">' + esc(rel(r.s.d)) + '</div></div>' +
        '<div class="row-end"><span class="w num">' + fmtW(r.s.w) + '<small>كجم</small></span></div></a>').join('') + '</div>'
      : '<div class="empty">أول ما تسجّل أوزان، هنا هيظهر آخر تمرين لكل عضلة.</div>';

    /* progress */
    const prog = [];
    db.exercises.forEach(ex => {
      const a = setsOf(ex.id);
      if (!a.length) return;
      const best = Math.max.apply(null, a.map(s => s.w));
      prog.push({ ex: ex, best: best, first: a[0].w, last: a[a.length - 1], n: a.length });
    });
    prog.sort((x, y) => (y.last.t || 0) - (x.last.t || 0));
    const progHTML = prog.length
      ? '<div class="card">' + prog.slice(0, 4).map(p => {
        const d = p.best - p.first;
        return '<a class="row" href="#/e/' + p.ex.id + '"><div class="row-main"><div class="row-title">' + esc(p.ex.name) + '</div>' +
          '<div class="row-sub">' + p.n + ' سجل · بدأ من ' + fmtW(p.first) + ' كجم</div></div>' +
          '<div class="row-end"><span class="w num">' + fmtW(p.best) + '<small>كجم</small></span>' +
          (d > 0 ? '<span class="delta num">+' + fmtW(d) + '</span>' : '') + '</div></a>';
      }).join('') + '</div>'
      : '<div class="empty">سجّل تمرينين و تشوف تقدم الوزن هنا.</div>';

    return topbar() + '<div class="wrap">' +
      '<section class="card hero ' + (went ? 'is-done' : '') + '">' +
        '<div class="hero-top">' +
          '<div>' +
            '<div class="label">حضور الجيم</div>' +
            '<div class="hero-title">' + (went ? ic('check') + 'حاضر النهاردة' : 'لسه مسجلتش النهاردة') + '</div>' +
            '<div class="hero-meta">' + (mc ? mc + ' يوم في ' + MONTHS[now.getMonth()] : 'مفيش أيام مسجلة الشهر ده') + ' · إجمالي ' + db.visits.length + ' يوم</div>' +
          '</div>' +
          '<button class="btn ' + (went ? 'ghost sm' : 'primary') + '" data-act="toggle-today">' + (went ? 'شيل التسجيل' : 'سجّل النهاردة') + '</button>' +
        '</div>' +
        calHTML(now.getFullYear(), now.getMonth(), 'mini') +
        '<a class="link-quiet" href="#/attendance">تقويم الحضور' + ic('left') + '</a>' +
      '</section>' +
      secTitle('أوزان النهاردة', '#/groups', 'كل التمارين') + todayHTML +
      secTitle('آخر تمرين لكل عضلة', '#/groups', 'العضلات') + lastHTML +
      secTitle('تقدم الوزن') + progHTML +
      '</div>';
  }

  /* ---------------- groups ---------------- */
  function viewGroups() {
    const cards = db.groups.map(g => {
      const exs = exOfGroup(g.id);
      let last = null;
      exs.forEach(ex => { const l = lastSet(ex.id); if (l && (!last || l.d > last.d)) last = l; });
      return '<a class="gcard" href="#/g/' + g.id + '">' +
        '<div class="gcard-top"><span class="gname">' + esc(g.name) + '</span>' +
        (exs.length ? '<span class="gcount num">' + exs.length + '</span>' : '') + '</div>' +
        '<div class="gmeta">' + (last ? 'آخر مرة ' + esc(rel(last.d)) : 'لسه مفيش سجل') + '</div></a>';
    }).join('');
    return topbar() + '<div class="wrap">' +
      '<div class="sec"><h2>العضلات</h2><button class="btn soft sm" data-act="new-group">' + ic('plus') + 'عضلة</button></div>' +
      (db.groups.length ? '<div class="grid">' + cards + '</div>' : '<div class="empty">مفيش مجموعات. ضيف عضلة الأول.</div>') +
      secTitle('كل التمارين', null, null, db.exercises.length) +
      (db.exercises.length
        ? '<div class="card">' + db.exercises.slice().sort((a, b) => (a.name > b.name ? 1 : -1)).map(ex => {
          const l = lastSet(ex.id), g = G(ex.gid);
          return '<a class="row" href="#/e/' + ex.id + '"><div class="row-main"><div class="row-title">' + esc(ex.name) + '</div>' +
            '<div class="row-sub">' + esc(g ? g.name : '') + (l ? ' · آخر مرة ' + esc(rel(l.d)) : '') + '</div></div>' +
            '<div class="row-end">' + (l ? '<span class="w num">' + fmtW(l.w) + '<small>كجم</small></span>' : '<span class="chip">جديد</span>') + '</div></a>';
        }).join('') + '</div>'
        : '<div class="empty">ضيف أول تمرين: اسم العضلة أو الجهاز و الوزن.</div>') +
      '</div>';
  }

  function viewGroup(gid) {
    const g = G(gid);
    if (!g) return topbar() + '<div class="wrap"><div class="empty">المجموعة مش موجودة. <a href="#/groups">ارجع للعضلات</a></div></div>';
    const exs = exOfGroup(g.id);
    const rows = exs.map(ex => {
      const l = lastSet(ex.id);
      const a = setsOf(ex.id);
      const best = a.length ? Math.max.apply(null, a.map(s => s.w)) : 0;
      return '<a class="row" href="#/e/' + ex.id + '"><div class="row-main"><div class="row-title">' + esc(ex.name) + '</div>' +
        '<div class="row-sub">' + (l ? 'آخر مرة ' + esc(rel(l.d)) : 'لسه مفيش سجل') + (a.length ? ' · أفضل ' + fmtW(best) + ' كجم' : '') + '</div></div>' +
        '<div class="row-end">' + (l ? '<span class="w num">' + fmtW(l.w) + '<small>كجم</small></span>' : '<span class="chip">جديد</span>') + '</div></a>';
    }).join('');
    return topbar() + '<div class="wrap">' +
      '<a class="back" href="#/groups">' + ic('right') + 'العضلات</a>' +
      '<div class="sec"><h2>' + esc(g.name) + '</h2>' +
        '<button class="btn soft sm" data-act="new-ex" data-gid="' + g.id + '">' + ic('plus') + 'تمرين</button></div>' +
      (exs.length ? '<div class="card">' + rows + '</div>' : '<div class="empty">مفيش تمارين في ' + esc(g.name) + ' لسه.</div>') +
      '<button class="btn ghost block" style="margin-top:4px" data-act="edit-group" data-gid="' + g.id + '">' + ic('edit') + 'تعديل اسم العضلة</button>' +
      '</div>';
  }

  /* ---------------- exercise detail ---------------- */
  function viewExercise(eid) {
    const ex = E(eid);
    if (!ex) return topbar() + '<div class="wrap"><div class="empty">التمرين مش موجود. <a href="#/groups">ارجع للتمارين</a></div></div>';
    const g = G(ex.gid);
    const a = setsOf(ex.id);
    const last = a.length ? a[a.length - 1] : null;
    const best = a.length ? Math.max.apply(null, a.map(s => s.w)) : 0;
    const pts = a.slice(-12).map(s => s.w);
    const hist = a.slice().reverse().slice(0, 40).map(s =>
      '<div class="hitem"><div class="hd">' + esc(fmtD(s.d)) + '</div>' +
      '<div class="hw num">' + fmtW(s.w) + ' <small>كجم' + (s.r ? ' · ' + s.r : '') + '</small></div>' +
      '<button class="iconbtn" data-act="open-log" data-eid="' + ex.id + '" data-sid="' + s.id + '" aria-label="تعديل">' + ic('edit') + '</button>' +
      '<button class="iconbtn danger" data-act="del-set" data-sid="' + s.id + '" aria-label="مسح">' + ic('trash') + '</button></div>').join('');

    return topbar() + '<div class="wrap">' +
      '<a class="back" href="#/g/' + ex.gid + '">' + ic('right') + esc(g ? g.name : 'العضلات') + '</a>' +
      '<div class="sec"><h2>' + esc(ex.name) + '</h2>' +
        '<button class="btn ghost sm" data-act="edit-ex" data-eid="' + ex.id + '">' + ic('edit') + 'تعديل</button></div>' +
      '<div class="card">' +
        '<div class="label">آخر وزن</div>' +
        '<div class="display"><span class="num">' + (last ? fmtW(last.w) : '—') + '</span>' + (last ? '<span class="unit">كجم</span>' : '') + '</div>' +
        (last ? '<div class="muted" style="font-size:12.5px">' + esc(fmtD(last.d)) + ' · ' + esc(rel(last.d)) + '</div>' : '<div class="muted" style="font-size:12.5px">لسه مفيش أوزان مسجلة</div>') +
        '<div class="statrow" style="margin-top:14px">' +
          '<div class="stat"><div class="k">أفضل وزن</div><div class="v num">' + (best ? fmtW(best) + '<small>كجم</small>' : '—') + '</div></div>' +
          '<div class="stat"><div class="k">مرات التسجيل</div><div class="v num">' + a.length + '</div></div>' +
        '</div>' +
        (pts.length > 1 ? spark(pts) + '<div class="label" style="margin-top:8px">آخر ' + pts.length + ' تسجيل</div>' : '') +
      '</div>' +
      '<button class="btn primary block" data-act="open-log" data-eid="' + ex.id + '">' + ic('plus') + 'سجّل وزن</button>' +
      secTitle('السجل', null, null, a.length) +
      (a.length ? '<div class="card">' + hist + '</div>' : '<div class="empty">مفيش أوزان مسجلة للتمرين ده.</div>') +
      '</div>';
  }

  /* ---------------- attendance ---------------- */
  function viewAttendance() {
    const now = new Date();
    const isCurrent = calY === now.getFullYear() && calM === now.getMonth();
    const t = todayStr();
    const went = db.visits.indexOf(t) >= 0;
    const count = visitsIn(calY, calM).length;
    const total = db.visits.length;
    const thisMonth = visitsIn(now.getFullYear(), now.getMonth()).length;
    const list = db.visits.slice().sort().reverse().slice(0, 60).map(d =>
      '<div class="hitem"><div class="hd">' + esc(fmtD(d)) + '</div>' +
      '<div class="hw num">' + esc(rel(d)) + '</div>' +
      '<button class="iconbtn danger" data-act="toggle-day" data-date="' + d + '" aria-label="مسح">' + ic('x') + '</button></div>').join('');

    return topbar() + '<div class="wrap">' +
      '<div class="sec"><h2>حضور الجيم</h2></div>' +
      '<div class="card">' +
        '<div class="statrow">' +
          '<div class="stat"><div class="k">' + MONTHS[calM] + '</div><div class="v num">' + count + '<small>يوم</small></div></div>' +
          '<div class="stat"><div class="k">الشهر الحالي</div><div class="v num">' + thisMonth + '<small>يوم</small></div></div>' +
          '<div class="stat"><div class="k">إجمالي</div><div class="v num">' + total + '<small>يوم</small></div></div>' +
        '</div>' +
        '<div class="calhead">' +
          '<button data-act="cal-prev" aria-label="الشهر السابق">' + ic('right') + '</button>' +
          '<div class="mon">' + MONTHS[calM] + ' ' + calY + '</div>' +
          '<button data-act="cal-next" aria-label="الشهر التالي"' + (isCurrent ? ' disabled' : '') + '>' + ic('left') + '</button>' +
        '</div>' +
        calHTML(calY, calM, 'big') +
        '<button class="btn ' + (went ? 'ghost' : 'primary') + ' block" style="margin-top:16px" data-act="toggle-today">' +
          (went ? 'شيل تسجيل النهاردة' : 'سجّل النهاردة') + '</button>' +
        '<div class="sheet-note">دوس على أي يوم في التقويم عشان تسجله أو تشيله.</div>' +
      '</div>' +
      secTitle('الأيام اللي روحت فيها', null, null, total) +
      (total ? '<div class="card">' + list + '</div>' : '<div class="empty">مفيش أيام مسجلة لسه. دوس «سجّل النهاردة».</div>') +
      '</div>';
  }

  /* ---------------- settings ---------------- */
  function viewSettings() {
    return topbar() + '<div class="wrap">' +
      '<div class="sec"><h2>إعدادات</h2></div>' +
      '<div class="card">' +
        '<div class="row"><div class="row-main"><div class="row-title">ثبّت التطبيق</div>' +
        '<div class="row-sub">يفتح من الشاشة الرئيسية من غير نت</div></div>' +
        '<button class="btn soft sm" data-act="install">' + ic('install') + 'تثبيت</button></div>' +
        '<div class="sheet-note">لو مفيش زرار تثبيت: من كروم دوس ⋮ ← «إضافة إلى الشاشة الرئيسية».</div>' +
      '</div>' +
      '<div class="card">' +
        '<div class="row"><div class="row-main"><div class="row-title">نسخة احتياطية</div>' +
        '<div class="row-sub">نزّل بياناتك في ملف أو رجّعها</div></div>' +
        '<div style="display:flex;gap:6px"><button class="btn ghost sm" data-act="export">' + ic('download') + 'تنزيل</button>' +
        '<button class="btn ghost sm" data-act="import">' + ic('upload') + 'استرجاع</button></div></div>' +
        '<div class="sheet-note">بياناتك على الجهاز بس. خد نسخة من وقت للتاني عشان متضيعش.</div>' +
      '</div>' +
      '<div class="card">' +
        '<div class="row"><div class="row-main"><div class="row-title">البيانات</div>' +
        '<div class="row-sub num">' + db.exercises.length + ' تمرين · ' + db.sets.length + ' سجل وزن · ' + db.visits.length + ' يوم جيم</div></div></div>' +
        '<button class="btn danger block" style="margin-top:12px" data-act="wipe">' + ic('trash') + 'امسح كل البيانات</button>' +
      '</div>' +
      '<div class="card"><div class="sheet-note" style="margin:0">Lege Gym — نسخة ١. شغال أوفلاين بالكامل، مفيش سيرفر و لا حساب.</div></div>' +
      '</div>';
  }

  /* ---------------- render ---------------- */
  function render() {
    const r = (location.hash || '').replace(/^#\/?/, '') || 'home';
    const parts = r.split('/');
    const view = parts[0], arg = parts[1];
    let html;
    if (view === 'groups') html = viewGroups();
    else if (view === 'g') html = viewGroup(arg);
    else if (view === 'e') html = viewExercise(arg);
    else if (view === 'attendance') html = viewAttendance();
    else if (view === 'settings') html = viewSettings();
    else html = viewHome();

    const y = window.scrollY;
    app.innerHTML = html;
    if (r !== lastRoute) { window.scrollTo(0, 0); lastRoute = r; }
    else window.scrollTo(0, y);

    const tab = (view === 'g' || view === 'e') ? 'groups' : view;
    document.querySelectorAll('#tabs a').forEach(a => a.classList.toggle('on', a.dataset.tab === tab));
    fab.style.display = 'grid';
  }

  /* ---------------- sheets ---------------- */
  function openSheet(s) {
    sheet = s;
    renderSheet();
    requestAnimationFrame(() => root.classList.add('open'));
  }
  function closeSheet() {
    root.classList.remove('open');
    sheet = null;
    setTimeout(() => { if (!sheet) root.innerHTML = ''; }, 260);
  }
  function renderSheet() {
    if (!sheet) { root.innerHTML = ''; return; }
    root.innerHTML = '<div class="backdrop" data-act="close-sheet"></div>' +
      '<div class="sheet"><div class="grip"></div>' + sheetHTML() + '</div>';
  }

  function sheetHTML() {
    if (!sheet) return '';
    if (sheet.kind === 'log') return sheetLog();
    if (sheet.kind === 'ex') return sheetEx();
    if (sheet.kind === 'group') return sheetGroup();
    if (sheet.kind === 'confirm') return sheetConfirm();
    return '';
  }

  /* --- log sheet --- */
  function sheetLog() {
    if (sheet.step === 'pick') {
      return '<div class="sheet-head"><h3>سجّل وزن</h3><button class="xbtn" data-act="close-sheet" aria-label="قفل">' + ic('x') + '</button></div>' +
        '<input class="input" id="pq" placeholder="دوّر على تمرين…" autocomplete="off" value="' + esc(sheet.q || '') + '">' +
        '<button class="btn soft block" style="margin:10px 0" data-act="new-ex" data-gid="' + (sheet.gid || '') + '">' + ic('plus') + 'تمرين جديد</button>' +
        '<div id="plist">' + plistHTML(sheet.q || '') + '</div>';
    }
    const ex = E(sheet.eid);
    const g = ex ? G(ex.gid) : null;
    const editing = !!sheet.sid;
    const old = editing ? db.sets.find(s => s.id === sheet.sid) : null;
    const last = ex ? lastSet(ex.id) : null;
    const w = sheet.w != null ? sheet.w : (old ? old.w : (last ? last.w : 20));
    const reps = sheet.r != null ? sheet.r : (old ? (old.r || '') : '');
    const date = sheet.d || (old ? old.d : todayStr());
    return '<div class="sheet-head"><h3>' + (editing ? 'تعديل سجل' : 'سجّل وزن') + '</h3>' +
        '<button class="xbtn" data-act="close-sheet" aria-label="قفل">' + ic('x') + '</button></div>' +
      '<div style="margin-bottom:14px"><div style="font-size:15px;font-weight:700">' + esc(ex ? ex.name : '—') + '</div>' +
        '<div class="row-sub">' + esc(g ? g.name : '') + (last && !editing ? ' · آخر وزن ' + fmtW(last.w) + ' كجم' : '') + '</div></div>' +
      '<div class="field" style="margin-bottom:8px"><label>الوزن (كجم)</label>' +
      '<div class="stepper">' +
        '<button class="step" data-act="w-step" data-d="-2.5" aria-label="ناقص">−</button>' +
        '<div class="wbox"><input id="w" type="number" inputmode="decimal" step="0.5" min="0" value="' + fmtW(w) + '" aria-label="الوزن بالكيلو"></div>' +
        '<button class="step" data-act="w-step" data-d="2.5" aria-label="زود">+</button>' +
      '</div></div>' +
      '<div class="quick">' +
        (last && !editing ? '<button data-act="w-set" data-v="' + last.w + '">زي آخر مرة · ' + fmtW(last.w) + '</button>' : '') +
        '<button data-act="w-set" data-v="20">20</button><button data-act="w-set" data-v="40">40</button>' +
        '<button data-act="w-set" data-v="60">60</button><button data-act="w-set" data-v="80">80</button>' +
      '</div>' +
      '<div class="two" style="margin-top:14px">' +
        '<div class="field"><label>التكرارات (اختياري)</label>' +
          '<input class="input num" id="r" type="number" inputmode="numeric" min="0" placeholder="—" value="' + esc(reps) + '"></div>' +
        '<div class="field"><label>التاريخ</label>' +
          '<input class="input num" id="d" type="date" value="' + esc(date) + '" max="' + todayStr() + '"></div>' +
      '</div>' +
      '<button class="btn primary block" data-act="save-set">حفظ</button>' +
      (editing ? '<button class="btn danger block" style="margin-top:8px" data-act="del-set" data-sid="' + sheet.sid + '">' + ic('trash') + 'امسح السجل ده</button>' : '') +
      '<button class="btn ghost block" style="margin-top:8px" data-act="change-ex">غيّر التمرين</button>';
  }

  function plistHTML(q) {
    const query = String(q || '').trim().toLowerCase();
    let html = '';
    let any = false;
    db.groups.forEach(g => {
      const exs = exOfGroup(g.id).filter(e => !query || e.name.toLowerCase().indexOf(query) >= 0);
      if (!exs.length) return;
      any = true;
      html += '<div class="pgroup">' + esc(g.name) + '</div>';
      exs.forEach(e => {
        const l = lastSet(e.id);
        html += '<button class="pitem" data-act="pick-ex" data-eid="' + e.id + '">' +
          '<span class="pn">' + esc(e.name) + '</span>' +
          '<span class="pm num">' + (l ? fmtW(l.w) + ' كجم · ' + esc(rel(l.d)) : 'لسه مفيش') + '</span></button>';
      });
    });
    if (!any) {
      html = '<div class="empty">' + (db.exercises.length ? 'مفيش تمرين بالاسم ده.' : 'مفيش تمارين لسه — ضيف تمرين جديد.') + '</div>';
    }
    return html;
  }

  /* --- exercise editor --- */
  function sheetEx() {
    const editing = sheet.mode === 'edit';
    const ex = editing ? E(sheet.eid) : null;
    const gid = ex ? ex.gid : (sheet.gid || (db.groups[0] && db.groups[0].id) || '');
    return '<div class="sheet-head"><h3>' + (editing ? 'تعديل تمرين' : 'تمرين جديد') + '</h3>' +
        '<button class="xbtn" data-act="close-sheet" aria-label="قفل">' + ic('x') + '</button></div>' +
      '<div class="field"><label>اسم العضلة أو الجهاز</label>' +
        '<input class="input" id="exname" placeholder="مثال: بنش مستوي / Lat Pulldown" autocomplete="off" value="' + esc(ex ? ex.name : '') + '"></div>' +
      '<div class="field"><label>المجموعة (العضلة)</label>' +
        '<select class="input" id="exgid">' + db.groups.map(g =>
          '<option value="' + g.id + '"' + (g.id === gid ? ' selected' : '') + '>' + esc(g.name) + '</option>').join('') +
        '</select></div>' +
      '<button class="btn ghost block" style="margin-bottom:10px" data-act="new-group" data-from="ex">' + ic('plus') + 'عضلة جديدة</button>' +
      '<button class="btn primary block" data-act="save-ex">' + (editing ? 'حفظ التعديل' : 'ضيف التمرين') + '</button>' +
      (editing ? '<button class="btn danger block" style="margin-top:8px" data-act="del-ex" data-eid="' + ex.id + '">' + ic('trash') + 'امسح التمرين</button>' : '');
  }

  /* --- group editor --- */
  function sheetGroup() {
    const editing = sheet.mode === 'edit';
    const g = editing ? G(sheet.gid) : null;
    return '<div class="sheet-head"><h3>' + (editing ? 'تعديل العضلة' : 'عضلة جديدة') + '</h3>' +
        '<button class="xbtn" data-act="close-sheet" aria-label="قفل">' + ic('x') + '</button></div>' +
      '<div class="field"><label>اسم المجموعة</label>' +
        '<input class="input" id="gname" placeholder="مثال: صدر / باي / ظهر" autocomplete="off" value="' + esc(g ? g.name : '') + '"></div>' +
      '<button class="btn primary block" data-act="save-group">حفظ</button>' +
      (editing ? '<button class="btn danger block" style="margin-top:8px" data-act="del-group" data-gid="' + g.id + '">' + ic('trash') + 'امسح المجموعة</button>' : '');
  }

  function sheetConfirm() {
    return '<div class="sheet-head"><h3>' + esc(sheet.title || 'متأكد؟') + '</h3>' +
        '<button class="xbtn" data-act="close-sheet" aria-label="قفل">' + ic('x') + '</button></div>' +
      '<div class="muted" style="margin-bottom:16px;font-size:13px">' + esc(sheet.text || '') + '</div>' +
      '<button class="btn danger block" data-act="confirm-ok">' + esc(sheet.ok || 'امسح') + '</button>' +
      '<button class="btn ghost block" style="margin-top:8px" data-act="close-sheet">إلغاء</button>';
  }

  /* ---------------- actions ---------------- */
  function refreshList() {
    const box = document.getElementById('plist');
    if (box) box.innerHTML = plistHTML(sheet && sheet.q);
  }

  const ACTIONS = {
    'close-sheet': () => closeSheet(),

    'toggle-today': () => { toggleDay(todayStr()); },

    'toggle-day': el => { toggleDay(el.dataset.date); },

    'cal-prev': () => { calM--; if (calM < 0) { calM = 11; calY--; } render(); },
    'cal-next': () => {
      const n = new Date();
      if (calY === n.getFullYear() && calM === n.getMonth()) return;
      calM++; if (calM > 11) { calM = 0; calY++; } render();
    },

    'open-log': el => {
      const eid = el.dataset.eid || '';
      const sid = el.dataset.sid || '';
      if (eid) {
        const s = sid ? db.sets.find(x => x.id === sid) : null;
        openSheet({ kind: 'log', step: 'form', eid: eid, sid: sid, w: s ? s.w : null, r: s ? (s.r || '') : '', d: s ? s.d : '' });
      } else {
        openSheet({ kind: 'log', step: 'pick', q: '', gid: '' });
      }
    },

    'pick-ex': el => {
      sheet = { kind: 'log', step: 'form', eid: el.dataset.eid, sid: '', w: null, r: '', d: '' };
      renderSheet();
    },

    'change-ex': () => {
      sheet = { kind: 'log', step: 'pick', q: '', gid: '' };
      renderSheet();
    },

    'w-step': el => {
      const inp = document.getElementById('w');
      if (!inp) return;
      const v = (parseFloat(inp.value) || 0) + parseFloat(el.dataset.d);
      inp.value = fmtW(Math.max(0, Math.round(v * 10) / 10));
    },
    'w-set': el => { const inp = document.getElementById('w'); if (inp) inp.value = el.dataset.v; },

    'save-set': () => {
      const ex = E(sheet.eid);
      if (!ex) { toast('اختار تمرين الأول'); return; }
      const wi = document.getElementById('w');
      const ri = document.getElementById('r');
      const di = document.getElementById('d');
      const w = parseFloat(wi && wi.value);
      if (!isFinite(w) || w <= 0) { toast('اكتب الوزن'); if (wi) wi.focus(); return; }
      const r = ri && ri.value !== '' ? parseInt(ri.value, 10) : null;
      const d = (di && di.value) || todayStr();
      if (sheet.sid) {
        const s = db.sets.find(x => x.id === sheet.sid);
        if (s) { s.w = w; s.r = r; s.d = d; s.t = Date.now(); }
        toast('اتعدل');
      } else {
        db.sets.push({ id: uid('s'), eid: ex.id, w: w, r: r, d: d, t: Date.now() });
        toast('اتسجل ✓');
      }
      save(); closeSheet(); render();
    },

    'del-set': el => {
      const sid = el.dataset.sid || (sheet && sheet.sid);
      if (!sid) return;
      const s = db.sets.find(x => x.id === sid);
      if (!s) return;
      const ex = E(s.eid);
      openSheet({
        kind: 'confirm', title: 'امسح السجل ده؟',
        text: (ex ? ex.name + ' — ' : '') + fmtW(s.w) + ' كجم · ' + fmtD(s.d),
        ok: 'امسح', cb: () => {
          db.sets = db.sets.filter(x => x.id !== sid);
          save(); closeSheet(); render(); toast('اتمسح');
        }
      });
    },

    'new-ex': el => {
      const gid = (el && el.dataset.gid) || (sheet && sheet.gid) || '';
      openSheet({ kind: 'ex', mode: 'new', gid: gid });
      setTimeout(() => { const i = document.getElementById('exname'); if (i) i.focus(); }, 280);
    },

    'edit-ex': el => { openSheet({ kind: 'ex', mode: 'edit', eid: el.dataset.eid }); },

    'save-ex': () => {
      const nameI = document.getElementById('exname');
      const gidI = document.getElementById('exgid');
      const name = nameI ? nameI.value.trim() : '';
      const gid = gidI ? gidI.value : '';
      if (!name) { toast('اكتب اسم التمرين'); if (nameI) nameI.focus(); return; }
      if (!gid) { toast('اختار مجموعة'); return; }
      if (sheet.mode === 'edit') {
        const ex = E(sheet.eid);
        if (ex) { ex.name = name; ex.gid = gid; }
        save(); closeSheet(); render(); toast('اتعدل');
      } else {
        const ex = { id: uid('e'), gid: gid, name: name, created: Date.now() };
        db.exercises.push(ex);
        save();
        sheet = { kind: 'log', step: 'form', eid: ex.id, sid: '', w: null, r: '', d: '' };
        renderSheet(); render();
        setTimeout(() => { const i = document.getElementById('w'); if (i) i.select(); }, 200);
      }
    },

    'del-ex': el => {
      const eid = el.dataset.eid;
      const ex = E(eid);
      if (!ex) return;
      const n = db.sets.filter(s => s.eid === eid).length;
      openSheet({
        kind: 'confirm', title: 'امسح التمرين؟',
        text: ex.name + (n ? ' — و هيمسح معاه ' + n + ' سجل وزن' : ''),
        ok: 'امسح', cb: () => {
          db.exercises = db.exercises.filter(e => e.id !== eid);
          db.sets = db.sets.filter(s => s.eid !== eid);
          save(); closeSheet(); location.hash = '#/groups'; render(); toast('اتمسح');
        }
      });
    },

    'new-group': el => {
      const from = (el && el.dataset.from) || '';
      openSheet({ kind: 'group', mode: 'new', from: from });
      setTimeout(() => { const i = document.getElementById('gname'); if (i) i.focus(); }, 280);
    },

    'edit-group': el => { openSheet({ kind: 'group', mode: 'edit', gid: el.dataset.gid }); },

    'save-group': () => {
      const i = document.getElementById('gname');
      const name = i ? i.value.trim() : '';
      if (!name) { toast('اكتب اسم المجموعة'); if (i) i.focus(); return; }
      if (sheet.mode === 'edit') {
        const g = G(sheet.gid);
        if (g) g.name = name;
        save(); closeSheet(); render(); toast('اتعدل');
      } else {
        const g = { id: uid('g'), name: name };
        db.groups.push(g);
        save();
        const from = sheet.from;
        if (from === 'ex') {
          openSheet({ kind: 'ex', mode: 'new', gid: g.id });
        } else {
          closeSheet(); render(); toast('اتضافت');
        }
      }
    },

    'del-group': el => {
      const gid = el.dataset.gid;
      const g = G(gid);
      if (!g) return;
      const exs = exOfGroup(gid);
      if (exs.length) { toast('فيها ' + exs.length + ' تمرين — امسحهم الأول'); return; }
      openSheet({
        kind: 'confirm', title: 'امسح المجموعة؟', text: g.name, ok: 'امسح',
        cb: () => {
          db.groups = db.groups.filter(x => x.id !== gid);
          save(); closeSheet(); location.hash = '#/groups'; render(); toast('اتمسحت');
        }
      });
    },

    'confirm-ok': () => { if (sheet && typeof sheet.cb === 'function') sheet.cb(); },

    'install': () => {
      if (installEvt) { installEvt.prompt(); installEvt = null; }
      else toast('من كروم: ⋮ ← إضافة إلى الشاشة الرئيسية');
    },

    'export': () => {
      const blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'lege-gym-' + todayStr() + '.json';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 3000);
      toast('اتنزلت النسخة');
    },

    'import': () => {
      const inp = document.createElement('input');
      inp.type = 'file'; inp.accept = 'application/json,.json';
      inp.addEventListener('change', () => {
        const f = inp.files && inp.files[0];
        if (!f) return;
        const rd = new FileReader();
        rd.onload = () => {
          try {
            const d = JSON.parse(String(rd.result));
            if (!d || !Array.isArray(d.groups) || !Array.isArray(d.exercises) || !Array.isArray(d.sets)) throw new Error('bad');
            db = {
              v: 1,
              groups: d.groups,
              exercises: d.exercises,
              sets: d.sets,
              visits: Array.isArray(d.visits) ? d.visits : []
            };
            save(); render(); toast('اتسترجع ✓');
          } catch (e) { toast('الملف مش صالح'); }
        };
        rd.readAsText(f);
      });
      inp.click();
    },

    'wipe': () => {
      openSheet({
        kind: 'confirm', title: 'امسح كل البيانات؟',
        text: 'كل التمارين و الأوزان و أيام الحضور هتتمسح من الجهاز. مش هينفع نرجّعها.',
        ok: 'امسح كل حاجة',
        cb: () => {
          db = { v: 1, groups: DEF_GROUPS.map(n => ({ id: uid('g'), name: n })), exercises: [], sets: [], visits: [] };
          save(); closeSheet(); location.hash = '#/home'; render(); toast('اتمسح كله');
        }
      });
    }
  };

  function toggleDay(date) {
    if (!date) return;
    if (date > todayStr()) { toast('اليوم ده لسه مجاش'); return; }
    const i = db.visits.indexOf(date);
    if (i >= 0) { db.visits.splice(i, 1); toast('شيلنا ' + fmtShort(date)); }
    else { db.visits.push(date); toast(date === todayStr() ? 'تسجيل حضور ✓' : 'اتسجل ' + fmtShort(date)); }
    save(); render();
  }

  /* ---------------- events ---------------- */
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const act = el.dataset.act;
    if (ACTIONS[act]) { e.preventDefault(); ACTIONS[act](el); }
  });

  document.addEventListener('input', e => {
    if (e.target && e.target.id === 'pq' && sheet) {
      sheet.q = e.target.value;
      refreshList();
    }
  });

  fab.addEventListener('click', () => {
    openSheet({ kind: 'log', step: 'pick', q: '', gid: '' });
  });

  window.addEventListener('hashchange', () => { closeSheet(); render(); });

  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    installEvt = e;
  });

  /* ---------------- boot ---------------- */
  db = load();
  save();
  render();

  /* the APK ships its files inside the app, so it needs no service worker */
  const isPackagedApp = location.hostname === 'legegym.local' || location.protocol === 'file:';
  if ('serviceWorker' in navigator && !isPackagedApp) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(err => console.warn('SW failed', err));
    });
  }

  /* keep the sheet usable when the keyboard opens */
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', () => {
      const s = root.querySelector('.sheet');
      if (s) s.style.maxHeight = Math.max(320, window.visualViewport.height - 24) + 'px';
    });
  }
})();

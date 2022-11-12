(function () {
  var state = {
    data: null,
    borough: 'ALL',
    minRate: 1,
    query: '',
    sortKey: 'Rate',
    sortAsc: false
  };

  var themeBtn = document.getElementById('themeToggle');
  themeBtn.addEventListener('click', function () {
    var cur = document.documentElement.getAttribute('data-theme') || 'dark';
    var next = cur === 'light' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem('theme', next); } catch (e) {}
  });

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function renderKpis(data) {
    var best = data.benchmarks[0];
    var cards = [
      { val: data.meta.total_schools, lbl: 'NYC High Schools Analyzed' },
      { val: data.meta.borough_count, lbl: 'NYC Boroughs Covered' },
      { val: (best.within_one_point_acc * 100).toFixed(1) + '%', lbl: '5-Fold CV Accuracy (±1 Pt)' },
      { val: best.r2.toFixed(3), lbl: 'Best Model R² (' + best.model_name.replace('Regressor', '') + ')' }
    ];
    var grid = document.getElementById('kpiGrid');
    grid.replaceChildren();
    cards.forEach(function (c) {
      var card = el('div', 'kpi-card');
      card.appendChild(el('div', 'kpi-val', c.val));
      card.appendChild(el('div', 'kpi-lbl', c.lbl));
      grid.appendChild(card);
    });
  }

  function renderBenchmarks(benchmarks) {
    var grid = document.getElementById('benchmarkGrid');
    grid.replaceChildren();
    benchmarks.forEach(function (b, idx) {
      var card = el('article', idx === 0 ? 'bench-card best' : 'bench-card');
      var head = el('div', 'bench-title');
      head.appendChild(el('span', null, b.model_name));
      if (idx === 0) head.appendChild(el('span', 'pill', 'Best RMSE'));
      card.appendChild(head);

      var metrics = el('div', 'metrics-row');
      [
        ['RMSE', b.rmse.toFixed(4)],
        ['MAE', b.mae.toFixed(4)],
        ['R² Score', b.r2.toFixed(4)],
        ['Within ±1 Pt', (b.within_one_point_acc * 100).toFixed(2) + '%']
      ].forEach(function (pair) {
        var item = el('div', 'metric-item');
        item.appendChild(el('span', null, pair[0]));
        item.appendChild(el('strong', null, pair[1]));
        metrics.appendChild(item);
      });
      card.appendChild(metrics);
      grid.appendChild(card);
    });
  }

  function renderBoroughs(boroughs) {
    var list = document.getElementById('boroughBars');
    list.replaceChildren();
    boroughs.forEach(function (b) {
      var row = el('div', state.borough === b.Borough ? 'bar-row active' : 'bar-row');
      var meta = el('div', 'bar-meta');
      meta.appendChild(el('strong', null, b.Borough + ' (' + b.school_count + ')'));
      meta.appendChild(
        el('span', null, 'Avg Rate ' + b.mean_rate.toFixed(2) + ' · Grad ' + (b.mean_grad_rate * 100).toFixed(1) + '%')
      );
      var track = el('div', 'bar-track');
      var fill = el('div', 'bar-fill');
      fill.style.width = Math.min(100, (b.mean_rate / 10) * 100).toFixed(1) + '%';
      track.appendChild(fill);
      row.appendChild(meta);
      row.appendChild(track);
      row.addEventListener('click', function () {
        state.borough = state.borough === b.Borough ? 'ALL' : b.Borough;
        document.getElementById('boroughSelect').value = state.borough;
        renderBoroughs(state.data.boroughs);
        renderSchools();
      });
      list.appendChild(row);
    });
  }

  function renderHousing(forecasts) {
    var list = document.getElementById('housingBars');
    list.replaceChildren();
    var top = forecasts.slice(0, 6);
    var maxGrowth = top.length ? top[0].five_year_growth_pct : 1;
    top.forEach(function (h) {
      var row = el('div', 'bar-row');
      row.style.cursor = 'default';
      var meta = el('div', 'bar-meta');
      meta.appendChild(el('strong', null, h.Region));
      meta.appendChild(
        el('span', null, '$' + Math.round(h.current_price).toLocaleString() + ' (+' + h.five_year_growth_pct.toFixed(1) + '%)')
      );
      var track = el('div', 'bar-track');
      var fill = el('div', 'bar-fill');
      fill.style.width = Math.max(8, (h.five_year_growth_pct / maxGrowth) * 100).toFixed(1) + '%';
      track.appendChild(fill);
      row.appendChild(meta);
      row.appendChild(track);
      list.appendChild(row);
    });
  }

  function renderSchools() {
    var q = state.query.trim().toLowerCase();
    var filtered = state.data.schools.filter(function (s) {
      if (state.borough !== 'ALL' && s.Borough !== state.borough) return false;
      if ((Number(s.Rate) || 0) < state.minRate) return false;
      if (q) {
        var hay = (s.school_name + ' ' + s.dbn + ' ' + s.zipcode).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });

    filtered.sort(function (a, b) {
      var av = a[state.sortKey];
      var bv = b[state.sortKey];
      var cmp = typeof av === 'number' && typeof bv === 'number'
        ? av - bv
        : String(av || '').localeCompare(String(bv || ''));
      return state.sortAsc ? cmp : -cmp;
    });

    document.getElementById('schoolCountLabel').textContent =
      'Showing ' + filtered.length + ' of ' + state.data.schools.length + ' schools';

    var body = document.getElementById('schoolsBody');
    body.replaceChildren();
    filtered.forEach(function (s) {
      var tr = el('tr');
      tr.appendChild(el('td', null, s.school_name));
      tr.appendChild(el('td', null, s.dbn));
      tr.appendChild(el('td', null, s.Borough));
      tr.appendChild(el('td', 'num', s.Rate));
      tr.appendChild(el('td', 'num', s.grad_rate !== null ? (s.grad_rate * 100).toFixed(1) + '%' : '—'));
      tr.appendChild(el('td', 'num', s.attendance_rate !== null ? (s.attendance_rate * 100).toFixed(1) + '%' : '—'));
      tr.appendChild(el('td', 'num', s['#_AP_cours']));
      tr.appendChild(el('td', 'num', Number(s.total_students).toLocaleString()));
      body.appendChild(tr);
    });
  }

  fetch('data/dashboard.json')
    .then(function (resp) { return resp.json(); })
    .then(function (data) {
      state.data = data;
      var select = document.getElementById('boroughSelect');
      data.boroughs.forEach(function (b) {
        var opt = el('option', null, b.Borough);
        opt.value = b.Borough;
        select.appendChild(opt);
      });

      renderKpis(data);
      renderBenchmarks(data.benchmarks);
      renderBoroughs(data.boroughs);
      renderHousing(data.housing_forecasts);
      renderSchools();

      select.addEventListener('change', function (e) {
        state.borough = e.target.value;
        renderBoroughs(data.boroughs);
        renderSchools();
      });

      document.getElementById('searchInput').addEventListener('input', function (e) {
        state.query = e.target.value;
        renderSchools();
      });

      document.getElementById('minRateInput').addEventListener('input', function (e) {
        state.minRate = Number(e.target.value);
        document.getElementById('minRateVal').textContent = String(state.minRate);
        renderSchools();
      });

      document.querySelectorAll('th[data-sort]').forEach(function (th) {
        th.addEventListener('click', function () {
          var key = th.getAttribute('data-sort');
          if (state.sortKey === key) {
            state.sortAsc = !state.sortAsc;
          } else {
            state.sortKey = key;
            state.sortAsc = key === 'school_name' || key === 'Borough' || key === 'dbn';
          }
          renderSchools();
        });
      });
    });
})();

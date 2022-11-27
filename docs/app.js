(function () {
  var state = {
    data: null,
    borders: null,
    borough: 'ALL',
    minRate: 1,
    query: '',
    sortKey: 'Rate',
    sortAsc: false,
    schoolWeight: 60,
    maxPrice: 2500000,
    horizon: 'y0',
    showSchools: true
  };

  var map = null;
  var tileLayer = null;
  var hoodLayer = null;
  var schoolLayer = null;

  var themeBtn = document.getElementById('themeToggle');
  themeBtn.addEventListener('click', function () {
    var cur = document.documentElement.getAttribute('data-theme') || 'dark';
    var next = cur === 'light' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem('theme', next); } catch (e) {}
    updateTileLayer();
  });

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function formatUsd(val) {
    if (val === null || val === undefined || isNaN(val)) return 'N/A';
    return '$' + Math.round(val).toLocaleString();
  }

  function getFilteredSchools() {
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
    return filtered;
  }

  function renderKpis(data) {
    var best = data.benchmarks[0];
    var cards = [
      { val: data.meta.total_schools, lbl: 'NYC High Schools Mapped' },
      { val: Object.keys(data.district_stats || {}).length, lbl: 'NYC School Districts' },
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
        renderSchoolMarkers();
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
        el('span', null, formatUsd(h.current_price) + ' (+' + h.five_year_growth_pct.toFixed(1) + '%)')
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
    var filtered = getFilteredSchools();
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

  function updateTileLayer() {
    if (!map || typeof L === 'undefined') return;
    var isLight = (document.documentElement.getAttribute('data-theme') || 'dark') === 'light';
    var url = isLight
      ? 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png'
      : 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png';
    if (tileLayer) map.removeLayer(tileLayer);
    tileLayer = L.tileLayer(url, {
      attribution: '&copy; OpenStreetMap &copy; CARTO',
      maxZoom: 18
    }).addTo(map);
  }

  function scoreNeighborhood(props) {
    var distId = String(props.school_district || '');
    var dist = (state.data.district_stats || {})[distId];
    var priceRec = (state.data.neighborhood_prices || {})[props.neighborhood];
    var price = priceRec ? priceRec[state.horizon] : null;
    var schoolScore = dist ? Math.min(1, dist.mean_rate / 8.0) : 0.4;
    var overBudget = price !== null && price !== undefined && state.maxPrice < 2500000 && price > state.maxPrice;
    var affordScore = (price !== null && price !== undefined)
      ? Math.max(0, Math.min(1, 1 - (price - 250000) / 1800000))
      : 0.45;
    var w = state.schoolWeight / 100;
    var composite = w * schoolScore + (1 - w) * affordScore;
    return { dist: dist, price: price, overBudget: overBudget, composite: composite };
  }

  function colorForNeighborhood(info) {
    if (info.overBudget) return '#334155';
    if (info.composite >= 0.68) return '#10b981';
    if (info.composite >= 0.54) return '#0ea5e9';
    if (info.composite >= 0.40) return '#38bdf8';
    return '#64748b';
  }

  function renderInspector(props, info) {
    var box = document.getElementById('mapInspector');
    box.replaceChildren();
    box.appendChild(el('h3', null, props.neighborhood || 'Neighborhood'));
    var rows = [
      ['School District', props.school_district ? 'District ' + props.school_district : 'N/A'],
      ['District Avg Rate', info.dist ? info.dist.mean_rate.toFixed(2) + ' / 10' : 'N/A'],
      ['District Schools', info.dist ? info.dist.school_count : 'N/A'],
      ['Avg Grad Rate', info.dist ? (info.dist.mean_grad_rate * 100).toFixed(1) + '%' : 'N/A'],
      ['Home Price (' + state.horizon.toUpperCase() + ')', formatUsd(info.price)],
      ['Suitability Score', info.overBudget ? 'Over Budget' : Math.round(info.composite * 100) + ' / 100']
    ];
    rows.forEach(function (pair) {
      var row = el('div', 'ins-kv');
      row.appendChild(el('span', null, pair[0]));
      row.appendChild(el('strong', null, pair[1]));
      box.appendChild(row);
    });
  }

  function renderNeighborhoodLayer() {
    if (!map || !state.borders || typeof L === 'undefined') return;
    if (hoodLayer) map.removeLayer(hoodLayer);
    hoodLayer = L.geoJSON(state.borders, {
      style: function (feature) {
        var info = scoreNeighborhood(feature.properties || {});
        return {
          color: '#1e293b',
          weight: 1,
          fillColor: colorForNeighborhood(info),
          fillOpacity: info.overBudget ? 0.14 : 0.42
        };
      },
      onEachFeature: function (feature, layer) {
        layer.on('mouseover', function () {
          var props = feature.properties || {};
          var info = scoreNeighborhood(props);
          layer.setStyle({ weight: 2, fillOpacity: 0.65 });
          renderInspector(props, info);
        });
        layer.on('mouseout', function () {
          hoodLayer.resetStyle(layer);
        });
      }
    }).addTo(map);
  }

  function renderSchoolMarkers() {
    if (!map || typeof L === 'undefined') return;
    if (schoolLayer) map.removeLayer(schoolLayer);
    schoolLayer = L.featureGroup();
    if (!state.showSchools) return;

    var schools = getFilteredSchools();
    schools.forEach(function (s) {
      if (s.Latitude === null || s.Longitude === null || isNaN(s.Latitude) || isNaN(s.Longitude)) return;
      var rate = Number(s.Rate) || 0;
      var color = rate >= 8 ? '#10b981' : (rate >= 5 ? '#38bdf8' : '#f59e0b');
      var marker = L.circleMarker([s.Latitude, s.Longitude], {
        radius: 5,
        color: '#0f172a',
        weight: 1,
        fillColor: color,
        fillOpacity: 0.9
      });

      var popup = el('div');
      popup.appendChild(el('strong', null, s.school_name));
      popup.appendChild(el('div', null, s.dbn + ' · ' + s.Borough));
      popup.appendChild(el('div', null, 'GreatSchools Rate: ' + rate + ' / 10'));
      popup.appendChild(el('div', null, 'Graduation: ' + (s.grad_rate !== null ? (s.grad_rate * 100).toFixed(1) + '%' : 'N/A')));
      popup.appendChild(el('div', null, 'Students: ' + Number(s.total_students).toLocaleString() + ' · AP: ' + s['#_AP_cours']));
      marker.bindPopup(popup);
      marker.addTo(schoolLayer);
    });
    schoolLayer.addTo(map);
  }

  function initMap() {
    if (typeof L === 'undefined') {
      var mapBox = document.getElementById('nycMap');
      mapBox.textContent = 'Map library failed to load. Please refresh the page.';
      return;
    }
    map = L.map('nycMap', { scrollWheelZoom: true }).setView([40.7128, -73.96], 11);
    updateTileLayer();
    renderNeighborhoodLayer();
    renderSchoolMarkers();
  }

  Promise.all([
    fetch('data/dashboard.json?v=3').then(function (r) { return r.json(); }),
    fetch('data/borders.json?v=3').then(function (r) { return r.json(); })
  ]).then(function (results) {
    state.data = results[0];
    state.borders = results[1];

    var select = document.getElementById('boroughSelect');
    state.data.boroughs.forEach(function (b) {
      var opt = el('option', null, b.Borough);
      opt.value = b.Borough;
      select.appendChild(opt);
    });

    renderKpis(state.data);
    renderBenchmarks(state.data.benchmarks);
    renderBoroughs(state.data.boroughs);
    renderHousing(state.data.housing_forecasts);
    renderSchools();
    initMap();

    select.addEventListener('change', function (e) {
      state.borough = e.target.value;
      renderBoroughs(state.data.boroughs);
      renderSchools();
      renderSchoolMarkers();
    });

    document.getElementById('searchInput').addEventListener('input', function (e) {
      state.query = e.target.value;
      renderSchools();
      renderSchoolMarkers();
    });

    document.getElementById('minRateInput').addEventListener('input', function (e) {
      state.minRate = Number(e.target.value);
      document.getElementById('minRateVal').textContent = String(state.minRate);
      renderSchools();
      renderSchoolMarkers();
    });

    document.getElementById('weightInput').addEventListener('input', function (e) {
      state.schoolWeight = Number(e.target.value);
      document.getElementById('weightVal').textContent = state.schoolWeight + '%';
      renderNeighborhoodLayer();
      if (schoolLayer && state.showSchools) schoolLayer.bringToFront();
    });

    document.getElementById('priceLimitInput').addEventListener('input', function (e) {
      state.maxPrice = Number(e.target.value);
      document.getElementById('priceLimitVal').textContent =
        state.maxPrice >= 2500000 ? '$2,500,000+' : formatUsd(state.maxPrice);
      renderNeighborhoodLayer();
      if (schoolLayer && state.showSchools) schoolLayer.bringToFront();
    });

    document.getElementById('horizonSelect').addEventListener('change', function (e) {
      state.horizon = e.target.value;
      renderNeighborhoodLayer();
      if (schoolLayer && state.showSchools) schoolLayer.bringToFront();
    });

    document.getElementById('toggleSchools').addEventListener('change', function (e) {
      state.showSchools = e.target.checked;
      renderSchoolMarkers();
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

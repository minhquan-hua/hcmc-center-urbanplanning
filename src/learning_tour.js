/* Learning tour: 6 chặng đi qua các điểm trên cả ba tầm bản đồ.
   Dữ liệu: data/learning_tour/chang.csv (các chặng) và diem.csv (các điểm); website đọc thẳng hai file CSV. */
(function () {
  'use strict';
  var S = window.SaBan;
  if (!S || !window.maplibregl) return;
  var banDo = S.banDo;

  var THU_MUC = 'data/learning_tour/';
  var COT_CHANG = ['ma', 'thu_tu', 'ten_vi', 'mau'];
  var COT_DIEM = ['ma', 'chang', 'thu_tu', 'ten_vi', 'tam', 'kinh_do', 'vi_do', 'hinh_kieu', 'hinh_tham_so',
                  'gioi_thieu_vi', 'cau_hoi_vi', 'nguon_ten', 'nguon', 'ngay_cap_nhat', 'da_kiem_chung'];
  var TAM_HOP_LE = ['trung-tam', 'vung', 'tay-nam-bo'];
  var KIEU_HOP_LE = ['điểm', 'dùng lại', 'nhóm'];
  // "dùng lại": file CSV ghi trong hinh_tham_so -> file hình do cap_nhat.py tạo
  var TEP_HINH = {
    'data/vung/ha_tang.csv': 'data/vung/ha_tang.geojson',
    'data/giao_thong/tuyen_thuy.csv': 'data/giao_thong/duong_thuy.geojson',
    'data/tay_nam_bo/ha_tang.csv': 'data/tay_nam_bo/ha_tang.geojson'
  };
  var THU_PHONG = { 'trung-tam': 16, 'vung': 13, 'tay-nam-bo': 12 };
  var MAU_NHOM = '#ffb300';   // màu nổi bật chung cho các điểm cùng nhóm
  var LECH = 18;              // khoảng tách (điểm ảnh) giữa các chấm trùng toạ độ

  var chang = [], theoChang = {};   // chặng đã xếp thứ tự; mã -> chặng
  var diem = [], theoMa = {};       // các điểm đọc được
  var buoc = [];                    // [{ d: điểm, c: chặng }] theo thứ tự đi
  var hinhRieng = {};               // mã điểm -> các feature hình (vùng, tuyến) lấy từ file khác
  var canhBao = [];                 // lỗi từng dòng { vi, en }
  var loiTep = null;
  var dangTai = null;
  var viTri = -1;                   // -1: đang xem danh sách
  var dangMo = false;
  var lanBay = 0;                   // tăng mỗi lần bay, để bỏ các lần bay cũ khi bấm nhanh
  var cacLech = [0];                // các giá trị tách chấm đang dùng (mỗi giá trị một lớp)
  var daCoLop = false;

  var khung = document.getElementById('lt');
  var than = document.getElementById('lt-than');
  var nutMo = document.getElementById('nut-lt');
  var nutDs = document.getElementById('lt-ds');
  var nutDong = document.getElementById('lt-dong');
  var nutLui = document.getElementById('lt-lui');
  var nutTiep = document.getElementById('lt-tiep');
  var oViTri = document.getElementById('lt-vi-tri');
  if (!khung || !than || !nutMo) return;

  function t(ma, macDinh) { return S.chu(ma) || macDinh || ma; }
  function en() { return S.ngonNgu() === 'en'; }
  function loi(vi, enChu) { return { vi: vi, en: enChu }; }
  function el(the, lop, chu) {
    var e = document.createElement(the);
    if (lop) e.className = lop;
    if (chu != null) e.textContent = chu;
    return e;
  }
  function so(v) { return parseFloat(String(v == null ? '' : v).replace(',', '.')); }
  function tach(chuoi, kyTu) { return (chuoi || '').split(kyTu).map(function (x) { return x.trim(); }).filter(Boolean); }
  function hep() { return window.matchMedia('(max-width: 767px)').matches; }
  function mauHopLe(m) { return /^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(m || ''); }

  // ---------- Đọc dữ liệu ----------
  function taiCSV(ten, cot) {
    return fetch(THU_MUC + ten, { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw { tep: ten, loai: 'khong_tim_thay' };
      return r.text();
    }).then(function (vb) {
      var ds = S.docCSV(vb);
      if (!ds.length) throw { tep: ten, loai: 'trong' };
      var thieu = cot.filter(function (c) { return !(c in ds[0]); });
      if (thieu.length) throw { tep: ten, loai: 'thieu_cot', cot: thieu };
      return ds;
    });
  }

  function docChang(ds) {
    ds.forEach(function (c, i) {
      var vt = 'chang.csv dòng ' + (i + 2) + ': ', vtEn = 'chang.csv row ' + (i + 2) + ': ';
      if (!c.ma || !c.ten_vi) {
        canhBao.push(loi(vt + 'thiếu mã (cột ma) hoặc tên (cột ten_vi), chặng này bị bỏ qua.',
                         vtEn + 'missing code (ma) or name (ten_vi); this stage was skipped.'));
        return;
      }
      if (theoChang[c.ma]) {
        canhBao.push(loi(vt + 'mã chặng "' + c.ma + '" bị trùng, dòng này bị bỏ qua.',
                         vtEn + 'stage code "' + c.ma + '" is used twice; this row was skipped.'));
        return;
      }
      if (!mauHopLe(c.mau)) {
        canhBao.push(loi(vt + 'màu "' + c.mau + '" ở cột mau chưa đúng (ví dụ đúng: #3c8d2f); tạm dùng màu xám.',
                         vtEn + 'colour "' + c.mau + '" in column mau is invalid (example: #3c8d2f); grey is used.'));
        c.mau = '#6b7785';
      }
      c._so = isFinite(so(c.thu_tu)) ? so(c.thu_tu) : 999;
      c._dong = i;
      theoChang[c.ma] = c;
      chang.push(c);
    });
    chang.sort(function (a, b) { return a._so - b._so || a._dong - b._dong; });
  }

  function docDiem(ds) {
    var cacTam = S.cacTam();
    ds.forEach(function (d, i) {
      var vt = 'diem.csv dòng ' + (i + 2) + ': ', vtEn = 'diem.csv row ' + (i + 2) + ': ';
      var ten = d.ten_vi || d.ma;
      if (!d.ma || !d.ten_vi) {
        canhBao.push(loi(vt + 'thiếu mã (cột ma) hoặc tên (cột ten_vi), điểm này bị bỏ qua.',
                         vtEn + 'missing code (ma) or name (ten_vi); this stop was skipped.'));
        return;
      }
      if (theoMa[d.ma]) {
        canhBao.push(loi(vt + 'mã "' + d.ma + '" bị trùng với dòng khác, dòng này bị bỏ qua.',
                         vtEn + 'code "' + d.ma + '" is used twice; this row was skipped.'));
        return;
      }
      var cacChang = tach(d.chang, '|');
      var la = cacChang.filter(function (c) { return !theoChang[c]; });
      cacChang = cacChang.filter(function (c) { return theoChang[c]; });
      if (la.length) {
        canhBao.push(loi(vt + '"' + ten + '": cột chang có mã lạ "' + la.join('|') + '" (không có trong chang.csv).' + (cacChang.length ? '' : ' Điểm này bị bỏ qua.'),
                         vtEn + '"' + ten + '": column chang has unknown code "' + la.join('|') + '" (not in chang.csv).' + (cacChang.length ? '' : ' This stop was skipped.')));
      }
      if (!cacChang.length) return;
      if (TAM_HOP_LE.indexOf(d.tam) < 0) {
        canhBao.push(loi(vt + '"' + ten + '": cột tam phải là trung-tam, vung hoặc tay-nam-bo; điểm này bị bỏ qua.',
                         vtEn + '"' + ten + '": column tam must be trung-tam, vung or tay-nam-bo; this stop was skipped.'));
        return;
      }
      if (cacTam.indexOf(d.tam) < 0) return; // tầm chưa đưa lên mạng: lặng lẽ bỏ qua
      var x = so(d.kinh_do), y = so(d.vi_do);
      if (!(x >= 100 && x <= 111 && y >= 4 && y <= 17)) {
        canhBao.push(loi(vt + '"' + ten + '": kinh_do, vi_do phải là con số dùng dấu chấm (ở TP.HCM kinh độ khoảng 106,7, vĩ độ khoảng 10,8); điểm này bị bỏ qua.',
                         vtEn + '"' + ten + '": kinh_do and vi_do must be numbers with a dot (in HCMC longitude is about 106.7, latitude about 10.8); this stop was skipped.'));
        return;
      }
      var g = S.gioiHanTam(d.tam);
      if (!(x >= g[0][0] && x <= g[1][0] && y >= g[0][1] && y <= g[1][1])) {
        canhBao.push(loi(vt + '"' + ten + '": toạ độ nằm ngoài khung bản đồ của tầm "' + d.tam + '"; hãy đổi cột tam (ví dụ sang vung).',
                         vtEn + '"' + ten + '": the location is outside the map frame of view "' + d.tam + '"; change column tam (for example to vung).'));
      }
      if (KIEU_HOP_LE.indexOf(d.hinh_kieu || 'điểm') < 0) {
        canhBao.push(loi(vt + '"' + ten + '": cột hinh_kieu chỉ nhận "điểm", "dùng lại" hoặc "nhóm"; tạm vẽ như một điểm.',
                         vtEn + '"' + ten + '": column hinh_kieu only accepts "điểm", "dùng lại" or "nhóm"; drawn as a plain point.'));
        d.hinh_kieu = 'điểm';
      }
      d._chang = cacChang;
      d._viTri = [x, y];
      d._so = isFinite(so(d.thu_tu)) ? so(d.thu_tu) : 999;
      d._dong = i;
      d._canKiemChung = d.da_kiem_chung !== 'có';
      theoMa[d.ma] = d;
      diem.push(d);
    });
    // "nhóm": các mã trong hinh_tham_so phải là điểm có thật
    diem.forEach(function (d) {
      if (d.hinh_kieu !== 'nhóm') return;
      var cac = tach(d.hinh_tham_so, '|');
      var la = cac.filter(function (m) { return !theoMa[m]; });
      if (la.length) {
        canhBao.push(loi('diem.csv, điểm "' + d.ten_vi + '": hinh_tham_so có mã lạ "' + la.join('|') + '".',
                         'diem.csv, stop "' + d.ten_vi + '": hinh_tham_so has unknown code "' + la.join('|') + '".'));
      }
      d._nhom = [d.ma].concat(cac.filter(function (m) { return theoMa[m] && m !== d.ma; }));
    });
  }

  function xepBuoc() {
    buoc = [];
    chang.forEach(function (c) {
      diem.filter(function (d) { return d._chang.indexOf(c.ma) >= 0; })
        .sort(function (a, b) { return a._so - b._so || a._dong - b._dong; })
        .forEach(function (d) { buoc.push({ d: d, c: c }); });
    });
  }

  // "dùng lại": lấy hình đã có (vùng VSIP II, tuyến buýt sông) từ file geojson của lớp khác
  function taiHinhDungLai() {
    var canTai = {};
    diem.forEach(function (d) {
      if (d.hinh_kieu !== 'dùng lại') return;
      var phan = (d.hinh_tham_so || '').split(':');
      var tepCsv = (phan[0] || '').trim(), maGoc = (phan[1] || '').trim();
      var tep = TEP_HINH[tepCsv];
      if (!tep || !maGoc) {
        canhBao.push(loi('diem.csv, điểm "' + d.ten_vi + '": hinh_tham_so phải có dạng "data/vung/ha_tang.csv: vsip-2"; tạm vẽ như một điểm.',
                         'diem.csv, stop "' + d.ten_vi + '": hinh_tham_so must look like "data/vung/ha_tang.csv: vsip-2"; drawn as a plain point.'));
        return;
      }
      (canTai[tep] = canTai[tep] || []).push({ d: d, ma: maGoc });
    });
    return Promise.all(Object.keys(canTai).map(function (tep) {
      return fetch(tep).then(function (r) { if (!r.ok) throw new Error(); return r.json(); })
        .then(function (gj) {
          canTai[tep].forEach(function (x) {
            var cac = (gj.features || []).filter(function (f) {
              var loai = f.geometry && f.geometry.type;
              return f.properties && f.properties.ma === x.ma && loai && loai !== 'Point' && loai !== 'MultiPoint';
            });
            if (!cac.length) {
              canhBao.push(loi('diem.csv, điểm "' + x.d.ten_vi + '": không tìm thấy hình của mã "' + x.ma + '" trong ' + tep + '; tạm vẽ như một điểm.',
                               'diem.csv, stop "' + x.d.ten_vi + '": no shape for code "' + x.ma + '" in ' + tep + '; drawn as a plain point.'));
              return;
            }
            hinhRieng[x.d.ma] = cac.map(function (f) {
              return { type: 'Feature', geometry: f.geometry, properties: { ma: x.d.ma } };
            });
          });
        })
        .catch(function () {
          canhBao.push(loi('Không đọc được file ' + tep + ' nên một số hình dùng lại chỉ hiện là điểm.',
                           'Could not read ' + tep + ', so some reused shapes are shown as points only.'));
        });
    }));
  }

  function taiDuLieu() {
    if (dangTai) return dangTai;
    dangTai = Promise.all([taiCSV('chang.csv', COT_CHANG), taiCSV('diem.csv', COT_DIEM)])
      .then(function (kq) {
        docChang(kq[0]);
        docDiem(kq[1]);
        xepBuoc();
        return taiHinhDungLai();
      })
      .then(function () { S.khiNenSanSang(themLop); })
      .catch(function (e) {
        console.error(e);
        var tep = THU_MUC + (e && e.tep ? e.tep : '');
        if (e && e.loai === 'thieu_cot') {
          loiTep = loi('File ' + tep + ' thiếu cột: ' + e.cot.join(', ') + '.\nDòng đầu tiên của file phải có đủ tên các cột này.',
                       'The file ' + tep + ' is missing columns: ' + e.cot.join(', ') + '.');
        } else if (e && e.loai === 'trong') {
          loiTep = loi('File ' + tep + ' chưa có dòng nào.', 'The file ' + tep + ' has no rows.');
        } else {
          loiTep = loi('Không đọc được file ' + tep + '. Hãy mở website bằng cách bấm đúp xem_thu.bat, hoặc kiểm tra kết nối mạng.',
                       'Could not read ' + tep + '. Open the site with xem_thu.bat, or check your connection.');
        }
      });
    return dangTai;
  }

  // ---------- Lớp bản đồ ----------
  function duLieuDiem() {
    // các chấm trùng toạ độ trong cùng tầm thì tách sang hai bên
    var nhom = {};
    diem.forEach(function (d) {
      var k = d.tam + '|' + d._viTri[0].toFixed(5) + '|' + d._viTri[1].toFixed(5);
      (nhom[k] = nhom[k] || []).push(d);
    });
    var lech = {};
    Object.keys(nhom).forEach(function (k) {
      var n = nhom[k].length;
      nhom[k].forEach(function (d, i) { lech[d.ma] = Math.round((i - (n - 1) / 2) * LECH); });
    });
    cacLech = [];
    var features = diem.map(function (d) {
      if (cacLech.indexOf(lech[d.ma]) < 0) cacLech.push(lech[d.ma]);
      var c1 = theoChang[d._chang[0]], c2 = theoChang[d._chang[1]] || c1;
      return {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: d._viTri },
        properties: { ma: d.ma, tam: d.tam, mau1: c1.mau, mau2: c2.mau, hai_mau: !!theoChang[d._chang[1]], lech: lech[d.ma], ten: S.cot(d, 'ten') }
      };
    });
    return { type: 'FeatureCollection', features: features };
  }

  function duLieuHinh() {
    var f = [];
    Object.keys(hinhRieng).forEach(function (ma) { f = f.concat(hinhRieng[ma]); });
    return { type: 'FeatureCollection', features: f };
  }

  var LOC_KHONG = ['==', ['get', 'ma'], '__khong__'];

  function themLop() {
    if (daCoLop) return;
    daCoLop = true;
    banDo.addSource('lt-diem', { type: 'geojson', data: duLieuDiem() });
    banDo.addSource('lt-hinh', { type: 'geojson', data: duLieuHinh() });
    var an = { visibility: 'none' };
    banDo.addLayer({ id: 'lt-vung', type: 'fill', source: 'lt-hinh', layout: an,
      filter: ['all', ['in', ['geometry-type'], ['literal', ['Polygon', 'MultiPolygon']]], LOC_KHONG],
      paint: { 'fill-color': '#888', 'fill-opacity': 0.35 } });
    banDo.addLayer({ id: 'lt-vung-vien', type: 'line', source: 'lt-hinh', layout: an,
      filter: ['all', ['in', ['geometry-type'], ['literal', ['Polygon', 'MultiPolygon']]], LOC_KHONG],
      paint: { 'line-color': '#888', 'line-width': 3 } });
    banDo.addLayer({ id: 'lt-tuyen-nen', type: 'line', source: 'lt-hinh', layout: Object.assign({ 'line-cap': 'round', 'line-join': 'round' }, an),
      filter: ['all', ['in', ['geometry-type'], ['literal', ['LineString', 'MultiLineString']]], LOC_KHONG],
      paint: { 'line-color': '#fff', 'line-width': 9 } });
    banDo.addLayer({ id: 'lt-tuyen', type: 'line', source: 'lt-hinh', layout: Object.assign({ 'line-cap': 'round', 'line-join': 'round' }, an),
      filter: ['all', ['in', ['geometry-type'], ['literal', ['LineString', 'MultiLineString']]], LOC_KHONG],
      paint: { 'line-color': '#888', 'line-width': 5 } });
    // mỗi giá trị tách chấm một bộ lớp (circle-translate không đổi theo từng chấm được)
    cacLech.forEach(function (dx) {
      var tr = [dx, 0];
      banDo.addLayer({ id: 'lt-hao-' + dx, type: 'circle', source: 'lt-diem', layout: an, filter: LOC_KHONG,
        paint: { 'circle-radius': 17, 'circle-color': ['get', 'mau1'], 'circle-opacity': 0.3, 'circle-translate': tr } });
      banDo.addLayer({ id: 'lt-nhom-' + dx, type: 'circle', source: 'lt-diem', layout: an, filter: LOC_KHONG,
        paint: { 'circle-radius': 15, 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': MAU_NHOM,
                 'circle-stroke-width': 4, 'circle-translate': tr } });
      banDo.addLayer({ id: 'lt-cham-' + dx, type: 'circle', source: 'lt-diem', layout: an, filter: LOC_KHONG,
        paint: {
          'circle-radius': ['case', ['get', 'hai_mau'], 9, 8],
          'circle-color': ['get', 'mau1'],
          'circle-stroke-color': ['case', ['get', 'hai_mau'], ['get', 'mau2'], '#ffffff'],
          'circle-stroke-width': ['case', ['get', 'hai_mau'], 4.5, 2.5],
          'circle-translate': tr
        } });
    });
    // Nhãn: một lớp chung (để nhãn điểm đang chọn được ưu tiên); chấm bị tách thì nhãn nằm về phía của chấm đó
    var neo = ['match', ['get', 'lech']], doi = ['match', ['get', 'lech']];
    cacLech.forEach(function (dx) {
      if (dx === 0) return;
      neo.push(dx, dx < 0 ? 'right' : 'left');
      doi.push(dx, ['literal', [(dx + (dx < 0 ? -12 : 12)) / 12, 0]]);
    });
    neo.push('top');
    doi.push(['literal', [0, 1.2]]);
    banDo.addLayer({ id: 'lt-nhan', type: 'symbol', source: 'lt-diem', filter: LOC_KHONG,
      layout: { visibility: 'none', 'text-field': ['get', 'ten'], 'text-font': ['Noto Sans Bold'], 'text-size': 12,
                'text-anchor': neo.length > 3 ? neo : 'top', 'text-offset': doi.length > 3 ? doi : [0, 1.2],
                'text-max-width': 9, 'text-optional': true },
      paint: { 'text-color': '#1c2733', 'text-halo-color': '#ffffff', 'text-halo-width': 1.6 } });
    capNhatLop();
  }

  function lopCham() { return cacLech.map(function (dx) { return 'lt-cham-' + dx; }); }

  // Bật/tắt và lọc các lớp theo tầm đang xem và điểm đang chọn
  function capNhatLop() {
    if (!daCoLop) return;
    var hien = dangMo ? 'visible' : 'none';
    var b = buoc[viTri];
    var d = b && b.d;
    var cuaTam = ['==', ['get', 'tam'], S.tam()];
    // hình dùng lại: của điểm đang chọn, hoặc của các điểm cùng nhóm
    var toSang = d ? (d._nhom || [d.ma]) : [];
    var mauHinh = d ? (d._nhom ? MAU_NHOM : b.c.mau) : '#888';
    var locHinh = ['in', ['get', 'ma'], ['literal', toSang]];
    var laVung = ['in', ['geometry-type'], ['literal', ['Polygon', 'MultiPolygon']]];
    var laTuyen = ['in', ['geometry-type'], ['literal', ['LineString', 'MultiLineString']]];
    var hienHinh = d && d.tam === S.tam();
    [['lt-vung', laVung], ['lt-vung-vien', laVung], ['lt-tuyen-nen', laTuyen], ['lt-tuyen', laTuyen]].forEach(function (x) {
      banDo.setLayoutProperty(x[0], 'visibility', hien);
      banDo.setFilter(x[0], hienHinh ? ['all', x[1], locHinh] : LOC_KHONG);
    });
    banDo.setPaintProperty('lt-vung', 'fill-color', mauHinh);
    banDo.setPaintProperty('lt-vung-vien', 'line-color', mauHinh);
    banDo.setPaintProperty('lt-tuyen', 'line-color', mauHinh);
    cacLech.forEach(function (dx) {
      var cuaLech = ['==', ['get', 'lech'], dx];
      ['lt-hao-', 'lt-nhom-', 'lt-cham-'].forEach(function (p) {
        banDo.setLayoutProperty(p + dx, 'visibility', hien);
      });
      banDo.setFilter('lt-cham-' + dx, ['all', cuaTam, cuaLech]);
      banDo.setFilter('lt-hao-' + dx, d ? ['all', cuaTam, cuaLech, ['==', ['get', 'ma'], d.ma]] : LOC_KHONG);
      banDo.setFilter('lt-nhom-' + dx, d && d._nhom ? ['all', cuaTam, cuaLech, ['in', ['get', 'ma'], ['literal', d._nhom]]] : LOC_KHONG);
    });
    banDo.setLayoutProperty('lt-nhan', 'visibility', hien);
    banDo.setFilter('lt-nhan', cuaTam);
    // nhãn của điểm đang chọn được ưu tiên hiện khi chữ chen nhau
    banDo.setLayoutProperty('lt-nhan', 'symbol-sort-key', d ? ['case', ['==', ['get', 'ma'], d.ma], 0, 1] : 1);
    // lớp tour nằm trên cùng
    ['lt-vung', 'lt-vung-vien', 'lt-tuyen-nen', 'lt-tuyen'].concat(
      [].concat.apply([], cacLech.map(function (dx) { return ['lt-hao-' + dx, 'lt-nhom-' + dx, 'lt-cham-' + dx]; })),
      ['lt-nhan']
    ).forEach(function (id) { banDo.moveLayer(id); });
  }

  function trung(diemAnh) {
    if (!dangMo || !daCoLop) return null;
    var kq = banDo.queryRenderedFeatures([[diemAnh.x - 4, diemAnh.y - 4], [diemAnh.x + 4, diemAnh.y + 4]], { layers: lopCham() });
    return kq.length ? kq[0].properties.ma : null;
  }

  // ---------- Bay tới điểm ----------
  function khoangDem() {
    var r = khung.getBoundingClientRect();
    if (hep()) return { top: 120, bottom: Math.round(window.innerHeight - r.top) + 20, left: 30, right: 30 };
    var bang = document.getElementById('bang');
    var bangMo = bang && !bang.classList.contains('dong-lai') && getComputedStyle(bang).display !== 'none';
    return { top: 80, bottom: 40, left: bangMo ? 360 : 40, right: Math.round(window.innerWidth - r.left) + 30 };
  }

  function khungBao(d) {
    var cac = [d._viTri];
    var maHinh = d._nhom || [d.ma];
    maHinh.forEach(function (m) {
      if (theoMa[m] && m !== d.ma) cac.push(theoMa[m]._viTri);
      (hinhRieng[m] || []).forEach(function (f) {
        (function duyet(c) {
          if (typeof c[0] === 'number') cac.push(c); else c.forEach(duyet);
        })(f.geometry.coordinates);
      });
    });
    if (cac.length < 2) return null;
    var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    cac.forEach(function (c) { x0 = Math.min(x0, c[0]); y0 = Math.min(y0, c[1]); x1 = Math.max(x1, c[0]); y1 = Math.max(y1, c[1]); });
    return [[x0, y0], [x1, y1]];
  }

  function noiKhung(g, them) {
    return [[g[0][0] - them, g[0][1] - them], [g[1][0] + them, g[1][1] + them]];
  }

  function bayToi(d) {
    var lan = ++lanBay;
    function bay() {
      if (lan !== lanBay || !dangMo) return;
      var dem = khoangDem();
      var kb = khungBao(d);
      // Tầm trung tâm có khung giới hạn chặt; khung tour che gần nửa màn hình điện thoại nên
      // điểm sát mép khung (bến Bạch Đằng) sẽ bị che. Khi tour mở thì nới khung thêm một chút.
      if (d.tam === 'trung-tam') banDo.setMaxBounds(noiKhung(S.gioiHanTam('trung-tam'), 0.08));
      var nghieng = d.tam === 'trung-tam' ? 45 : 0;
      if (kb) {
        // cameraForBounds cộng thêm khoảng đệm đang đặt trên bản đồ, nên tạm bỏ đệm rồi mới tính
        var khongDem = { top: 0, bottom: 0, left: 0, right: 0 };
        banDo.setPadding(khongDem);
        if (banDo.cameraForBounds(kb, { padding: dem })) {
          // nhìn thẳng từ trên xuống để thấy trọn vùng, trọn tuyến
          // (fitBounds tính theo độ nghiêng hiện tại, nên phải dựng thẳng bản đồ trước rồi mới tính)
          var vuaKhung = function () {
            if (lan !== lanBay || !dangMo) return;
            banDo.fitBounds(kb, { padding: dem, maxZoom: THU_PHONG[d.tam] - 1, bearing: 0, duration: 1300, essential: true });
          };
          if (banDo.getPitch() > 1 || Math.abs(banDo.getBearing()) > 1) {
            banDo.easeTo({ pitch: 0, bearing: 0, duration: 300 });
            banDo.once('moveend', vuaKhung);
          } else vuaKhung();
          return;
        }
      }
      banDo.flyTo({ center: d._viTri, zoom: THU_PHONG[d.tam] - (hep() && d.tam !== 'trung-tam' ? 0.5 : 0),
                    padding: dem, pitch: nghieng, bearing: 0, duration: 1500, essential: true });
    }
    if (d.tam !== S.tam()) {
      S.datTam(d.tam);
      banDo.once('moveend', function () { setTimeout(bay, 0); });
    } else bay();
  }

  // ---------- Vẽ khung ----------
  function chamMau(d, lop) {
    var c = el('span', 'lt-cham' + (lop ? ' ' + lop : ''));
    var c1 = theoChang[d._chang[0]], c2 = theoChang[d._chang[1]];
    c.style.background = c1.mau;
    if (c2) { c.style.boxShadow = '0 0 0 3px ' + c2.mau; c.classList.add('hai-mau'); }
    return c;
  }

  function nhanKiemChung(d) {
    return el('span', 'nhan-kc ' + (d._canKiemChung ? 'can' : 'da'),
      d._canKiemChung ? t('can_kiem_chung', 'cần kiểm chứng') : t('da_kiem_chung', 'đã kiểm chứng'));
  }

  function hopCanhBao() {
    if (!canhBao.length) return null;
    var hop = el('div', 'lt-canh-bao');
    hop.appendChild(el('strong', null, t('lt_canh_bao', 'Một số dòng trong dữ liệu tour bị bỏ qua hoặc còn lỗi:')));
    var ul = el('ul');
    canhBao.forEach(function (l) { ul.appendChild(el('li', null, en() && l.en ? l.en + ' / ' + l.vi : l.vi)); });
    hop.appendChild(ul);
    return hop;
  }

  function veDanhSach() {
    than.textContent = '';
    if (loiTep) {
      than.appendChild(el('p', 'lt-loi', en() && loiTep.en ? loiTep.en + '\n\n' + loiTep.vi : loiTep.vi));
      return;
    }
    than.appendChild(el('p', 'lt-gioi-thieu', t('lt_gioi_thieu', 'Bấm Bắt đầu hoặc chọn một điểm. Bản đồ sẽ tự chuyển tầm và bay tới điểm đó.')));
    chang.forEach(function (c) {
      var cac = buoc.map(function (b, i) { return { b: b, i: i }; }).filter(function (x) { return x.b.c === c; });
      var sec = el('section', 'lt-chang');
      sec.style.borderLeftColor = c.mau;
      var h = el('h3', null, S.cot(c, 'ten'));
      h.style.color = c.mau;
      sec.appendChild(h);
      var dan = S.cot(c, 'cau_dan');
      if (dan) sec.appendChild(el('p', 'lt-cau-dan', dan));
      var ol = el('ol', 'lt-ds-diem');
      cac.forEach(function (x) {
        var li = el('li');
        var nut = el('button', 'lt-muc');
        nut.type = 'button';
        nut.appendChild(chamMau(x.b.d));
        nut.appendChild(el('span', 'lt-muc-ten', S.cot(x.b.d, 'ten')));
        if (x.b.d._canKiemChung) nut.appendChild(el('span', 'lt-sao', '*'));
        nut.addEventListener('click', function () { den(x.i); });
        li.appendChild(nut);
        ol.appendChild(li);
      });
      sec.appendChild(ol);
      than.appendChild(sec);
    });
    than.appendChild(el('p', 'ghi-chu', t('lt_chu_sao', '*: cần kiểm chứng.')));
    var hop = hopCanhBao();
    if (hop) than.appendChild(hop);
  }

  function veDiem() {
    var b = buoc[viTri], d = b.d, c = b.c;
    than.textContent = '';
    var hang = el('div', 'lt-hang-chang');
    d._chang.forEach(function (ma) {
      var cc = theoChang[ma];
      var chip = el('span', 'lt-chip' + (cc === c ? '' : ' phu'), S.cot(cc, 'ten'));
      chip.style.setProperty('--mau', cc.mau);
      hang.appendChild(chip);
    });
    than.appendChild(hang);
    // điểm đầu tiên của chặng: nhắc lại câu dẫn của chặng
    if (!buoc[viTri - 1] || buoc[viTri - 1].c !== c) {
      var dan = S.cot(c, 'cau_dan');
      if (dan) than.appendChild(el('p', 'lt-cau-dan', dan));
    }
    than.appendChild(el('h3', 'lt-ten', S.cot(d, 'ten')));
    var nhan = el('div', 'the-hang-nhan');
    nhan.appendChild(nhanKiemChung(d));
    than.appendChild(nhan);
    than.appendChild(el('p', 'lt-loi-gt', S.cot(d, 'gioi_thieu')));
    if (d._nhom && d._nhom.length > 1) {
      var ten = d._nhom.map(function (m) { return S.cot(theoMa[m], 'ten'); });
      var p = el('p', 'lt-nhom');
      var o = el('span', 'lt-o-nhom');
      p.appendChild(o);
      p.appendChild(document.createTextNode(t('lt_nhom', 'Viền vàng trên bản đồ, các điểm nằm sát nhau:') + ' ' + ten.join('; ') + '.'));
      than.appendChild(p);
    }
    var cauHoi = S.cot(d, 'cau_hoi');
    if (cauHoi) {
      var hop = el('div', 'tour-cau-hoi lt-cau-hoi');
      hop.style.borderLeftColor = c.mau;
      hop.appendChild(el('strong', null, t('tour_cau_hoi', 'Câu hỏi gợi mở')));
      hop.appendChild(el('p', null, cauHoi));
      than.appendChild(hop);
    }
    than.appendChild(el('h4', null, t('nguon', 'Nguồn')));
    var tenNguon = S.cot(d, 'nguon_ten');
    var link = tach(d.nguon, ' | ').filter(function (x) { return /^https?:\/\//.test(x); });
    if (!tenNguon && !link.length) than.appendChild(el('p', 'the-nguon lt-chua-nguon', t('lt_chua_nguon', 'Chưa có nguồn.')));
    else {
      if (tenNguon) than.appendChild(el('p', 'the-nguon', tenNguon));
      if (link.length) {
        var ul = el('ul', 'ds-nguon lt-link');
        link.forEach(function (u) {
          var li = el('li');
          var a = el('a', null, u.replace(/^https?:\/\/(www\.)?/, ''));
          a.href = u; a.target = '_blank'; a.rel = 'noopener';
          li.appendChild(a);
          ul.appendChild(li);
        });
        than.appendChild(ul);
      }
    }
    if (d.ngay_cap_nhat) than.appendChild(el('p', 'ghi-chu', t('ngay_cap_nhat', 'Cập nhật') + ': ' + d.ngay_cap_nhat));
  }

  function ve() {
    if (!dangMo) return;
    var xemDiem = viTri >= 0 && buoc[viTri];
    nutDs.hidden = !xemDiem;
    khung.classList.toggle('lt-xem-diem', !!xemDiem);
    if (xemDiem) veDiem(); else veDanhSach();
    var coBuoc = buoc.length > 0 && !loiTep;
    nutLui.disabled = !xemDiem || viTri === 0;
    nutTiep.disabled = !coBuoc;
    nutTiep.textContent = !xemDiem ? t('lt_bat_dau', 'Bắt đầu')
      : viTri === buoc.length - 1 ? t('lt_ket_thuc', 'Về danh sách') : t('tour_tiep', 'Tiếp');
    oViTri.textContent = xemDiem ? (viTri + 1) + ' / ' + buoc.length : '';
    than.scrollTop = 0;
    khung.scrollTop = 0;
  }

  // ---------- Điều khiển ----------
  function den(i) {
    if (!buoc[i]) return;
    viTri = i;
    var S2 = window.SaBan;
    ['hanhChinh', 'duAn', 'thuy', 'vung', 'haTang', 'tnb', 'htTnb'].forEach(function (k) { if (S2[k] && S2[k].boChon) S2[k].boChon(); });
    document.getElementById('the').hidden = true;
    ve();
    capNhatLop();
    bayToi(buoc[i].d);
  }

  function mo() {
    if (S.tour && S.tour.trangThai().dangMo) S.tour.dong();
    if (S.bangDen) S.bangDen.dong();
    dangMo = true;
    khung.hidden = false;
    document.body.classList.add('dang-lt');
    nutMo.setAttribute('aria-expanded', 'true');
    if (hep()) S.datBang(false);
    than.textContent = '';
    than.appendChild(el('p', 'lt-gioi-thieu', t('bd_dang_tai', 'Đang tải…')));
    nutTiep.disabled = true;
    taiDuLieu().then(function () { if (dangMo) { ve(); capNhatLop(); } });
    nutDong.focus();
  }

  function dong() {
    if (!dangMo) return;
    dangMo = false;
    lanBay++;
    khung.hidden = true;
    document.body.classList.remove('dang-lt');
    nutMo.setAttribute('aria-expanded', 'false');
    capNhatLop();
    banDo.easeTo({ padding: { top: 0, left: 0, right: 0, bottom: 0 }, duration: 400 });
    // trả lại khung giới hạn gốc của tầm trung tâm (đã nới khi tour mở)
    if (S.tam() === 'trung-tam') banDo.once('moveend', function () {
      if (!dangMo && S.tam() === 'trung-tam') banDo.setMaxBounds(S.gioiHanTam('trung-tam'));
    });
    nutMo.focus();
  }

  nutMo.addEventListener('click', function () { if (dangMo) dong(); else mo(); });
  nutDong.addEventListener('click', dong);
  nutDs.addEventListener('click', function () {
    var cu = viTri;
    viTri = -1;
    ve();
    capNhatLop();
    // cuộn tới điểm vừa xem trong danh sách
    var nut = than.querySelectorAll('.lt-muc')[cu];
    if (nut) { nut.scrollIntoView({ block: 'center' }); nut.focus({ preventScroll: true }); }
  });
  nutLui.addEventListener('click', function () { if (viTri > 0) den(viTri - 1); });
  nutTiep.addEventListener('click', function () {
    if (viTri < 0) den(0);
    else if (viTri >= buoc.length - 1) nutDs.click();
    else den(viTri + 1);
  });
  khung.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { e.preventDefault(); dong(); }
  });

  // Nhấp vào chấm trên bản đồ: chọn điểm đó (nếu điểm thuộc nhiều chặng, giữ chặng đang xem nếu có)
  banDo.on('click', function (e) {
    var ma = trung(e.point);
    if (!ma) return;
    var cur = buoc[viTri];
    var hop = buoc.map(function (b, i) { return { b: b, i: i }; }).filter(function (x) { return x.b.d.ma === ma; });
    var chon = hop.filter(function (x) { return cur && x.b.c === cur.c; })[0] || hop[0];
    if (chon) den(chon.i);
  });
  banDo.on('mousemove', function (e) {
    if (dangMo && trung(e.point)) banDo.getCanvas().style.cursor = 'pointer';
  });

  S.khiDoiTam(function () { capNhatLop(); });
  S.khiDoiNgonNgu(function () {
    if (daCoLop) banDo.getSource('lt-diem').setData(duLieuDiem());
    ve();
  });

  S.lt = { mo: mo, dong: dong, den: den, trung: trung, dangMo: function () { return dangMo; } };
})();

/* 日本 → アジア（0～2都市） → DOH → 欧州 → 北米（1～3都市） → 日本
 * 呼び出し側で空席の提供元、鮮度、人数、対象日を確認済みの直行便だけを渡す。
 * 各便・区間数ごとに上位、最短距離、出発日が遅い経路を残す限定探索。
 * 空席保証・機材確約・全組み合わせの網羅やJAL公式の運賃計算は行わない。
 */
(function () {
  'use strict';
  const words = s => s.split(' ');
  const asia = words('ICN PUS HKG TPE KHH PVG PEK PKX CAN SZX HGH CKG CTU TFU XMN MNL CRK CEB BKK HKT CNX KUL SIN CGK DPS HAN SGN DAD PNH KTI DEL BOM BLR HYD MAA CCU COK CMB KTM DAC MLE');
  const europe = words('LHR LGW MAN EDI DUB BHX AMS BRU CDG ORY NCE LYS FRA MUC DUS BER HAM VIE ZRH GVA BSL MXP LIN VCE FCO BLQ MAD BCN LIS AGP ATH WAW PRG BUD HEL ARN CPH OSL IST SAW BEG ZAG SOF OTP');
  const america = words('SEA PDX SFO SJC OAK LAX SAN ONT HNL OGG KOA LIH LAS ANC PHX DEN DFW IAH AUS ORD MSP DTW PHL MIA MCO CLT ATL IAD DCA BWI BOS JFK EWR LGA YVR YUL YYZ YYC YEG');
  const japan = words('KIX HND NRT NGO FUK CTS OKA');
  const airports = code => code === 'TYO' ? ['HND', 'NRT'] : japan.includes(code) ? [code] : [];
  const zone = new Map([['DOH', 2]]);
  for (const [i, airports] of [[1, asia], [3, europe], [4, america]]) {
    for (const a of airports) zone.set(a, i);
  }
  const alias = { PKX: 'BJS', LGA: 'NYC', DCA: 'WAS', IAD: 'WAS', ONT: 'LAX', SAW: 'IST' };
  const city = a => alias[a] || window.AWARD_DATA.hubCity[a] || a;
  const key = l => [l.fn, l.date, l.o, l.d].join('|');
  function equipment(l) {
    if (!/^QR\d+$/.test(l.fn)) return '';
    const ac = String(l.ac || '').toUpperCase().replace(/[-\s]/g, '');
    // A350-900、777 は仕様違いあり。787-9 の Business Suite は対象外。
    if (/^(AIRBUS)?(A?35010(?:00|41)|A?351|A35K)(XWB)?$/.test(ac)) return 'strong';
    if (/^(AIRBUS|BOEING)?(A?3509(?:00|41)|A?359|B?777300ER|B?777200LR|B?77[WL])(?:XWB)?$/.test(ac)) return 'mixed';
    return '';
  }

  // 末尾が Z でも空港の壁時計。同一空港の乗継と日本発着の日数を比較。
  const DAY = 1440;
  function minute(s) {
    if (!/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d/.test(s)) return NaN;
    const t = Date.parse(s.slice(0, 16) + ':00Z');
    return Number.isFinite(t) && new Date(t).toISOString().startsWith(s.slice(0, 16)) ? t / 60000 : NaN;
  }
  function upperBound(list, end) {
    let lo = 0, hi = list.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (list[mid].f.arr <= end) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }
  const alaska = p => (p.f.from === 5 ? p.prev.f : p.f).carrier === 'AS';
  const rank = (a, b) => b.strong - a.strong || b.visits - a.visits || a.refs - b.refs ||
    Number(alaska(b)) - Number(alaska(a)) ||
    a.miles - b.miles || b.start - a.start;
  function result(node) {
    const legs = [], cities = [];
    let ground = '';
    for (let p = node; p; p = p.prev) {
      legs.unshift(p.f.leg);
      if (p.stop) {
        const from = p.prev.f.leg.d, to = p.f.leg.o;
        if (from !== to) { ground = from + ' → ' + to; cities.unshift(to); }
        cities.unshift(from);
      }
    }
    const miles = Math.ceil(node.miles);
    const band = window.AWARD_DATA.jalChart.oneworldBands.find(([upper]) => miles <= upper);
    if (!band || !(band[1].J > 0 && band[1].J <= 150000)) return null;
    return { legs, cities, miles, cost: band[1].J, stops: node.stops,
      days: node.f.end - node.start + 1, ground, strong: node.strong };
  }

  function plan(legs, { origin = 'KIX', destination = origin, maxDays = 35, requireQsuite = true,
    allowMixedEquipment = false, limit = 12, anchor = '' } = {}) {
    if (!Array.isArray(legs) || !(maxDays >= 1 && maxDays <= 366) || !(limit >= 1)) return [];
    const starts = airports(origin), ends = airports(destination);
    if (!starts.length || !ends.length) return [];
    const carriers = new Set(window.AWARD_DATA.owCodes.concat('UL'));
    const schedules = new Map();
    const anchorIn = anchor.endsWith('|DOH');
    for (const leg of legs) {
      const { o, d, fn, dist, cabin } = leg;
      const carrier = String(fn).slice(0, 2);
      let from = zone.get(o), to = zone.get(d);
      // 0 日本発着、1 アジアまたは往路の羽田、5 復路の羽田。
      // 国内は往復各1便まで。羽田乗継と東京発着は別に扱い、空港移動は補わない。
      const domestic = japan.includes(o) && japan.includes(d);
      if (domestic) {
        if (carrier !== 'JL') continue;
        if (starts.includes(o) && d === 'HND') { from = 0; to = 1; }
        else if (o === 'HND' && ends.includes(d)) { from = 5; to = 0; }
        else continue;
      } else if (starts.includes(o)) from = 0;
      else if (ends.includes(d)) to = 0;
      else if (o === 'HND' && d === 'DOH') from = 1;
      else if (d === 'HND') to = 5;
      if (!['01', '02', '11', '12', '23', '34', '44', '40', '45', '50'].includes('' + from + to)) continue;
      if (cabin !== 'C' && !(domestic && cabin === 'Y')) continue;
      if (!carriers.has(carrier) || !(Number.isFinite(dist) && dist > 0) || city(o) === city(d)) continue;
      const eq = equipment(leg);
      if (anchor && (anchorIn ? d === 'DOH' : o === 'DOH') &&
          (key(leg) !== anchor || (requireQsuite && !(eq === 'strong' || (allowMixedEquipment && eq === 'mixed'))))) continue;
      const dep = minute(leg.dep), arr = minute(leg.arr);
      if (!Number.isFinite(dep + arr) || leg.date !== leg.dep.slice(0, 10) || arr < dep - 6 * 60 || arr > dep + 48 * 60) continue;
      const id = [key(leg), dep, arr].join('|');
      const ref = Number(leg.referenceOnly === true);
      // 同一便・同一時刻の重複時は、参考枠でない記録を丸ごと優先。
      if (schedules.has(id) && schedules.get(id).ref <= ref) continue;
      schedules.set(id, { leg, ref, from, to, carrier, dep, arr, start: Math.floor(dep / DAY), end: Math.floor(arr / DAY),
        strong: Number(eq === 'strong'), mixed: !!allowMixedEquipment && eq === 'mixed', city: city(d), origin: city(o) });
    }
    const flights = [...schedules.values()];
    if (!flights.some(f => f.to === 0) || (requireQsuite && !flights.some(f => f.strong || f.mixed))) return [];
    let frontier = flights.filter(f => f.from === 0).map(f => ({
      f, start: f.start, miles: f.leg.dist, visits: 0, stops: 0, strong: f.strong,
      mixed: f.mixed, refs: f.ref, north: 0, multi: false, prev: null
    }));
    const complete = [];
    for (let count = 2; count <= 8 && frontier.length; count++) {
      // 前段の到着便を空港別に索引化。欧州内だけは地上移動を許容。
      const byDestination = new Map(), eu = [];
      frontier.sort((a, b) => a.f.arr - b.f.arr);
      for (const p of frontier) {
        if (p.f.to === 3) { eu.push(p); continue; }
        const dest = p.f.leg.d;
        if (!byDestination.has(dest)) byDestination.set(dest, []);
        byDestination.get(dest).push(p);
      }
      frontier = [];
      for (const f of flights) {
        if (!f.from || (f.to === 1 && count > 2) || (f.to === 2 && count > 3) || (count === 8 && f.to)) continue;
        const list = f.from === 3 ? eu : byDestination.get(f.leg.o);
        if (!list || !list.length) continue;
        const earliest = f.end - maxDays + 1;
        let best, shortest, latest;
        for (let j = upperBound(list, f.dep - 120) - 1; j >= 0; j--) {
          const p = list[j];
          if (p.f.end < earliest) break;
          if (p.f.to !== f.from || p.start < earliest || p.miles + f.leg.dist > 25000) continue;
          const gap = f.dep - p.f.arr, stop = gap >= DAY, surface = p.f.leg.d !== f.leg.o;
          if (surface && (!stop || p.f.city === f.origin)) continue;
          if (f.leg.o === 'HND' && gap >= DAY) continue;
          if (p.f.from === 3 && gap < 180) continue; // 北米到着後の入国・乗継に余裕を取る
          if (requireQsuite && f.to === 3 && !(p.strong || f.strong || p.mixed || f.mixed)) continue;
          if (f.to === 4 && (p.north >= 3 || (p.north >= 2 && p.prev.f.city === f.city))) continue;
          const multi = p.multi || p.f.carrier !== f.carrier;
          if (!f.to && !multi) continue;
          const candidate = { f, prev: p, start: p.start, miles: p.miles + f.leg.dist,
            visits: p.visits + Number(stop) + Number(surface), stops: p.stops + Number(stop),
            strong: p.strong + f.strong, mixed: p.mixed || f.mixed, refs: p.refs + f.ref, multi,
            north: p.north + Number(f.to === 4), stop };
          if (!best || rank(candidate, best) < 0) best = candidate;
          if (!shortest || candidate.miles < shortest.miles ||
              (candidate.miles === shortest.miles && rank(candidate, shortest) < 0)) shortest = candidate;
          if (!latest || candidate.start > latest.start ||
              (candidate.start === latest.start && rank(candidate, latest) < 0)) latest = candidate;
        }
        if (!best) continue;
        const out = f.to ? frontier : complete;
        out.push(best);
        if (shortest !== best) out.push(shortest);
        if (latest !== best && latest !== shortest) out.push(latest);
      }
    }
    return complete.sort(rank).slice(0, limit).map(result).filter(Boolean);
  }
  window.RTW_ENGINE = { plan, key, equipment, japan, airports, asia, europe, america };
})();

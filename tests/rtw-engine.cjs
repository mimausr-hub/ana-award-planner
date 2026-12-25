// Synthetic local-time schedules only. These are not observations or forecasts.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ctx = vm.createContext({ window: {} });
for (const file of ['data.js', 'evidence.js', 'rtw-engine.js']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), ctx);
}
const { plan, key, equipment } = ctx.window.RTW_ENGINE;
const at = (day, hhmm) => new Date(Date.UTC(2027, 5, day)).toISOString().slice(0, 10) + 'T' + hhmm + ':00Z';
function leg(fn, o, d, dist, day, dep, arr, ac = '', nextDay = 0) {
  const start = at(day, dep);
  return {
    fn, o, d, dist, date: start.slice(0, 10), dep: start, arr: at(day + nextDay, arr),
    ac, cabin: 'C', observations: [{ source: 'qantas', seats: 1, upd: '2026-12-18T01:00:00Z' }]
  };
}
const trip = () => [
  leg('CX1', 'KIX', 'HKG', 1500, 1, '09:00', '12:00'),
  leg('CX2', 'HKG', 'ICN', 1300, 4, '12:00', '16:00'),
  leg('QR859', 'ICN', 'DOH', 4400, 9, '01:20', '05:20', 'Airbus A350-1000'),
  leg('QR273', 'DOH', 'AMS', 3100, 9, '08:10', '13:55', '351'),
  leg('BA1', 'LHR', 'JFK', 3500, 20, '12:00', '15:00'),
  leg('AA1', 'JFK', 'SFO', 2600, 23, '12:00', '15:00'),
  leg('AS1', 'SFO', 'SEA', 700, 26, '20:00', '22:00'),
  leg('AS2', 'SEA', 'KIX', 5100, 29, '12:00', '16:00', '', 1)
];

test('eight observations join in local time, one European surface counts once and contributes no flown miles', () => {
  const legs = trip();
  const [route] = plan([...legs].reverse());
  assert.equal(route.legs.length, 8);
  assert.ok(legs.every((l, i) => l === route.legs[i]));
  assert.equal(route.strong, 2);
  assert.equal(route.ground, 'AMS → LHR');
  assert.equal(route.days, 30);
  assert.equal(route.cities.join(','), 'HKG,ICN,AMS,LHR,JFK,SFO,SEA');
  assert.equal(route.stops, 6);
  assert.equal(route.miles, 22200);
  assert.equal(route.cost, 150000);
  assert.equal(plan(legs, { maxDays: 29 }).length, 0);
  assert.equal(plan(legs, { maxDays: 30 }).length, 1);
  legs[3] = leg('QR273', 'DOH', 'AMS', 3100, 11, '08:10', '13:55', '351');
  assert.equal(plan(legs)[0].stops, 7);
  assert.equal(plan(legs)[0].cities.length, 8);
});
test('QR equipment and pinned date are required on the actual chosen service', () => {
  const legs = trip(), pin = key(legs[2]);
  assert.equal(pin, 'QR859|2027-06-09|ICN|DOH');
  assert.equal(plan(legs, { anchor: pin }).length, 1);
  assert.equal(plan(legs, { anchor: key(legs[3]) }).length, 1);
  assert.equal(plan(legs, { anchor: pin.replace('09', '10') }).length, 0);
  assert.equal(equipment({ fn: 'CX1', ac: '351' }), '');
  for (const ac of ['Airbus A350-1000', 'A35K', 'A351', '351', '350-1000']) {
    assert.equal(equipment({ fn: 'QR859', ac }), 'strong');
  }
  for (const ac of ['Airbus A350-900', '359', 'Boeing 777-300ER', '77W', '77L']) {
    assert.equal(equipment({ fn: 'QR859', ac }), 'mixed');
  }
  legs[2].ac = '787-9';
  assert.equal(plan(legs, { anchor: pin }).length, 0);
  legs[3].ac = '777-300ER';
  assert.equal(plan(legs).length, 0);
  assert.equal(plan(legs, { allowMixedEquipment: true })[0].strong, 0);
  legs[3].ac = '';
  assert.equal(plan(legs, { allowMixedEquipment: true }).length, 0);
});
test('invalid links, cabins, mileages and impossible airport changes do not fill a gap', () => {
  for (const [idx, patch] of [
    [1, { cabin: 'Y' }], [1, { fn: 'NH1' }], [1, { d: 'PUS' }], [1, { dist: 0 }],
    [1, { dist: NaN }], [2, { arr: '' }], [3, { dep: at(9, '07:19') }],
    [4, { arr: at(23, '10:00') }], [5, { o: 'EWR' }], [5, { arr: at(23, '66:40') }],
    [6, { d: 'JFK' }], [7, { dist: 7901 }]
  ]) {
    const legs = trip();
    Object.assign(legs[idx], patch);
    assert.equal(plan(legs).length, 0, JSON.stringify(patch));
  }
  assert.equal(plan(trip().map(l => ({ ...l, fn: 'QR1' }))).length, 0);
  assert.equal(plan(trip().slice(1)).length, 0);
  const legs = trip();
  legs[5] = leg('AA1', 'JFK', 'SFO', 2600, 20, '17:59', '21:00');
  assert.equal(plan(legs).length, 0);
  legs[5].dep = at(20, '18:00');
  assert.equal(plan(legs).length, 1);
  legs[7].dist = 7900;
  assert.equal(plan(legs)[0].miles, 25000);
  legs[7].dist = 2900;
  assert.equal(plan(legs)[0].cost, 120000);
});
test('direct to Doha, no ground, and a same-airport US connection via Honolulu', () => {
  const legs = [
    leg('QR1', 'KIX', 'DOH', 5000, 2, '18:00', '23:20', '351'),
    leg('QR2', 'DOH', 'LHR', 3000, 3, '08:00', '13:00', '787'),
    leg('BA1', 'LHR', 'LAX', 5500, 12, '12:00', '16:00'),
    leg('AA1', 'LAX', 'HNL', 2500, 16, '13:00', '16:00'),
    leg('AS1', 'HNL', 'KIX', 4100, 21, '10:00', '14:00', '', 1)
  ];
  assert.equal(plan(legs)[0].ground, '');
  assert.equal(plan(legs)[0].cities.join(','), 'LHR,LAX,HNL');
  legs[2].o = 'LGW';
  assert.equal(plan(legs).length, 0);
  legs[2] = leg('BA1', 'CDG', 'LAX', 5500, 4, '12:59', '16:00');
  assert.equal(plan(legs).length, 0);
  legs[2].dep = at(4, '13:00');
  assert.equal(plan(legs)[0].ground, 'LHR → CDG');
});
test('the 24-hour stopover threshold is inclusive at the same airport', () => {
  const legs = trip();
  legs[3] = leg('QR273', 'DOH', 'AMS', 3100, 10, '05:19', '12:00', '351');
  assert.equal(plan(legs)[0].stops, 6);
  assert.equal(plan(legs)[0].cities.includes('DOH'), false);
  legs[3].dep = at(10, '05:20');
  assert.equal(plan(legs)[0].stops, 7);
  assert.equal(plan(legs)[0].cities.includes('DOH'), true);
});
test('KIX–HND must be JL to an international connection in 2h to under 24h', () => {
  const legs = [
    { ...leg('JL1', 'KIX', 'HND', 280, 8, '14:30', '16:00'), cabin: 'Y' },
    leg('QR1', 'HND', 'DOH', 5100, 8, '22:00', '04:30', '351', 1),
    ...trip().slice(3)
  ];
  assert.equal(plan(legs)[0].cities.includes('HND'), false);
  legs[0].fn = 'CX1';
  assert.equal(plan(legs).length, 0);
  legs[0] = leg('JL1', 'KIX', 'HND', 280, 7, '20:30', '22:00');
  assert.equal(plan(legs).length, 0);
});
test('ranking favors QR A350-1000 and more cities, then an Alaska return, with bounded output', () => {
  const legs = trip();
  legs.push({ ...legs[7], fn: 'JL9' }, { ...legs[7] },
    leg('QR1', 'KIX', 'DOH', 4900, 8, '20:00', '01:00', '351', 1));
  const ranked = plan(legs);
  assert.equal(ranked[0].legs.at(-1).fn, 'AS2');
  assert.equal(ranked[0].legs.length, 8);
  assert.equal(plan(legs, { limit: 1 }).length, 1);
  legs[2].ac = '77W';
  assert.equal(plan(legs)[0].legs[0].fn, 'QR1');
  assert.equal(plan(legs, { anchor: key(legs[2]), allowMixedEquipment: true })[0].legs[0].fn, 'CX1');
});
test('only literal referenceOnly=true lowers priority, ahead of AS preference and miles', () => {
  const legs = trip();
  legs[7].referenceOnly = true;
  legs.push({ ...legs[7], fn: 'JL9', dist: 5101, referenceOnly: false });
  assert.equal(plan(legs)[0].legs.at(-1).fn, 'JL9');
  for (const x of [false, undefined, 1, 'true']) {
    legs[7].referenceOnly = x;
    assert.equal(plan(legs)[0].legs.at(-1).fn, 'AS2');
  }
  legs[0].referenceOnly = true;
  legs.push({ ...legs[0], fn: 'CX8', dist: 1520, referenceOnly: false });
  assert.equal(plan(legs)[0].legs[0].fn, 'CX8');
});
test('duplicate observations cannot multiply a route or displace a stronger observation', () => {
  const legs = trip();
  const refs = legs.map(l => ({ ...l, referenceOnly: true }));
  for (const input of [[...refs, ...legs, ...refs], [...legs, ...refs, ...legs]]) {
    const routes = plan(input);
    assert.equal(routes.length, 1);
    assert.ok(routes[0].legs.every((l, i) => l === legs[i]));
  }
});
test('all seven exact Japanese airports work independently; destination defaults to origin', () => {
  const { japan, airports } = ctx.window.RTW_ENGINE;
  assert.equal(japan.join(' '), 'KIX HND NRT NGO FUK CTS OKA');
  assert.equal(airports('TYO').join(','), 'HND,NRT');
  assert.equal(airports('ITM').length, 0);
  for (const origin of japan) {
    const legs = trip();
    legs[0].o = origin;
    legs[7].d = origin;
    assert.equal(airports(origin).join(','), origin);
    assert.equal(plan(legs, { origin }).length, 1, origin);
    assert.equal(plan(legs).length, Number(origin === 'KIX'));
    legs[7].d = 'CTS';
    assert.equal(plan(legs, { origin, destination: 'CTS' }).length, 1);
    assert.equal(plan(legs, { origin, destination: 'ITM' }).length, 0);
    assert.equal(plan(legs, { origin: 'ITM', destination: 'CTS' }).length, 0);
  }
});
test('TYO allows either airport as a trip endpoint, but exact airport filters do not', () => {
  const legs = trip();
  legs[0].o = 'NRT';
  legs[7].d = 'HND';
  assert.equal(plan(legs, { origin: 'TYO' }).length, 1);
  assert.equal(plan(legs, { origin: 'HND' }).length, 0);
  assert.equal(plan(legs, { origin: 'NRT' }).length, 0);
  assert.equal(plan(legs, { origin: 'NRT', destination: 'HND' }).length, 1);
  assert.equal(plan(legs, { origin: 'TYO', destination: 'NRT' }).length, 0);
});
test('both directions may use real JL domestic services via HND, never across Tokyo airports', () => {
  const legs = [
    { ...leg('JL1', 'FUK', 'HND', 560, 8, '14:30', '16:00'), cabin: 'Y' },
    leg('QR1', 'HND', 'DOH', 5100, 8, '22:00', '04:30', '351', 1),
    ...trip().slice(3, 5),
    leg('JL2', 'JFK', 'HND', 6700, 25, '10:00', '13:00', '351', 1),
    { ...leg('JL3', 'HND', 'OKA', 980, 26, '15:00', '17:30'), cabin: 'Y' }
  ];
  const opt = { origin: 'FUK', destination: 'OKA' };
  const routes = plan(legs, opt);
  assert.equal(routes.length, 1);
  assert.equal(routes[0].legs.length, 6);
  assert.equal(routes[0].cities.join(','), 'AMS,LHR,JFK');
  assert.equal(routes[0].miles, 19940);
  assert.equal(routes[0].cost, 120000);
  assert.equal(plan(legs, { origin: 'HND', destination: 'HND' })[0].legs.length, 4);
  assert.equal(plan(legs, { origin: 'FUK', destination: 'TYO' })[0].legs.length, 5);
  assert.equal(plan(legs, { origin: 'TYO', destination: 'OKA' })[0].legs.length, 5);
  for (const [i, patch] of [
    [0, { d: 'NRT' }], [1, { o: 'NRT' }], [4, { d: 'NRT' }], [5, { o: 'NRT' }],
    [5, { fn: 'CX1' }], [4, { cabin: 'Y' }], [5, { dep: at(26, '14:59') }]
  ]) {
    const other = legs.map((l, index) => i === index ? { ...l, ...patch } : l);
    assert.equal(plan(other, opt).length, 0, JSON.stringify(patch));
  }
  // 羽田で往路の国内線を復路の国内線に直接つなぐ短絡を防ぐ。
  assert.equal(plan([legs[0], { ...legs[5], date: legs[0].date, dep: at(8, '19:00'), arr: at(8, '21:00') }],
    { ...opt, requireQsuite: false }).length, 0);
  legs[5] = leg('JL3', 'HND', 'OKA', 980, 27, '13:00', '15:30');
  assert.equal(plan(legs, opt).length, 0);
  legs[5].dep = at(27, '12:59');
  assert.equal(plan(legs, opt).length, 1);
});
test('optional generic mode relaxes only Qsuite, still requires a complete flight chain and any pinned leg', () => {
  const legs = trip();
  legs[2].fn = 'JL2';
  legs[3].fn = 'BA3';
  assert.equal(plan(legs).length, 0);
  assert.equal(plan(legs, { requireQsuite: false, anchor: key(legs[2]) })[0].strong, 0);
  assert.equal(plan(legs, { requireQsuite: false, anchor: 'QR1|2027-06-09|ICN|DOH' }).length, 0);
  assert.equal(plan(legs.filter(l => l.o !== 'DOH'), { requireQsuite: false }).length, 0);
});

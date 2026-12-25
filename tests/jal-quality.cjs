const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const ctx = vm.createContext({window: {}});
for (const file of ['evidence.js', 'jal-quality.js'])
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'),ctx);
const now = Date.parse('2027-01-01T12:00:00Z');
const obs = (source, seats=2, age=1) => ({source,seats,upd:new Date(now-age*3600000).toISOString()});
const rate = (fn, observations, pax=1) => ctx.window.JAL_QUALITY.rate({fn,observations},pax,now);
test('partner evidence: two independent, sufficiently recent sources, with seats for the party',()=>{
  const rows = [obs('qantas',3,24),obs('american',2,1)];
  const q = rate('CX999',rows,2);
  assert.equal(q.label,'複数社で一致');assert.equal(q.level,2);
  assert.equal(q.sources.join(','),'qantas,american');
  assert.equal(rate('CX999',rows,3).level,0);
  assert.equal(rate('CX999',[...rows,obs('british',1)],2).level,0);
  assert.equal(rate('CX999',[...rows,obs('british',1,25)],2).level,2);
  assert.equal(rate('CX999',[obs('qantas',3,24.1),rows[1]],2).label,'1社で観測');
});
test('Avios-only QR and IB are reference; separate Avios channels cannot corroborate each other',()=>{
  const avios=[obs('british'),obs('finnair'),obs('qatar')];
  for(const fn of ['QR991','IB992']) {
    assert.equal(rate(fn,[avios[0]]).label,'参考');
    assert.match(rate(fn,avios).reason,/Avios/);
    assert.equal(rate(fn,[...avios,obs('american')]).level,2);
  }
  assert.equal(rate('JL999',avios).level,1);
  assert.equal(rate('QR991',[obs('qatar'),obs('american')]).level,1);
});
test('operator, Alaska, JAL, future, stale, unknown observations never count as independent fresh evidence',()=>{
  const rows=[obs('british'),obs('alaska'),obs('jal'),obs('qantas',0),obs('american',null),
    obs('finnair',2,-1),obs('asiamiles',2,25),{source:'qatar',seats:4,upd:''}];
  const q=rate('BA999',rows);
  assert.equal(q.level,0);assert.equal(q.sources.length,0);assert.match(q.reason,/24時間/);
  assert.equal(ctx.window.JAL_QUALITY.rate({fn:'AS991',referenceOnly:true,observations:[obs('american')]},1,now).level,0);
});
test('repeated records never inflate the number of confirming partners or combine seats across sources',()=>{
  assert.equal(rate('JL999',[obs('qantas'),obs('qantas')]).level,1);
  assert.equal(rate('JL999',[obs('qantas',3,2),obs('qantas',1,1)],2).level,0);
  assert.equal(rate('JL999',[obs('qantas',1),obs('american',1)],2).level,0);
});

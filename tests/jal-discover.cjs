// Entirely synthetic partner responses; no credentials or network required.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const env=vm.createContext({window:{}});
for(const file of ['data.js','evidence.js','jal-discover.js'])
  vm.runInContext(fs.readFileSync(path.join(__dirname,'..',file),'utf8'),env);
const J=env.window.JAL_DISCOVER;
const now=Date.parse('2026-11-12T15:00:00Z');
const base={origin:'TYO',destination:'LON',date:'2027-05-12',window:3,pax:2,cabin:'C',age:72,now};
function row(o,d,fn='JL9990',date='2027-05-12',extra={},source='american'){
  return {Date:date,Route:{OriginAirport:o,DestinationAirport:d,Distance:4000},Source:source,
    AvailabilityTrips:[{FlightNumbers:fn,Aircraft:['351'],RemainingSeats:2,Stops:0,Cabin:'business',
      DepartsAt:date+'T08:00:00Z', ArrivesAt:date+'T17:30:00Z', UpdatedAt:new Date(now-3600000).toISOString(),...extra}]};
}
async function run(data,options={},extra=[]) {
  const requests=[];
  const result=await J.search(async params=>{
    requests.push(params);
    return {data:requests.length===1?data:extra};
  },{...base,...options});
  return {...result,requests};
}
test('city groups allow individual departure airports, alternatives exclude the requested city and origin',async()=>{
  assert.equal(J.airports('NRT').join(','),'NRT');
  assert.equal(J.airports('TYO').join(','),'HND,NRT');
  assert.equal(J.alternatives('LON').join(','),'PAR,AMS,BRU,FRA');
  assert.ok(['TYO','HND','NRT','KIX','ITM','OSA','DOH','CTS','FUK','NGO'].every(code=>J.cities.some(c=>c.code===code)));
  const result=await run([row('NRT','LGW'),row('HND','LHR'),row('HND','CDG')],{origin:'HND'});
  assert.equal(result.cities[0].routes.length,1);
  assert.equal(result.cities[1].code,'PAR');
  assert.equal(result.cities[1].routes[0].legs[0].d,'CDG');
  assert.equal(result.requests[0].start_date,'2027-05-09');
  assert.equal(result.requests[0].end_date,'2027-05-15');
  assert.equal(result.requests[0].origin_airport,'HND');
  assert.doesNotMatch(result.requests[0].sources,/jal|alaska/);
  assert.ok(!(await run([],{origin:'PAR'})).cities.some(c=>c.code==='PAR'));
  assert.equal((await run([],{nearby:false})).cities.length,1);
});
test('filters insufficient, stale, unknown, mixed, own-program, unsupported and off-window records',async()=>{
  const direct=(changes={},src='american',fn='JL9990')=>row('HND','LHR',fn,undefined,changes,src);
  const result=await run([direct({RemainingSeats:1}),direct({RemainingSeats:0}),direct({RemainingSeats:null}),
    direct({UpdatedAt:new Date(now-73*3600000).toISOString()}),direct({MixedCabinPct:80}),direct({Stops:1}),
    direct({},'american','AA992'),direct({},'qantas','NH989'),direct({},'jal'),direct({},'alaska'),
    direct({Cabin:'economy'}),row('NRT','LHR','JL992','2027-05-16'),
    direct({},'qantas','BA998'),direct({RemainingSeats:9},'british','BA998')]);
  const routes=result.cities[0].routes;
  assert.equal(routes.length,1);
  const f=routes[0].legs[0];
  assert.equal(f.fn,'BA998');assert.equal(f.selectedSource,'qantas');assert.equal(f.seats,2);assert.equal(f.h,1);
});
test('connections use the same airport and date-aware local wall times within two to twenty hours',async()=>{
  const first=row('KIX','DOH','QR991',undefined,{ArrivesAt:'2027-05-12T23:40:00Z'});
  const onward=(airport,hour,fn)=>row(airport,'LHR',fn,'2027-05-13',{DepartsAt:'2027-05-13T'+hour+':00Z',ArrivesAt:'2027-05-14T01:10:00Z'});
  const r=await run([first],{origin:'KIX',window:0},[onward('DOH','01:39','QR992'),onward('DOH','01:40','QR993'),
    onward('DOH','19:40','QR994'),onward('DOH','19:41','QR995'),onward('HEL','07:00','AY993')]);
  assert.equal(r.requests.length,2);
  assert.equal(r.requests[1].origin_airport,'DOH');
  assert.equal(r.requests[1].start_date,'2027-05-13');
  assert.equal(r.requests[1].end_date,'2027-05-13');
  assert.equal(r.cities[0].routes.map(r=>r.gapH).join(','),'2,20');
  assert.ok(r.cities[0].routes.every(r=>r.date===base.date));
});
test('adjacent dates work in both directions; nonstop wins on the same day and economy is selectable',async()=>{
  const r=await run([row('HND','LHR','JL992','2027-05-10'),row('NRT','LHR','JL993','2027-05-13'),
    row('HND','LHR'),row('HND','HKG','CX999')],{},[row('HKG','LHR','CX998',undefined,{DepartsAt:'2027-05-12T23:40:00Z',ArrivesAt:'2027-05-13T08:00:00Z'})]);
  assert.equal(r.cities[0].routes.map(v=>v.legs[0].fn).join(','),'JL9990,CX999,JL993,JL992');
  const eco=await run([row('NRT','LGW','BA998',undefined,{Cabin:'economy'}),row('HND','LHR')],{cabin:'Y'});
  assert.equal(eco.requests[0].cabins,'economy');assert.equal(eco.cities[0].routes.length,1);
});
test('invalid locations or dates never call the API; same-day Japan departures exclude departed flights',async()=>{
  let called=false;
  for(const changes of [{origin:'XXX'},{destination:'HND'},{date:'2027-02-30'},{window:400},{pax:0}])
    await assert.rejects(J.search(async()=>{called=true;},{...base,...changes}));
  assert.equal(called,false);
  const date='2026-11-13';
  const result=await run([row('KIX','LHR','JL900',date),row('KIX','LHR','JL902',date,
    {DepartsAt:date+'T12:00:00Z'})],{date,origin:'KIX',now:now+9*3600000});
  assert.equal(result.requests[0].start_date,date);
  assert.equal(result.cities[0].routes.length,1);
  assert.equal(result.cities[0].routes[0].legs[0].fn,'JL902');
});
test('paging is bounded, cancellation and rate limits preserve the observations already retrieved',async()=>{
  let calls=0;
  const paged=await J.search(async p=>{assert.equal(p.skip,calls++);return {data:[row('NRT','LHR')],hasMore:true};},base);
  assert.equal(calls,3);assert.equal(paged.partial,true);
  const signal={};calls=0;
  const stopped=await J.search(async()=>{signal.stop=true;calls++;return {data:[row('HND','LHR')],hasMore:true};},base,()=>{},signal);
  assert.equal(calls,1);assert.ok(stopped.partial);assert.equal(stopped.cities[0].routes.length,1);
  calls=0;
  await assert.rejects(J.search(async()=>{
    if(calls++) throw Object.assign(new Error('rate limit'),{status:429});
    return {data:[row('HND','LHR')],hasMore:true};
  },base),e=>e.status===429 && e.partialResult?.cities[0].routes.length===1);
  assert.equal(calls,2);
});
test('overseas origins use the airport-local departure day across the date line',async()=>{
  const date='2026-11-12';
  const result=await run([row('HNL','NRT','JL991',date,{DepartsAt:date+'T04:30:00Z'}),
    row('HNL','NRT','JL992',date,{DepartsAt:date+'T05:30:00Z'})],{origin:'HNL',destination:'TYO',date,window:0});
  assert.equal(result.cities[0].routes.length,1);
  assert.equal(result.cities[0].routes[0].legs[0].fn,'JL992');
});

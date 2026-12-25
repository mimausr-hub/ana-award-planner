const test = require('node:test');
const assert = require('node:assert/strict');
const {app} = require('./helpers.cjs');
const now = Date.parse('2026-12-25T05:00:00Z');
const ctx = app('','',now).ctx;
const Q=ctx.RTW_SEARCH;
const date='2027-06-12';
const sample=(source='british',seats=1,h=2,ac='')=>({
  date,o:'DOH',d:'LHR',fn:'QR9990',cabin:'C',ac,dist:3261,dep:date+'T17:30:00Z',arr:date+'T21:55:00Z',
  observations:[{source,seats,upd:new Date(now-h*3600000).toISOString()}]
});
const input=(source,seats,ac)=>({
  Source:source,Date:date,Route:{OriginAirport:'DOH',DestinationAirport:'LHR',Distance:3261},
  AvailabilityTrips:[{Stops:0,FlightNumbers:'QR9990',Cabin:'business',Aircraft:ac,RemainingSeats:seats,UpdatedAt:sample(source).observations[0].upd,
  DepartsAt:sample().dep,ArrivesAt:sample().arr}]
});
test('matching aircraft from the operator cannot increase partner space',()=>{
  const v=Q.enrich([sample()],[sample('qatar',6,1,'Airbus A350-1000')]);
  const hit=Q.eligible(v,24)[0];
  assert.equal(hit.seats,1); assert.equal(hit.selectedSource,'british'); assert.equal(hit.h,2);
  assert.equal(hit.ac,'Airbus A350-1000');
  for (const changes of [{o:'KIX'},{d:'LAX'},{date:'2027-06-13'},{fn:'QR1'},{dep:date+'T18:00:00Z'},{arr:date+'T22:00:00Z'},{cabin:'Y'}]){
    assert.equal(Q.enrich([sample()],[{...sample('qatar',6,1,'351'),...changes}])[0].ac,'');
  }
  assert.equal(Q.enrich([sample()],[sample('qatar',6,1,'351'),sample('alaska',6,2,'777-300ER')])[0].equipmentConflict,true);
});
test('invalid times, unknown seats and dynamic operator-only inventory do not qualify',()=>{
  const rows=[sample('qatar'),sample('alaska'),sample('jal'),sample('american',null),sample('qantas',0),
    sample('british',2,25),sample('finnair',1,-1),sample('asiamiles',1,24)];
  assert.equal(Q.eligible(rows,24,true).length,1);
  assert.equal(Q.eligible(rows,24)[0].selectedSource,'asiamiles');
  const back={...sample('alaska'),o:'SEA',d:'KIX',fn:'AS9990'};
  assert.equal(Q.eligible([back],72).length,0);
  assert.equal(Q.eligible([back],72,true)[0].referenceOnly,true);
  back.observations.push(...sample('american').observations);
  assert.equal(Q.eligible([back],72,true)[0].selectedSource,'american');
});
test('scan retains partial results on rate limit; subsequent API calls stop',async()=>{
  let shown, count=0;
  await assert.rejects(Q.scan(async p=>{
    assert.equal(p.only_direct_flights,true);
    if(count++)throw Object.assign(new Error('rate limited'),{status:429});
    return {data:[input('british',1,['351'])],hasMore:true};
  },date,date,()=>{},{},v=>shown=v),/rate limited/);
  assert.equal(count,2); assert.equal(shown.length,1);
});
test('incomplete search reports page limits and rejects mock data',async()=>{
  let n=0;const signal={};
  await Q.scan(async p=>{n++;return {data:[input('british',1,['351'])],hasMore:true}},date,date,()=>{},signal,()=>{});
  assert.equal(n,6);assert.ok(signal.partial);
  await assert.rejects(Q.scan(async()=>({mock:true,data:[]}),date,date,()=>{},{},()=>{}),/デモ/);
});
test('rtw form uses the configured proxy, aircraft data and separate manual JAL notes',async()=>{
  const results=[], ui=ctx.RTW_UI.create({todayISO:()=> '2026-12-25',request:async p=>{
    results.push(p); return {data:p.sources==='qatar,alaska'?[input('qatar',9,['351'])]:
      p.origin_airport==='DOH'?[input('british',1,[])]:[]};},
    apiStatus:()=>({ok:true}),render:()=>{},name:a=>a,esc:s=>s});
  await ui.click({world:'scan'});
  assert.equal(results.length,3); assert.match(ui.view(),/Qsuite有力/); assert.match(ui.view(),/BAで1席/);
  assert.doesNotMatch(ui.view(),/9席/);
  const id='QR9990|2027-06-12|DOH|LHR';
  ui.change({dataset:{rtw:'check',id},value:'no'});
  await ui.click({world:'plan',id});assert.equal(results.length,3);
  ui.change({dataset:{rtw:'check',id},value:'hold'});
  await ui.click({world:'plan',id});assert.equal(results.length,9);
  assert.ok(results.slice(3).every(p=>p.start_date>='2027-06-02' && p.end_date<='2027-07-07'));
  assert.match(ui.view(),/記録はありません/);ui.clear();assert.doesNotMatch(ui.view(),/BAで1席/);
});
test('supplemental aircraft conflicts survive normalization without creating partner seats',async()=>{
  let shown;
  await Q.scan(async p=>({data:p.sources==='qatar,alaska'?
    [input('qatar',9,['351']),input('alaska',5,['777-300ER'])]:
    p.origin_airport==='DOH'?[input('british',1,[])]:[]}),date,date,()=>{},{},v=>shown=v);
  assert.equal(shown.length,1);
  assert.equal(shown[0].equipmentConflict,true);
  assert.equal(ctx.RTW_ENGINE.equipment(shown[0]),'');
  assert.equal(shown[0].observations.length,1);
});
test('spring to autumn search keeps the current season after January 1',()=>{
  for(const [today,start] of [['2026-12-25','2027-03-01'],['2027-01-05','2027-03-01'],['2027-05-01','2027-05-01']]){
    const ui=ctx.RTW_UI.create({todayISO:()=>today,apiStatus:()=>({ok:true}),esc:s=>s});
    assert.ok(ui.view().includes('value="'+start+'"'));
    assert.ok(ui.view().includes('value="2027-11-30"'));
  }
});
test('production deep link respects the existing login and opens the correct tab',async()=>{
  const {ctx,node}=app('#rtw','',now);
  assert.match(node('app').innerHTML,/合言葉を入力/);
  node('loginToken').value='test-only';
  ctx.fetch=async()=>({ok:true,json:async()=>({ok:true,hasKey:true,mode:'shared'})});
  await node('app').listeners.submit({target:{id:'loginForm'},preventDefault(){}});
  assert.match(node('app').innerHTML,/Qsuite候補を検索/);
  assert.match(node('tabs').innerHTML,/JAL世界一周/);
  assert.equal(ctx.cleanURL,'/ana-award-planner/#rtw');
  node('tabs').listeners.click({target:{closest(){return {dataset:{tab:'quick'}};}}});
  assert.match(node('app').innerHTML,/どこへ、いつ/);
});

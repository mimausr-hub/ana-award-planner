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
test('scan limits Japanese gateways to the selected origin or a valid Haneda connection',async()=>{
  for(const [origin,expected] of Object.entries({
    KIX:'KIX,HND',FUK:'FUK,HND',NGO:'NGO,HND',CTS:'CTS,HND',OKA:'OKA,HND',
    HND:'HND',NRT:'NRT',TYO:'HND,NRT'
  })) {
    const requests=[];
    await Q.scan(async p=>{requests.push(p);return {data:[]};},date,date,()=>{},{},()=>{},{origin});
    const ports=requests[0].origin_airport;
    assert.equal(ports,Q.asiaFor(origin)); assert.ok(ports.split(',').includes('HKG'));
    assert.equal(ports.split(',').filter(a=>ctx.RTW_ENGINE.japan.includes(a)).join(','),expected);
    assert.equal(requests.length,2);
  }
  let calls=0;
  await assert.rejects(Q.scan(async()=>{calls++;},date,date,()=>{},{},()=>{},{origin:'XXX'}),/空港/);
  assert.equal(calls,0);
});
const collectLegs=async(options,anchor=sample(),returnViaHND=false)=>{
  const req=[];
  await Q.connect(async p=>{
    req.push(p);
    if (returnViaHND && p.origin_airport===Q.pacific) {
      const flight=input('qantas',2,['787']);
      flight.Route={OriginAirport:'ORD',DestinationAirport:'HND',Distance:6200};
      flight.AvailabilityTrips[0].FlightNumbers='JL9990';
      return {data:[flight]};
    }
    return {data:[]};
  },anchor,35,'2027-06-01','2027-07-15',()=>{},{},()=>{},options);
  return req;
};
test('Tokyo destinations include Atlantic and Pacific gateways without HND–NRT positioning',async()=>{
  const req=await collectLegs({origin:'NRT',destination:'TYO',inbound:[]});
  const home=req.find(p=>p.origin_airport===Q.pacific);
  for (const a of ['SEA','HNL','SFO','ORD','DFW','JFK','YVR','BOS']) assert.ok(home.origin_airport.split(',').includes(a));
  assert.equal(home.destination_airport,'HND,NRT');
  assert.equal(req.find(p=>p.sources==='alaska').destination_airport,'HND,NRT');
  assert.ok(req.some(p=>p.origin_airport==='NRT' && p.destination_airport.includes('KUL')));
  assert.ok(req.every(p=>p.cabins==='business' && !p.destination_airport.includes('KIX')));
  const direct=await collectLegs({origin:'TYO',destination:'NRT'},{...sample(),o:'HND',d:'DOH'});
  assert.equal(direct.length,4); assert.equal(direct[0].destination_airport,'NRT');
  await assert.rejects(collectLegs({origin:'NRT'},{...sample(),o:'HND',d:'DOH'}),/出発地/);
});
test('regional domestic feeders on both sides are conditional on matching Haneda observations',async()=>{
  const inbound=[{...sample(),o:'HND',d:'DOH'}];
  const req=await collectLegs({origin:'CTS',destination:'FUK',inbound},sample(),true);
  assert.equal(req[0].destination_airport,'FUK,HND');
  assert.ok(req.some(p=>p.origin_airport==='CTS' && p.destination_airport==='HND' && p.cabins.includes('economy')));
  assert.ok(req.some(p=>p.origin_airport==='HND' && p.destination_airport==='FUK' && p.cabins.includes('economy')));
  assert.ok(req.some(p=>p.origin_airport.includes('PHX') && p.destination_airport.includes('ORD')));
  const skipped=await collectLegs({origin:'CTS',destination:'FUK',inbound:[]});
  assert.ok(skipped.every(p=>p.cabins==='business'));
  assert.equal(skipped.length,6);
});
test('only domestic JL flights allow economy, only AS business returning from North America may use AS observations',()=>{
  const local={...sample('american'),o:'NGO',d:'HND',fn:'JL9990',cabin:'Y'};
  const back={...sample('alaska'),o:'SEA',d:'NRT',fn:'AS9990'};
  assert.equal(Q.eligible([local,{...local,o:'HND',d:'CTS'}],24).length,2);
  assert.equal(Q.eligible([{...local,fn:'NH9990'},{...local,o:'NRT'},{...local,o:'LAX'}],24).length,0);
  assert.equal(Q.eligible([back],24).length,0);
  assert.ok(Q.isReturn(back));
  assert.equal(Q.eligible([back],24,true)[0].referenceOnly,true);
  assert.equal(Q.eligible([{...back,d:'SFO'},{...back,o:'SIN'},{...back,cabin:'Y'}],24,true).length,0);
});

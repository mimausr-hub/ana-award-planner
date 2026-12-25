const test=require('node:test');
const assert=require('node:assert/strict');
const {app}=require('./helpers.cjs');
const now=Date.parse('2027-01-10T05:00:00Z');
test('JAL city deep link keeps login, city parsing accepts Japanese or airport identifiers',async()=>{
  const {ctx,node}=app('#jal','',now);
  assert.match(node('app').innerHTML,/合言葉を入力/);
  node('loginToken').value='test-only';
  ctx.fetch=async()=>({ok:true,json:async()=>({ok:true,hasKey:true,mode:'shared'})});
  await node('app').listeners.submit({target:{id:'loginForm'},preventDefault(){}});
  assert.equal(ctx.cleanURL,'/ana-award-planner/#jal');
  assert.match(node('app').innerHTML,/空席のある日と都市を探す/);
  for(const [q,c] of [['東京','TYO'],['関空','KIX'],['成田','NRT'],['ロンドン','LON'],['ＬＨＲ','LHR'],[' phx ','PHX'],['<unknown>','']])assert.equal(ctx.JAL_UI.match(q),c);
  for(const c of ctx.JAL_DISCOVER.cities)assert.equal(ctx.JAL_UI.match(c.name+'  '+c.code),c.code);
});
test('date and city discovery retains alternatives, supports reversals, isolates manual checks by cabin and party',async()=>{
  const {ctx}=app('','',now);
  const inputs=[];
  const services={apiStatus:()=>({ok:true}),todayISO:()=> '2027-01-10',esc:v=>v,name:x=>x,render:()=>{},
    request:async p=>{
      inputs.push(p);
      if(inputs.length>1)return {data:[]};
      return {data:['british','qantas'].map(Source=>({Source,Date:'2027-04-10',Route:{OriginAirport:'HND',DestinationAirport:'CDG',Distance:6000},
        AvailabilityTrips:[{Cabin:'business',Stops:0,RemainingSeats:2,UpdatedAt:'2027-01-10T04:00:00Z',FlightNumbers:'JL9999',DepartsAt:'2027-04-10T08:00:00Z',ArrivesAt:'2027-04-10T15:00:00Z'}]}))};
    }};
  const rtw=ctx.RTW_UI.create(services);
  const ui=ctx.JAL_UI.create({...services,memo:rtw.memo});
  ui.input({dataset:{jd:'pax'},value:'2'});
  await ui.search();
  assert.match(ui.view(),/代案はパリ/);assert.match(ui.view(),/複数社で一致/);
  assert.equal(inputs[0].start_date,'2027-04-03');
  assert.equal(inputs[0].end_date,'2027-04-17');
  const l={fn:'JL9999',o:'HND',d:'CDG',date:'2027-04-10',cabin:'C'};
  const id=rtw.memo.field(l,2).match(/data-id="([^"]+)"/)[1];
  rtw.change({dataset:{rtw:'check',id},value:'no'});
  assert.equal(rtw.memo.get(l,2).v,'no');
  assert.equal(rtw.memo.get(l,1),undefined);
  assert.equal(rtw.memo.get({...l,cabin:'Y'},2),undefined);
  assert.match(ui.view(),/除外中/);
  rtw.change({dataset:{rtw:'check',id},value:''});
  ui.click({discover:'reverse',id:'PAR'});
  assert.match(ui.view(),/value="パリ  PAR"/);
  assert.match(ui.view(),/value="2027-04-17"/);
});

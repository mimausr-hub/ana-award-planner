/* Nearby city search for partner observations. Seats shown here are never a JMB confirmation. */
(function () {
  'use strict';
  const D=window.AWARD_DATA, E=window.AWARD_EVIDENCE;
  const sources=D.seatsSources.ow.split(',').filter(s=>!['jal','alaska','qatar'].includes(s)).join(',');
  const carriers=new Set([...D.owCodes,'UL']);
  const cities=D.cities.map(({code,name,zone})=>({code,name,zone}));
  for(const [code,name,zone] of [
    ['HND','東京・羽田',1],['NRT','東京・成田',1],['KIX','大阪・関西',1],['ITM','大阪・伊丹',1],
    ['OGG','マウイ島・カフルイ',5],['KOA','ハワイ島・コナ',5],['LIH','カウアイ島・リフエ',5],
    ['DFW','ダラス',6],['PHX','フェニックス',6],['MIA','マイアミ',6],['PHL','フィラデルフィア',6],
    ['BER','ベルリン',7],['EDI','エディンバラ',7],['VCE','ベネチア',7],['MCT','マスカット',8]
  ]) if(!cities.some(c=>c.code===code)) cities.push({code,name,zone});
  cities.sort((a,b)=>a.zone-b.zone);
  const zone=new Map(cities.map(c=>[c.code,c.zone]));
  const airportCity=new Map(Object.entries(D.airports).flatMap(([c,list])=>list.map(a=>[a,c])));
  const city=code=>airportCity.get(code)||code;
  const airports=code=>Array.isArray(D.airports[code])?[...D.airports[code]]:
    zone.has(code)||airportCity.has(code)?[code]:[];
  const unique=a=>[...new Set(a)];
  // Hand-picked regional groups, not a guarantee of a short surface connection.
  const regions=[
    'LON PAR AMS BRU FRA','MAN LON EDI DUB','DUS AMS BRU FRA PAR','BER FRA MUC PRG WAW',
    'ZRH GVA MIL FRA MUC','VIE PRG BUD MUC WAW','ROM MIL VCE ZRH','HEL STO CPH OSL',
    'MAD BCN LIS PAR','ATH IST ROM VIE','MOW HEL WAW IST',
    'TYO NGO OSA','CTS HKD SDJ','KMQ NGO OSA','HIJ OKJ OSA FUK','TAK MYJ OSA HIJ',
    'FUK KMJ KOJ','OKA ISG MMY','SEL PUS CJU','VVO SEL BJS',
    'HKG MFM SZX CAN','TPE KHH XMN','SHA BJS TAO DLC CTU','MNL CEB','GUM MNL TPE',
    'BKK CNX HKT SGN SIN','SIN KUL PEN BKK CGK','DPS CGK SIN KUL','HAN SGN DAD CXR HPH',
    'PQC SGN BKK PNH','PNH REP BKK SGN','VTE BKK HAN','RGN BKK KUL',
    'DEL BOM BLR MAA','CMB MLE MAA BLR','KTM DAC DEL BOM',
    'HNL OGG KOA LIH','LAX SAN LAS SFO PHX','SFO SJC LAX SAN','SEA YVR SFO','NYC BOS PHL IAD YYZ',
    'ORD DFW DEN IAH YYZ','MIA DFW IAH','MEX DFW IAH','DXB AUH DOH MCT',
    'CAI CMN ATH IST','JNB CPT NBO ADD','GRU GIG EZE SCL','LIM BOG UIO SCL','PTY SJO BOG',
    'SYD MEL BNE','PER MEL SYD','AKL CHC SYD BNE'
  ].map(s=>s.split(' '));
  function alternatives(code) {
    const home=city(code);
    return unique(regions.filter(g=>g.includes(home)).flat()).filter(c=>c!==home && zone.has(c)).slice(0,4);
  }
  const hubZones={
    1:'HND NRT KIX',2:'HKG HND NRT',3:'HKG KUL HND NRT',4:'HKG KUL CMB HND NRT',
    5:'HND NRT KIX LAX SEA',6:'DFW LAX SEA ORD JFK HKG',7:'HEL DOH LHR HKG MAD KUL',
    8:'DOH HKG LHR HEL MCT KUL',9:'DFW MIA LAX MAD JFK LHR',10:'HKG SYD KUL BNE MEL NAN'
  };
  function hubList(origin,destination) {
    const a=zone.get(city(origin)),b=zone.get(city(destination));
    const endpoints=[city(origin),city(destination)];
    const foreign=a===1?b:a;
    let list;
    if(a===1 && b===1) list=hubZones[1].split(' ');
    else if(a===1 || b===1) {
      const japan=endpoints[a===1?0:1];
      const international=hubZones[foreign].split(' ');
      list=japan==='TYO'?international:['HND','NRT',...international];
    } else {
      list=[...hubZones[a].split(' ').slice(0,3),...hubZones[b].split(' '),'DOH','LHR','HKG'];
    }
    return unique(list).filter(h=>!endpoints.includes(city(h))).slice(0,6);
  }
  const dayMs=86400000;
  const iso=t=>new Date(t).toISOString().slice(0,10);
  const wall=time=>/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d/.test(time)?Date.parse(time.slice(0,16)+':00Z'):NaN;
  // Only the first departure needs comparison with the clock. Hub transfers are compared
  // in shared local wall time; the source's trailing Z does not mean a UTC flight time.
  const localZones=new Map();
  for(const [tz,codes] of Object.entries({
    'Asia/Seoul':'SEL PUS CJU','Asia/Vladivostok':'VVO','Asia/Taipei':'TPE KHH',
    'Asia/Hong_Kong':'HKG MFM','Asia/Manila':'MNL CEB','Pacific/Guam':'GUM',
    'Asia/Singapore':'SIN KUL PEN DPS','Asia/Bangkok':'BKK HKT CNX CGK HAN SGN DAD CXR PQC HPH PNH REP VTE',
    'Asia/Rangoon':'RGN','Asia/Calcutta':'DEL BOM MAA BLR CMB','Indian/Maldives':'MLE',
    'Asia/Dhaka':'DAC','Asia/Katmandu':'KTM','America/Los_Angeles':'LAX SFO SJC SEA SAN LAS',
    'America/New_York':'NYC IAD BOS MIA PHL','America/Chicago':'ORD IAH DFW','America/Denver':'DEN',
    'America/Phoenix':'PHX','America/Vancouver':'YVR','America/Toronto':'YYZ','America/Mexico_City':'MEX',
    'Europe/London':'LON DUB MAN EDI LIS','Europe/Helsinki':'HEL ATH','Europe/Istanbul':'IST',
    'Europe/Moscow':'MOW','Africa/Casablanca':'CMN','Asia/Dubai':'DXB AUH MCT','Asia/Qatar':'DOH',
    'Africa/Cairo':'CAI','Africa/Johannesburg':'JNB CPT','Africa/Nairobi':'NBO ADD',
    'America/Sao_Paulo':'GRU GIG','America/Buenos_Aires':'EZE','America/Santiago':'SCL',
    'America/Lima':'LIM BOG PTY UIO','America/Costa_Rica':'SJO','Australia/Sydney':'SYD MEL',
    'Australia/Brisbane':'BNE','Australia/Perth':'PER','Pacific/Auckland':'AKL CHC'
  })) for(const code of codes.split(' ')) localZones.set(code,tz);
  function localNow(code,now) {
    const id=city(code);
    const timeZone=localZones.get(id)||({1:'Asia/Tokyo',3:'Asia/Shanghai',5:'Pacific/Honolulu',7:'Europe/Paris'})[zone.get(id)];
    const fmt=new Intl.DateTimeFormat('en-GB',{timeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
    const x=Object.fromEntries(fmt.formatToParts(now).map(v=>[v.type,v.value]));
    return Date.UTC(+x.year,+x.month-1,+x.day,+x.hour,+x.minute);
  }
  function valid(leg,cfg) {
    const {pax,cabin,age,now}=cfg;
    if(!carriers.has(leg.fn.slice(0,2)) || leg.cabin!==cabin || leg.date!==leg.dep.slice(0,10)) return null;
    // Departure and arrival are local to their respective airports, even with a Z suffix.
    const dep=wall(leg.dep),arr=wall(leg.arr);
    if(!Number.isFinite(dep+arr) || arr-dep < -dayMs || arr-dep > 2*dayMs) return null;
    if(cfg.origins.includes(leg.o) && dep<=cfg.departureNow) return null;
    const observations=leg.observations.filter(v=>v.source!=='jal' && E.shared(leg,v.source,true));
    if(!observations.length) return null;
    const r=E.assess({...leg,observations},pax,true,now);
    return r.enough && r.h!==null && r.h<=age && !r.conflict ? {...r.selected,h:r.h} : null;
  }
  function config(opts) {
    const {origin,destination,date,cabin='C',nearby=true,now=Date.now()}=opts;
    const days=Number(opts.window??3),pax=Number(opts.pax??1),age=Number(opts.age??168);
    if(!airports(origin).length || !airports(destination).length || city(origin)===city(destination))
      throw new Error('異なる出発地と目的地を選んでください。');
    if(!Number.isInteger(days)||days<0||days>31 || !Number.isInteger(pax)||pax<1||pax>9 ||
       !['C','Y'].includes(cabin) || !Number.isFinite(age)||age<=0) throw new Error('検索条件をご確認ください。');
    const target=Date.parse(date+'T00:00:00Z');
    if(!Number.isFinite(target) || iso(target)!==date) throw new Error('出発日を選んでください。');
    const departureNow=localNow(origin,now),floor=iso(departureNow);
    const start=[floor,iso(target-days*dayMs)].sort()[1],end=iso(target+days*dayMs);
    if(start>end) throw new Error('検索できる日付が過ぎています。');
    const codes=[destination,...(nearby?alternatives(destination):[])].filter(c=>city(c)!==city(origin));
    const goals=new Map(codes.flatMap(c=>airports(c).map(a=>[a,c])));
    return {origins:airports(origin),goals,codes,hubs:hubList(origin,destination),start,end,target,now,pax,cabin,age,departureNow};
  }
  function firstLegs(raw,cfg) {
    return E.normalize(raw).filter(l=>cfg.origins.includes(l.o) && l.date>=cfg.start && l.date<=cfg.end)
      .map(l=>valid(l,cfg)).filter(Boolean);
  }
  function combine(cfg,first,second,partial) {
    const groups=new Map(cfg.codes.map(code=>[code,[]]));
    const byHub=new Map();
    for(const l of E.normalize(second)) {
      if(!cfg.goals.has(l.d)) continue;
      const b=valid(l,cfg);
      if(!b) continue;
      if(!byHub.has(b.o)) byHub.set(b.o,[]);
      byHub.get(b.o).push(b);
    }
    for(const a of first) {
      if(cfg.goals.has(a.d)) groups.get(cfg.goals.get(a.d)).push({legs:[a],date:a.date,gapH:null});
      if(!cfg.hubs.includes(a.d)) continue;
      const arrival=wall(a.arr);
      for(const b of byHub.get(a.d)||[]) {
        const gapH=(wall(b.dep)-arrival)/3600000;
        if(gapH<2 || gapH>20 || city(a.d)===city(b.d)) continue;
        groups.get(cfg.goals.get(b.d)).push({legs:[a,b],date:a.date,gapH});
      }
    }
    const delta=r=>Math.abs(Date.parse(r.date)-cfg.target);
    const freshness=r=>Math.max(...r.legs.map(l=>l.h));
    const order=(a,b)=>delta(a)-delta(b)||a.legs.length-b.legs.length ||
      (a.gapH||0)-(b.gapH||0) || freshness(a)-freshness(b) || a.legs[0].dep.localeCompare(b.legs[0].dep);
    const result=[];
    for(const [code,routes] of groups) {
      // Bound repeated connections while retaining choices for every observed day.
      const perDay=new Map();
      result.push({code,routes:routes.sort(order).filter(r=>{
        const count=(perDay.get(r.date)||0)+1;
        perDay.set(r.date,count);
        return count<=8;
      })});
    }
    const requested=result.shift();
    result.sort((a,b)=>a.routes.length && b.routes.length?order(a.routes[0],b.routes[0]):b.routes.length-a.routes.length);
    return {cities:[requested,...result],partial};
  }
  async function search(request,opts,log=()=>{},signal={}) {
    const cfg=config(opts),raw=[],extra=[];
    let partial=false;
    async function read(o,d,from,to,label,sink) {
      for(let page=1;page<=3;page++) {
        if(signal.stop) { partial=true;return; }
        log(label,page);
        const reply=await request({origin_airport:o.join(','),destination_airport:d.join(','),
          start_date:from,end_date:to,cabins:cfg.cabin==='C'?'business':'economy',sources,
          only_direct_flights:true,include_trips:true,skip:sink.length,take:1000});
        if(reply.mock || !Array.isArray(reply.data)) throw new Error('空席の観測データを読み取れませんでした。');
        sink.push(...reply.data);
        if(!reply.hasMore) return;
        if(page===3 || !reply.data.length) { partial=true;return; }
      }
    }
    let first;
    try {
      await read(cfg.origins,unique([...cfg.goals.keys(),...cfg.hubs]),cfg.start,cfg.end,'直行便と乗り継ぎの出発便',raw);
      first=firstLegs(raw,cfg);
      const feeds=first.filter(l=>cfg.hubs.includes(l.d));
      if(feeds.length && !signal.stop) {
        const times=feeds.map(l=>wall(l.arr));
        const start=iso(Math.min(...times)+2*3600000),end=iso(Math.max(...times)+20*3600000);
        await read(unique(feeds.map(l=>l.d)),[...cfg.goals.keys()],start,end,'乗り継ぎ先の便',extra);
      }
    } catch(e) {
      if(raw.length && e && typeof e==='object' && Object.isExtensible(e)) e.partialResult=combine(cfg,first||firstLegs(raw,cfg),extra,true);
      throw e;
    }
    return combine(cfg,first,extra,partial||!!signal.stop);
  }
  window.JAL_DISCOVER={cities,airports,alternatives,search};
})();

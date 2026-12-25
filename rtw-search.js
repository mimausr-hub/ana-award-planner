/* All input comes from the same seats.aero search proxy as the original app.
 * Partner inventory, operating airline inventory and aircraft are separate signals. */
(function () {
  'use strict';
  const E = window.AWARD_EVIDENCE, R = window.RTW_ENGINE;
  const sources = window.AWARD_DATA.seatsSources.ow.split(',').filter(s => !['jal','alaska','qatar'].includes(s)).join(',');
  const asia = 'KIX,HND,HKG,ICN,KUL,SIN,BKK,HKT,SGN,HAN,MNL,CGK,DPS,TPE,PEK,PKX,PVG,CAN,CMB,DEL,BOM,BLR,MAA,HYD';
  const europe = 'LHR,AMS,CDG,FRA,MUC,MXP,FCO,BRU,HEL,MAD,BCN,VIE,ZRH,CPH,ARN,OSL,DUB,MAN,BER,PRG,VCE,ATH,WAW,LIS,BUD';
  const day = (date,n) => new Date(Date.parse(date+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
  const route = l => [l.o,l.d,l.date,l.fn,l.cabin,l.dep.slice(0,19),l.arr.slice(0,19)].join('|');
  const group = (name,o,d,src=sources) => ({name, o,d,src});
  // No fallback to a different flight number, date or schedule when equipment is absent.
  function enrich(legs, extra) {
    const matches = new Map();
    for (const l of [...legs,...extra]) {
      if (!l.ac || !l.dep || !l.arr || !l.fn.startsWith('QR')) continue;
      const id = route(l);
      if (!matches.has(id)) matches.set(id, new Map());
      const m = matches.get(id);
      const key = R.equipment(l)==='strong' ? '351' : l.ac;
      if (!m.has(key)) m.set(key,l);
    }
    return legs.map(l=>{
      const m = matches.get(route(l));
      if (!m || !l.fn.startsWith('QR')) return l;
      if (m.size>1) return {...l,ac:'',equipmentConflict:true};
      const info=[...m.values()][0];
      return {...l,ac:info.ac,equipmentFrom:info.observations.map(v=>v.source).join(' / ')};
    });
  }
  function eligible(legs,age,allowReturn=false,now=Date.now()) {
    const result=[];
    for (const l of legs) {
      if (l.cabin!=='C' && !(l.cabin==='Y' && l.o==='KIX' && l.d==='HND' && l.fn.startsWith('JL'))) continue;
      const observations=l.observations.filter(v=>v.source!=='jal' && E.shared(l,v.source,true));
      const referenceOnly=!observations.some(v=>v.seats>=1 && (E.hours(v.upd,now)??Infinity)<=age);
      const refs=allowReturn && l.fn.startsWith('AS') && l.d==='KIX' ? l.observations.filter(v=>v.source==='alaska') : [];
      const a=E.assess({...l,observations:referenceOnly?refs:observations},1,true,now);
      if (a.enough && a.h!==null && a.h<=age && !a.conflict) result.push({...a.selected,h:a.h,referenceOnly});
    }
    return result;
  }
  // Cap searches even when the vendor keeps reporting hasMore. Retain the previous page on error.
  async function read(request, spec, start, end, log, sink, signal, cabin='business') {
    let skip=0;
    for (let page=0;page<3;page++) {
      if (signal.stop) throw new Error('検索を停止しました。');
      log(spec.name, page+1);
      const reply=await request({origin_airport:spec.o,destination_airport:spec.d,start_date:start,end_date:end,
        cabins:cabin,sources:spec.src,only_direct_flights:true,include_trips:true,take:1000,skip});
      if (reply.mock) throw new Error('デモデータは世界一周検索に使用できません。');
      if (!Array.isArray(reply.data)) throw new Error('空席の応答を読み取れませんでした。');
      sink.push(...reply.data);
      skip+=reply.data.length;
      if (!reply.hasMore) return;
      if (page===2 || !reply.data.length) { signal.partial=true; return; }
    }
  }
  async function scan(request,start,end,log,signal,show) {
    const raw=[], meta=[];
    // Keep aircraft evidence separate until all sources have been checked for conflicts.
    const report=()=>show(enrich(E.normalize(raw),[...raw,...meta].flatMap(row=>E.normalize([row]))));
    try {
      for (const spec of [group('アジア → ドーハ',asia,'DOH'),group('ドーハ → 欧州','DOH',europe)]) {
        await read(request,spec,start,end,log,raw,signal);
        report();
      }
      // Limit supplemental lookups to markets with actual partner evidence and missing aircraft.
      const gaps=E.normalize(raw).filter(l=>l.fn.startsWith('QR') && l.cabin==='C' && !l.ac &&
        l.observations.some(v=>v.seats>=1 && E.shared(l,v.source,true)));
      const markets=[...new Set(gaps.map(l=>l.o+'-'+l.d))];
      if(markets.length>5) signal.partial=true;
      for (const pair of markets.slice(0,5)) {
        const [o,d]=pair.split('-');
        await read(request,group('機材照合 '+pair,o,d,'qatar,alaska'),start,end,log,meta,signal);
      }
    } finally { report(); }
  }
  async function connect(request,anchor,span,start,end,log,signal,show) {
    const raw=[];
    const before=[start,day(anchor.date,-Math.min(10,span-1))].sort().pop();
    const after=[end,day(anchor.date,Math.min(25,span-1))].sort()[0];
    const out=anchor.d==='DOH' ? anchor.o : 'KUL,HKG,SIN,BKK,ICN,CMB';
    const eu=anchor.o==='DOH' ? anchor.d : 'LHR,AMS,CDG,HEL,MAD';
    const readLeg=(s,a,b,c)=>read(request,s,a,b,log,raw,signal,c);
    try {
      await readLeg(group('太平洋線の提携枠','HNL,SEA,LAX','KIX'),anchor.date,after);
      await readLeg(group('アラスカ航空の自社枠（参考）','SEA,HNL','KIX','alaska'),anchor.date,after);
      if (out==='HND') {
        await readLeg(group('羽田への国内線','KIX','HND'),before,anchor.date,'economy,business');
      } else if(out!=='KIX') {
        await readLeg(group('関空 → アジア','KIX',[...new Set(['HKG','KUL',...out.split(',')])].join(',')),before,anchor.date);
        await readLeg(group('アジア内の接続','HKG,KUL',out),before,anchor.date);
      }
      await readLeg(group('欧州 → 北米',[...new Set([eu,'LHR','MAD','CDG','HEL','DUB'])].join(','),'JFK,BOS,ORD,PHL,DFW,SFO,LAX,SEA'),anchor.date,after);
      await readLeg(group('北米内の接続','JFK,BOS,ORD,PHL,DFW,SFO,LAX,SEA,PHX','SFO,LAX,SEA,HNL,PHX'),anchor.date,after);
    } finally { show(E.normalize(raw),before,after); }
  }
  window.RTW_SEARCH={scan,eligible,enrich,connect,day,asia,europe};
})();

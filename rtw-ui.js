(function () {
  'use strict';
  const R=window.RTW_ENGINE, Q=window.RTW_SEARCH;
  const channel={british:'BA',qantas:'カンタス',american:'アメリカン',asiamiles:'アジア・マイル',finnair:'フィンエアー',qatar:'カタール',alaska:'アラスカ'};
  const status={'':'未確認',yes:'空席を確認',no:'該当なし',hold:'照会保留'};
  const ports={KIX:'大阪・関西 KIX',TYO:'東京（羽田・成田）',HND:'東京・羽田 HND',NRT:'東京・成田 NRT',
    NGO:'名古屋・中部 NGO',FUK:'福岡 FUK',CTS:'札幌・新千歳 CTS',OKA:'沖縄・那覇 OKA'};
  const STORE='aap.rtw.checks.v1';
  function create({request,esc,apiStatus,render,todayISO,name}) {
    const today=todayISO();
    const year=Number(today.slice(0,4)) + Number(today.slice(5)>'11-30');
    const start=today>year+'-03-01' ? today : year+'-03-01';
    const state={origin:'KIX',destination:'same',start,end:year+'-11-30',age:72,days:35,mixed:false,ref:false,month:'',city:''};
    let qr=null,legs=null,focus='',notice='',progress='',calls=0,busy=null,checks={},range='',page=0,partial=false;
    const endpoints=()=>({origin:state.origin,destination:state.destination==='same'?state.origin:state.destination,inbound:qr||[]});
    try { checks=JSON.parse(localStorage.getItem(STORE)) || {}; } catch {}
    function resetResults() {
      if (busy) busy.stop=true;
      busy=qr=legs=null; focus=notice=progress=range=state.month=state.city=''; calls=page=0; partial=false;
    }
    function clear() {
      resetResults(); checks={};
      try { localStorage.removeItem(STORE); } catch {}
    }
    const stamp=v=>new Date(Date.parse(v)+32400000).toISOString().slice(5,16).replace('T',' ').replace('-','/');
    const options=(map,v)=>Object.entries(map).map(([k,s])=>'<option value="'+esc(k)+'" '+(String(v)===k?'selected':'')+'>'+esc(s)+'</option>').join('');
    const link=(href,title)=>'<a href="'+href+'" target="_blank" rel="noopener noreferrer">'+title+' ↗</a>';
    const disabled=()=>busy?' disabled':'';
    function field(key,title,choices) {
      return '<label class="f">'+title+(choices?'<select data-rtw="'+key+'"'+disabled()+'>'+options(choices,state[key])+'</select>':
      '<input type="date" data-rtw="'+key+'" min="'+todayISO()+'" value="'+esc(state[key])+'"'+disabled()+'>')+'</label>';
    }
    const toggle=(key,title)=>'<label><input type="checkbox" data-rtw="'+key+'" '+(state[key]?'checked':'')+disabled()+'> '+title+'</label>';
    function btn(act,label,key='',primary=false) {
      return '<button type="button" class="btn '+(primary?'primary':'small')+'" data-world="'+act+'" data-id="'+esc(key)+'"'+(act==='stop'?'':disabled())+'>'+label+'</button>';
    }
    function anchors() {
      return Q.eligible(qr||[],state.age).filter(l=>R.equipment(l)==='strong' || (state.mixed && R.equipment(l)==='mixed'))
        .sort((a,b)=>Number(R.equipment(b)==='strong')-Number(R.equipment(a)==='strong') || window.JAL_QUALITY.rate(b).level-window.JAL_QUALITY.rate(a).level || a.h-b.h || a.dep.localeCompare(b.dep));
    }
    const noteKey=(l,pax=1)=>R.key(l)+(l.cabin==='C'&&pax===1?'':'|'+l.cabin+'|'+pax);
    const memo={
      get:(l,pax)=>checks[noteKey(l,pax)],
      field(l,pax=1){
        const key=noteKey(l,pax),chk=checks[key],date=l.date.slice(5).replace('-','/');
        return '<label class="f">JAL照会メモ'+(chk && Number.isFinite(chk.at)?' '+esc(stamp(new Date(chk.at).toISOString())):'')+
          '<select data-rtw="check" aria-label="'+esc(date+' '+l.fn)+'のJAL照会メモ" data-id="'+esc(key)+'">'+options(status,chk?.v||'')+'</select></label>';
      }
    };
    function row(l,isAnchor=false) {
      const key=R.key(l),chk=checks[key], strong=R.equipment(l)==='strong';
      const q=window.JAL_QUALITY.rate(l);
      const tag=strong?'<b class="rtw-flag">Qsuite有力</b>':(R.equipment(l)?'<b class="rtw-caution">座席表を確認</b>':'');
      const date=l.date.slice(5).replace('-','/'), t=l.dep.slice(11,16)+' → '+l.arr.slice(11,16)+(l.arr.slice(0,10)>l.date?' 翌日':'');
      const ac=l.ac.replace(/Airbus |Boeing /g,'');
      return '<div class="rtw-flight'+(l.referenceOnly?' rtw-weak':'')+'"><div><b>'+esc(date+'　'+l.fn)+'</b> '+tag+
        '<br><strong>'+esc(l.o+' → '+l.d)+'</strong>　'+esc(t)+'<br><span class="muted">'+esc(name(l.o)+' → '+name(l.d)+(ac?' ・ '+ac:''))+'</span></div>'+
        '<div class="rtw-source"><span class="jd-grade g'+q.level+'">'+esc(q.label)+'</span> '+(l.referenceOnly?'<b class="rtw-caution">自社枠のみ</b><br>':'')+esc((channel[l.selectedSource]||l.selectedSource)+'で'+l.seats+'席')+
        '<br><span class="muted">'+esc(stamp(l.upd))+' 観測<br>'+esc(q.reason)+(l.cabin==='Y'?' ・ 国内線エコノミー':'')+'</span></div>'+
        '<label class="f">JAL照会メモ'+(chk && Number.isFinite(chk.at)?' '+esc(stamp(new Date(chk.at).toISOString())):'')+
        '<select data-rtw="check" aria-label="'+esc(date+' '+l.fn)+'のJAL照会メモ" data-id="'+esc(key)+'"'+disabled()+'>'+options(status,chk?.v||'')+'</select></label>'+
        (isAnchor?(chk?.v==='no'?'<b class="rtw-caution">JAL該当なし</b>':btn('plan','前後便を探す',key)):'')+'</div>';
    }
    function routes(all) {
      if (!focus || legs===null) return '';
      const choice=all.find(l=>R.key(l)===focus);
      if (!choice) return '<p class="msg warn">選んだ便が絞り込み条件から外れました。別の便を選んでください。</p>';
      const valid=Q.eligible([...qr,...legs],state.age,state.ref).filter(l=>checks[R.key(l)]?.v!=='no' && l.dep.slice(0,10)>=state.start && l.arr.slice(0,10)<=state.end);
      const {origin,destination}=endpoints();
      const paths=R.plan(valid,{origin,destination,anchor:focus,maxDays:state.days,allowMixedEquipment:state.mixed,limit:32});
      const back=valid.some(l=>Q.isReturn(l) && !l.referenceOnly);
      const title=origin===destination?ports[origin]+' 発着':ports[origin]+' 発 → '+ports[destination]+' 着';
      let html='<section class="card rtw-results"><h2>'+esc(title)+'</h2><p class="muted">起点便 '+esc(choice.date+' '+choice.fn)+'　前後便の検索期間 '+esc(range)+'　最長'+state.days+'日間</p>'+
        '<div class="row">'+toggle('ref','復路にアラスカ航空の自社枠も含める（参考）')+'</div>';
      if (!back) html+='<p class="msg warn">北米から日本へ戻る便で、条件に合う提携先の記録はありません。アラスカ航空の自社枠はJALで取れない可能性があります。</p>';
      if (!paths.length) html+='<p>現在の条件で全区間がつながる候補はありません。</p>';
      // 経路の違いがあるときだけ、取得済みの候補から立ち寄り先を絞り込む。
      const cities=[...new Set(paths.flatMap(p=>p.cities))].filter(c=>paths.some(p=>!p.cities.includes(c)));
      if (!cities.includes(state.city)) state.city='';
      if (cities.length) {
        const choices=Object.fromEntries(cities.map(c=>[c,name(c)===c?c:name(c)+' '+c]));
        html+='<div class="row">'+field('city','立ち寄りたい都市',{'':'指定なし',...choices})+'</div>';
      }
      const filtered=state.city?paths.filter(p=>p.cities.includes(state.city)):paths;
      for (const [i,p] of filtered.slice(0,8).entries()) {
        const refs=p.legs.filter(l=>l.referenceOnly).length;
        const weak=p.legs.filter(l=>!window.JAL_QUALITY.rate(l).level).length;
        const title=[p.legs[0].o,...p.cities,p.legs.at(-1).d].join(' › '), line=p.legs[0].date.slice(5)+' 〜 '+p.legs.at(-1).arr.slice(5,10);
        html+='<details class="rtw-path" '+(i?'':'open')+'><summary>'+esc(line)+'　'+p.days+'日間 ・ '+p.legs.length+'便 ・ '+p.cost.toLocaleString('ja-JP')+
          'マイル目安　'+(weak?'<b class="rtw-caution">参考 '+weak+'区間'+(refs?'・自社枠あり':'')+'</b>':'JAL要照合')+'<br>'+esc(title)+'</summary>'+
          '<p class="muted">飛行距離 約'+p.miles.toLocaleString('ja-JP')+'マイル ・ 途中降機 '+p.stops+'回'+(p.ground?' ・ 別手配 '+esc(p.ground):'')+'。税金・燃油は別途。</p>';
        p.legs.forEach((l,j)=>{
          const prev=p.legs[j-1];
          if(prev && prev.d!==l.o) html+='<p class="msg info">地上移動 '+esc(p.ground)+' は別手配</p>';
          html+=row(l);
        });
        html+='</details>';
      }
      return html+'</section>';
    }
    function view() {
      const api=apiStatus();
      let html='<div class="rtw"><div class="jal-hero"><div><span>JALマイル ・ ビジネス1名</span><h2>Qsuiteから探す世界一周</h2>'+
        '<p>15万マイル以内で、ドーハから欧州・北米を回る西回りの旅程を探します。</p></div></div>'+
        '<section class="card"><div class="grid">'+field('origin','出発地',ports)+field('destination','帰着地',{same:'出発地と同じ',...ports})+
        field('start','出発可能日')+field('end','帰着期限')+field('days','最長日数',{21:'21日間',28:'28日間',31:'31日間',35:'35日間'})+
        field('age','空席の観測時期',{24:'24時間以内',72:'3日以内',168:'7日以内',336:'14日以内'})+'</div>'+
        '<p class="row">'+toggle('mixed','A350-900・777の一部も含める（仕様確認が必要）')+'</p>'+
        '<div class="row">'+(busy?btn('stop','検索を停止'):btn('scan','Qsuite候補を検索','',true))+link('https://sp.jal.co.jp/jmb/award_inter/booking/partner/','JALで照合')+
        '<span class="muted" role="status">'+esc(progress)+(calls?' ・ API '+calls+'回':'')+'</span></div>'+
        (!api.ok?'<p class="msg warn">'+esc(api.label)+'</p>':'')+
        (notice?'<p class="msg warn" role="alert">'+esc(notice)+'</p>':'')+
        (partial?'<p class="msg warn">取得できた範囲だけを表示しています。一部の検索が未完了です。</p>':'')+
        '<p class="msg info">表示するのは他社での特典空席の記録です。JALの空席、通し発券、当日の機材は未確定です。照会メモは手入力でこの端末に保存します。</p>'+
        '<details class="muted"><summary>対象路線と判定方法</summary><p>アジア側 '+esc(Q.asiaFor(state.origin).split(',').join('、'))+' とドーハ、ドーハと欧州側 '+esc(Q.europe.split(',').join('、'))+' の直行便が対象です。席数不明の便は除外します。A350-1000はQsuite有力。機材欄が空の場合、日付・区間・便名・発着時刻が一致した別の記録で補います。空席数は引き継ぎません。</p>'+
        '<p>前後便は起点便の最大10日前〜25日後の主要路線に限定。国際線はビジネス、羽田で乗り継ぐJAL国内線は普通席も対象です。「東京」は羽田・成田のどちらからでも発着でき、空港間の乗り継ぎは含みません。</p>'+
        '<p>地上移動は欧州で1回まで、飛行は8区間以内、乗り継ぎは原則2時間以上。Qsuiteの有力便と立ち寄る都市が多い候補を優先し、最大8案を表示します。すべての組み合わせは調べません。</p>'+
        link('https://www.jal.co.jp/jp/ja/jalmile/use/partner_air/oneworld/conditions.html','JAL利用条件')+'　'+link('https://www.jal.co.jp/jp/ja/jalmile/use/partner_air/oneworld/miles.html','マイル表')+'　'+link('https://www.qatarairways.com/en/fleet/airbus-a350.html','機材仕様')+'</details></section>';
      if (qr!==null) {
        const all=anchors();
        const months=Object.fromEntries(all.map(l=>[l.date.slice(0,7),l.date.slice(0,7).replace('-','年')+'月']));
        const list=all.filter(l=>l.date.startsWith(state.month));
        page=Math.min(page,Math.max(0,Math.ceil(list.length/10)-1));
        html+=routes(all)+'<section class="card"><div class="row"><h2>起点にできる便　'+list.length+'件</h2>'+field('month','出発月',{'':'すべて',...months})+'</div>'+
          '<p class="muted">発着は現地時刻、観測・メモは日本時間。席数は各社の会員向けで、複数社の席数は合算しません。</p>'+
          (!list.length?'<p>現在の条件で機材と空席が一致する便は見つかりませんでした。</p>':'')+
          list.slice(page*10,page*10+10).map(l=>row(l,true)).join('')+
          '<div class="row">'+(page?btn('prev','前へ'):'')+(list.length>10*(page+1)?btn('next','次へ'):'')+'</div></section>';
      }
      return html+'</div>';
    }
    function change(el) {
      const k=el.dataset.rtw;
      if (k==='check') {
        if(el.value) checks[el.dataset.id]={v:el.value,at:Date.now()}; else delete checks[el.dataset.id];
        try { localStorage.setItem(STORE,JSON.stringify(checks)); } catch { notice='照会メモを保存できませんでした。'; }
      } else if(Object.hasOwn(state,k)) {
        state[k]=el.type==='checkbox'?el.checked:['age','days'].includes(k)?Number(el.value):el.value;
        if (['origin','destination','start','end'].includes(k)) resetResults();
        if (k!=='ref' && k!=='city') page=0;
        if (k==='age'||k==='mixed') state.month='';
      }
      render();
    }
    async function click({world,id}) {
      if(world==='stop' && busy) { busy.stop=true; progress='現在の応答を待って停止します'; render(); return; }
      if(busy) return;
      if(world==='prev'||world==='next') { page+=world==='next'?1:-1; render(); return; }
      if(!apiStatus().ok) { notice='検索には接続設定が必要です。'; render(); return; }
      const {start,end,days}=state;
      if(!start||!end||start<todayISO()||end<start||end>Q.day(start,365)) {notice='今日以降、最長366日間で日付を指定してください。';render();return;}
      const signal={stop:false,partial:false};
      busy=signal; notice=''; calls=0;
      const log=(label,p)=>{ if(busy!==signal) return; calls++; progress=label+(p>1?' '+p+'ページ':''); render(); };
      try {
        if(world==='scan') {
          page=0; state.city=state.month=focus=''; qr=legs=null; partial=false;
          await Q.scan(request,start,end,log,signal,data=>{ if(busy===signal) qr=data; },endpoints());
        } else {
          const a=anchors().find(l=>R.key(l)===id);
          if(!a || checks[id]?.v==='no') throw new Error('該当なしと記録した便、または期限を過ぎた便です。');
          legs=null; focus=id; state.city='';
          await Q.connect(request,a,days,start,end,log,signal,(data,b,e)=>{if(busy===signal){legs=data;range=b+' 〜 '+e;}},endpoints());
        }
      } catch (e) {
        if (busy!==signal) return;
        signal.partial=true;
        notice=e.status===429?'利用上限に達したため停止しました。':e.status?'空席サービスの応答エラー（HTTP '+e.status+'）':String(e.message).slice(0,130);
      } finally {
        if (busy===signal) {
          partial=partial||signal.partial||signal.stop; busy=null; progress=signal.stop?'停止':notice?'中断':'取得完了'; render();
          if (world==='plan') document.querySelector?.('.rtw-results')?.scrollIntoView({block:'start'});
        }
      }
    }
    return {view,change,click,clear,memo,get busy(){return !!busy;}};
  }
  window.RTW_UI={create};
})();

/* Flexible dates and city comparisons. Never place the proxy passphrase in a link. */
(function(){
  'use strict';
  const J=window.JAL_DISCOVER, grade=window.JAL_QUALITY.rate;
  const sources={american:'アメリカン',british:'BA',qantas:'カンタス',finnair:'フィンエアー',asiamiles:'アジア・マイル'};
  const cities=new Map(J.cities.map(c=>[c.code,c.name]));
  const place=code=>cities.get(code)||code;
  const label=code=>cities.has(code)?place(code)+'  '+code:code;
  const norm=v=>String(v).trim().normalize('NFKC').toUpperCase().replace(/\s+/g,'');
  const aliases={'関空':'KIX','関西':'KIX','羽田':'HND','成田':'NRT','伊丹':'ITM','新千歳':'CTS','中部':'NGO','沖縄':'OKA','東京':'TYO','大阪':'OSA'};
  const match=text=>{
    const q=norm(text);
    if(!q)return '';
    if(aliases[q])return aliases[q];
    if(/^[A-Z]{3}$/.test(q)&&J.airports(q).length)return q;
    const exact=J.cities.find(c=>norm(label(c.code))===q||norm(c.name.split('（')[0])===q);
    if(exact)return exact.code;
    const found=J.cities.filter(c=>norm(c.name).includes(q));
    return found.length===1?found[0].code:'';
  };
  const day=s=>s.slice(5,10).replace('-','/')+' ('+'日月火水木金土'[new Date(s.slice(0,10)+'T00:00:00Z').getUTCDay()]+')';
  const time=s=>s.slice(11,16);
  const stamp=s=>new Date(Date.parse(s)+32400000).toISOString().slice(5,16).replace('T',' ').replace('-','/');
  function centerDay(){
    const active=document.querySelector?.('.jd-days [aria-pressed=true]');
    if(!active)return;
    const strip=active.parentElement;
    strip.scrollLeft=active.offsetLeft-strip.offsetLeft-(strip.clientWidth-active.offsetWidth)/2;
  }
  const days=r=>[...new Set(r.map(x=>x.date))].sort();
  function create({request,apiStatus,render,todayISO,esc,memo}) {
    const initial=()=>({origin:label('TYO'),destination:label('LON'),date:window.RTW_SEARCH.day(todayISO(),90),window:7,pax:1,cabin:'C',age:72,nearby:true});
    let state=initial(),result=null,notice='',stage='',busy=null,chosen='',dateFilter='',strict=false;
    const disabled=()=>busy?' disabled':'';
    const invalidate=()=>{ result=null; notice=stage=chosen=dateFilter=''; strict=false; };
    function clear(){ if(busy)busy.stop=true;busy=null;invalidate();state=initial(); }
    function nearby(){
      const code=match(state.destination);
      const other=code&&state.nearby?J.alternatives(code).filter(c=>c!==match(state.origin)).map(place):[];
      return other.length?'一緒に探す都市　'+other.join('、'):'都市名または3文字の都市・空港コードで指定できます。';
    }
    function select(key,title,opts){
      return `<label class="f">${title}<select data-jd="${key}"${disabled()}>${Object.entries(opts).map(([k,v])=>`<option value="${k}" ${String(state[key])===k?'selected':''}>${v}</option>`).join('')}</select></label>`;
    }
    function city(key,title){
      return `<label class="f">${title}<input type="text" required list="jd-cities" data-jd="${key}" autocomplete="off" placeholder="都市名・空港コード" value="${esc(state[key])}"${disabled()}></label>`;
    }
    function info(l){
      const status=memo.get(l,state.pax);
      const q=grade(l,state.pax);
      const badge=status?.v==='yes'?'JAL空席メモあり':status?.v==='no'?'JAL該当なしの記録':q.label;
      return `<div class="jd-leg"><div><b>${esc(l.fn)}　${esc(l.o)} → ${esc(l.d)}</b><br>${day(l.date)} ${time(l.dep)} → ${l.arr.slice(0,10)===l.date?'':day(l.arr)+' '}${time(l.arr)}</div>
        <div><span class="jd-grade g${q.level}">${esc(badge)}</span> ${esc(sources[l.selectedSource]||l.selectedSource)}で${l.seats}席<br>
        <small>${stamp(l.upd)} 観測 ・ ${esc(q.reason)}</small></div>${memo.field(l,state.pax)}</div>`;
    }
    function route(item){
      const [a,b]=item.legs;
      const gap=Math.round(item.gapH*60);
      return `<article class="jd-itin">${info(a)}${b?`<div class="jd-transfer">${esc(a.d)}で乗り継ぎ　${Math.floor(gap/60)}時間${gap%60?gap%60+'分':''}</div>${info(b)}`:''}</article>`;
    }
    function results(){
      if(!result)return '';
      const list=result.cities.map(c=>({code:c.code,routes:c.routes.filter(r=>r.legs.every(l=>{
        const m=memo.get(l,state.pax);
        return m?.v!=='no' && (!strict || grade(l,state.pax).level===2);
      }))}));
      const rejected=new Map();
      for(const city of result.cities)for(const r of city.routes)for(const l of r.legs){
        if(memo.get(l,state.pax)?.v==='no')rejected.set(window.RTW_ENGINE.key(l),l);
      }
      const hits=list.filter(c=>c.routes.length);
      if(!hits.find(c=>c.code===chosen)) chosen=hits[0]?.code||'';
      const selected=hits.find(c=>c.code===chosen);
      let text='条件に合う記録がありません';
      if(hits.length)text=list[0].routes.length?place(list[0].code)+'ほか、計'+hits.length+'都市に候補':place(list[0].code)+'は該当なし。代案は'+place(hits[0].code);
      if(hits.length===1 && list[0].routes.length)text=place(list[0].code)+'に候補があります';
      let h=`<section class="card jd-results"><h2>${esc(text)}</h2>
        ${rejected.size?'<details class="jd-explain"><summary>JALで該当なしと記録した便を除外中（'+rejected.size+'便）</summary>'+[...rejected.values()].map(info).join('')+'</details>':''}
        <label class="jd-check"><input type="checkbox" data-jd="strict" ${strict?'checked':''}>全区間で24時間以内に複数社の観測が一致した候補だけ</label>
        <div class="jd-cities">${list.map((c,i)=>{
          const r=c.routes[0], n=days(c.routes).length;
          return `<button type="button" data-discover="choose" data-id="${esc(c.code)}" aria-pressed="${chosen===c.code}" ${r?'':'disabled'}><small>${i?'周辺候補':'希望都市'}</small><b>${esc(place(c.code))}</b>${r?`${n}日分の候補<br><small>${day(r.date)} ・ ${r.legs.length>1?'乗継1回':'直行'}</small>`:'記録なし'}</button>`;
        }).join('')}</div>`;
      if(!selected) return h+`<p class="muted">${strict?'一致条件を外すと、1社だけの記録も比較できます。':'検索幅や観測期間を広げるか、別の都市をお試しください。未観測の路線や満席の便は区別できません。'}</p></section>`;
      const dates=days(selected.routes);
      if(!dates.includes(dateFilter))dateFilter=selected.routes[0].date;
      const shown=selected.routes.filter(r=>r.date===dateFilter);
      h+=`<div class="jd-days">${dates.map(d=>`<button type="button" data-discover="date" data-id="${d}" aria-pressed="${d===dateFilter}">${day(d)}${d===state.date?' 希望日':''}</button>`).join('')}</div>
      <div class="jd-title"><b>${esc(place(match(state.origin)))} → ${esc(place(selected.code))}</b><small>${day(dateFilter)}発 ・ ${shown.length}候補</small></div>
      <p class="muted">発着は現地時刻、観測と照会メモは日本時間です。メモはこのブラウザだけに保存されます。</p>
      ${shown.map(route).join('')}<div class="jd-end"><button type="button" class="btn" data-discover="reverse" data-id="${esc(selected.code)}">この都市からの復路を設定</button>
      <a href="https://sp.jal.co.jp/jmb/award_inter/booking/partner/" target="_blank" rel="noopener noreferrer">JAL公式で照合 ↗</a></div></section>`;
      return h;
    }
    function view(){
      return `<div class="discover"><div class="jal-hero"><div><span>JALマイル ・ 片道</span><h2>日付と都市から特典席を探す</h2><p>希望日の前後で、行きたい都市と周辺の都市を比べます。</p></div></div>
        <form id="jd-form" class="jal-form card">
        <datalist id="jd-cities">${J.cities.map(c=>`<option value="${esc(label(c.code))}"></option>`).join('')}</datalist>
        <div class="jd-airports">${city('origin','出発地')}<button type="button" class="jd-swap" data-discover="swap" aria-label="出発地と目的地を入れ替え"${disabled()}>⇄</button>${city('destination','行きたい都市')}</div>
        <div class="jd-options"><label class="f">出発の目安<input required type="date" data-jd="date" min="${todayISO()}" value="${esc(state.date)}"${disabled()}></label>
        ${select('window','検索幅',{0:'当日のみ',3:'前後3日',7:'前後7日',14:'前後14日',30:'前後30日'})}
        ${select('cabin','クラス',{C:'ビジネス',Y:'エコノミー'})}${select('pax','人数',{1:'1名',2:'2名',3:'3名',4:'4名'})}</div>
        <div class="jd-tools"><label><input type="checkbox" data-jd="nearby" ${state.nearby?'checked':''}${disabled()}>周辺の都市も探す</label>
        ${select('age','観測時期',{24:'24時間以内',72:'3日以内',168:'7日以内'})}</div>
        <p class="jd-hint" id="jd-hint">${esc(nearby())}</p>
        <div class="jd-actions">${busy?'<button class="btn" type="button" data-discover="stop">検索を停止</button>':'<button class="btn primary" type="submit">空席のある日と都市を探す</button>'}<span role="status">${esc(stage)}</span></div>
        ${notice?`<p class="msg warn" role="alert">${esc(notice)}</p>`:''}
        ${result?.partial?'<p class="msg warn">一部の検索が未完了です。取得できた候補を表示しています。</p>':''}</form>
        <div class="jd-explain"><b>他社の特典枠を使った候補です。</b> JALマイルで発券できるかはJAL公式でご確認ください。
        <details><summary>検索範囲と信頼度</summary>直行便と同一空港での乗り継ぎ1回（2〜20時間）を対象に、希望日に近い順に最大8案ずつ表示します。乗り継ぎ先は主要空港に限定されます。自社だけの特典枠と席数不明の記録は除きます。24時間以内に複数社で確認できた場合も、JAL向けの特典枠は異なることがあります。周辺候補から希望都市への移動は別手配です。</details></div>
        ${results()}</div>`;
    }
    async function search(){
      if(busy)return;
      invalidate();
      const origin=match(state.origin),destination=match(state.destination);
      if(!origin || !destination){notice='都市名または3文字のコードを入力し、候補から選択してください。';render();return;}
      if(!apiStatus().ok){notice='接続設定をご確認ください。';render();return;}
      state.origin=label(origin);state.destination=label(destination);
      const token={stop:false};busy=token;
      try {
        const response=await J.search(request,{...state,origin,destination},(s,n)=>{if(busy===token){stage=s+'を検索中'+(n>1?' ・ '+n+'ページ目':'');render();}},token);
        if(busy===token)result=response;
      } catch(e){
        if(busy!==token)return;
        result=e.partialResult||null;
        notice=e.status===429?'利用上限に達したため検索を停止しました。':e.status?'空席サービスに接続できませんでした。':String(e.message).slice(0,120);
      } finally {
        if(busy===token){busy=null;stage=token.stop?'停止しました':result?'検索完了':'';render();
          centerDay();document.querySelector?.('.jd-results')?.scrollIntoView?.({block:'start'});}
      }
    }
    function input(el){
      const k=el.dataset.jd;
      if(busy||!k)return;
      if(k==='strict'){strict=el.checked;dateFilter='';render();return;}
      if(!Object.hasOwn(state,k))return;
      state[k]=el.type==='checkbox'?el.checked:['age','pax','window'].includes(k)?Number(el.value):el.value;
      invalidate();
      // Keep keyboard focus while the user types or picks a day.
      const hint=document.getElementById('jd-hint');
      if(hint)hint.textContent=nearby();
      document.querySelector?.('.jd-results')?.remove();
      document.querySelector?.('#jd-form [role=alert]')?.remove();
      const status=document.querySelector?.('#jd-form [role=status]');
      if(status)status.textContent='';
    }
    function click({discover,id}){
      if(discover==='stop'&&busy){busy.stop=true;stage='検索を停止しています';render();return;}
      if(busy)return;
      if(discover==='swap'||discover==='reverse'){
        [state.origin,state.destination]=[discover==='reverse'?label(id):state.destination,state.origin];
        if(discover==='reverse')state.date=window.RTW_SEARCH.day(dateFilter,7);
        invalidate();
      }else if(discover==='choose'){chosen=id;dateFilter='';}
      else if(discover==='date')dateFilter=id;
      render();
      centerDay();
      if(discover==='reverse')document.getElementById('jd-form')?.scrollIntoView?.({block:'start'});
    }
    return {view,input,click,search,clear,get busy(){return !!busy;}};
  }
  window.JAL_UI={create,match};
})();

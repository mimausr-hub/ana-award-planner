/* Conservative partner evidence for a single normalized flight and cabin.
 * This is an observation label, never a probability or JMB availability check. */
(function () {
  'use strict';
  const E = window.AWARD_EVIDENCE;
  const labels = ['参考', '1社で観測', '複数社で一致'];
  const avios = new Set(['british', 'finnair', 'qatar']);
  function rate(leg, pax = 1, now = Date.now()) {
    const sources = [];
    const result = (level, reason) => ({level, label: labels[level], reason, sources});
    if (!leg || !leg.fn || !Number.isInteger(Number(pax)) || pax < 1)
      return result(0, '便名または人数が不明です');
    if (leg.referenceOnly) return result(0, '運航会社の自社会員向けの記録です');
    const bySource = new Map();
    for (const o of leg.observations || []) {
      if (o.source === 'jal' || o.source === 'alaska' || !E.shared(leg, o.source, true)) continue;
      const age = E.hours(o.upd, now);
      if (age === null) continue;
      const seats = Number.isInteger(o.seats) && o.seats > 0 ? o.seats : 0;
      // Normalization already deduplicates. Also handle repeated inputs defensively.
      const old = bySource.get(o.source);
      if (!old || age < old.age || (age === old.age && seats < old.seats))
        bySource.set(o.source, {age, seats});
    }
    let conflict = false, stale = false;
    for (const [source, {age, seats}] of bySource) {
      if (age > 24) { if (seats >= pax) stale = true; continue; }
      if (seats >= pax) sources.push(source);
      else if (seats > 0) conflict = true;
    }
    if (conflict) return result(0, '24時間以内に希望人数に満たない記録があります');
    if (!sources.length) return result(0, stale ? '希望人数分の観測から24時間を超えています' : '24時間以内に希望人数分の提携枠を確認できません');
    // Treat Avios programs as a single channel when evaluating corroboration.
    const channels = new Set(sources.map(s => avios.has(s) ? 'avios' : s));
    if (channels.size === 1 && channels.has('avios')) {
      if (/^(QR|IB)/.test(leg.fn)) return result(0, 'Avios系のみの記録で、他社への開放は未確認です');
      if (sources.length > 1) return result(1, 'Avios系の複数の記録は1件として扱います');
    }
    return channels.size > 1 ? result(2, '24時間以内に異なる提携先で希望人数分を観測')
      : result(1, '24時間以内に提携先1社で希望人数分を観測');
  }
  window.JAL_QUALITY = {rate};
})();

import { assess, memorySubject, recallSummary, protectedInput, selfReport } from './memory-api.mjs';
import { experienceIndex, lessonFor, linkExperience } from './experience.mjs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { ensureRuntimeWorkspace } from './core/workspace.mjs';
import { readJsonl, readJson, atomicWriteJson } from './core/io.mjs';
import { captureEvent } from './capture/gateway.mjs';
import { processCapture } from './processor/process-capture.mjs';
import { reviewCandidates } from './review/engine.mjs';
import { buildLifeRings } from './consolidation/life-rings.mjs';

export function check(ok, message = 'invalid request', status = 400) {
  if (!ok) throw Object.assign(new Error(message), { status, publicMessage: message });
}

function terms(text) {
  const words = text.normalize('NFKC').toLowerCase().match(/\p{Script=Han}+|[\p{Script=Latin}\d]+/gu) ?? [];
  const set = new Set();
  for (const word of words) {
    if (!/\p{Script=Han}/u.test(word)) { if (word.length > 1) set.add(word); continue; }
    for (let i = 1; i < word.length; i++) set.add(word.slice(i - 1, i + 1));
  }
  return set;
}

function entry(record, reason, original = false) {
  const { source, timestamp, content, topic } = record;
  if (record.lesson) return {source, timestamp, topic, reason:'lesson', when:record.scope,
    content:record.lesson, retention:record.retention};
  const semantic = !original && record.summary;
  const display = semantic && record.subject==='user' && record.userName
    ? semantic.replace(/^用户|(?<=对)用户(?=(?:很|特别|非常)?重要)/u,record.userName)
    : semantic;
  const values = record.tags.filter(t=>t.startsWith('value:')).map(t=>t.slice(6));
  const resonance = record.tags.find(t=>t.startsWith('resonance:'))?.slice(10);
  return { source, timestamp, content:display || content, topic, reason, retention:record.retention,
    ...(record.subject ? {speaker:'user',subject:record.subject,layer:semantic?'semantic':'original'} : {}),
    ...(values.length ? {values} : {}),
    ...(record.moment ? {kind:'moment'} : {}),
    ...(resonance ? {resonance,resonanceBy:'assistant',nominated:record.tags.includes('nominated:chat')} : {}) };
}

// A task may be split by modifiers: 导出月报 → 导出本月的月报.
// Require the full trigger, never just a generic verb or a nearby cue.
function taskMatch(phrase, scope) {
  if (!scope) return false;
  if (phrase.includes(scope)) return true;
  if (!/^[\p{Script=Han}]{4,12}$/u.test(scope)) return false;
  for (let i=2; i<=scope.length-2; i++) {
    const pos = phrase.indexOf(scope.slice(0,i));
    if (pos >= 0 && phrase.slice(pos+i, pos+i+scope.length-i+8).includes(scope.slice(i))) return true;
  }
  return false;
}

// One writer per private workspace. HTTP clients never select a path or a person.
export function continuity(root, {shareRecent = false, volatileRecent = false, recentMs = 15 * 60000, model, lens, userName} = {}) {
  let working = null, expiry;
  const ttl = Math.max(1,Math.min(recentMs,30*60000));
  let pending = Promise.resolve(), cache;
  const recentFile = join(root, 'working-turn.json');
  function serial(fn) {
    const next = pending.then(fn);
    pending = next.catch(() => {});
    return next;
  }

  async function load() {
    const day = new Date().toISOString().slice(0, 10);
    if (cache?.day === day) return cache;
    const paths = await ensureRuntimeWorkspace(root);
    const inbox = new Map((await readJsonl(paths.captureInbox)).map(x => [x.id, x]));
    // Finish any interrupted capture through the existing approval gates.
    await processCapture(root);
    await reviewCandidates(root);
    const { rings } = await buildLifeRings(root);
    const outcomes = new Map((await readJsonl(paths.decisions)).map(d => [d.memory_id, d.outcome]));
    const candidates = await readJsonl(paths.candidates);
    const reviewed = new Map(candidates.map(c => [c.source_event_id, outcomes.get(c.id)]));
    const experience = experienceIndex(candidates,reviewed);
    const archived = new Set(rings.archive);
    const latest = new Map();
    const accepted = await readJsonl(paths.accepted);
    for (const m of accepted) {
      const topic = m.tags.find(t => t.startsWith('topic:'))?.slice(6);
      if (!topic || m.review?.outcome !== 'accepted') continue;
      const scope = m.tags.find(t => t.startsWith('scope:'))?.slice(6);
      const lesson = lessonFor(m,experience);
      if (!lesson && m.tags.some(t => t.startsWith('from-trial:'))) continue;
      const moment = m.tags.includes('moment');
      const event = inbox.get(m.source_event_id);
      const automatic = !lesson && event?.content===m.content && m.tags.some(t=>t.startsWith('auto:'));
      // Old records get a read-only projection. Never assign a speaker to a manual note.
      const subject=automatic ? memorySubject(m.content) : undefined;
      const summary=automatic ? recallSummary(m.content,event.summary) : undefined;
      latest.delete(topic);
      latest.set(topic, {
        ...m, topic, scope, lesson, moment, summary, subject, userName, retention: m.tags.includes('auto:fade') ? 'fade' : m.tags.includes('auto:keep') ? 'keep' : 'manual',
        quiet: archived.has(m.id) || m.tags.includes('quiet'),
        cues: m.tags.filter(t => t.startsWith('cue:')).map(t => t.slice(4)),
        tokens: terms((moment ? '' : topic) + ' ' + m.content + ' ' + (summary||''))
      });
    }
    const records = [...latest.values()].reverse();
    cache = { day, inbox, reviewed, experience, records, turn: shareRecent && !volatileRecent ? await readJson(recentFile, null) : null };
    return cache;
  }

  function remember(source, input, assessment = {}) {
    const {decision:retention, cues = [], scope, replace, lesson} = assessment;
    return serial(async () => {
      const { topic, content, privacy, id = randomUUID(), quiet = false } = input;
      check(typeof id === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(id));
      check(typeof topic === 'string' && /^[\p{L}\d _-]{1,48}$/u.test(topic) && topic.trim());
      check(typeof content === 'string' && content.trim() && content.length <= 480);
      check(typeof quiet === 'boolean');
      check(['low', 'medium', 'high', 'guarded'].includes(privacy), 'explicit privacy required');
      const key = source + ':' + id;
      const state = await load();
      const tag = 'topic:' + topic.trim().toLowerCase();
      const old = state.inbox.get(key);
      const previous = state.records.find(m => m.topic === tag.slice(6));
      if (retention && !old) {
        // A model cannot silently reinterpret a prior decision. A scoped exception never
        // displaces the standing rule, and an ungrounded correction isn't a new fact.
        if ((previous?.subject && (previous.subject==='group') !== (memorySubject(content)==='group')) ||
            previous?.moment || (assessment.moment && previous) || previous?.retention === 'manual' || (replace && (!previous || retention !== 'keep')) ||
            (previous?.retention === 'keep' && !replace) ||
            (previous?.lesson && !lesson) ||
            (previous?.scope && scope && previous.scope !== scope)) {
          return {current:false, decision:'review'};
        }
      }
      if (old) {
        check(old.content === content.trim() && old.tags.includes(tag) &&
          old.tags.includes(retention ? 'auto:' + retention : 'decision') && old.privacy === privacy && old.tags.includes('quiet') === quiet, 'event ID conflict', 409);
      } else {
        const evidence = linkExperience(state.experience,tag.slice(6),assessment,content);
        if (!evidence) return {current:false,decision:'review'};
        const trigger = scope || (assessment.stage && (state.experience.open.get(tag.slice(6))?.scope || tag.slice(6)));
        if (trigger) evidence.push('scope:' + trigger);
        if (assessment.tags) evidence.push(...assessment.tags);
        if (assessment.moment) evidence.push('moment');
        if (previous && privacy === 'low' && retention !== 'pending') evidence.push('supersedes:' + previous.id);
        cache = undefined;
        const receipt = await captureEvent(root, {
          id: key, source, timestamp: new Date().toISOString(), content, summary:assessment.summary,
          privacy, confidence: retention === 'pending' ? 0.6 : retention ? 0.8 : 1, salience: retention === 'keep' ? 0.9 : retention ? 0.45 : 0.65,
          tags: [retention ? 'event' : 'decision', tag, ...evidence, ...cues.map(c => 'cue:' + c), ...(retention ? ['auto:' + retention] : []), ...(quiet ? ['quiet'] : [])]
        });
        check(receipt.accepted, 'capture rejected');
      }
      return receiptFor(await load(),key,id,!!old);
    });
  }

  function receiptFor(state,key,id,duplicate) {
    const saved = state.inbox.get(key);
    return { id, duplicate, current: state.records.some(r => r.source_event_id === key),
      corrected:saved.tags.some(t => t.startsWith('supersedes:')),
      learned:saved.tags.some(t => t.startsWith('lesson:') || t.startsWith('from-trial:')),
      linked:saved.tags.some(t => t.startsWith('case:')),
      outcome: state.reviewed.get(key) };
  }

  async function observe(source, {id = randomUUID(), topic, content, privacy}, nominated=false) {
    check(typeof content === 'string' && content.trim() && content.length <= 480);
    check(typeof id === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(id));
    if (topic !== undefined) check(typeof topic === 'string' && /^[\p{L}\d _-]{1,48}$/u.test(topic) && topic.trim());
    if (privacy !== 'low' || protectedInput(content) || protectedInput(topic || '')) return {decision:'protected', current:false};
    // A retry must not let a second, possibly different model answer resurrect a stale choice.
    const key = source + ':' + id;
    const replay = await serial(async () => {
      const state = await load();
      const old = state.inbox.get(key);
      if (!old) return;
      const decision = old.tags.find(t=>t.startsWith('auto:'))?.slice(5);
      check(decision && (old.content === content.trim() || old.content === selfReport(content)) &&
        (!topic || old.tags.includes('topic:' + topic.trim().toLowerCase())), 'event ID conflict', 409);
      return {decision, ...receiptFor(state,key,id,true)};
    });
    if (replay) return replay;
    if (!model) return {decision:'unavailable', current:false};
    const diagnostics={};
    const assessment = await assess(model, content, lens, nominated, diagnostics).catch(e => {
      diagnostics.error ??= 'assessment';
      return {decision:e?.name==='TimeoutError' ? 'timeout' : 'unavailable'};
    });
    const info=Object.keys(diagnostics).length ? {diagnostics} : {};
    const {decision, scope, replace} = assessment;
    if (!['keep','fade','pending'].includes(decision)) return {decision, current:false,...info};
    if ((replace || assessment.stage) && !scope && !topic) return {decision:'review',current:false,...info};
    const receipt = await remember(source, {id, topic:topic || (assessment.moment ? '瞬间-' + randomUUID() : scope) || '随记-' + source + '-' + id.slice(-8),
      content:assessment.report, privacy}, assessment);
    return {decision, ...receipt,...info};
  }

  function recall(query, daysAhead = 0, forChat = false) {
    return serial(async () => {
      check(typeof query === 'string' && query.length <= 2000);
      const state = await load();
      const { records } = state;
      const turn = volatileRecent ? working : state.turn;
      const cues = terms(query);
      const phrase = query.normalize('NFKC').toLowerCase();
      const original = /(?:原话|原文|逐字|一字不差|当时怎么说|exact words|verbatim)/iu.test(phrase) &&
        !/(?:不要|不用|别|无需).{0,10}(?:原话|原文|逐字|一字不差)/u.test(phrase);
      const ranked = [];
      let sleeping = 0;
      const now = Date.now() + daysAhead * 86400000;
      const visible = records.map(m => {
        const age = (now - Date.parse(m.timestamp)) / 86400000;
        const fading = m.retention === 'fade';
        return { ...m, quiet:m.quiet || (fading ? age >= 7 : m.salience < 0.85 && age >= 30),
          weight: fading ? Math.pow(.5, Math.max(0, age) / 3) : 1 };
      });
      for (const m of visible) {
        if (m.quiet) sleeping++;
        if (m.lesson) {
          if (taskMatch(phrase, m.scope)) ranked.push({m, score:15});
          continue;
        }
        const exact = phrase.includes(m.topic);
        const associated = m.cues.some(c => phrase.includes(c));
        let hits = 0;
        for (const cue of cues) if (m.tokens.has(cue)) hits++;
        if (exact || associated || hits >= (m.quiet ? 2 : 1)) ranked.push({
          m, associated:associated && !exact,
          score:(hits + (exact ? 10 : associated ? 3 : 0)) * (.7 + .3 * m.weight)
        });
      }
      ranked.sort((a, b) => b.score - a.score);
      const items = ranked.slice(0, 3).map(({m, associated}) => entry(m, associated ? 'association' : m.quiet ? 'reawakened' : 'matched',original));
      if (!items.length) {
        for (const m of visible) {
          if (m.lesson || m.moment || (m.scope && phrase.trim())) continue;
          if (!m.quiet && m.weight >= .4) items.push(entry(m, 'recent'));
          if (items.length === 2) break;
        }
      }
      const age = turn && Date.now() - Date.parse(turn.timestamp);
      const recent = !daysAhead && turn && age>=0 && age<ttl &&
        (volatileRecent || !records.length || turn.timestamp > records[0].timestamp) &&
        !protectedInput(turn.user) && !protectedInput(turn.assistant) ? turn : null;
      const last = [recent, records[0]].filter(Boolean).sort((a,b) => b.timestamp.localeCompare(a.timestamp))[0];
      // The brief handoff already carries this utterance (or it is in
      // the client's history). Don't inject its semantic twin alongside it.
      if (forChat && recent) {
        for (let i=items.length-1;i>=0;i--) {
          const item=items[i];
          if (!item.layer || item.source!==recent.source) continue;
          const m=records.find(r=>r.topic===item.topic);
          if (m && m.timestamp>=recent.timestamp && recent.user.trim()===m.content) items.splice(i,1);
        }
      }
      return { items, recent, last: last ? { source: last.source, timestamp: last.timestamp } : null,
        active: records.length - sleeping, sleeping };
    });
  }

  // Optional, bounded handoff. Do not turn assistant output into permanent facts.
  function handoff(source, user, assistant) {
    check(shareRecent, 'working memory disabled', 403);
    return serial(async () => {
      const turn = !user || protectedInput(user) || protectedInput(assistant) ? null : {
        source, timestamp:new Date().toISOString(), user:user.slice(-220), assistant:assistant.slice(-160)
      };
      if (volatileRecent) {
        clearTimeout(expiry);
        working = turn;
        if (turn) {
          expiry = setTimeout(()=>{ working=null; }, ttl);
          expiry.unref();
        }
        return;
      }
      const state = await load();
      await atomicWriteJson(recentFile,turn);
      state.turn = turn;
    });
  }
  return { remember, observe, recall, handoff, hasLens:!!lens };
}

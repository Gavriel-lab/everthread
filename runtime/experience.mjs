// Per-profile work in progress. Reconstruct from the existing ledger, without a second write.
const tag = (m, key) => m.tags.find(t => t.startsWith(key + ':'))?.slice(key.length + 1);
function excerpt(m, name) {
  const span = tag(m,name);
  if (!span) return;
  const [start,end] = span.split(':').map(Number);
  return m.content.slice(start,end);
}

export function experienceIndex(candidates, reviewed) {
  const open = new Map(), verified = new Map();
  for (const m of candidates) {
    const topic = tag(m,'topic');
    if (!topic) continue;
    const outcome = reviewed.get(m.source_event_id);
    const pending = open.get(topic);
    if (outcome === 'accepted') {
      if (pending?.trial && !pending.ambiguous && tag(m,'case') === pending.issue.id &&
          tag(m,'from-trial') === pending.trial.id) {
        verified.set(m.id, excerpt(pending.trial,'proposal'));
      }
      open.delete(topic);
      continue;
    }
    if (outcome !== 'deferred' || m.privacy !== 'low' || !m.tags.includes('auto:pending')) continue;
    if (tag(m,'stage') === 'issue') {
      open.set(topic,{issue:m,scope:tag(m,'scope')});
    } else if (pending && tag(m,'stage') === 'trial' && tag(m,'case') === pending.issue.id) {
      if (pending.trial) pending.ambiguous = true;
      pending.trial = m;
    }
  }
  return {open, verified};
}

export function lessonFor(m,index) {
  return tag(m,'from-trial') ? index.verified.get(m.id) : excerpt(m,'lesson');
}

// Resolve links under the writer lock. The model never selects IDs or sees old turns.
export function linkExperience(index,topic,assessment,text) {
  const {stage,lesson} = assessment;
  const tags = [];
  if (stage) tags.push('stage:' + stage);
  if (stage === 'issue') return tags;
  const item = index.open.get(topic);
  if (item && assessment.scope && item.scope !== assessment.scope) return null;
  const active = item && Date.now() - Date.parse(item.issue.timestamp) <= 30 * 86400000;
  if (stage === 'trial' && !active) return null;
  if (active && (stage || lesson)) tags.push('case:' + item.issue.id);
  if (stage === 'confirmed' && !lesson) {
    if (!active || !item.trial || item.ambiguous || !excerpt(item.trial,'proposal')) return null;
    tags.push('from-trial:' + item.trial.id);
  }
  if (lesson) {
    const start = text.trim().indexOf(lesson);
    if (start < 0) return null;
    tags.push((stage === 'trial' ? 'proposal:' : 'lesson:') + start + ':' + (start + lesson.length));
  }
  return tags;
}

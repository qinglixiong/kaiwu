import test from 'node:test';
import assert from 'node:assert/strict';
import type { DeploymentAnchor, DeploymentEvent } from '../src/index.ts';
import {
  appendDeploymentEvent,
  computeEventDigest,
  projectDeployment,
  validateDeploymentAnchorSchema,
  verifyDeploymentChain,
} from '../src/index.ts';
import {
  T0,
  T1,
  T2,
  T3,
  appendOk,
  authBoundDraft,
  deploySteps,
  digest,
  draft,
  makeAdapter,
  makeDeployAuthorization,
  makeDeployRequestDraft,
} from './helpers.ts';

function buildChain(): DeploymentEvent[] {
  const auth = makeDeployAuthorization();
  let events: DeploymentEvent[] = [];
  events = appendOk(appendDeploymentEvent(events, makeDeployRequestDraft(), { now: T0 })).events;
  events = appendOk(appendDeploymentEvent(events, authBoundDraft(auth, T1), { now: T1, authorization: auth, adapter: makeAdapter(), steps: deploySteps() })).events;
  events = appendOk(appendDeploymentEvent(events, draft('started', { startedAt: T2, writeAheadRef: 'wal-1' }, T2), {
    now: T2, authorization: auth, adapter: makeAdapter(), steps: deploySteps(),
  })).events;
  events = appendOk(appendDeploymentEvent(events, draft('remote-succeeded', { evidenceId: 'ev_ok', endpoints: ['https://app.example'], resourceIds: ['res-1'] }, T3), {
    authorization: auth, adapter: makeAdapter(), steps: deploySteps(), evidence: { ev_ok: digest('ok') },
  })).events;
  return events;
}

/** Rewrite the first event's data and re-seal the whole chain, producing a different but internally consistent chain. */
function rewriteChain(events: readonly DeploymentEvent[]): DeploymentEvent[] {
  const rewritten: DeploymentEvent[] = [];
  for (let index = 0; index < events.length; index += 1) {
    const current = events[index]!;
    const prevEventDigest = index === 0 ? null : rewritten[index - 1]!.eventDigest;
    const data = index === 0
      ? { ...(current.data as Record<string, unknown>), environment: 'production' }
      : current.data;
    const unsigned = { seq: current.seq, type: current.type, at: current.at, actor: current.actor, data, prevEventDigest };
    rewritten.push({ ...unsigned, eventDigest: computeEventDigest(unsigned) } as unknown as DeploymentEvent);
  }
  return rewritten;
}

function anchor(seq: number, anchoredHeadDigest: string, anchorType: DeploymentAnchor['anchorType'] = 'git-evidence-pr'): DeploymentAnchor {
  return {
    anchorId: `anc_${seq}`,
    anchorType,
    locator: `locator/${seq}`,
    anchoredSeq: seq,
    anchoredHeadDigest: anchoredHeadDigest as DeploymentAnchor['anchoredHeadDigest'],
    anchoredAt: T3,
    recordedBy: 'ci-bot',
  };
}

test('chain basic: append seals contiguous seq, prevEventDigest, genesis=null and verifies head', () => {
  const events = buildChain();
  assert.equal(events.length, 4);
  assert.equal(events[0]?.prevEventDigest, null);
  for (let index = 1; index < events.length; index += 1) {
    assert.equal(events[index]?.seq, index + 1);
    assert.equal(events[index]?.prevEventDigest, events[index - 1]?.eventDigest);
  }
  const result = verifyDeploymentChain(events);
  assert.equal(result.chainValid, true);
  assert.equal(result.head?.seq, 4);
  assert.equal(result.head?.digest, events[3]?.eventDigest);
  assert.equal(result.anchors.length, 0);
});

test('EV-01: tampering a middle event fails its own digest and breaks the next prevEventDigest link', () => {
  const events = buildChain();
  const tampered = events.map((event, index) => index === 2 ? { ...event, data: { ...(event.data as Record<string, unknown>), writeAheadRef: 'tampered' } } : event) as unknown as DeploymentEvent[];
  const result = verifyDeploymentChain(tampered);
  assert.equal(result.chainValid, false);
  assert.ok(result.codes.includes('EVENT_DIGEST_MISMATCH'));
  assert.ok(result.errors.some((item) => item.code === 'EVENT_DIGEST_MISMATCH' && item.seq === 3));
  assert.ok(result.errors.some((item) => item.code === 'PREV_DIGEST_MISMATCH' && item.seq === 4));

  // An attacker who also re-seals the tampered event is still caught because the following event's prev no longer matches.
  const resealedTamper = computeEventDigest({ ...tampered[2]!, eventDigest: undefined });
  const resealed: DeploymentEvent[] = [events[0]!, events[1]!, { ...tampered[2]!, eventDigest: resealedTamper }, events[3]!];
  const resealedResult = verifyDeploymentChain(resealed);
  assert.equal(resealedResult.chainValid, false);
  assert.equal(resealedResult.codes.filter((code) => code === 'EVENT_DIGEST_MISMATCH').length, 0);
  assert.ok(resealedResult.errors.some((item) => item.code === 'PREV_DIGEST_MISMATCH' && item.seq === 4));
});

test('EV-02: deleting a middle event is rejected with SEQ_GAP and PREV_DIGEST_MISMATCH', () => {
  const events = buildChain();
  const removed = [events[0]!, events[1]!, events[3]!];
  const result = verifyDeploymentChain(removed);
  assert.equal(result.chainValid, false);
  assert.ok(result.codes.includes('SEQ_GAP'));
  assert.ok(result.codes.includes('PREV_DIGEST_MISMATCH'));
});

test('EV-03: truncating below an existing anchor reports TRUNCATED_BELOW_ANCHOR and truncationDetected', () => {
  const events = buildChain();
  const fullAnchor = anchor(4, events[3]!.eventDigest);
  const truncated = events.slice(0, 2);
  const result = verifyDeploymentChain(truncated, [fullAnchor]);
  assert.equal(result.chainValid, false);
  assert.equal(result.truncationDetected, true);
  assert.ok(result.codes.includes('TRUNCATED_BELOW_ANCHOR'));
  assert.ok(result.codes.includes('ANCHOR_AHEAD_OF_LOG'));
  assert.equal(result.anchors[0]?.match, false);
});

test('EV-04: an internally consistent forged chain is rejected against the existing anchor (ANCHOR_MISMATCH)', () => {
  const events = buildChain();
  const goodAnchor = anchor(4, events[3]!.eventDigest);
  assert.equal(verifyDeploymentChain(events, [goodAnchor]).chainValid, true);

  const forged = rewriteChain(events);
  assert.notEqual(forged[3]!.eventDigest, events[3]!.eventDigest);
  assert.equal(verifyDeploymentChain(forged).chainValid, true, 'forged chain is internally self-consistent without anchors');
  const result = verifyDeploymentChain(forged, [goodAnchor]);
  assert.equal(result.chainValid, false);
  assert.ok(result.codes.includes('ANCHOR_MISMATCH'));
  assert.equal(result.anchors[0]?.match, false);
});

test('EV-05: same seq with different digest across chains or anchors triggers FORK_DETECTED', () => {
  const events = buildChain();
  const forged = rewriteChain(events);
  const cross = verifyDeploymentChain(events, [], { otherChainEvents: forged });
  assert.equal(cross.forkDetected, true);
  assert.equal(cross.chainValid, false);
  assert.ok(cross.codes.includes('FORK_DETECTED'));

  const conflictingAnchors = [anchor(2, events[1]!.eventDigest), anchor(2, digest('fork-anchor'))];
  const fromAnchors = verifyDeploymentChain(events, conflictingAnchors);
  assert.equal(fromAnchors.forkDetected, true);
  assert.ok(fromAnchors.codes.includes('FORK_DETECTED'));
});

test('EV-06: a chain without anchors is valid at level 0 and marked UNANCHORED (not a failure)', () => {
  const events = buildChain();
  const result = verifyDeploymentChain(events, []);
  assert.equal(result.chainValid, true);
  assert.equal(result.level, 0);
  assert.equal(result.unanchored, true);
  assert.ok(result.warnings.includes('UNANCHORED'));
});

test('EV-07: an anchor seq greater than the log head reports ANCHOR_AHEAD_OF_LOG', () => {
  const events = buildChain();
  const ahead = anchor(9, digest('future'));
  const result = verifyDeploymentChain(events, [ahead]);
  assert.equal(result.chainValid, false);
  assert.ok(result.codes.includes('ANCHOR_AHEAD_OF_LOG'));
  assert.equal(result.anchors[0]?.match, false);
});

test('EV-09: backup/restore round-trip verifies chain + anchor and projects byte-identically', () => {
  const events = buildChain();
  const ciAnchor = anchor(4, events[3]!.eventDigest, 'ci-attestation');
  const before = projectDeployment(events);
  const backup = JSON.stringify({ events, anchors: [ciAnchor] });
  const restored = JSON.parse(backup) as { events: DeploymentEvent[]; anchors: DeploymentAnchor[] };
  const verified = verifyDeploymentChain(restored.events, restored.anchors);
  assert.equal(verified.chainValid, true);
  assert.equal(verified.level, 2);
  assert.equal(verified.anchors[0]?.match, true);
  const after = projectDeployment(restored.events);
  assert.equal(JSON.stringify(after), JSON.stringify(before));
});

test('EV-10 (event digest): digest covers seq/type/at/actor/data/prev and excludes eventDigest itself', () => {
  const events = buildChain();
  const event = events[2]!;
  const changes: DeploymentEvent[] = [
    { ...event, seq: 99 },
    { ...event, type: 'in-doubt', data: { cause: 'timeout' } } as unknown as DeploymentEvent,
    { ...event, at: T3 },
    { ...event, actor: { kind: 'human', id: 'other' } },
    { ...event, prevEventDigest: digest('other-prev') },
    { ...event, data: { ...(event.data as Record<string, unknown>), startedAt: T3 } } as unknown as DeploymentEvent,
  ];
  for (const changed of changes) {
    assert.notEqual(computeEventDigest(changed), event.eventDigest);
  }
  const unsigned = { ...event } as Record<string, unknown>;
  delete unsigned.eventDigest;
  assert.equal(computeEventDigest(unsigned), event.eventDigest);
});

test('anchors: valid anchor raises level 1 (git) / level 2 (CI attestation) and schema validates anchor', () => {
  const events = buildChain();
  const gitAnchor = anchor(4, events[3]!.eventDigest, 'git-evidence-pr');
  assert.equal(validateDeploymentAnchorSchema(gitAnchor).ok, true);
  const gitResult = verifyDeploymentChain(events, [gitAnchor]);
  assert.equal(gitResult.chainValid, true);
  assert.equal(gitResult.level, 1);
  assert.equal(gitResult.anchors[0]?.match, true);

  const ciAnchor = anchor(4, events[3]!.eventDigest, 'ci-attestation');
  const ciResult = verifyDeploymentChain(events, [ciAnchor]);
  assert.equal(ciResult.chainValid, true);
  assert.equal(ciResult.level, 2);
  assert.equal(ciResult.unanchored, false);

  const invalidAnchor = { ...gitAnchor, anchoredHeadDigest: 'not-a-digest' };
  assert.equal(validateDeploymentAnchorSchema(invalidAnchor).ok, false);
});

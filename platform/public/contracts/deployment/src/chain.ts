import type {
  ChainAnchorVerification,
  ChainError,
  ChainVerification,
  ChainVerificationOptions,
  DeploymentAnchor,
  DeploymentEvent,
} from '../types/index.js';
import { computeEventDigest, verifyEventDigest } from './digest.ts';

function error(code: string, message: string, seq?: number): ChainError {
  return { code, message, ...(seq === undefined ? {} : { seq }) };
}

/**
 * Verify append-only deployment event chain integrity and anchors.
 * - Event digest is recomputed from the full event excluding eventDigest.
 * - seq must be contiguous from 1; prevEventDigest links to the previous event digest (genesis = null).
 * - Anchors allow truncation/fork detection; absence of anchors is valid but level 0 (UNANCHORED).
 * - Same seq with different digest across anchors or another chain is FORK_DETECTED.
 */
export function verifyDeploymentChain(
  events: readonly DeploymentEvent[],
  anchors: readonly DeploymentAnchor[] = [],
  options: ChainVerificationOptions = {},
): ChainVerification {
  const errors: ChainError[] = [];
  const warnings: string[] = [];
  let truncationDetected = false;
  let forkDetected = false;
  const add = (item: ChainError): void => { errors.push(item); };

  if (events.length === 0) {
    add(error('EMPTY_CHAIN', '部署事件链为空。'));
  }
  const digestBySeq = new Map<number, string>();
  for (let index = 0; index < events.length; index += 1) {
    const event = events[index];
    if (event === undefined) continue;
    const expectedSeq = index + 1;
    if (event.seq !== expectedSeq) {
      if (event.seq <= expectedSeq - 1) {
        add(error('SEQ_DUPLICATE', `事件序号重复或倒退：期望 ${expectedSeq}，实际 ${event.seq}。`, event.seq));
      } else {
        add(error('SEQ_GAP', `事件序号存在跳号：期望 ${expectedSeq}，实际 ${event.seq}。`, event.seq));
      }
    }
    if (digestBySeq.has(event.seq)) {
      add(error('SEQ_DUPLICATE', `事件序号 ${event.seq} 重复出现。`, event.seq));
    } else {
      digestBySeq.set(event.seq, event.eventDigest);
    }
    if (!verifyEventDigest(event)) {
      add(error('EVENT_DIGEST_MISMATCH', `事件 seq=${event.seq} 的 eventDigest 与内容不一致。`, event.seq));
    }
    if (index === 0) {
      if (event.prevEventDigest !== null) {
        add(error('PREV_DIGEST_MISMATCH', '首事件 prevEventDigest 必须为 null。', event.seq));
      }
    } else {
      const previous = events[index - 1];
      // Compare against the *recomputed* digest of the previous event content, not merely its stored field:
      // tampering an earlier event without resealing it must also surface PREV_DIGEST_MISMATCH on the next link.
      if (previous !== undefined && event.prevEventDigest !== computeEventDigest(previous)) {
        add(error('PREV_DIGEST_MISMATCH', `事件 seq=${event.seq} 的 prevEventDigest 与上一事件内容摘要不一致。`, event.seq));
      }
    }
  }

  // Fork detection across anchors and an optional second chain.
  const anchorDigestBySeq = new Map<number, string>();
  for (const anchor of anchors) {
    const previous = anchorDigestBySeq.get(anchor.anchoredSeq);
    if (previous !== undefined && previous !== anchor.anchoredHeadDigest) {
      forkDetected = true;
      add(error('FORK_DETECTED', `同一 seq=${anchor.anchoredSeq} 存在不同摘要的锚（分叉）。`, anchor.anchoredSeq));
    }
    anchorDigestBySeq.set(anchor.anchoredSeq, anchor.anchoredHeadDigest);
  }
  if (options.otherChainEvents !== undefined) {
    const otherBySeq = new Map<number, string>();
    for (const event of options.otherChainEvents) otherBySeq.set(event.seq, event.eventDigest);
    for (const [seq, digest] of digestBySeq) {
      const other = otherBySeq.get(seq);
      if (other !== undefined && other !== digest) {
        forkDetected = true;
        add(error('FORK_DETECTED', `同一 seq=${seq} 在另一条链上摘要不同（分叉）。`, seq));
      }
    }
  }

  const headEvent = events.length > 0 ? events[events.length - 1] : undefined;
  const head = headEvent === undefined ? null : { seq: headEvent.seq, digest: headEvent.eventDigest };
  const anchorResults: ChainAnchorVerification[] = [];
  if (anchors.length === 0) {
    warnings.push('UNANCHORED');
  } else {
    for (const anchor of anchors) {
      const eventAtSeq = events.find((item) => item.seq === anchor.anchoredSeq);
      const match = eventAtSeq !== undefined && verifyEventDigest(eventAtSeq) && eventAtSeq.eventDigest === anchor.anchoredHeadDigest;
      anchorResults.push({
        seq: anchor.anchoredSeq,
        digest: anchor.anchoredHeadDigest,
        match,
        anchorType: anchor.anchorType,
        anchorId: anchor.anchorId,
      });
      if (head === null || anchor.anchoredSeq > head.seq) {
        truncationDetected = true;
        add(error('TRUNCATED_BELOW_ANCHOR', `日志不足以覆盖锚定序号 ${anchor.anchoredSeq}（疑似截尾）。`, anchor.anchoredSeq));
        add(error('ANCHOR_AHEAD_OF_LOG', `锚序号 ${anchor.anchoredSeq} 大于当前日志 head seq=${head?.seq ?? 0}。`, anchor.anchoredSeq));
      } else if (!match) {
        add(error('ANCHOR_MISMATCH', `锚 seq=${anchor.anchoredSeq} 摘要与当前日志对应事件不一致。`, anchor.anchoredSeq));
      }
    }
  }

  let level: 0 | 1 | 2 | 3 = 0;
  if (anchors.length > 0) {
    const anyMatch = anchorResults.some((item) => item.match);
    if (anyMatch) {
      const hasCi = anchors.some((item) => item.anchorType === 'ci-attestation' && anchorResults.find((r) => r.anchorId === item.anchorId)?.match === true);
      level = hasCi ? 2 : 1;
    }
  }
  return {
    chainValid: errors.length === 0,
    errors,
    codes: errors.map((item) => item.code),
    warnings,
    head,
    anchors: anchorResults,
    truncationDetected,
    forkDetected,
    level,
    unanchored: anchors.length === 0,
  };
}

export { computeEventDigest };

// A01 容器适配器协议（纯函数，无 DOM / 无副作用）：Web Component / iframe 等容器壳与宿主之间的消息契约。
// 唯一源：A10 shells/contract/container-adapter.contract.json（CONTAINER_ADAPTER_CONTRACT）。
// 本模块只做信封编解码、主题令牌与浮层排序校验；宿主生命周期与错误隔离由 C05 容器桥接端口负责。
import { CONTAINER_ADAPTER_CONTRACT } from '#a10';

export class ContainerProtocolError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ContainerProtocolError';
  }
}

const PROTOCOL = CONTAINER_ADAPTER_CONTRACT.protocol;
export const CONTAINER_CHANNEL = PROTOCOL.channel;
export const CONTAINER_PROTOCOL_VERSION = PROTOCOL.version;
const HOST_TYPES = new Set(PROTOCOL.hostToContainer);
const CONTAINER_TYPES = new Set(PROTOCOL.containerToHost);
const DIRECTIONS = new Set(PROTOCOL.directions);
const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

const typesFor = (direction) => {
  if (direction === 'host->container') return HOST_TYPES;
  if (direction === 'container->host') return CONTAINER_TYPES;
  return null;
};

export function createContainerEnvelope({ id, direction, type, payload, replyTo } = {}) {
  const types = typesFor(direction);
  if (!types) throw new ContainerProtocolError(`容器消息方向非法：${String(direction)}`);
  if (!types.has(type)) throw new ContainerProtocolError(`容器消息类型 ${String(type)} 不属于方向 ${direction}`);
  if (!isPlainObject(payload)) throw new ContainerProtocolError('容器消息 payload 必须是对象');
  return {
    channel: CONTAINER_CHANNEL,
    protocolVersion: CONTAINER_PROTOCOL_VERSION,
    direction,
    type,
    payload,
    ...(id !== undefined ? { id: String(id) } : {}),
    ...(replyTo !== undefined ? { replyTo: String(replyTo) } : {}),
  };
}

export function validateContainerEnvelope(message, { direction } = {}) {
  const errs = [];
  if (!isPlainObject(message)) return ['消息必须是对象'];
  for (const k of PROTOCOL.requiredFields) if (!(k in message)) errs.push(`缺少必填字段 ${k}`);
  for (const k of Object.keys(message)) {
    if (!PROTOCOL.requiredFields.includes(k) && !PROTOCOL.optionalFields.includes(k)) errs.push(`不允许的字段 ${k}`);
  }
  if (message.channel !== CONTAINER_CHANNEL) errs.push(`channel 必须为 ${CONTAINER_CHANNEL}`);
  if (message.protocolVersion !== CONTAINER_PROTOCOL_VERSION) errs.push(`protocolVersion 必须为 ${CONTAINER_PROTOCOL_VERSION}`);
  if (!DIRECTIONS.has(message.direction)) errs.push(`direction 非法：${String(message.direction)}`);
  if (direction && message.direction !== direction) errs.push(`direction 应为 ${direction}`);
  const types = typesFor(message.direction);
  if (types && !types.has(message.type)) errs.push(`type ${String(message.type)} 不属于方向 ${String(message.direction)}`);
  if (!isPlainObject(message.payload)) errs.push('payload 必须是对象');
  if ('id' in message && (typeof message.id !== 'string' || !message.id)) errs.push('id 须为非空字符串');
  if ('replyTo' in message && (typeof message.replyTo !== 'string' || !message.replyTo)) errs.push('replyTo 须为非空字符串');
  return errs;
}

export function validateThemeTokens(tokens) {
  if (!isPlainObject(tokens)) return ['tokens 必须是对象'];
  const errs = [];
  for (const [k, v] of Object.entries(tokens)) {
    if (!/^--[a-z0-9-]+$/i.test(k)) errs.push(`令牌 ${k} 必须使用 -- 前缀的 CSS 自定义属性`);
    if (!['string', 'number'].includes(typeof v)) errs.push(`令牌 ${k} 取值须为字符串或数字`);
  }
  return errs;
}

export function validateOverlayList(overlays) {
  if (!Array.isArray(overlays)) return ['overlays 必须是数组'];
  const errs = [];
  const seen = new Set();
  overlays.forEach((o, i) => {
    if (!isPlainObject(o)) { errs.push(`overlays[${i}] 必须是对象`); return; }
    if (typeof o.id !== 'string' || !o.id) errs.push(`overlays[${i}].id 须为非空字符串`);
    else if (seen.has(o.id)) errs.push(`overlays[${i}].id 重复：${o.id}`);
    else seen.add(o.id);
    if (typeof o.zIndex !== 'number' || !Number.isFinite(o.zIndex)) errs.push(`overlays[${i}].zIndex 须为数字`);
    if (o.modal !== undefined && typeof o.modal !== 'boolean') errs.push(`overlays[${i}].modal 须为布尔值`);
  });
  return errs;
}

// 稳定排序：普通浮层按 zIndex 升序，模态浮层恒在普通浮层之上；同层保持输入顺序。
export function orderOverlays(overlays) {
  return overlays
    .map((o, index) => ({ o, index }))
    .sort((a, b) => {
      const am = a.o.modal === true ? 1 : 0;
      const bm = b.o.modal === true ? 1 : 0;
      if (am !== bm) return am - bm;
      if (a.o.zIndex !== b.o.zIndex) return a.o.zIndex - b.o.zIndex;
      return a.index - b.index;
    })
    .map(({ o }, stack) => ({ ...o, stack }));
}

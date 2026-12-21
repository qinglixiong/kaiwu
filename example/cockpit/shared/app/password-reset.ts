/**
 * 驾驶舱密码重置事件处理器（项目层）：
 * 认证适配器只给 { 邮箱, 姓名, token, 当次请求来源 }，链接路径与邮件文案由本项目拥有。
 * 链接 = 当次请求来源 + 固定前端重置路径 + 一次性 token；域名运行时推导，换域名/加域名零配置。
 */
import type { PasswordResetEvent } from '@kernel/ports/auth.ts'

/** 前端重置页相对路径（AuthScreen 读取 ?token= 后调用 auth.reset 动作） */
export const COCKPIT_RESET_PATH = '/?token='

export interface MailMessage { to: string; subject: string; html: string; text?: string }
export interface MailSender { send(msg: MailMessage): Promise<void> }

export function cockpitResetLink(origin: string | undefined, token: string): string {
  if (!origin) throw new Error('无法确定站点地址：请求缺少有效来源（Origin / Host）')
  if (!/^https?:\/\/[^/\s]+$/i.test(origin)) throw new Error('无法确定站点地址：来源格式不合法')
  return `${origin}${COCKPIT_RESET_PATH}${encodeURIComponent(token)}`
}

export async function sendCockpitResetMail(
  event: PasswordResetEvent,
  resolveMail: () => Promise<MailSender | null>,
): Promise<void> {
  const mail = await resolveMail()
  if (!mail) throw new Error('未配置邮件服务：请在驾驶舱「服务与适配器」登记并绑定邮件服务')
  const link = cockpitResetLink(event.origin, event.token)
  await mail.send({
    to: event.email,
    subject: '驾驶舱：重置密码',
    html: `<p>${event.name ? event.name + '，你好：' : '你好：'}</p><p>我们收到了重置驾驶舱密码的请求（或管理员邀请你设置密码）。点击下面的链接设置密码（30 分钟内有效，仅可使用一次）：</p><p><a href="${link}">${link}</a></p><p>如果这不是你本人的操作，忽略本邮件即可，原密码仍然有效。</p>`,
    text: `设置驾驶舱密码（30 分钟内有效）：${link}`,
  })
}

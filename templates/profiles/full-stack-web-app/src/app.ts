import { formatGreeting } from './shared.ts';

const target = document.getElementById('greeting');
void fetch('/api/health').then((response) => response.json() as Promise<{ ok: boolean; name: string }>).then((data) => {
  if (target) target.textContent = `${formatGreeting(data.name)}（${data.ok ? '服务正常' : '服务异常'}）`;
}).catch(() => {
  if (target) target.textContent = formatGreeting('访客');
});

export const chatEndpoints = Object.freeze({
  deepseek:'https://api.deepseek.com/v1/chat/completions',
  qwen:'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions',
  siliconflow:'https://api.siliconflow.cn/v1/chat/completions',
  openai:'https://api.openai.com/v1/chat/completions',
});

// Paths are relative to /ai/. Never use an unvalidated segment as a fetch URL.
export function modelRoute(path) {
  const match = /^([a-z]+)\/(chat|models|[a-zA-Z0-9_.-]{1,128}:generateContent)$/.exec(path);
  if (!match || path.includes('..')) return null;
  const [,provider,op] = match;
  if (provider === 'gemini' ? op === 'chat' : op !== 'chat' || !Object.hasOwn(chatEndpoints,provider)) return null;
  return {provider,op};
}

// Only forward known categories. Provider responses may contain private details.
const billing = new Map([
  ['credit_balance_exhausted', 'API 余额已用完，请查看 API 账单并补充余额。'],
  ['organization_spend_limit_exceeded', '组织已达到支出上限，请联系组织管理员检查限额。'],
  ['project_spend_limit_exceeded', '项目已达到支出上限，请检查当前项目的限额。'],
  ['api_key_spend_limit_exceeded', '此 API 密钥已达到支出上限，请检查密钥限额。'],
  ['organization_usage_limit_exceeded', '组织已达到用量上限，请检查组织用量及限额。'],
  ['billing_hard_limit_reached', 'API 已达到消费上限，请检查账单及限额。'],
  ['insufficient_quota', 'API 可用额度不足，请检查余额、计费状态和项目限额。'],
]);

function retrySeconds(value) {
  if (!value) return 0;
  const seconds = /^\d+(\.\d+)?$/.test(value) ? Number(value) : (Date.parse(value) - Date.now()) / 1000;
  return Number.isSafeInteger(Math.ceil(seconds)) && seconds > 0 ? Math.ceil(seconds) : 0;
}

export async function classifyLimit(result, provider) {
  const payload = await result.json().catch(() => null);
  const code = payload?.error?.code;
  const type = payload?.error?.type;
  const name = {openai:'OpenAI',deepseek:'DeepSeek',qwen:'通义千问',siliconflow:'硅基流动',gemini:'Gemini'}[provider];
  const reason = billing.get(code) ?? billing.get(type);
  if (provider === 'openai' && reason) {
    return {kind:'billing', message:'OpenAI（429）'+reason+' ChatGPT 订阅不含 API 额度。'};
  }
  const wait = retrySeconds(result.headers.get('retry-after'));
  if (wait || [code,type].some(v => ['rate_limit_exceeded','rate_limit_error'].includes(v))) {
    return {kind:'rate', retryAfter:wait || 30,
      message:name+' 请求受限（429）。'+(wait ? '请在倒计时结束后重试。' : '服务未给出等待时间，建议等 30 秒再试。')};
  }
  return {kind:'unknown', message:name+' 返回 429，未说明具体原因。请检查用量与限额，或稍后再试。'};
}

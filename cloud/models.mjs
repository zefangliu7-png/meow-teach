import { classifyLimit } from '../server/limits.mjs';

// Only forward a single request. No key or prompt is written to the database.
export async function forwardModel(request,path,reply,upstream=fetch) {
  const fail = (status,message) => reply(status,JSON.stringify({error:{message}}));
  const route = path.match(/^\/ai\/(gemini|deepseek|openai)\/(models|[a-zA-Z0-9_.-]{1,128}:generateContent|chat)$/);
  if (!route || (route[1] === 'gemini') === (route[2] === 'chat')) return fail(400,'请检查模型名称');
  const [,provider,op] = route;
  if (Number(request.headers.get('Content-Length')) > 16000000) return fail(413,'图片过大，请压缩后重试');
  const {secret,body} = await request.json().catch(()=>null) ?? {};
  if (typeof secret !== 'string' || !/^[!-~]{8,512}$/.test(secret) || !body) return fail(400,'请检查密钥和请求内容');
  const gemini = provider === 'gemini';
  const url = gemini ? 'https://generativelanguage.googleapis.com/v1beta/models'+(op === 'models' ? '' : '/'+op)
    : provider === 'deepseek' ? 'https://api.deepseek.com/v1/chat/completions' : 'https://api.openai.com/v1/chat/completions';
  const headers = gemini ? {'x-goog-api-key':secret} : {Authorization:'Bearer '+secret};
  const payload = gemini ? {contents:body.contents,generationConfig:body.generationConfig}
    : {model:body.model,messages:body.messages,temperature:body.temperature};
  const result = await upstream(url, {
    method:op === 'models' ? 'GET' : 'POST', headers:{...headers,'Content-Type':'application/json'},
    body:op === 'models' ? undefined : JSON.stringify(payload), redirect:'manual', signal:AbortSignal.timeout(120000),
  }).catch(()=>null);
  if (!result) return fail(502,'无法连接模型服务，请稍后重试');
  // Workers may reject redirect: 'error'. Never follow a redirect with a provider key.
  if (result.status >= 300 && result.status < 400) return fail(502,'模型服务地址异常，已停止请求');
  if (result.status === 429) return reply(429,JSON.stringify({error:await classifyLimit(result,provider)}));
  if (!result.ok) return fail(result.status,[401,403].includes(result.status)
    ? '请检查密钥和模型权限' : '模型请求失败，请检查模型名称和额度');
  const data = await result.json().catch(()=>null);
  const field = op === 'models' ? 'models' : gemini ? 'candidates' : 'choices';
  if (!Array.isArray(data?.[field])) return fail(502,'模型没有返回结果，请修改内容后重试');
  const output = JSON.stringify({[field]:data[field]});
  return output.includes(secret) ? fail(502,'模型返回异常') : reply(200,output);
}

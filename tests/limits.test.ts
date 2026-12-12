import { afterEach, expect, it, vi } from 'vitest';
import { classifyLimit } from '../server/limits.mjs';
import { generateComprehensiveProblem } from '../src/services/evaluator';
import { DEFAULT_DECKS } from '../src/data/defaultDecks';
import { DEFAULT_SETTINGS } from '../src/services/storage';

afterEach(() => vi.unstubAllGlobals());

it.each([
  ['insufficient_quota','可用额度不足'],
  ['project_spend_limit_exceeded','项目已达到'],
  ['api_key_spend_limit_exceeded','密钥已达到'],
  ['credit_balance_exhausted','余额已用完'],
  ['organization_spend_limit_exceeded','组织已达到支出'],
])('classifies %s without leaking upstream text or retrying generation', async (code, expected) => {
  const error = await classifyLimit(Response.json({error:{type:'insufficient_quota', code, message:'not for display'}},
    {status:429, headers:{'Retry-After':'4'}}),'openai');
  expect(error.kind).toBe('billing');
  expect(error.message).toContain(expected);
  expect(error.message).not.toContain('not for display');
  const mock = vi.fn(async () => Response.json({error},{status:429}));
  vi.stubGlobal('fetch',mock);
  await expect(generateComprehensiveProblem(DEFAULT_DECKS[0], 'random','medium',{
    ...DEFAULT_SETTINGS, provider:'openai',configured:['openai'],model:'gpt-4o-mini',
  })).rejects.toThrow(expected);
  expect(mock).toHaveBeenCalledTimes(1);
});

it('does not guess billing status for an unrecognized response',async () => {
  const error = await classifyLimit(new Response('unknown',{status:429}),'openai');
  expect(error.kind).toBe('unknown');
});

it('rounds a fractional retry-after up to a whole second',async () => {
  const error = await classifyLimit(new Response('',{status:429,headers:{'Retry-After':'5.2'}}),'openai');
  expect(error).toMatchObject({kind:'rate',retryAfter:6});
});

// Exercise the existing desktop API fixtures, independently of browser login.
vi.hoisted(() => {
  vi.stubEnv('PROD',true);
  vi.stubGlobal('location',new URL('http://localhost:5173'));
});

import { it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { EngineSwitch } from '../src/components/EngineSwitch';
import { DEFAULT_SETTINGS } from '../src/services/storage';
import { validModelName } from '../src/services/gateway';

it.each([true,false])('shows the same six providers with the active selection (expanded=%s)', expanded => {
  const markup = renderToStaticMarkup(createElement(EngineSwitch, {
    settings:{...DEFAULT_SETTINGS,provider:'openai',configured:['openai']}, expanded, select:()=>{},
  }));
  const root = document.createElement('div');
  root.innerHTML = markup;
  expect([...root.querySelectorAll('button')].map(b=>b.textContent)).toEqual(['DeepSeek','通义千问','硅基流动','Gemini','OpenAI','离线']);
  expect(root.querySelector('[aria-pressed=true]')?.textContent).toBe('OpenAI');
});

it('accepts namespaced chat models but never paths in Gemini model names',()=>{
  expect(validModelName('siliconflow','Qwen/Qwen2.5-VL-72B-Instruct')).toBe(true);
  expect(validModelName('siliconflow','a/b/c:1')).toBe(true);
  expect(validModelName('gemini','gemini-2.5-flash')).toBe(true);
  expect(validModelName('gemini','folder/gemini')).toBe(false);
  for (const name of ['','..','../x','a/../b','a//b','x/y/z/w','x'.repeat(129),'https://example.test']) {
    expect(validModelName('gemini',name)).toBe(false);
    expect(validModelName('siliconflow',name)).toBe(false);
  }
});

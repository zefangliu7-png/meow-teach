import { it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { EngineSwitch } from '../src/components/EngineSwitch';
import { DEFAULT_SETTINGS } from '../src/services/storage';

it.each([true,false])('shows the same four providers with the active selection (expanded=%s)', expanded => {
  const markup = renderToStaticMarkup(createElement(EngineSwitch, {
    settings:{...DEFAULT_SETTINGS,provider:'openai',configured:['openai']}, expanded, select:()=>{},
  }));
  const root = document.createElement('div');
  root.innerHTML = markup;
  expect([...root.querySelectorAll('button')].map(b=>b.textContent)).toEqual(['Gemini','DeepSeek','OpenAI 兼容','离线']);
  expect(root.querySelector('[aria-pressed=true]')?.textContent).toBe('OpenAI 兼容');
});

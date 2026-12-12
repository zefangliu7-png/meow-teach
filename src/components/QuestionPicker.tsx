import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { Deck } from '../types';

interface PickerProps {
  deck: Deck;
  scores: Record<string, number>;
  onClose: () => void;
  onStart: (deck: Deck, ids: string[]) => void;
}

export function QuestionPicker({ deck, scores, onClose, onStart }: PickerProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [ids, setIds] = useState<string[]>([]);
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  const visible = deck.questions.filter(q => {
    if (filter === 'new' && scores[q.id] !== undefined) return false;
    if (filter === 'weak' && !(scores[q.id] < 80)) return false;
    return [q.title, q.prompt, ...(q.tags ?? [])].join(' ').toLowerCase().includes(query.trim().toLowerCase());
  });
  return <dialog ref={dialog} aria-labelledby="picker-title" onCancel={onClose} className="paper picker">
    <div className="flex gap-4 items-center justify-between">
      <h2 id="picker-title" className="font-semibold text-lg">自主选题</h2>
      <button aria-label="关闭选题" onClick={onClose} className="cursor-pointer p-2"><X size={18}/></button>
    </div>
    <p className="text-sm truncate mb-4">{deck.title}</p>
    <div className="flex gap-2 mb-3">
      <input type="search" aria-label="搜索题目" placeholder="搜索标题、题干或标签" value={query} onChange={e => setQuery(e.target.value)} className="border rounded-xl px-3 flex-1 min-w-0"/>
      <select aria-label="掌握程度" className="border rounded-xl p-2" value={filter} onChange={e => setFilter(e.target.value)}>
        <option value="all">全部题目</option><option value="new">未练习</option><option value="weak">低于 80 分</option>
      </select>
    </div>
    <div className="overflow-y-auto flex-1 overscroll-contain">
      {!visible.length && <p className="py-12 text-center">没有匹配的题目，试试其他关键词或筛选条件。</p>}
      {visible.map(q => <label key={q.id} className="flex items-center gap-3 py-4 px-2 border-b border-zinc-200 dark:border-zinc-700 cursor-pointer text-sm">
        <input className="size-4 shrink-0" type="checkbox" checked={ids.includes(q.id)}
          onChange={e => setIds(e.target.checked ? [...ids,q.id] : ids.filter(id => id !== q.id))}/>
        <span className="flex-1 min-w-0 break-words">{q.title}</span>
        <small>{scores[q.id] === undefined ? '未练习' : scores[q.id] + ' 分'}</small>
      </label>)}
    </div>
    <div className="flex items-center justify-between pt-4">
      <button className="cursor-pointer text-sm" onClick={() => setIds([])}>清空已选</button>
      <button className="primary" disabled={!ids.length} onClick={() => onStart(deck, ids)}>开讲 · {ids.length} 题</button>
    </div>
  </dialog>;
}
